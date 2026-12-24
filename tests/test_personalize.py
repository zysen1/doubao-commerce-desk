"""Run with python3 -B tests/test_personalize.py. No service or credentials required."""
import hashlib
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED


ROOT = Path(__file__).resolve().parents[1]
SETUP = 'merchant-private-setup'
SKILLS = ['merchant-' + name for name in (
    'growth-plan', 'sales-copy', 'product-studio', 'trend-watch',
    'shot-lab', 'account-review', 'store-launch', 'acquisition',
)]
MANIFEST = 'com.doubao/workbench/manifest.json'
WEB = 'com.doubao/workbench/web/'
ENDPOINT = 'https://test-company7.feishuapp.com/mcp/app_Cy7g5v7wQ9WA'
SCRIPT = ROOT / 'doubao/merchant-workbench/skills' / SETUP / 'scripts/personalize.py'
personalize = runpy.run_path(str(SCRIPT))['personalize']


def encoded(value):
    return json.dumps(value).encode()


def fixture():
    icon = 'com.doubao/assets/icon.png'
    ext = {'displayDescription': {'zh': 'test'}, 'icon': './' + icon, 'mcpServers': {'deskcloud360': {}}}
    server = {'type': 'streamable-http', 'url': 'https://mcp.feishu.cn/mcp',
              'headers': {'X-Lark-MCP-Allowed-Tools': 'get-user,search-doc,create-doc,fetch-doc,update-doc'}}
    items = [{'id': name[9:], 'action': {'type': 'select-resource', 'target': {'type': 'skill', 'name': name}}}
             for name in SKILLS + [SETUP]]
    config = {'home': {'entrypoint': {'target': {'html': {'path': 'web/index.html'}}}},
              'recommendations': {'persistent': items}}
    files = {
        'plugin.json': encoded({'name': 'merchant-cloud-v360', 'version': '3.6.0',
                                'extensions': {'com.doubao': ext}}),
        'mcp.json': encoded({'mcpServers': {'deskcloud360': server}}),
        icon: b'\x89PNG\r\n\x1a\n',
        MANIFEST: encoded({'schemaVersion': '1.0', 'reconfig': config}),
        WEB + 'index.html': (b'<head><meta name="project-service" content="cloud"></head>'
                             b'<script defer src="./app.js"></script>'),
        WEB + 'app.js': b'// project-connector private360 project_read project_save',
        f'skills/{SETUP}/scripts/personalize.py': SCRIPT.read_bytes(),
        f'skills/{SETUP}/references/schema.sql': b'-- setup only',
    }
    for name in SKILLS + [SETUP]:
        files[f'skills/{name}/SKILL.md'] = f'---\nname: {name}\n---\n'.encode()
    return files


