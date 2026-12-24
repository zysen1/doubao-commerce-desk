// Offline integration test. Each cold start gets a new browser context, host, and
// opaque-origin iframe. Only the mock Feishu document survives. No real credentials.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect as baseExpect } from '@playwright/test'
import { build } from 'esbuild'
import { decodeCloud } from '../src/cloud-codec.js'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const web = join(root, 'doubao/merchant-workbench/com.doubao/workbench/web')
const sourceMode = process.argv.includes('--source')
const limit = 30000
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
const fromSource = new Map()
if (sourceMode) {
  // Quick feedback during development, with no side effects in the packaging directory.
  const compiled = await build({
    ...common,
    entryPoints: [join(root, 'src/main.jsx')],
    resolveExtensions: ['.js', '.jsx', '.ts', '.tsx', '.json'],
    outfile: join(root, 'app.js'),
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  for (const f of compiled.outputFiles)
    fromSource.set(extname(f.path) === '.js' ? '/app.js' : '/style.css', f.contents)
}

const user = 'ou_mock_doubao_user'
const hash = createHash('sha256').update(user).digest('hex').slice(0, 24)
const expectedTitle = '跨境电商运营工作台-' + hash
const errors = [],
  events = []
const reply = (v) => ({ content: [{ type: 'text', text: JSON.stringify(v) }] })
let doc = null,
  offline = false

function handle(method, params) {
  if (method === 'doubao/setPageVisibilitySubscription') return { version: 1, events: params.events }
  // Regular tools/call is deliberately unsupported. Exercise the real extension.
  assert.equal(method, 'doubao/callServerTool')
  assert.equal(params.server, 'feishu')
  const { name, arguments: args } = params
  events.push(name)
  if (offline) return { isError: true, content: [{ type: 'text', text: 'network offline' }] }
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
    case 'create-doc':
      assert.equal(doc, null, 'second document creation instead of update')
      assert.equal(args.title, expectedTitle)
      doc = { id: 'doxcnMockProject', title: args.title, markdown: args.markdown }
      return reply({ doc_id: doc.id })
    case 'update-doc': {
      assert.equal(args.doc_id, doc.id)
      assert.equal(args.mode, 'replace_range')
      const lines = doc.markdown.split('\n')
      assert.equal(args.selection_with_ellipsis, lines[0] + '...' + lines.at(-1))
      doc.markdown = args.markdown
      return reply({ doc_id: doc.id, mode: args.mode })
    }
    case 'fetch-doc':
      assert.equal(args.doc_id, doc.id)
      return reply({ title: doc.title, doc_id: doc.id, markdown: doc.markdown, has_more: false })
    default:
      assert.fail('Unexpected server tool: ' + name)
  }
}
const record = async () => (await decodeCloud(doc.markdown, hash)).record
const button = (frame, name) => frame.getByRole('button', { name, exact: true })
const state = (frame) => frame.locator('button[aria-label^="存档状态"]')
const executablePath =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  headless: true,
  ...(existsSync(executablePath) ? { executablePath } : {}),
})

async function open() {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 820 },
    serviceWorkers: 'block',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(limit)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.exposeFunction('requestFromWorkbench', (method, params) => {
    try {
      return handle(method, params)
    } catch (e) {
      errors.push(e.message)
      throw e
    }
  })
  await page.route('**/*', (route) => {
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
    const path = resolve(web, decodeURIComponent(url.pathname).slice(1))
    if (!path.startsWith(web + sep)) return route.abort('blockedbyclient')
    const body = fromSource.get(url.pathname) || (existsSync(path) ? readFileSync(path) : null)
    if (!body) return route.abort('failed')
    const types = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.webp': 'image/webp',
    }
    return route.fulfill({
      contentType: types[extname(path)] || 'application/octet-stream',
      body: Buffer.from(body),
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
  return { frame, close: () => context.close() }
}

async function changeName(frame, name) {
  await button(frame, '编辑商品').click()
  await frame.getByRole('dialog').getByLabel('商品名称', { exact: true }).fill(name)
  await button(frame, '保存修改').click()
  await expect(frame.getByRole('heading', { name, exact: true })).toBeVisible()
}

try {
  const one = await open()
  const f = one.frame
  await expect(state(f)).toHaveAccessibleName(/^存档状态，开启自动保存/)
  assert.equal(doc, null)
  await state(f).click()
  await expect(f.getByText(/你本人的飞书云文档/)).toBeVisible()
  assert.equal(doc, null, 'Cloud storage must not be activated implicitly')
  await button(f, '开启自动保存').click()
  await expect(state(f)).toHaveAccessibleName(/^存档状态，已自动保存/)
  assert.equal(events.filter((t) => t === 'create-doc').length, 1)
  if (!(await button(f, '添加商品').isVisible())) await button(f, '我的项目').click()
  await button(f, '添加商品').click()
  await f.getByRole('dialog').getByLabel('商品名称', { exact: true }).fill('模拟商品 A')
  await button(f, '添加到素材库').click()
  const name = '模拟商品 B'
  await changeName(f, name)
  await expect(state(f)).toHaveAccessibleName(/^存档状态，已自动保存/)
  const saved = await record()
  assert.ok(saved.rev >= 2)
  assert.equal(saved.value.view.page, 'library')
  assert.equal(saved.value.project.products.find((p) => p.id === saved.value.project.active)?.name, name)
  assert.ok(events.lastIndexOf('fetch-doc') > events.lastIndexOf('update-doc'))
  const original = doc.markdown
  await one.close()
  assert.equal(f.page().isClosed(), true)

  const offset = events.length
  const two = await open()
  const g = two.frame
  assert.notEqual(f.page().context(), g.page().context())
  await expect(g.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(button(g, '编辑商品')).toBeVisible()
  await expect(state(g)).toHaveAccessibleName(/^存档状态，已自动保存/)
  assert.ok(events.slice(offset).includes('fetch-doc'))
  assert.equal(doc.markdown, original, 'Reopening alone changed the project')
  offline = true
  await changeName(g, '断网期间的修改')
  await expect(state(g)).toHaveAccessibleName(/^存档状态，未自动保存/)
  assert.equal(doc.markdown, original)
  await state(g).click()
  await expect(g.getByText('未能自动保存', { exact: true })).toBeVisible()
  await expect(button(g, '重新连接')).toBeVisible()
  await two.close()

  offline = false
  const three = await open()
  await expect(three.frame.getByRole('heading', { name, exact: true })).toBeVisible()
  await expect(state(three.frame)).toHaveAccessibleName(/^存档状态，已自动保存/)
  assert.equal(doc.markdown, original)
  assert.equal(events.filter((t) => t === 'create-doc').length, 1)
  await three.close()
  assert.deepEqual(errors, [])
  console.log(
    'PASS  ' +
      (sourceMode ? 'source' : 'package') +
      ' / opaque iframe / Feishu MCP consent, save and verify / cold restore / offline failure / last good revision',
  )
} catch (error) {
  console.error('Tools:', events, 'Host errors:', errors)
  throw error
} finally {
  await browser.close()
}
