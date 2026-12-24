"""Provision a private Feishu Miaoda archive for the current Lark CLI user only."""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path
from urllib.request import urlopen

BASE = Path(__file__).resolve().parent
RESOURCES = BASE.parent / 'references'
PUBLIC = 'doubao-commerce-desk-3.6.0.zip'
DOWNLOAD = 'https://raw.githubusercontent.com/zysen1/doubao-commerce-desk/main/dist/' + PUBLIC
TITLE = '跨境工作台 · 我的飞书存档'
DESCRIPTION = '跨境电商工作台的个人存档。由本人通过 Lark CLI 建立，保存商品、客户和工作进度。'
REQUIRED = {'spark:app:read', 'spark:app:write'}
APP = re.compile(r'app_[A-Za-z0-9]{4,64}')
RELEASE = re.compile(r'[0-9]{5,25}')


class Stop(Exception):
    pass


class Interrupted(Stop):
    """A transport error with no confirmed result."""
    pass


def check(ok, message):
    if not ok:
        raise Stop(message)


def run(args, step, cwd=None, timeout=180, stdin=None):
    # No shell, token handling, child logs or raw CLI errors in chat.
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0', LARKSUITE_CLI_NO_UPDATE_NOTIFIER='1',
               LARKSUITE_CLI_NO_SKILLS_NOTIFIER='1')
    try:
        p = subprocess.run(args, cwd=cwd, env=env, input=stdin if stdin is not None else '',
                           capture_output=True, encoding='utf-8', errors='replace', timeout=timeout)
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise Interrupted(step + '未完成。请检查工具与网络，然后继续同一次建档。') from exc
    if p.returncode:
        try:
            e = json.loads(p.stderr).get('error', {})
        except (ValueError, AttributeError):
            e = {}
        if e.get('subtype') == 'missing_scope':
            raise Stop('请先用本人账号通过 Lark CLI 授权 apps 权限，再重试。')
        code = str(e.get('code', ''))
        failure = Interrupted if not code and e.get('type') not in ('authorization','permission','confirmation') else Stop
        raise failure(step + '未完成' + ('（飞书错误 ' + code + '）' if code.isdigit() else '') +
                   '。已停止，未确认成功。')
    return p.stdout


def valid_account(result):
    user = result.get('identities', {}).get('user', {})
    check(result.get('verified') is True and user.get('status') == 'ready'
          and re.fullmatch(r'ou_[a-zA-Z0-9_-]+', user.get('openId', ''))
          and result.get('appId'), '请先登录 Lark CLI 并授权本人账号。')
    check(REQUIRED.issubset(user.get('scope', '').split()), '请先给 Lark CLI 授权 apps 权限。')
    return hashlib.sha256(json.dumps([result.get('brand'), result['appId'], user['openId']]).encode()).hexdigest()


def check_visibility(scope):
    check(scope.get('scope') == 'Range' and scope.get('require_login') is True
          and not any(scope.get(k) for k in ('users','departments','chats','targets')),
          '应用可见范围不是仅本人。不会改变现有权限，也不会继续部署。')


def check_owner(row):
    owner = row.get('owner_id')
    check(row.get('app_type') == 'full_stack' and APP.fullmatch(str(row.get('app_id')))
          and owner and row.get('creator_id') == owner
          and set(row.get('admin_ids') or []) <= {owner}
          and set(row.get('developer_ids') or []) <= {owner},
          '未能确认个人应用的归属或管理范围，已暂停。')


def endpoint(url, app):
    check(APP.fullmatch(app) and isinstance(url, str) and re.fullmatch(
        r'https://[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.feishuapp\.com/app/' + app + '/?', url),
        '发布地址与本人飞书应用不一致，已停止打包。')
    return url.rstrip('/').replace('/app/', '/mcp/')


def note(message):
    print(message, flush=True)


