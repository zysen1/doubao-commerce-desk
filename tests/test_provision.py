"""Exercise setup.py in an isolated home with a simulated CLI and no network."""
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
from subprocess import CompletedProcess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch


SCRIPTS = Path(__file__).resolve().parents[1] / 'doubao/merchant-workbench/skills/merchant-private-setup/scripts'
spec = spec_from_file_location('merchant_private_setup', SCRIPTS / 'setup.py')
setup = module_from_spec(spec)
spec.loader.exec_module(setup)

APP = 'app_Personal123'
OWNER = '9007199254740993'
PROFILE = 'fixture-profile'


def account(open_id='ou_alice'):
    return {
        'verified': True, 'brand': 'feishu', 'appId': 'cli_test',
        'identities': {'user': {
            'openId': open_id, 'status': 'ready', 'scope': 'spark:app:read spark:app:write',
        }},
    }


def owned(**changes):
    return dict({
        'owner_id': OWNER, 'creator_id': OWNER, 'admin_ids': [OWNER], 'developer_ids': [OWNER],
        'app_id': APP, 'name': setup.TITLE, 'description': setup.DESCRIPTION,
        'app_type': 'full_stack', 'is_published': True,
    }, **changes)


class ProvisionTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.status = account()
        self.rows = []
        self.visible = {'scope': 'Range', 'require_login': True}
        self.db = False
        self.fail_once = None
        self.ops = []
        self.writes = []
        self.keys = []
        self.pages = []
        self.identity = 'user'
        for mock in [
            patch.object(Path, 'home', return_value=self.home),
            patch.object(setup, 'note'),
            patch.object(setup, 'urlopen', side_effect=AssertionError('unexpected network access')),
            patch.object(setup.subprocess, 'run', side_effect=self.command),
        ]:
            mock.start()
            self.addCleanup(mock.stop)

    def command(self, args, **options):
        """No process is launched, including for auth, git or unrecognised commands."""
        self.assertEqual(args[0], 'lark-cli')
        self.assertEqual(args[args.index('--profile') + 1], PROFILE)
        self.assertFalse(options.get('shell'))
        if args[1:3] == ['auth', 'status']:
            self.assertIn('--verify', args)
            self.assertIn('--json', args)
            return CompletedProcess(args, 0, json.dumps(self.status), '')
        self.assertEqual(args[1], 'apps')
        self.assertEqual(args[args.index('--as') + 1], 'user')
        op = args[2]
        self.ops.append(op)
        if op not in ('+list', '+create'):
            self.assertEqual(args[args.index('--app-id') + 1], APP)
        if op not in ('+list', '+features', '+access-scope-get'):
            self.writes.append(op)
        if op == '+list':
            self.assertEqual(args[args.index('--ownership') + 1], 'mine')
            data = self.pages.pop(0) if self.pages else {'items': self.rows, 'has_more': False}
        elif op == '+access-scope-get':
            self.assertTrue(self.rows[0]['is_published'], 'access scope is unavailable before first publish')
            data = self.visible
        elif op == '+create':
            self.assertEqual(self.rows, [], 'unexpected second creation')
            self.assertEqual(args[args.index('--name') + 1], setup.TITLE)
            self.rows = [owned(is_published=False)]
            data = {'app': self.rows[0]}
        elif op == '+features':
            data = {'features': [{'name': 'database', 'enabled': self.db}]}
        elif op == '+feature-enable':
            self.keys.append(args[args.index('--idempotent-key') + 1])
            self.db = self.fail_once != op
            data = {}
        elif op == '+init':
            repo = Path(options['cwd']) / 'app'
            self.assertIn(self.home, repo.parents)
            (repo / '.git').mkdir(parents=True)
            data = {}
        else:
            self.fail('unexpected CLI action: ' + op)
        if self.fail_once == op:
            self.fail_once = None
            return CompletedProcess(args, 1, '', '{"error":{"message":"sensitive-output","code":503}}')
        return CompletedProcess(args, 0, json.dumps({'identity': self.identity, 'ok': True, 'data': data}), '')

    def test_identity_rejects_revoked_login_missing_permissions_and_bot_response(self):
        for field, value in [('status', 'expired'), ('scope', 'spark:app:read'), ('openId', 'not-an-open-id')]:
            self.status = account()
            self.status['identities']['user'][field] = value
            with self.subTest(field=field), self.assertRaises(setup.Stop):
                setup.Installer(PROFILE)
        self.status = dict(account(), verified=False)
        with self.assertRaises(setup.Stop):
            setup.Installer(PROFILE)
        self.assertFalse(list(self.home.iterdir()))
        self.status = account()
        self.identity = 'bot'
        with self.assertRaises(setup.Stop):
            setup.Installer(PROFILE).prepare()
        self.assertEqual(self.writes, [])

    def test_switch_or_revocation_prevents_even_bound_mutations(self):
        installer = setup.Installer(PROFILE)
        self.status = account('ou_bob')
        with self.assertRaises(setup.Stop):
            installer.prepare()
        self.assertFalse(installer.file.exists())
        self.assertNotEqual(setup.Installer(PROFILE).home, installer.home)
        installer.mark(app=APP)
        for status in [account('ou_bob'), dict(account(), verified=False), dict(account(), appId='cli_other')]:
            self.status = status
            for op in ['+create', '+init', '+feature-enable', '+db-execute', '+release-create']:
                with self.subTest(op=op), self.assertRaises(setup.Stop):
                    installer.cli(op)
        self.assertEqual(self.ops, ['+list'])
        self.assertEqual(self.writes, [])

    def test_published_app_must_be_private_without_changing_any_permissions(self):
        self.rows = [owned()]
        for state in [
            {}, {'scope': 'All', 'require_login': True}, {'scope': 'Range', 'require_login': False},
            *[dict({'scope': 'Range', 'require_login': True}, **{k: ['other']})
              for k in ['users', 'departments', 'chats', 'targets']],
        ]:
            self.visible = state
            with self.subTest(scope=state), self.assertRaises(setup.Stop):
                setup.Installer(PROFILE).prepare()
        self.visible = {'scope': 'Range', 'require_login': True}
        self.assertTrue(setup.Installer(PROFILE).prepare())
        self.assertEqual(self.writes, [])

    def test_reject_ambiguous_name_foreign_admin_and_unpublished_untracked_app(self):
        for row in [
            owned(description='different purpose'), owned(creator_id='other'), owned(app_type='other'),
            owned(admin_ids=['other']), owned(developer_ids=['other']), owned(is_published=False),
        ]:
            self.rows = [row]
            with self.subTest(row=row), self.assertRaises(setup.Stop):
                setup.Installer(PROFILE).prepare()
        self.pages = [{'items': [owned()], 'has_more': True, 'page_token': 'next'},
                      {'items': [owned(app_id='app_NewId')], 'has_more': False}]
        with self.assertRaises(setup.Stop):
            setup.Installer(PROFILE).prepare()
        self.pages = [{'items': [], 'has_more': True}]
        with self.assertRaises(setup.Stop):
            setup.Installer(PROFILE).prepare()
        self.assertEqual(self.writes, [])

    def test_replacement_transfer_or_disappearance_never_overwrites_bound_app(self):
        self.rows = [owned()]
        installer = setup.Installer(PROFILE)
        self.assertTrue(installer.prepare())
        original = installer.file.read_bytes()
        transferred = owned(owner_id='other', creator_id='other', admin_ids=['other'], developer_ids=['other'])
        for rows in [[], [owned(app_id='app_Another123')], [transferred]]:
            self.rows = rows
            with self.subTest(rows=rows), self.assertRaises(setup.Stop):
                setup.Installer(PROFILE).prepare()
            self.assertEqual(installer.file.read_bytes(), original)
        self.assertEqual(self.writes, [])

    def test_create_receipt_lost_retry_waits_for_same_app_and_never_duplicates(self):
        self.fail_once = '+create'
        installer = setup.Installer(PROFILE)
        with self.assertRaises(setup.Stop) as error:
            installer.prepare()
        self.assertNotIn('sensitive-output', str(error.exception))
        self.assertTrue(json.loads(installer.file.read_text())['pending'])
        self.rows = []
        with self.assertRaises(setup.Stop):
            setup.Installer(PROFILE).prepare()
        self.assertEqual(self.writes, ['+create'])
        self.rows = [owned(is_published=False)]
        self.assertFalse(setup.Installer(PROFILE).prepare())
        self.assertFalse(setup.Installer(PROFILE).prepare())
        self.assertEqual(self.writes, ['+create', '+feature-enable', '+init'])
        self.rows = [owned()]
        self.assertTrue(setup.Installer(PROFILE).prepare())
        self.assertEqual(self.ops[-1], '+access-scope-get')
        self.assertEqual(self.writes, ['+create', '+feature-enable', '+init'])

    def test_retry_after_feature_failure_reuses_the_saved_idempotency_key(self):
        self.fail_once = '+feature-enable'
        with self.assertRaises(setup.Stop):
            setup.Installer(PROFILE).prepare()
        self.assertFalse(setup.Installer(PROFILE).prepare())
        self.assertEqual(self.writes, ['+create', '+feature-enable', '+feature-enable', '+init'])
        self.assertEqual(len(self.keys), 2)
        self.assertTrue(self.keys[0])
        self.assertEqual(self.keys[0], self.keys[1])

    def test_only_own_exact_production_app_can_become_the_mcp_endpoint(self):
        url = 'https://team-a.feishuapp.com/app/' + APP
        for source in (url, url + '/'):
            self.assertEqual(setup.endpoint(source, APP), 'https://team-a.feishuapp.com/mcp/' + APP)
        for bad in [url + '?extra=1', url.replace('https://', 'http://'), url + '#section',
                    url.replace(APP, 'app_NewId'), url.replace('team-a', 'x@team-a'),
                    url.replace('.com/', '.com.invalid/'), url.replace('.com/', '.com:8443/')]:
            with self.subTest(url=bad), self.assertRaises(setup.Stop):
                setup.endpoint(bad, APP)


if __name__ == '__main__':
    unittest.main()
