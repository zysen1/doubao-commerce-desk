import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
const live = process.env.DESK_LIVE === '1'
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({ viewport: { width: 1120, height: 780 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(16000)
const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
const task = async (name) => {
  await page.locator('.od-search').click()
  await page.locator('.od-find').getByText(name, { exact: true }).first().click()
}
const external = new Set()
await page.route(/^https?:\/\//, async (r) => {
  const u = new URL(r.request().url())
  external.add(u.hostname)
  if (!['api.dailymotion.com', 'public.api.bsky.app', 'api.frankfurter.dev'].includes(u.hostname))
    return r.abort()
  if (live) return r.continue()
  if (u.hostname === 'api.frankfurter.dev') return r.abort()
  return r.fulfill({
    json: {
      list: [1, 4].map((n) => ({
        title: 'Unboxing my product ' + n,
        country: 'US',
        language: 'en',
        explicit: false,
        id: 'x' + n,
        created_time: Math.floor(Date.now() / 1000) - n * 86400,
        views_total: 53,
      })),
    },
  })
})
try {
  await mkdir('.scratch/capture', { recursive: true })
  await page.goto(new URL('../交付/跨境电商运营工作台预览.html', import.meta.url).href, {
    waitUntil: 'domcontentloaded',
  })
  await page
    .getByText(live ? /1 USD ≈/ : /重试汇率查询/)
    .first()
    .waitFor()
  await page.locator('.mk-live').getByText(/条 ·/).first().waitFor()
  await page.screenshot({
    path: live ? '.scratch/capture/live.png' : '.scratch/capture/fixture.png',
    fullPage: true,
  })
  console.log('Homepage', await page.locator('.mk-live').innerText())
  await page.locator('.mk-live button').first().click()
  await page.locator('.mx-state').waitFor()
  await page.getByPlaceholder(/搜索公开视频/).fill('开箱')
  await click('搜索')
  await page.getByText('刷新', { exact: true }).first().waitFor()
  await page.waitForFunction(
    () =>
      !document.querySelector('button.more[disabled]') &&
      document.querySelector('.mx-state') &&
      !document.querySelector('.mx-state').innerText.includes('更新中'),
  )
  if (!live) {
    await page.locator('.trend').filter({ hasText: '历史参考' }).first().waitFor()
    await page.getByLabel('只看近 48 小时').check()
    assert.equal(await page.locator('.trend').filter({ hasText: '历史参考' }).count(), 0)
  } else console.log('Radar', await page.locator('.mx-state').innerText())
  await click('返回首页')
  await page.locator('.mk-live').getByText('数据与插件').click()
  await page.locator('.mx-jobs button').filter({ hasText: 'Shopify' }).click()
  const brief = page.locator('textarea[aria-label="豆包任务"]')
  assert.match(await brief.inputValue(), /shopify_orders/)
  await click('关闭')
  await click('分析买家评论')
  await page
    .getByLabel('粘贴评论')
    .fill('Leaks from the lid.\nLeaks from the lid.\nIt leaks when dropped.\nIt fits the side pocket of my backpack')
  await click('整理评论')
  assert.equal(await page.getByRole('checkbox').count(), 3)
  await page.getByLabel('选择原话 R1').check()
  await page.getByLabel('选择原话 R2').check()
  await page.screenshot({ path: '.scratch/capture/feedback.png', fullPage: true })
  await click('写商品页')
  assert.match(await brief.inputValue(), /Leaks from the lid/)
  assert.doesNotMatch(await brief.inputValue(), /It fits the side pocket of my backpack/)
  await click('关闭')
  await click('写短视频')
  assert.match(await brief.inputValue(), /时间码/)
  await click('关闭')
  await click('返回首页')
  await task('分析买家评论')
  assert.equal(await page.getByLabel('粘贴评论').inputValue(), '')
  await page
    .getByLabel('评论文件')
    .setInputFiles({
      name: 'reviews.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('user,Review Body\nmasked@example.org,"Nice packaging, arrived in time."'),
    })
  await page.getByLabel('选择原话 R1').waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /masked@example.org/)
  assert.deepEqual(errors, [])
  assert.equal(external.size, 3)
  console.log('PASS commodity feed / data sources / selected quotes / local CSV / privacy')
} finally {
  await browser.close()
}