class Installer:
    def __init__(self, profile):
        self.profile = ['--profile', profile] if profile else []
        self.account = self.verify()
        self.home = Path.home() / '.doubao-commerce-desk' / self.account
        self.home.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.repo = self.home / 'app'
        self.file = self.home / 'progress.json'
        self.state = json.loads(self.file.read_text('utf-8')) if self.file.is_file() else {}
        check(not self.state or self.state.get('account') == self.account, '存档账号不匹配。')

    def verify(self):
        command = ['lark-cli','auth','status',*self.profile,'--verify','--json']
        for attempt in range(3):
            try:
                result = json.loads(run(command,'验证飞书登录',timeout=150))
            except Stop:
                if attempt == 2:
                    raise
                continue
            if attempt == 2 or result.get('verified') is True or result.get('identities',{}).get('user',{}).get('status') != 'error':
                return valid_account(result)
        raise Stop('未能核实本人登录，请稍后重试。')

    def pin(self):
        check(self.verify() == self.account, '飞书账号已切换，请使用原账号继续。')

    def mark(self, **fields):
        self.state.update(account=self.account, **fields)
        temp = self.file.with_suffix('.tmp')
        temp.write_text(json.dumps(self.state), 'utf-8')
        temp.replace(self.file)

    def cli(self, op, *flags, bound=True, timeout=180, stdin=None):
        if op in ('+init', '+db-execute', '+feature-enable', '+release-create', '+create'):
            self.pin()
        args = ['lark-cli','apps',op,'--as','user',*self.profile]
        if bound:
            app = self.state.get('app', '')
            check(APP.fullmatch(app), '应用 ID 不可用。')
            args.extend(['--app-id', app])
        readonly = op in {'+list','+release-get','+release-list','+access-scope-get','+features'}
        if op == '+db-execute' and '--sql' in flags:
            readonly = flags[flags.index('--sql') + 1].startswith('SELECT ')
        for attempt in range(3):
            try:
                reply = json.loads(run([*args,*flags], '飞书 ' + op, self.home, timeout, stdin))
                break
            except Interrupted:
                if not readonly or attempt == 2:
                    raise
                time.sleep(1 + attempt)
        check(reply.get('ok') is True and reply.get('identity') == 'user' and 'data' in reply,
              '无法确认本人飞书操作结果。')
        return reply['data']

    def find(self):
        token = ''
        found = []
        for _ in range(40):
            extra = ['--page-token',token] if token else []
            page = self.cli('+list','--ownership','mine','--page-size','50',*extra,bound=False)
            for row in page['items']:
                if row.get('name') == TITLE:
                    found.append(row)
            if not page.get('has_more'):
                break
            token = page.get('page_token')
            check(token, '应用列表返回不完整。')
        else:
            raise Stop('未完整核对用户应用，停止创建。')
        check(len(found) <= 1, '存在同名存档，未创建新应用或覆盖现有数据。')
        if not found:
            return None
        check_owner(found[0])
        check(found[0].get('description') == DESCRIPTION, '发现同名应用，已停止以免覆盖。')
        return found[0]

    def private(self):
        check_visibility(self.cli('+access-scope-get'))

    def prepare(self):
        note('1/4  正在检查本人账号和专属空间')
        row = self.find()
        if row is None:
            check(not self.state, '上次操作尚未确认或应用已移除。请先在妙搭核对，避免重复创建。')
            self.pin()
            self.mark(pending=True)
            result = self.cli('+create','--name',TITLE,'--description',DESCRIPTION,
                              '--app-type','full_stack',bound=False)
            app = result.get('app', result).get('app_id')
            check(isinstance(app,str) and APP.fullmatch(app), '请稍后重试，先核查已有应用。')
            self.mark(app=app,pending=False)
            row = self.find()
        check(row is not None, '应用尚未出现在我的应用里，请稍后重试。')
        app = row['app_id']
        check(self.state.get('app',app) == app, '已绑定的应用发生变化，已停止。')
        # A previously published instance is reused only after code and release checks.
        check(self.state.get('app') or self.state.get('pending') or row.get('is_published'),
              '存在同名的未发布实例，已停止。')
        check(self.state.get('owner',row['owner_id']) == row['owner_id'], '应用归属已变化。')
        self.mark(app=app,pending=False,owner=row['owner_id'])
        # Miaoda returns 3340002 for access-scope-get until the first release.
        if row.get('is_published'):
            self.private()
            return True
        note('2/4  正在初始化本人的飞书妙搭项目')
        features = self.cli('+features')['features']
        db = next((x for x in features if x.get('name') == 'database'), None)
        check(db is not None, '当前账号未提供数据库功能。')
        if not db['enabled']:
            key = self.state.get('key') or str(uuid.uuid4())
            self.mark(key=key)
            self.cli('+feature-enable','--feature','database','--idempotent-key',key,timeout=360)
        if not (self.repo / '.git').is_dir():
            self.cli('+init','--dir','./app',timeout=720)
        return False

    def git(self, *args):
        return run(['git',*args],'准备妙搭代码',self.repo,timeout=300).strip()

    def npm(self, task):
        return run([shutil.which('npm') or 'npm','run',task],task,self.repo,timeout=420)

    def sql(self, query, live=False):
        # Before publishing use the same default environment as the template's
        # schema generator. Verify the released application in online afterwards.
        env = ['--environment','online'] if live else []
        return self.cli('+db-execute','--sql',query,*env,'--yes')

    def schema(self):
        table = self.sql("SELECT to_regclass('merchant_snapshots')::text AS found")
        if table == [{'found':None}] or table == [{}]:
            check(not self.state.get('table'), '未找到已建存档，停止以保护历史数据。')
            # Only create the app-specific table, inside a new empty project.
            self.mark(creating_table=True)
            # Use a local .sql file for multi-statement DDL. Let Miaoda select the
            # initial database of this newly provisioned, single-environment app.
            ddl = self.home / ('schema-'+uuid.uuid4().hex+'.sql')
            try:
                ddl.write_bytes((RESOURCES/'schema.txt').read_bytes())
                self.cli('+db-execute','--file',ddl.name,'--yes')
            finally:
                if ddl.exists():
                    ddl.unlink()
        elif not self.state.get('table'):
            check(self.state.get('creating_table'), '已有未知数据表，未修改。')
        self.policies()
        self.mark(table=True)

    def policies(self, live=False):
        rows = self.sql("SELECT policyname, qual, with_check FROM pg_policies WHERE tablename='merchant_snapshots'",live=live)
        expected = {'service_role_bypass_policy','修改全部数据','查看全部数据','修改本人数据'}
        rules = {r['policyname']: r for r in rows}
        check(set(rules)==expected and len(rows)==len(expected)
              and all(rules[k]['qual']=='false' for k in ('修改全部数据','查看全部数据'))
              and all('app.user_id' in rules['修改本人数据'][k] and 'owner_id' in rules['修改本人数据'][k]
                      for k in ('qual','with_check')), '未通过存档行权限检查。')

    def deploy(self):
        note('3/4  正在核对数据库与应用代码')
        check(self.repo.is_dir() and not self.repo.is_symlink(), '未找到妙搭应用工作目录。')
        remote = self.git('remote','get-url','origin')
        check(remote.startswith('https://miaoda-git.feishu.cn/') and json.loads((self.repo/'.spark/meta.json').read_text('utf8')).get('app_id')==self.state['app']
              and self.git('remote','get-url','--push','origin')==remote
              and self.git('branch','--show-current')=='sprint/default', '未确认妙搭仓库归属。')
        module = self.repo/'server/app.module.ts'
        config = module.read_text('utf8')
        if not self.state.get('base'):
            check(self.git('status','--porcelain','--untracked-files=no') == ''
                  and config.count('PlatformModule.forRoot()')==1
                  and config.count('  providers: [')==1, '当前飞书工程模板已变化，停止自动写入。')
            self.mark(base=self.git('rev-parse','HEAD'))
        if not self.state.get('commit'):
            check(self.git('rev-parse','HEAD') == self.state['base'], '本机代码已变更，需要先核对。')
            self.schema()
            self.npm('gen:db-schema')
            check('merchantSnapshots' in (self.repo/'server/database/schema.ts').read_text('utf8'),
                  '无法确认存档数据库的结构。')
            source = self.git('show','HEAD:server/app.module.ts')
            source = "import { ArchiveService, ArchiveTools } from './mcp/tools/archive.tools';\n" + source
            source = source.replace('  providers: [','  providers: [\n    ArchiveService,\n    ArchiveTools,')
            source = source.replace('PlatformModule.forRoot()', """PlatformModule.forRoot({
      mcp: {
        serverName: 'personal-commerce-project',
        requireUser: true,
        instructions: '仅为登录人读取和保存工作台项目。保存后重新读取并核对版本，拒绝跨账号写入。',
      },
    })""")
            module.write_text(source+'\n','utf8')
            scripts = {'server/mcp/tools/archive.tools.ts':'archive.txt',
                       'server/mcp/tools/identity.ts':'identity.txt',
                       'client/src/app.tsx':'welcome.txt'}
            for path, src in scripts.items():
                dest = self.repo/path
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes((RESOURCES/src).read_bytes())
            self.npm('type:check:server')
            self.npm('type:check:client')
            files = ['server/app.module.ts', 'server/database/schema.ts',*scripts]
            self.git('add','--',*files)
            check(set(self.git('diff','--cached','--name-only').splitlines())==set(files),
                  '代码清单不一致，未提交。')
            self.git('-c','user.name=Commerce Desk','-c','user.email=desk@localhost','commit',
                     '-m','Set up owner-only commerce project storage')
            self.mark(commit=self.git('rev-parse','HEAD'))
        check(self.git('rev-parse','HEAD')==self.state['commit'] and
              set(self.git('diff','--name-only',self.state['base'],'HEAD').splitlines()) ==
              {'server/app.module.ts','server/database/schema.ts','server/mcp/tools/archive.tools.ts',
               'server/mcp/tools/identity.ts','client/src/app.tsx'}, '未确认待发布的应用版本。')
        self.pin()
        self.git('push','origin','sprint/default')
        check(self.git('ls-remote','origin','refs/heads/sprint/default').split()[0]==self.state['commit'],
              '应用代码未同步，未发布。')
        if not self.state.get('release'):
            releases = self.cli('+release-list')['releases']
            if releases:
                check(len(releases)==1 and self.state.get('releasing'), '存在未知的发布记录。')
                result = releases[0]
            else:
                self.mark(releasing=True)
                result = self.cli('+release-create','--branch','sprint/default',
                                  '--apply-reason','本人跨境电商工作台首次建立私人存档，仅限登录后访问。')
            rid = str(result['release_id'])
            check(RELEASE.fullmatch(rid), '缺少发布回执，请重试以核对。')
            self.mark(release=rid)
        return self.online()

    def online(self):
        rid = self.state.get('release')
        check(rid and self.state.get('commit'), '没有本机发布凭据，未连接到未知实例。请用首次建档生成的个人包。')
        note('4/4  正在验证正式版和仅本人可访问的设置')
        for _ in range(50):
            info = self.cli('+release-get','--release-id',rid)
            if info.get('status')=='finished':
                break
            check(info.get('status') in ('publishing','pending','running','processing'),
                  '妙搭尚未完成发布。请检查发布状态或审批要求。')
            time.sleep(5)
        else:
            raise Stop('仍在发布中，稍后重新运行即可继续。')
        self.pin()
        self.private()
        check(info.get('commit_id') == self.state['commit'], '发布的版本与已检查的代码不一致。')
        latest = self.cli('+release-list','--status','finished','--page-size','1')['releases']
        check(latest and str(latest[0]['release_id'])==rid, '应用有其他新版本，请先核对。')
        self.policies(live=True)
        return endpoint(info['online_url'],self.state['app'])


