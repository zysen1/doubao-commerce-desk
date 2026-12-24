"""从 3.6.0 飞书原包生成只连接本企业妙搭应用的工作台。全程离线，不解压到磁盘。"""
import hashlib
import io
import json
import os
import re
import stat
import zlib
from pathlib import Path
from zipfile import BadZipFile, ZipFile, ZipInfo, ZIP_DEFLATED, ZIP_STORED


WORKBENCH = 'com.doubao/workbench/'
MANIFEST = WORKBENCH + 'manifest.json'
WEB = WORKBENCH + 'web/'
ICON = 'com.doubao/assets/icon.png'
SETUP = 'merchant-private-setup'
BUSINESS = {'merchant-' + item for item in (
    'growth-plan', 'sales-copy', 'product-studio', 'trend-watch',
    'shot-lab', 'account-review', 'store-launch', 'acquisition',
)}
ORIGINAL = '请使用未经修改的跨境电商运营工作台 3.6.0 飞书原版安装包。'
CLOUD = b'<meta name="project-service" content="cloud">'


def _check(ok, message=ORIGINAL):
    if not ok:
        raise ValueError(message)


def _unique(pairs):
    obj = dict(pairs)
    _check(len(obj) == len(pairs))
    return obj


def _json(obj):
    return (json.dumps(obj, ensure_ascii=False, indent=2) + '\n').encode('utf-8')


def _limits(sizes):
    _check(len(sizes) <= 1024 and sum(sizes.values()) <= 16_000_000
           and all(size <= 2_000_000 for size in sizes.values()),
           'ZIP 条目或解压后文件大小超过工作台限制。')
    _check(sum(n for path, n in sizes.items() if path.startswith(WORKBENCH)) <= 5 * 1024 * 1024,
           '工作台首页和清单超过 5 MiB。')


def _load(source):
    _check(source.is_file() and source.stat().st_size <= 16_000_000)
    with ZipFile(source) as archive:
        entries = archive.infolist()
        _check(len({e.filename.casefold() for e in entries}) == len(entries))
        _limits({e.filename: e.file_size for e in entries})
        for e in entries:
            path = e.filename
            parts = path.split('/')
            _check(e.orig_filename == path and not e.flag_bits & 1
                   and e.compress_type in (ZIP_STORED, ZIP_DEFLATED)
                   and stat.S_IFMT(e.external_attr >> 16) in (0, stat.S_IFREG)
                   and all(p and not p.startswith('.') and not p.endswith(('.', ' '))
                           and not re.search(r'[\\%:?#\x00-\x1f\x7f]', p) for p in parts))
            _check(path in {'plugin.json', 'mcp.json', ICON, MANIFEST} or path.startswith(WEB)
                   or (len(parts) >= 3 and parts[0] == 'skills' and parts[1] in BUSINESS | {SETUP}))
        # Reading every member checks its CRC before retaining any product assets.
        return {e.filename: archive.read(e) for e in entries}


