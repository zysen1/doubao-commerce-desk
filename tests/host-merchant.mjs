// Run with --source, the 3.5.1 ZIP by default, or --zip <private 3.6.0 ZIP>.
// Every opening uses a new opaque iframe, host and browser profile. All server
// calls end in this process, including when the ZIP names a production service.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { chromium, expect as baseExpect } from '@playwright/test'
import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sourceMode = process.argv.includes('--source')
const zipArg = process.argv.indexOf('--zip')
const zipPath =
  zipArg < 0 ? join(root, 'dist/doubao-commerce-desk-3.5.1.zip') : resolve(process.argv[zipArg + 1])
const host = 'https://host.test'
const app = 'https://merchant.test'
const limit = 90000
let service = 'merchant'
let server = 'deskteam351'
const expect = baseExpect.configure({ timeout: limit })
const buildOptions = {
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  format: 'iife',
  logLevel: 'silent',
}

async function files() {
  if (sourceMode) {
    const result = await build({
      ...buildOptions,
      entryPoints: [join(root, 'src/main.jsx')],
      outfile: join(root, 'app.js'),
      resolveExtensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
      define: { 'process.env.NODE_ENV': '"production"' },
    })
    const map = new Map([
      [
        '/index.html',
        Buffer.from(
          '<!doctype html><head><meta charset="utf-8"><meta name="project-service" content="merchant"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body>',
        ),
      ],
    ])
    for (const file of result.outputFiles)
      map.set(extname(file.path) === '.js' ? '/app.js' : '/style.css', Buffer.from(file.contents))
    return map
  }
  // Extract only the published web assets, in memory. Never execute an install script.
  const read = `
from base64 import b64encode
import io, json, re, runpy, sys, zipfile
path = sys.argv[1]
with zipfile.ZipFile(path) as z:
    if 'deskcloud351' in json.loads(z.read('mcp.json'))['mcpServers']:
        package = runpy.run_path(sys.argv[2])['package']
        path = io.BytesIO(package(path, 'https://merchant.testdomain.org/mcp/app', 'merchant.testdomain.org', variant='merchant'))
with zipfile.ZipFile(path) as z:
    prefix = 'com.doubao/workbench/web/'
    plugin = json.loads(z.read('plugin.json'))
    assert plugin['version'] in ('3.5.1', '3.6.0')
    service, server = 'merchant', 'deskteam351'
    if plugin['version'] == '3.6.0':
        # Read private packages as shipped, without rebuilding or injecting an endpoint.
        service = 'private360'
        html = z.read(prefix + 'index.html').decode()
        server, = re.findall(r'<meta name="project-connector" content="([^"]+)">', html)
        assert re.fullmatch('deskprivate[0-9a-f]{12}', server)
    assert set(plugin['extensions']['com.doubao']['mcpServers']) == {server}
    assert set(json.loads(z.read('mcp.json'))['mcpServers']) == {server}
    assert sum(i.file_size for i in z.infolist() if i.filename.startswith(prefix)) <= 5242880
    files = {'/' + n[len(prefix):]: b64encode(z.read(n)).decode() for n in z.namelist() if n.startswith(prefix)}
    print(json.dumps(dict(service=service, server=server, files=files)))
`
  const data = execFileSync(
    'python3',
    ['-B', '-c', read, zipPath, join(root, 'scripts/archive-package.py')],
    { maxBuffer: 12 * 1024 * 1024 },
  )
  const bundle = JSON.parse(data)
  service = bundle.service
  server = bundle.server
  return new Map(Object.entries(bundle.files).map(([k, v]) => [k, Buffer.from(v, 'base64')]))
}
const assets = await files()
const hostSource = `
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge'
const frame = document.querySelector('iframe')
const bridge = new AppBridge(null, {name:'Mock-Doubao', version:'1.0.0'}, {
  message: {text:{}}, downloadFile: {}, openLinks: {},
  experimental: { 'doubao/workbench': {serverRouting:true}, 'doubao/pageVisibility': {version:1} }
}, {hostContext:{theme:'light', platform:'desktop', displayMode:'fullscreen'}})
bridge.fallbackRequestHandler = ({method,params}) => window.mockCall(method,params)
bridge.onmessage = () => window.mockCall('ui/message', {})
bridge.ondownloadfile = () => window.mockCall('ui/download-file', {})
bridge.onopenlink = () => window.mockCall('ui/open-link', {})
bridge.oninitialized = () => { window.ready = true }
bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow))
  .then(() => { frame.src = '${app}/index.html' })
`
const bridgeJS = (await build({ ...buildOptions, stdin: { contents: hostSource, resolveDir: root } }))
  .outputFiles[0].contents
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
}
const header = {
  'Access-Control-Allow-Origin': '*',
  'Content-Security-Policy':
    "default-src 'none'; connect-src 'none'; form-action 'none'; script-src " +
    app +
    "; style-src 'unsafe-inline' " +
    app +
    '; img-src data: blob: ' +
    app +
    '; media-src data: blob: ' +
    app,
}
function intercept(route) {
  const url = new URL(route.request().url())
  if (url.origin === host && url.pathname === '/bridge.js')
    return route.fulfill({ contentType: types['.js'], body: Buffer.from(bridgeJS) })
  if (url.origin === host && url.pathname === '/')
    return route.fulfill({
      contentType: types['.html'],
      body: '<!doctype html><style>body{margin:0}iframe{border:0;width:100%;height:100vh}</style><iframe sandbox="allow-scripts allow-forms"></iframe><script src="/bridge.js"></script>',
    })
  const asset = url.origin === app && assets.get(decodeURIComponent(url.pathname))
  if (!asset) return route.abort('blockedbyclient')
  return route.fulfill({
    contentType: types[extname(url.pathname)] || 'application/octet-stream',
    body: asset,
    headers: header,
  })
}