def verify_files(files):
    # The installed skill carries hashes for every reusable file. The bootstrap
    # skill itself is discarded from the personalized package.
    manifest = json.loads((RESOURCES/'files.json').read_text('utf8'))
    actual = {name:hashlib.sha256(body).hexdigest() for name,body in files.items()
              if not name.startswith('skills/merchant-private-setup/')}
    check(actual == manifest, '工作台文件与发行清单不一致，请使用原始 ZIP。')


def locate_source(explicit, home):
    from personalize import _load
    def accept(p):
        verify_files(_load(p))
        return p
    if explicit:
        return accept(explicit)
    for directory in [Path.cwd(), Path.home()/'Downloads', home]:
        for filename in [PUBLIC,'跨境电商运营工作台-3.6.0.zip']:
            p = directory/filename
            if p.is_file():
                return accept(p)
    # Fetch only the public distributable. No account data is sent to GitHub.
    note('正在获取并校验公开工作台安装包')
    with urlopen(DOWNLOAD,timeout=40) as response:
        check(response.geturl()==DOWNLOAD, '公开安装包下载地址不匹配。')
        data = response.read(16_000_001)
    check(len(data)<=16_000_000, '公开安装包超过限额。')
    cached = home/PUBLIC
    cached.write_bytes(data)
    return accept(cached)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--profile')
    parser.add_argument('--source',type=Path)
    parser.add_argument('--output',type=Path)
    parser.add_argument('--create-private',action='store_true')
    args = parser.parse_args()
    for tool in ['lark-cli','git','node','npm']:
        check(shutil.which(tool), '本机缺少 ' + tool + '，请检查安装和 PATH。')
    service = Installer(args.profile)
    if not args.create_private:
        note('已核对 Lark CLI 本人身份和 apps 权限，尚未创建或修改应用。')
        return
    # Use a per-account advisory lock. A killed process releases it automatically.
    with (service.home/'setup.lock').open('a+b') as lock:
        try:
            if os.name=='nt':
                import msvcrt
                lock.seek(0)
                msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            else:
                import fcntl
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except OSError as exc:
            raise Stop('同一账号的建档任务仍在运行，请等待完成。') from exc
        from personalize import personalize
        original = locate_source(args.source,service.home)
        target = args.output or (Path.cwd()/'跨境电商运营工作台-我的飞书-3.6.0.zip')
        if target.exists() and not service.state.get('release'):
            raise Stop('已有其他工作台文件，请使用空的输出目录。')
        if service.prepare():
            address = service.online()
        else:
            address = service.deploy()
        service.pin()
        service.private()
        # Regenerate privately, then compare instead of overwriting an earlier file.
        tmp = service.home / ('personal-'+uuid.uuid4().hex+'.zip')
        try:
            personalize(original,address,tmp)
            target.parent.mkdir(parents=True,exist_ok=True)
            if target.exists():
                check(not target.is_symlink() and target.stat().st_size==tmp.stat().st_size
                      and target.read_bytes()==tmp.read_bytes(), '目标文件已存在且内容不同，未覆盖。')
            else:
                fd = os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
                with os.fdopen(fd,'wb') as dest:
                    dest.write(tmp.read_bytes())
        finally:
            if tmp.exists():
                tmp.unlink()
        note('个人应用已发布，已核对本人访问范围。请在豆包工作导入个人包并授权同一飞书账号。')
        note('个人包路径 ' + str(target.resolve()))


if __name__ == '__main__':
    try:
        main()
    except Stop as error:
        sys.exit('未完成建档。' + str(error))
    except (OSError,ValueError,KeyError,IndexError,TypeError,AttributeError):
        sys.exit('无法确认文件、网络或飞书回复。请检查原始安装包和登录状态，再继续建档。')
