// Offline integration test. Each cold start gets a new browser context, host, and
// opaque-origin iframe. Only the mock Feishu documents survive. No real credentials.
// Default: test the built plugin. --source builds in memory. --legacy uses the
// old no-meta, opt-in path. --zip PATH selects a different published package.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect as baseExpect } from '@playwright/test'
import { build } from 'esbuild'
import { decodeCloud } from '../src/cloud-codec.js'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sourceMode = process.argv.includes('--source')
const legacy = process.argv.includes('--legacy')
const zipArg = process.argv.indexOf('--zip')
const zipPath = zipArg < 0 ? join(root, 'doubao/merchant-workbench.zip') : resolve(process.argv[zipArg + 1])
const limit = 90000
let server = 'deskcloud360'
const expect = baseExpect.configure({ timeout: limit })
const app = 'https://workbench.test'
const host = 'https://host.test'
const hostSource = `
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge'
const frame = document.querySelector('iframe')
const bridge = new AppBridge(null, {name: 'Mock-Doubao', version: '1.0.0'}, {
  message: {text: {}}, downloadFile: {}, openLinks: {},
  experimental: {
    'doubao/workbench': {serverRouting: true},
    'doubao/pageVisibility': {version: 1}
  }
}, {hostContext: {theme: 'light', platform: 'desktop', displayMode: 'fullscreen'}})
bridge.fallbackRequestHandler = ({method, params}) => window.requestFromWorkbench(method, params)
bridge.oninitialized = () => { window.ready = true }
bridge.onmessage = () => window.requestFromWorkbench('ui/message', {})
bridge.ondownloadfile = () => window.requestFromWorkbench('ui/download-file', {})
bridge.onopenlink = () => window.requestFromWorkbench('ui/open-link', {})
bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow))
  .then(() => {frame.src = '${app}/index.html'})
`

const common = {
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  format: 'iife',
  logLevel: 'silent',
}
const hostCode = (await build({ ...common, stdin: { contents: hostSource, resolveDir: root } }))
  .outputFiles[0].contents
const files = new Map()
if (sourceMode) {
  // Quick feedback during development, with no side effects in the packaging directory.
  const compiled = await build({
    ...common,
    entryPoints: [join(root, 'src/main.jsx')],
    resolveExtensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    outfile: join(root, 'app.js'),
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  files.set(
    '/index.html',
    Buffer.from(
      '<!doctype html><head><meta charset="utf-8"><meta name="project-service" content="cloud"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body>',
    ),
  )
  for (const f of compiled.outputFiles)
    files.set(extname(f.path) === '.js' ? '/app.js' : '/style.css', Buffer.from(f.contents))
} else {
  const read = `
from base64 import b64encode
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    prefix = 'com.doubao/workbench/web/'
    plugin = json.loads(z.read('plugin.json'))
    server = {'3.5.1': 'deskcloud351', '3.6.0': 'deskcloud360'}[plugin['version']]
    assert set(plugin['extensions']['com.doubao']['mcpServers']) == {server}
    assert set(json.loads(z.read('mcp.json'))['mcpServers']) == {server}
    assert sum(i.file_size for i in z.infolist() if i.filename.startswith(prefix)) <= 5242880
    files = {'/' + n[len(prefix):]: b64encode(z.read(n)).decode() for n in z.namelist() if n.startswith(prefix)}
    print(json.dumps(dict(server=server, files=files)))
`
  const data = execFileSync('python3', ['-B', '-c', read, zipPath], { maxBuffer: 12 * 1024 * 1024 })
  const bundle = JSON.parse(data)
  server = bundle.server
  for (const [name, body] of Object.entries(bundle.files)) files.set(name, Buffer.from(body, 'base64'))
}
if (legacy)
  files.set(
    '/index.html',
    Buffer.from(
      files.get('/index.html').toString('utf8').replace('<meta name="project-service" content="cloud">', ''),
    ),
  )

const first = { user: 'ou_mock_doubao_a', product: '模拟商品折叠盒' }
const second = { user: 'ou_mock_doubao_b', product: '模拟商品收纳袋' }
const ownerHash = (user) => createHash('sha256').update(user).digest('hex').slice(0, 24)
const docs = new Map()
const errors = [],
  events = []
const reply = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v) }] })

