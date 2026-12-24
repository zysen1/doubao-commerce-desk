// Offline acceptance test. The 3.6 release exercises explicit consent and
// message delivery. Pass --zip <private ZIP> to verify its real connector and
// cold resume with the shared scoped-store suite. No requests leave the mock.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect as baseExpect } from '@playwright/test'
import { build } from 'esbuild'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sourceMode = process.argv.includes('--source')
const zipArg = process.argv.indexOf('--zip')
const zipPath =
  zipArg < 0 ? join(root, 'dist/doubao-commerce-desk-3.6.0.zip') : resolve(process.argv[zipArg + 1])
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
          '<!doctype html><head><meta charset="utf-8"><meta name="project-service" content="cloud"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body>',
        ),
      ],
    ])
    for (const file of result.outputFiles)
      map.set(extname(file.path) === '.js' ? '/app.js' : '/style.css', Buffer.from(file.contents))
    return map
  }
  const read = `
from base64 import b64encode
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    prefix = 'com.doubao/workbench/web/'
    plugin = json.loads(z.read('plugin.json'))
    assert plugin['version'] == '3.6.0'
    servers = set(plugin['extensions']['com.doubao']['mcpServers'])
    assert servers == set(json.loads(z.read('mcp.json'))['mcpServers'])
    assert len(servers) == 1
    assert sum(i.file_size for i in z.infolist() if i.filename.startswith(prefix)) <= 5242880
    if 'deskcloud360' in servers:
        print(json.dumps({'/' + n[len(prefix):]: b64encode(z.read(n)).decode() for n in z.namelist() if n.startswith(prefix)}))
    else:
        assert servers.pop().startswith('deskprivate')
        print('null')
`
  const data = execFileSync('python3', ['-B', '-c', read, zipPath], { maxBuffer: 12 * 1024 * 1024 })
  const files = JSON.parse(data)
  if (!files) {
    execFileSync(process.execPath, [join(root, 'tests/host-merchant.mjs'), '--zip', zipPath], {
      stdio: 'inherit',
    })
    process.exit(0)
  }
  return new Map(Object.entries(files).map(([name, value]) => [name, Buffer.from(value, 'base64')]))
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
bridge.onmessage = params => window.mockCall('ui/message', params)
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

const executablePath =
  process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const browser = await chromium.launch({
  headless: true,
  ...(existsSync(executablePath) ? { executablePath } : {}),
})
const button = (f, name) => f.getByRole('button', { name, exact: typeof name === 'string' }).first()
const state = (f) => f.locator('button[aria-label^="存档状态"]')
const instruction =
  '请在本机使用 merchant-private-setup 技能，通过 Lark CLI 用我当前的飞书账号创建仅本人可访问的飞书妙搭存档，生成可导入豆包工作的个人工作台包。只做建档，不读取或迁移业务数据，不在会话中索要或展示登录凭据。'
const errors = []
const unsaved = (f) => expect(state(f)).toHaveAccessibleName(/^存档状态，未自动保存/)
async function exercise(connection, outcome, feedback) {
  const context = await browser.newContext({
    viewport: { width: 1120, height: 840 },
    serviceWorkers: 'block',
  })
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(limit)
    page.on('pageerror', (error) => errors.push(error.message))
    await context.route('**/*', intercept)
    const calls = [],
      messages = []
    await page.exposeFunction('mockCall', (method, params) => {
      if (method === 'doubao/setPageVisibilitySubscription') return { version: 1, events: params.events }
      if (method === 'ui/message') {
        messages.push(params)
        if (outcome === 'offline') throw new Error('simulated offline')
        return { _meta: { 'doubao/message': { status: outcome } } }
      }
      calls.push({ method, server: params.server, name: params.name, args: params.arguments })
      const text = connection === 'denied' ? '403 permission denied' : 'network offline'
      return { isError: true, content: [{ type: 'text', text }] }
    })
    await page.goto(host)
    await page.waitForFunction(() => window.ready)
    const f = page.frames().find((frame) => frame.url().startsWith(app))
    assert.ok(f)
    assert.equal(await f.evaluate(() => self.origin), 'null')
    await expect(f.locator('meta[name="project-service"]')).toHaveAttribute('content', 'cloud')
    await unsaved(f)
    // Distinct fake business data must never appear in the setup request.
    const product = '纸盒测试-' + outcome + '-PX952'
    await f.getByLabel('产品名或商品链接', { exact: true }).fill(product)
    await button(f, '制定计划').click()
    await button(f, '返回首页').click()
    await button(f, '我的项目').click()
    const panel = f.locator('.od-device')
    await expect(panel).toContainText(connection === 'denied' ? '尚未授权' : '暂时连不上')
    const setup = f.getByRole('region', { name: '个人存档' })
    const start = button(setup, '用 Lark CLI 建个人存档')
    await start.click()
    await expect(setup).toContainText('只发送固定建档指令')
    await expect(setup).toContainText('现有内容不会自动迁移')
    await button(setup, '取消').click()
    await expect(start).toBeVisible()
    await start.click()
    assert.deepEqual(messages, [], 'No requests before explicit confirmation')
    await button(setup, '确认发送建档请求').click()
    await expect(setup).toContainText(feedback)
    assert.equal(messages.length, 1)
    assert.equal(messages[0].role, 'user')
    assert.deepEqual(messages[0].content, [{ type: 'text', text: instruction }])
    assert.ok(!JSON.stringify(messages).includes(product))
    assert.deepEqual(calls, [
      { method: 'doubao/callServerTool', server: 'deskcloud360', name: 'get-user', args: {} },
    ])
    if (outcome === 'accepted') await expect(start).toHaveCount(0)
    else {
      await expect(start).toBeEnabled()
      await expect(setup).not.toContainText('已提交建档请求')
    }
    // The host acknowledging a request is never proof of a successful save.
    await unsaved(f)
    await expect(panel).toContainText('未能自动保存')
    await expect(panel).not.toContainText('已自动保存')
  } finally {
    await context.close()
  }
}
try {
  await exercise('denied', 'accepted', '已提交建档请求。请在豆包会话中查看进度')
  await exercise('denied', 'cancelled', '取消或拒绝')
  await exercise('offline', 'offline', '未确认任务状态')
  await exercise('denied', 'drafted', '已填入豆包草稿')
  assert.deepEqual(errors, [])
  console.log(
    'PASS',
    sourceMode ? 'source' : 'release ZIP',
    '/ private setup / explicit consent / fixed message / cancellation / offline / draft',
  )
} finally {
  await browser.close()
}