const first = { scope: 'a'.repeat(32), product: '测试折叠盒', buyer: 'Fixture Alpha' }
const second = { scope: 'b'.repeat(32), product: '测试收纳袋', buyer: 'Fixture Beta' }
const store = new Map()
const errors = []
const reply = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] })
function unpack(payload) {
  assert.ok(typeof payload === 'string' && /^[a-zA-Z0-9_-]+$/.test(payload))
  return JSON.parse(gunzipSync(Buffer.from(payload, 'base64url'), { maxOutputLength: 22 * 1024 * 1024 }))
}
function call(session, method, params) {
  if (method === 'doubao/setPageVisibilitySubscription') return { version: 1, events: params.events }
  assert.equal(method, 'doubao/callServerTool')
  assert.equal(params.server, server)
  const { name, arguments: args } = params
  const scope = session.account.scope
  const record = store.get(scope) || { rev: 0, scope }
  session.events.push(name)
  if (session.offline) return { isError: true, content: [{ type: 'text', text: 'network offline' }] }
  if (name === 'project_read') {
    assert.deepEqual(args, {})
    return reply(record)
  }
  assert.equal(name, 'project_save')
  assert.deepEqual(Object.keys(args).sort(), ['expectedRev', 'payload', 'scope'])
  // Look up the authenticated account before checking an untrusted client scope.
  if (scope !== args.scope) {
    session.denied = 'IDENTITY'
    return reply({ error: 'IDENTITY' })
  }
  if (record.rev !== args.expectedRev) {
    session.denied = 'CONFLICT'
    return reply({ error: 'CONFLICT' })
  }
  const { project, view } = unpack(args.payload)
  assert.ok(project && view)
  const other = session.account === first ? second : first
  assert.ok(
    !JSON.stringify(project).includes(other.buyer) && !JSON.stringify(project).includes(other.product),
  )
  const metadata = { rev: record.rev + 1, at: Date.now(), scope }
  store.set(scope, { ...metadata, payload: args.payload })
  return reply(metadata)
}

const executablePath =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  headless: true,
  ...(existsSync(executablePath) ? { executablePath } : {}),
})
const button = (f, name) => f.getByRole('button', { name, exact: typeof name === 'string' }).first()
const state = (f) => f.locator('button[aria-label^="存档状态"]')
const field = (f, name) =>
  f
    .locator('label.ld-field')
    .filter({ has: f.getByText(name, { exact: true }) })
    .locator('input,textarea,select')
const saved = (f) => expect(state(f)).toHaveAccessibleName(/^存档状态，已自动保存/)
const intact = (before) => {
  for (const account of [first, second])
    assert.ok(store.get(account.scope) === before.get(account.scope), 'An existing snapshot was replaced')
}