def _customize(files, endpoint):
    def read(name):
        return json.loads(files[name].decode('utf-8'), object_pairs_hook=_unique)

    plugin = read('plugin.json')
    ext = plugin['extensions']['com.doubao']
    mcp = read('mcp.json')
    server = mcp['mcpServers']['deskcloud360']
    _check(plugin['version'] == '3.6.0' and plugin['name'] == 'merchant-cloud-v360'
           and 'id' not in plugin and 'publicationType' not in plugin
           and ext['icon'] == './' + ICON and files[ICON].startswith(b'\x89PNG\r\n\x1a\n')
           and set(ext['mcpServers']) == set(mcp['mcpServers']) == {'deskcloud360'}
           and set(mcp) == {'mcpServers'} and server['type'] == 'streamable-http'
           and set(server) <= {'type', 'url', 'headers'}
           and server.get('headers', {}) in ({}, {
               'X-Lark-MCP-Allowed-Tools': 'get-user,search-doc,create-doc,fetch-doc,update-doc',
           })
           and server['url'] == 'https://mcp.feishu.cn/mcp')

    manifest = read(MANIFEST)
    config = manifest['reconfig']
    _check(manifest['schemaVersion'] == '1.0'
           and config['home']['entrypoint']['target']['html']['path'] == 'web/index.html')
    items = config['recommendations']['persistent']
    names = []
    for item in items:
        action = item['action']
        target = action['target']
        _check(action['type'] == 'select-resource' and target['type'] == 'skill')
        names.append(target['name'])
    _check(len(names) == 9 and set(names) == BUSINESS | {SETUP}
           and f'skills/{SETUP}/scripts/personalize.py' in files
           and names[-1] == SETUP and items[-1]['id'] == 'private-setup')
    for name in names:
        text = files[f'skills/{name}/SKILL.md'].decode('utf-8')
        _check(f'\nname: {name}\n' in text.split('---', 2)[1])
    items.pop()
    files[MANIFEST] = _json(manifest)
    for name in list(files):
        if name.startswith(f'skills/{SETUP}/'):
            del files[name]

    html = files[WEB + 'index.html']
    app = files[WEB + 'app.js']
    _check(html.count(b'<head>') == 1 and html.count(b'project-service') == html.count(CLOUD) == 1
           and b'project-connector' not in html and b'initial-project' not in html
           and all(token in app for token in (b'project-connector', b'private360', b'project_read', b'project_save')))
    for path in re.findall(rb'(?:src|href)="\./([^"]+)"', html):
        _check(WEB + path.decode('utf-8') in files)

    suffix = hashlib.sha256(endpoint.encode('ascii')).hexdigest()[:12]
    key = 'deskprivate' + suffix
    meta = ('<meta name="project-service" content="private360">'
            f'<meta name="project-connector" content="{key}">').encode('ascii')
    files[WEB + 'index.html'] = html.replace(CLOUD, meta)
    plugin['name'] = 'merchant-private-' + suffix
    ext['displayName'] = {'zh': '跨境电商运营工作台 · 我的飞书', 'en': 'Global Commerce Desk · My Feishu'}
    detail = '授权后自动保存商品、客户、报价和草稿到你自己的飞书妙搭应用。'
    ext['displayDescription']['zh'] = '工厂找客户、做报价，网店做内容、跟订单。' + detail
    ext['mcpServers'] = {key: {
        'displayName': {'zh': '我的飞书 · ' + suffix},
        'displayDescription': {'zh': detail},
    }}
    files['plugin.json'] = _json(plugin)
    files['mcp.json'] = _json({'mcpServers': {key: {'type': 'streamable-http', 'url': endpoint}}})


def _pack(files):
    _limits({path: len(blob) for path, blob in files.items()})
    buf = io.BytesIO()
    with ZipFile(buf, 'w') as archive:
        for path, blob in sorted(files.items()):
            member = ZipInfo(path, (2026, 1, 1, 0, 0, 0))
            member.external_attr = 0o100644 << 16
            archive.writestr(member, blob, compress_type=ZIP_DEFLATED, compresslevel=9)
    _check(buf.tell() <= 16_000_000, '安装包超过 16 MB。')
    with ZipFile(buf) as archive:
        _check(set(archive.namelist()) == set(files) and archive.testzip() is None, '安装包校验失败。')
    return buf.getvalue()


def personalize(source: Path, endpoint: str, destination: Path) -> Path:
    """验证飞书地址及源包，生成专属 ZIP 并返回新文件的路径。已有目标不会覆盖。"""
    valid = isinstance(endpoint, str) and re.fullmatch(
        r'https://([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.feishuapp\.com/mcp/app_[A-Za-z0-9]{4,64}',
        endpoint)
    _check(valid and valid.group(1) not in {'preview', 'sandbox', 'debug', 'dev', 'test', 'staging'},
           '请使用飞书妙搭正式发布的 MCP 地址，不要包含端口、凭据或附加参数。')
    _check(destination.suffix.lower() == '.zip', '请选用新的 ZIP 文件名。')
    if destination.exists() or destination.is_symlink():
        raise FileExistsError('目标已存在，请改用新文件名。')
    try:
        files = _load(source)
        _customize(files, endpoint)
        result = _pack(files)
    except (BadZipFile, KeyError, IndexError, TypeError, AttributeError, UnicodeError,
            json.JSONDecodeError, RecursionError, EOFError, zlib.error) as exc:
        raise ValueError(ORIGINAL) from exc
    destination.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'wb') as out:
            out.write(result)
    except BaseException:
        destination.unlink(missing_ok=True)
        raise
    return destination