class PersonalizeTest(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.source = Path(workspace.name) / 'source.zip'
        self.dest = self.source.parent / 'output' / 'private.zip'
        self.files = fixture()

    def pack(self):
        with ZipFile(self.source, 'w', compression=ZIP_DEFLATED) as archive:
            for name, blob in self.files.items():
                archive.writestr(name, blob)

    def check_result(self, path, endpoint):
        suffix = hashlib.sha256(endpoint.encode()).hexdigest()[:12]
        key = 'deskprivate' + suffix
        with ZipFile(path) as archive:
            self.assertIsNone(archive.testzip())
            self.assertFalse(any(SETUP in n for n in archive.namelist()))
            plugin = json.loads(archive.read('plugin.json'))
            self.assertEqual(plugin['name'], 'merchant-private-' + suffix)
            ext = plugin['extensions']['com.doubao']
            self.assertEqual(ext['displayName']['zh'], '跨境电商运营工作台 · 我的飞书')
            self.assertEqual(list(ext['mcpServers']), [key])
            self.assertIn(suffix, ext['mcpServers'][key]['displayName']['zh'])
            self.assertEqual(json.loads(archive.read('mcp.json')), {
                'mcpServers': {key: {'type': 'streamable-http', 'url': endpoint}},
            })
            html = archive.read(WEB + 'index.html').decode()
            self.assertEqual(html.count('<meta name="project-service" content="private360">'), 1)
            self.assertEqual(html.count(f'<meta name="project-connector" content="{key}">'), 1)
            items = json.loads(archive.read(MANIFEST))['reconfig']['recommendations']['persistent']
            self.assertCountEqual([x['action']['target']['name'] for x in items], SKILLS)
            self.assertCountEqual([p.split('/')[1] for p in archive.namelist() if p.endswith('/SKILL.md')], SKILLS)

    def test_personalize_keeps_business_files_and_binds_all_identifiers(self):
        self.pack()
        original = self.source.read_bytes()
        for i, endpoint in enumerate([ENDPOINT, ENDPOINT.replace('company7', 'company8'), ENDPOINT]):
            path = self.dest.with_name(f'private-{i}.zip')
            self.assertEqual(personalize(self.source, endpoint, path), path)
            self.check_result(path, endpoint)
            with ZipFile(path) as archive:
                for name, blob in self.files.items():
                    if SETUP not in name and name not in {'plugin.json', 'mcp.json', MANIFEST, WEB + 'index.html'}:
                        self.assertEqual(archive.read(name), blob)
        self.assertEqual(self.source.read_bytes(), original)
        self.assertEqual(path.read_bytes(), self.dest.with_name('private-0.zip').read_bytes())
        self.assertNotEqual(path.read_bytes(), self.dest.with_name('private-1.zip').read_bytes())
        with self.assertRaises(ValueError):
            personalize(path, ENDPOINT, self.dest)

    def test_reject_lookalike_hosts_credentials_and_nonproduction_routes(self):
        self.pack()
        for endpoint in [
            '', None, ' ' + ENDPOINT, ENDPOINT + '\n', ENDPOINT + '/', ENDPOINT + '?key=secret',
            ENDPOINT + '#section', ENDPOINT.replace('https:', 'http:'), ENDPOINT.replace('https://', 'https://a@'),
            ENDPOINT.replace('.com/', '.com:443/'), ENDPOINT.replace('.com/', '.com.example.org/'),
            ENDPOINT.replace('.com/', '.com%2F/'), ENDPOINT.replace('/mcp/', '/preview/mcp/'),
            ENDPOINT.replace('/mcp/', '/mcp/../'), ENDPOINT.replace('/mcp/', '/mcp//'),
            ENDPOINT.replace('test-company7', '-foo'), ENDPOINT.replace('test-company7', 'foo.tenant'),
            ENDPOINT.replace('test-company7', 'preview'),
            ENDPOINT.replace('test-company7', 'a' * 64), ENDPOINT.replace('app_', 'cli_'),
            'https://mcp.feishu.cn/mcp', 'https://localhost/mcp/app_1234',
        ]:
            with self.subTest(endpoint=endpoint):
                with self.assertRaises(ValueError) as error:
                    personalize(self.source, endpoint, self.dest)
                self.assertNotIn('secret', str(error.exception))
                self.assertFalse(self.dest.exists())

    def test_refuse_modified_identity_server_recommendations_and_missing_files(self):
        for path, old, new in [
            ('plugin.json', b'3.6.0', b'3.5.1'),
            ('plugin.json', b'merchant-cloud-v360', b'merchant-cloud-v351'),
            ('plugin.json', b'deskcloud360', b'other'),
            ('mcp.json', b'mcp.feishu.cn/mcp', b'mcp.invalid/mcp'),
            ('mcp.json', b'deskcloud360', b'other'),
            ('mcp.json', b'X-Lark-MCP-Allowed-Tools', b'Authorization'),
            ('mcp.json', b'"mcpServers":', b'"mcpServers":{},"mcpServers":'),
            (MANIFEST, b'merchant-private-setup', b'merchant-shot-lab'),
            (WEB + 'index.html', b'cloud', b'private360'),
            (WEB + 'index.html', b'./app.js', b'./missing.js'),
            (WEB + 'app.js', b'project-connector', b'other'),
            ('skills/merchant-shot-lab/SKILL.md', b'merchant-shot-lab', b'other'),
        ]:
            with self.subTest(path=path, token=old):
                self.files = fixture()
                self.files[path] = self.files[path].replace(old, new)
                self.pack()
                with self.assertRaises(ValueError):
                    personalize(self.source, ENDPOINT, self.dest)
                self.assertFalse(self.dest.exists())

    def test_reject_unsafe_paths_symlinks_limits_and_corrupt_zip(self):
        link = ZipInfo(WEB + 'alias')
        link.external_attr = 0o120777 << 16
        for additions in [
            {link: b'app.js'}, {'com.doubao/cli.json': b'{}'}, {WEB + '../other': b'x'},
            {WEB + 'APP.JS': b'x'}, {WEB + 'a\\b': b'x'}, {WEB + 'a.js': b'x' * 2_000_001},
            {WEB + str(i): b'x' * 1_800_000 for i in range(3)},
            {WEB + str(i): b'x' for i in range(1024)},
            {f'skills/{SETUP}/{i}': b'x' * 1_800_000 for i in range(9)},
        ]:
            self.files = {**fixture(), **additions}
            self.pack()
            with self.assertRaises(ValueError):
                personalize(self.source, ENDPOINT, self.dest)
            self.assertFalse(self.dest.exists())
        self.source.write_bytes(b'not a ZIP')
        with self.assertRaises(ValueError):
            personalize(self.source, ENDPOINT, self.dest)
        self.assertFalse(self.dest.exists())

    def test_never_overwrite(self):
        self.pack()
        self.dest.parent.mkdir()
        self.dest.write_bytes(b'keep')
        for destination in [self.dest, self.source]:
            with self.assertRaises(FileExistsError):
                personalize(self.source, ENDPOINT, destination)
        self.assertEqual(self.dest.read_bytes(), b'keep')
        with self.assertRaises(ValueError):
            personalize(self.source, ENDPOINT, self.dest.with_suffix('.txt'))


if __name__ == '__main__':
    unittest.main()