async function open(account) {
  const context = await browser.newContext({
    viewport: { width: 1120, height: 840 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const session = { account, events: [], close: () => context.close() }
  page.setDefaultTimeout(limit)
  page.on('pageerror', (e) => errors.push(e.message))
  await context.route('**/*', intercept)
  await page.exposeFunction('mockCall', (method, params) => {
    try {
      return call(session, method, params)
    } catch (error) {
      errors.push(error.message)
      throw error
    }
  })
  await page.goto(host)
  await page.waitForFunction(() => window.ready)
  const frame = page.frames().find((f) => f.url().startsWith(app))
  assert.ok(frame)
  assert.equal(await frame.evaluate(() => self.origin), 'null')
  await expect(frame.locator('meta[name="project-service"]')).toHaveAttribute('content', service)
  if (service === 'private360')
    await expect(frame.locator('meta[name="project-connector"]')).toHaveAttribute('content', server)
  return { session, frame }
}

async function onboard(account) {
  const { session, frame: f } = await open(account)
  await expect(state(f)).toHaveAccessibleName(/^存档状态，自动保存/)
  assert.deepEqual(session.events, ['project_read'])
  assert.equal(store.has(account.scope), false, 'An empty first visit must not save the example product')
  await f.getByLabel('产品名或商品链接', { exact: true }).fill(account.product)
  await button(f, '制定计划').click()
  await button(f, '返回首页').click()
  await button(f, /找海外客户/).click()
  await f.getByText('导入客户名单', { exact: true }).click()
  await f
    .locator('.ld-root textarea')
    .first()
    .fill('公司\t来源\n' + account.buyer + '\t展会')
  await button(f, '预览并检查重复').click()
  await button(f, '确认导入 1 家').click()
  await f.locator('.ld-customer').filter({ hasText: account.buyer }).click()
  await field(f, '下一步').fill('核对规格 ' + account.buyer)
  await saved(f)
  const { project, view } = unpack(store.get(account.scope).payload)
  assert.equal(project.products.find((row) => row.id === project.active)?.name, account.product)
  const leads = project.data['leads-' + project.active + '-' + project.market]
  assert.equal(leads.items.length, 1)
  assert.equal(leads.items[0].company, account.buyer)
  assert.equal(view.page, 'leads')
  assert.equal(view.entry, 'item:' + leads.items[0].id)
  assert.equal(leads.buffers[view.entry].todo, '核对规格 ' + account.buyer)
  assert.ok(session.events.lastIndexOf('project_save') > 0)
  assert.equal(session.events.at(-1), 'project_read', 'Writes need read-back verification')
  await session.close()
  assert.ok(f.page().isClosed())
}
async function reopen(account) {
  const { session, frame: f } = await open(account)
  await saved(f)
  await expect(field(f, '公司名或询盘编号')).toHaveValue(account.buyer)
  await expect(field(f, '下一步')).toHaveValue('核对规格 ' + account.buyer)
  await expect(f.locator('.subhead')).toContainText(account.product)
  assert.deepEqual(session.events, ['project_read'])
  return { session, frame: f }
}
async function failedWrite({ session, frame: f }) {
  await field(f, '下一步').fill('此编辑不可覆盖已确认存档')
  await expect(state(f)).toHaveAccessibleName(/^存档状态，未自动保存/)
  await state(f).click()
  await expect(f.getByText('未能自动保存', { exact: true })).toBeVisible()
  await expect(button(f, '重新连接')).toBeVisible()
  if (session.denied === 'IDENTITY') {
    // A retry in the old window must not adopt the new account's snapshot.
    const reads = () => session.events.filter((name) => name === 'project_read').length
    const previous = reads()
    await button(f, '重新连接').click()
    await expect.poll(reads).toBeGreaterThan(previous)
    await expect(state(f)).toHaveAccessibleName(/^存档状态，未自动保存/)
    await expect(f.locator('.od-device')).toContainText('账号已切换')
    await expect(button(f, '恢复上次项目')).toHaveCount(0)
  }
  await session.close()
}

try {
  await onboard(first)
  await onboard(second)
  assert.equal(store.size, 2)
  const before = new Map(store)

  const switched = await reopen(first)
  switched.session.account = second
  await failedWrite(switched)
  assert.equal(switched.session.denied, 'IDENTITY')
  intact(before)

  const disconnected = await reopen(second)
  disconnected.session.offline = true
  await failedWrite(disconnected)
  assert.ok(disconnected.session.events.includes('project_save'))
  intact(before)

  const restored = await reopen(second)
  await restored.session.close()
  const recent = await reopen(first)
  const stale = await reopen(first)
  intact(before)
  await field(recent.frame, '下一步').fill('另一窗口的独立更新')
  await saved(recent.frame)
  await recent.session.close()
  assert.equal(store.get(first.scope).rev, before.get(first.scope).rev + 1)
  const current = new Map(store)
  await failedWrite(stale)
  assert.equal(stale.session.denied, 'CONFLICT')
  intact(current)
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    sourceMode ? 'source' : service + ' package',
    '/ merchant account separation / automatic save / cold resume / switched identity / offline / stale window',
  )
} finally {
  await browser.close()
}