function handle(session, method, params) {
  if (method === 'doubao/setPageVisibilitySubscription') return { version: 1, events: params.events }
  // Regular tools/call is deliberately unsupported. Exercise the real extension.
  assert.equal(method, 'doubao/callServerTool')
  assert.equal(params.server, legacy ? 'feishu' : server)
  const { name, arguments: args } = params
  const { user } = session.account
  const doc = docs.get(user)
  const expectedTitle = '跨境电商运营工作台-' + ownerHash(user)
  events.push(name)
  if (session.offline || session.failedTool === name)
    return { isError: true, content: [{ type: 'text', text: 'network offline' }] }
  switch (name) {
    case 'get-user':
      return reply({ open_id: user })
    case 'search-doc':
      assert.equal(args.query, expectedTitle)
      assert.deepEqual(args.owner_ids, [user])
      return reply({
        items: doc ? [{ doc_id: doc.id, title: doc.title, owner_id: user }] : [],
        has_more: false,
      })
    case 'create-doc': {
      assert.ok(!doc, 'second document creation instead of update')
      assert.equal(args.title, expectedTitle)
      const id = 'doxcnMockProject' + docs.size
      docs.set(user, { id, title: args.title, markdown: args.markdown })
      return reply({ doc_id: id })
    }
    case 'update-doc': {
      assert.equal(args.doc_id, doc.id)
      assert.equal(args.mode, 'replace_range')
      const lines = doc.markdown.split('\n')
      assert.equal(args.selection_with_ellipsis, lines[0] + '...' + lines.at(-1))
      docs.set(user, { ...doc, markdown: args.markdown })
      return reply({ doc_id: doc.id, mode: args.mode })
    }
    case 'fetch-doc':
      assert.equal(args.doc_id, doc.id)
      return reply({ title: doc.title, doc_id: doc.id, markdown: doc.markdown, has_more: false })
    default:
      assert.fail('Unexpected server tool: ' + name)
  }
}
const record = async ({ user }) => (await decodeCloud(docs.get(user).markdown, ownerHash(user))).record
const button = (frame, name) => frame.getByRole('button', { name, exact: true })
const state = (frame) => frame.locator('button[aria-label^="存档状态"]')
const executablePath =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  headless: true,
  ...(existsSync(executablePath) ? { executablePath } : {}),
})

async function open(account, failedTool) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 820 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  const session = { account, failedTool, close: () => context.close() }
  page.setDefaultTimeout(limit)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.exposeFunction('requestFromWorkbench', (method, params) => {
    try {
      return handle(session, method, params)
    } catch (e) {
      errors.push(e.message)
      throw e
    }
  })
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === host) {
      if (url.pathname === '/host.js')
        return route.fulfill({ contentType: 'text/javascript', body: Buffer.from(hostCode) })
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><style>body{margin:0}iframe{border:0;width:100%;height:100vh}</style><iframe sandbox="allow-scripts allow-forms"></iframe><script src="/host.js"></script>',
      })
    }
    if (url.origin !== app) return route.abort('blockedbyclient')
    const body = files.get(decodeURIComponent(url.pathname))
    if (!body) return route.abort('failed')
    const types = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.webp': 'image/webp',
    }
    return route.fulfill({
      contentType: types[extname(url.pathname)] || 'application/octet-stream',
      body,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Security-Policy':
          "default-src 'none'; form-action 'none'; script-src " +
          app +
          "; style-src 'unsafe-inline' " +
          app +
          '; img-src data: blob: ' +
          app +
          '; media-src data: blob: ' +
          app +
          "; font-src data:; connect-src 'none'",
      },
    })
  })
  await page.goto(host)
  await page.waitForFunction(() => window.ready)
  const frame = page.frames().find((f) => f.url().startsWith(app))
  assert.ok(frame)
  assert.equal(await frame.evaluate(() => self.origin), 'null')
  const meta = frame.locator('meta[name="project-service"]')
  if (legacy) await expect(meta).toHaveCount(0)
  else await expect(meta).toHaveAttribute('content', 'cloud')
  return { frame, session }
}

