// Start a new headless Chrome process for every visit, using only test profiles.
// Closing the last browser context catches memory-only storage and stale UI state.
import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initial, demo, validateProject } from '../src/domain.js'

const preview = new URL('../交付/跨境电商运营工作台预览.html', import.meta.url)
const html = await readFile(preview, 'utf8')
const profiles = await mkdtemp(join(tmpdir(), 'desk-continuity-'))
const product = '复测礼品盒'
const buyer = 'Fixture Buyer B'
const next = '复核印刷说明与样品要求'
const legacyName = '旧版包装盒'
const legacy = {
  ...initial,
  active: 'legacy',
  market: 'GB',
  products: [{ ...demo, id: 'legacy', name: legacyName, brand: '' }],
  data: { 'recent-legacy-GB': { page: 'library' } },
}
const check = expect.configure({ timeout: 20000 })
const button = (p, name) => p.getByRole('button', { name, exact: typeof name === 'string' }).first()
const click = (p, name) => button(p, name).click()
const label = (p, name) => p.getByLabel(name, { exact: true })
const saved = (p) => check(button(p, /^存档状态，已自动保存/)).toBeVisible()
const lead = (p, name) =>
  p
    .locator('label.ld-field')
    .filter({ has: p.getByText(name, { exact: true }) })
    .locator('input,textarea,select')
const library = async (p, name) => {
  await check(p.getByRole('heading', { name, exact: true })).toBeVisible()
  await check(button(p, '编辑商品')).toBeVisible()
  await check(p.locator('dialog[open]')).toHaveCount(0)
}

async function visit(kind, run, seed = null) {
  // Exercise the actual local HTML path for IndexedDB. The other profiles use
  // a fixed HTTPS origin to isolate localStorage and denied-storage behavior.
  const url = kind === 'indexed' ? preview.href : 'https://fixture.test/'
  const context = await chromium.launchPersistentContext(join(profiles, kind), {
    channel: 'chrome',
    headless: true,
    serviceWorkers: 'block',
    viewport: { width: 1150, height: 900 },
  })
  try {
    const page = context.pages()[0] || (await context.newPage())
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(20000)
    await context.route(/^https?:\/\//, (route) =>
      route.request().url() === url ? route.fulfill({ body: html, contentType: 'text/html' }) : route.abort(),
    )
    await context.addInitScript(
      ({ kind, seed, url }) => {
        if (location.href !== url) return
        Object.defineProperty(navigator, 'onLine', { get: () => false })
        const denied = {
          get() {
            throw new DOMException('blocked', 'SecurityError')
          },
        }
        if (kind !== 'indexed') Object.defineProperty(window, 'indexedDB', denied)
        if (kind === 'off') Object.defineProperty(window, 'localStorage', denied)
        // Pre-upgrade records stored the project directly, without a separate view.
        if (seed)
          localStorage.setItem(
            'merchant-operations-studio:3:current',
            JSON.stringify({ rev: 7, at: 12345678, value: seed }),
          )
      },
      { kind, seed, url },
    )
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    await run(page)
    assert.deepEqual(errors, [])
  } finally {
    await context.close()
  }
}

try {
  await visit('indexed', async (p) => {
    await label(p, '产品名或商品链接').fill(product)
    await click(p, '制定计划')
    await click(p, '返回首页')
    await p.locator('.od-search').click()
    await p.locator('.od-find').getByText('商品素材', { exact: true }).first().click()
    await library(p, product)
    await saved(p)
  })
  await visit('indexed', async (p) => {
    await library(p, product)
    await click(p, '返回首页')
    await click(p, /找海外客户/)
    await p.getByText('导入客户名单', { exact: true }).click()
    await p
      .locator('.ld-root textarea')
      .first()
      .fill('公司\t来源\nFixture Buyer A\t展会\n' + buyer + '\t展会')
    await click(p, '预览并检查重复')
    await click(p, '确认导入 2 家')
    await p.locator('.ld-customer').filter({ hasText: buyer }).click()
    // Deliberately leave the editor buffer uncommitted.
    await lead(p, '下一步').fill(next)
    await saved(p)
  })
  await visit('indexed', async (p) => {
    await check(lead(p, '公司名或询盘编号')).toHaveValue(buyer)
    await check(lead(p, '下一步')).toHaveValue(next)
    await click(p, '内部试算')
    await label(p, '同行参考单价').fill('0.44')
    await label(p, '参考件数').fill('500')
    await label(p, '1 USD 换人民币').fill('6.7')
    await saved(p)
  })
  await visit('indexed', async (p) => {
    await check(p.locator('.ec-nav')).toContainText(buyer)
    await check(label(p, '同行参考单价')).toHaveValue('0.44')
    await check(label(p, '参考件数')).toHaveValue('500')
    await check(p.locator('.ec-results')).toContainText('$220.00')
    await check(p.locator('.ec-results')).toContainText('¥1,474.00')
    await click(p, '返回跟进')
    await check(lead(p, '公司名或询盘编号')).toHaveValue(buyer)
    await check(lead(p, '下一步')).toHaveValue(next)
    await click(p, '保存跟进')
    await check(p.locator('.ld-customer')).toHaveCount(2)
    await saved(p)
  })
  await visit('indexed', async (p) => {
    await check(p.locator('.ld-customer')).toHaveCount(2)
    await check(p.locator('.ld-customer').filter({ hasText: buyer })).toContainText(next)
    await click(p, '我的项目')
    await click(p, '清除副本')
    await click(p, '确认清除副本')
    await check(button(p, '开启自动保存')).toBeVisible()
    await check(p.locator('.shell')).toContainText(product)
  })
  await visit('indexed', async (p) => {
    await click(p, '我的项目')
    await check(button(p, '开启自动保存')).toBeVisible()
    await check(p.locator('.shell')).not.toContainText(product)
    await check(p.locator('.shell')).not.toContainText(buyer)
  })
  await visit(
    'local',
    async (p) => {
      await library(p, legacyName)
      await check(label(p, '切换市场')).toHaveValue('GB')
      await click(p, '返回首页')
      await saved(p)
      // A manual backup must remain a portable v1 project, never the device envelope.
      const [file] = await Promise.all([p.waitForEvent('download'), click(p, '保存项目')])
      const backup = validateProject(JSON.parse(await readFile(await file.path(), 'utf8')))
      assert.equal(backup.active, legacy.active)
      assert.equal(backup.products[0].name, legacyName)
    },
    legacy,
  )
  await visit('local', async (p) => {
    await check(p.locator('.od-product')).toContainText(legacyName)
    await check(label(p, '切换市场')).toHaveValue('GB')
    await saved(p)
  })
  await visit('off', async (p) => {
    await click(p, '我的项目')
    await check(p.locator('.od-device')).toContainText('不支持本机自动保存')
    await check(button(p, '重新连接')).toBeVisible()
    await check(button(p, '导出项目')).toBeVisible()
    await check(p.locator('.project-state')).not.toContainText('已自动保存')
  })
  console.log(
    'PASS · Chrome cold starts / product / customer draft / worksheet / list / removal / legacy / denied',
  )
} finally {
  await rm(profiles, { recursive: true, force: true })
}
