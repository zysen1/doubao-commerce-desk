// Offline test of the actual published ZIP. All requests are intercepted,
// and every opening gets a new browser profile and opaque sandboxed iframe.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { chromium, expect as baseExpect } from '@playwright/test'
import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const zipArg = process.argv.indexOf('--zip')
const zipPath =
  zipArg < 0 ? join(root, 'dist/doubao-commerce-desk-notion-3.5.1.zip') : resolve(process.argv[zipArg + 1])
const host = 'https://host.test'
const app = 'https://merchant.test'
const limit = 90000
const expect = baseExpect.configure({ timeout: limit })
const buildOptions = {
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  format: 'iife',
  logLevel: 'silent',
}

function files() {
  // Extract only the published web assets, in memory. Never execute an install script.
  const read = `
from base64 import b64encode
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    prefix = 'com.doubao/workbench/web/'
    plugin = json.loads(z.read('plugin.json'))
    assert plugin['version'] == '3.5.1'
    assert 'desknotion351' in plugin['extensions']['com.doubao']['mcpServers']
    assert 'desknotion351' in json.loads(z.read('mcp.json'))['mcpServers']
    assert sum(i.file_size for i in z.infolist() if i.filename.startswith(prefix)) <= 5242880
    print(json.dumps({'/' + n[len(prefix):]: b64encode(z.read(n)).decode() for n in z.namelist() if n.startswith(prefix)}))
`
  const data = execFileSync('python3', ['-B', '-c', read, zipPath], { maxBuffer: 12 * 1024 * 1024 })
  return new Map(Object.entries(JSON.parse(data)).map(([k, v]) => [k, Buffer.from(v, 'base64')]))
}
const assets = files()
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

const first = { id: '11111111-1111-4111-8111-111111111111', product: '离线样品盒', buyer: 'Demo Buyer A' }
const second = { id: '22222222-2222-4222-8222-222222222222', product: '离线礼品袋', buyer: 'Demo Buyer B' }
const workspace = { id: '33333333-3333-4333-8333-333333333333' }
const store = new Map()
const errors = []
const reply = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] })

function unpack(text) {
  const body = text.split('```text')[1]?.split('```')[0]?.replace(/\s/g, '')
  assert.match(body, /^[a-zA-Z0-9_-]+$/)
  return JSON.parse(gunzipSync(Buffer.from(body, 'base64url'), { maxOutputLength: 22 * 1024 * 1024 }))
}
function call(session, method, params) {
  if (method === 'doubao/setPageVisibilitySubscription') return { version: 1, events: params.events }
  assert.equal(method, 'doubao/callServerTool')
  assert.equal(params.server, 'desknotion351')
  const { name, arguments: args } = params
  const account = session.account
  const page = store.get(account.id)
  session.events.push(name)
  switch (name) {
    case 'notion-get-self':
      assert.deepEqual(args, {})
      return reply({ workspace, user: { type: 'person', id: account.id } })
    case 'notion-list-pages':
      assert.equal(args.source, 'private')
      return reply({ results: page ? [{ type: 'page', url: page.url, title: page.title }] : [] })
    case 'notion-create-pages': {
      assert.ok(!page)
      assert.equal(args.creation_mode, 'draft')
      assert.equal(args.parent, undefined)
      assert.equal(args.pages.length, 1)
      const [{ properties, content }] = args.pages
      assert.match(content, /^CommerceDeskNewV1[a-f0-9]{24}$/)
      const id = account === first ? 'a'.repeat(32) : 'b'.repeat(32)
      const url = 'https://www.notion.so/' + id
      store.set(account.id, { id, url, title: properties.title, text: content })
      return reply({ pages: [{ id, url, properties }] })
    }
    case 'notion-fetch':
      assert.equal(args.id, page.id)
      return reply({
        metadata: { type: 'page' },
        title: page.title,
        url: page.url,
        text: '<page>\n<content>\n' + page.text + '\n</content>\n</page>',
      })
    case 'notion-update-page': {
      assert.equal(args.page_id, page.id)
      assert.equal(args.command, 'update_content')
      assert.equal(args.content_updates.length, 1)
      const [{ old_str, new_str }] = args.content_updates
      assert.equal(old_str, page.text)
      const { rev, value } = unpack(new_str)
      assert.equal(rev, (page.rev || 0) + 1)
      const other = account === first ? second : first
      assert.ok(
        !JSON.stringify(value).includes(other.buyer) && !JSON.stringify(value).includes(other.product),
      )
      store.set(account.id, { ...page, rev, text: new_str })
      return reply({ page_id: page.id })
    }
    default:
      assert.fail('Unexpected tool ' + name)
  }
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
  await expect(frame.locator('meta[name="project-service"]')).toHaveAttribute('content', 'notion')
  return { session, frame }
}

async function onboard(account) {
  const { session, frame: f } = await open(account)
  await expect(state(f)).toHaveAccessibleName(/^存档状态，自动保存/)
  assert.equal(session.events[0], 'notion-get-self')
  assert.ok(session.events.includes('notion-list-pages'))
  assert.equal(store.has(account.id), false, 'An empty first visit must not save example data')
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
  await expect
    .poll(() => {
      const page = store.get(account.id)
      return page?.rev && JSON.stringify(unpack(page.text).value).includes('核对规格 ' + account.buyer)
    })
    .toBe(true)
  await saved(f)
  const { project, view } = unpack(store.get(account.id).text).value
  assert.equal(project.products.find((row) => row.id === project.active)?.name, account.product)
  const leads = project.data['leads-' + project.active + '-' + project.market]
  assert.equal(leads.items.length, 1)
  assert.equal(leads.items[0].company, account.buyer)
  assert.equal(view.page, 'leads')
  assert.equal(view.entry, 'item:' + leads.items[0].id)
  assert.equal(leads.buffers[view.entry].todo, '核对规格 ' + account.buyer)
  const write = session.events.lastIndexOf('notion-update-page')
  assert.ok(write > 0 && session.events.lastIndexOf('notion-fetch') > write, 'Read back after writing')
  await session.close()
  assert.ok(f.page().isClosed())
}
async function reopen(account) {
  const { session, frame: f } = await open(account)
  await saved(f)
  await expect(field(f, '公司名或询盘编号')).toHaveValue(account.buyer)
  await expect(field(f, '下一步')).toHaveValue('核对规格 ' + account.buyer)
  await expect(f.locator('.subhead')).toContainText(account.product)
  assert.ok(session.events.includes('notion-fetch'))
  assert.ok(!session.events.includes('notion-update-page'))
  return { session, frame: f }
}
try {
  await onboard(first)
  await onboard(second)
  const before = new Map(store)
  assert.notEqual(before.get(first.id).title, before.get(second.id).title)
  const { session, frame } = await reopen(first)
  session.account = second
  await field(frame, '下一步').fill('禁止跨账号写入')
  await expect(state(frame)).toHaveAccessibleName(/^存档状态，未自动保存/)
  assert.ok(!session.events.includes('notion-update-page'))
  await session.close()
  await (await reopen(second)).session.close()
  for (const account of [first, second]) assert.equal(store.get(account.id), before.get(account.id))
  assert.deepEqual(errors, [])
  console.log('PASS offline ZIP / mock Notion / private autosave / cold resume / account isolation')
} finally {
  await browser.close()
}