async function changeName(frame, name) {
  await button(frame, '编辑商品').click()
  await frame.getByRole('dialog').getByLabel('商品名称', { exact: true }).fill(name)
  await button(frame, '保存修改').click()
  await expect(frame.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function addProduct(f, name) {
  await button(f, '添加商品').click()
  await f.getByRole('dialog').getByLabel('商品名称', { exact: true }).fill(name)
  await button(f, '添加到素材库').click()
  await expect(f.getByRole('heading', { name, exact: true })).toBeVisible()
}

const saved = (f) => expect(state(f)).toHaveAccessibleName(/^存档状态，已自动保存/)
const unsaved = (f) => expect(state(f)).toHaveAccessibleName(/^存档状态，未自动保存/)
async function confirmed(f, account, before) {
  // A repainted product heading can precede the status change by one React effect.
  await expect.poll(() => docs.get(account.user) !== before).toBe(true)
  await saved(f)
  return record(account)
}
const intact = (before) => {
  assert.equal(docs.size, before.size)
  for (const [user, doc] of before) assert.ok(docs.get(user) === doc, 'A confirmed document was replaced')
}

async function interruptedStart(failedTool) {
  // The other account has no document. Retrying with an edited project must
  // not silently create one under an identity we couldn't verify at startup.
  const before = new Map(docs)
  const { frame: f, session } = await open(first, failedTool)
  await unsaved(f)
  assert.equal(events.at(-1), failedTool)
  await state(f).click()
  await addProduct(f, first.product + '离线草稿')
  await state(f).click()
  const offset = events.length
  // On the initially anonymous path, let the first retry learn the new login,
  // but fail during discovery. A subsequent retry still needs explicit consent.
  session.failedTool = failedTool === 'get-user' ? 'search-doc' : null
  session.account = second
  await button(f, '重新连接').click()
  await expect.poll(() => events.length).toBeGreaterThan(offset)
  if (failedTool === 'search-doc') {
    // We already knew the original owner when the first document lookup failed.
    await unsaved(f)
    await expect(f.locator('.od-device')).toContainText('账号已切换')
    assert.ok(events.slice(offset).every((name) => name === 'get-user'))
  } else {
    await expect.poll(() => events.slice(offset).includes('search-doc')).toBe(true)
    await unsaved(f)
    intact(before)
    session.failedTool = null
    await button(f, '重新连接').click()
    await expect(state(f)).toHaveAccessibleName(/^存档状态，开启自动保存/)
    await expect(button(f, '开启自动保存')).toBeVisible()
    assert.equal(events.slice(offset).filter((name) => name === 'search-doc').length, 2)
  }
  await session.close()
  intact(before)
}

async function onboard(account) {
  const offset = events.length
  const { frame: f, session } = await open(account)
  await expect(state(f)).toHaveAccessibleName(legacy ? /^存档状态，开启自动保存/ : /^存档状态，自动保存/)
  await state(f).click()
  await expect(f.locator('.od-device')).toContainText('你本人的飞书云文档')
  assert.equal(docs.has(account.user), false, 'Opening alone must not save the example project')
  const enable = button(f, '开启自动保存')
  if (legacy) {
    await enable.click()
    await saved(f)
  } else await expect(enable).toHaveCount(0)
  if (!(await button(f, '添加商品').isVisible())) await button(f, '我的项目').click()
  const draft = account.product + '初稿'
  const original = docs.get(account.user)
  await addProduct(f, draft)
  const firstEdit = await confirmed(f, account, original)
  const productName = ({ value: { project } }) => project.products.find((p) => p.id === project.active)?.name
  assert.equal(productName(firstEdit), draft)
  if (!legacy) assert.equal(firstEdit.rev, 1)
  const previous = docs.get(account.user)
  await changeName(f, account.product)
  const final = await confirmed(f, account, previous)
  assert.equal(final.rev, firstEdit.rev + 1)
  assert.equal(final.value.view.page, 'library')
  assert.equal(productName(final), account.product)
  const other = account === first ? second : first
  assert.ok(!JSON.stringify(final.value).includes(other.product))
  const calls = events.slice(offset)
  assert.equal(calls.filter((t) => t === 'create-doc').length, 1)
  assert.ok(calls.includes('update-doc'))
  assert.ok(calls.lastIndexOf('fetch-doc') > calls.lastIndexOf('update-doc'))
  await session.close()
  assert.ok(f.page().isClosed())
}

async function reopen(account) {
  const before = new Map(docs)
  const offset = events.length
  const { frame: f, session } = await open(account)
  await expect(f.getByRole('heading', { name: account.product, exact: true })).toBeVisible()
  await expect(button(f, '编辑商品')).toBeVisible()
  await saved(f)
  const other = account === first ? second : first
  await expect(f.locator('body')).not.toContainText(other.product)
  assert.ok(events.slice(offset).includes('fetch-doc'))
  intact(before)
  return { frame: f, session }
}

async function failedWrite({ frame: f, session }, switchUser) {
  const before = new Map(docs)
  const offset = events.length
  if (switchUser) session.account = second
  else session.offline = true
  await changeName(f, switchUser ? '切换账号期间的修改' : '断网期间的修改')
  await unsaved(f)
  assert.ok(events.slice(offset).includes('get-user'))
  await state(f).click()
  await expect(f.getByText('未能自动保存', { exact: true })).toBeVisible()
  const retry = button(f, '重新连接')
  await expect(retry).toBeVisible()
  if (switchUser) {
    // Even after a manual retry, reject the changed identity before looking up
    // its document. Only a fresh workbench may open the other user's project.
    await expect(f.locator('.od-device')).toContainText('账号已切换')
    const prior = events.length
    await retry.click()
    await expect.poll(() => events.length).toBeGreaterThan(prior)
    await unsaved(f)
    await expect(f.locator('.od-device')).toContainText('账号已切换')
    await expect(button(f, '恢复上次项目')).toHaveCount(0)
    await expect(button(f, '改存当前项目')).toHaveCount(0)
    await expect(f.locator('body')).not.toContainText(second.product)
    assert.ok(events.slice(offset).every((name) => name === 'get-user'))
  }
  await session.close()
  intact(before)
}

try {
  if (!legacy) {
    await interruptedStart('search-doc')
    await interruptedStart('get-user')
  }
  await onboard(first)
  await onboard(second)
  assert.equal(docs.size, 2)
  const before = new Map(docs)
  if (!legacy) await failedWrite(await reopen(first), true)
  const other = await reopen(second)
  await other.session.close()
  await failedWrite(await reopen(first), false)
  const last = await reopen(first)
  await last.session.close()
  intact(before)
  assert.equal(events.filter((t) => t === 'create-doc').length, 2)
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    sourceMode ? 'source' : 'package',
    '/ opaque iframe / Feishu MCP',
    legacy
      ? 'explicit opt-in'
      : 'interrupted startup / automatic first edit / switched identity / retry denied',
    '/ two accounts / save and verify / cold restore / offline failure / last good revision',
  )
} catch (error) {
  console.error('Tools:', events, 'Host errors:', errors)
  throw error
} finally {
  await browser.close()
}
