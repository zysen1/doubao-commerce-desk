// Run with node v3/tests/path-leads.mjs. Only the packaged HTML is loaded.
// Fixture data and both downloads stay in disposable, network-isolated contexts.
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'

const preview = new URL('../交付/跨境电商运营工作台预览.html', import.meta.url).href
const product = '折叠礼品纸盒'
const customer = 'Fixture Buyer A'
const inquiry = 'Could you quote 500 pcs, including packaging?\nPlease confirm the lead time.'
const nextAction = '核对纸盒尺寸、样品运费和收货地'
const owner = '测试跟进人'
const browser = await chromium.launch({ headless: true, channel: 'chrome' })
const errors = []
const blocked = []
async function start(width) {
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width, height: 850 },
    serviceWorkers: 'block',
    offline: true,
    timezoneId: 'Asia/Shanghai',
  })
  await context.route(/^https?:\/\//, (route) => {
    blocked.push(route.request().url())
    return route.abort()
  })
  // Chrome may report a file:// tab as online despite offline network emulation.
  // Simulate the browser's published offline status as well as blocking transport.
  await context.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
  const page = await context.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('popup', (tab) => {
    errors.push('Unexpected external tab')
    tab.close().catch(() => {})
  })
  await page.goto(preview, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await page.getByLabel('产品名或商品链接').waitFor()
  return page
}
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
const field = (page, name) => {
  if (name === '产品名或商品链接') return page.getByLabel(name, { exact: true })
  return page
    .locator('label.ld-field')
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator('input,textarea,select')
}
const localDate = (page, offset) =>
  page.evaluate((n) => {
    const d = new Date()
    d.setDate(d.getDate() + n)
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0'),
    ].join('-')
  }, offset)
async function capture(page, label, suffix) {
  const [file] = await Promise.all([page.waitForEvent('download'), button(page, label).click()])
  assert.ok(file.suggestedFilename().endsWith(suffix))
  const chunks = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  assert.equal(await file.failure(), null)
  return Buffer.concat(chunks)
}
async function reminder(page) {
  const due = page.locator('.od-today button, .od-urgent').filter({ hasText: customer })
  await expect(due).toContainText('等待跟进')
  await expect(due).toContainText('1 位客户已到跟进日期')
  await expect(page.locator('.od-home')).not.toContainText('Fixture Buyer B')
  return due
}
try {
  const page = await start(1080)
  const today = await localDate(page, 0)
  const future = await localDate(page, 7)
  await button(page, '工厂接单').click()
  await field(page, '产品名或商品链接').fill(product)
  await button(page, '制定计划').click()
  await expect(page.getByRole('heading', { name: product })).toBeVisible()
  await expect(page.getByText('从找买家到跟进', { exact: true })).toBeVisible()
  await button(page, '返回首页').click()
  await button(page, /找海外客户/).click()
  await page.getByText('导入客户名单', { exact: true }).click()
  const csv =
    '\uFEFF公司,官网,来源,询盘原文,阶段,下次联系\r\n' +
    [
      customer + ',https://buyer-a.example,交接表,"' + inquiry + '",有询盘,',
      'Fixture Buyer B,https://buyer-b.example,展会,,待核实,' + future,
      'Fixture Buyer C,https://buyer-c.example,交接表,,不再联系,' + today,
      'Fixture Buyer A,https://buyer-a.example,交接表,,待核实,',
    ].join('\r\n')
  await page.locator('.ld-root input[type=file]').setInputFiles({
    name: 'handover.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await expect(page.locator('.ld-preview')).toContainText(/可导入\s*3\s*家.*跳过\s*1\s*行/)
  await button(page, '确认导入 3 家').click()
  await expect(page.locator('.ld-customer')).toHaveCount(3)
  await page.locator('.ld-customer').filter({ hasText: customer }).click()
  await expect(field(page, '买家询盘原文')).toHaveValue(inquiry)
  await button(page, /带入数量/).click()
  await expect(field(page, '采购数量')).toHaveValue('500 pcs')
  await expect(field(page, '可编辑草稿')).toHaveValue(/500 pcs/)
  await field(page, '负责人').fill(owner)
  await field(page, '下一步').fill(nextAction)
  await button(page, '今天').click()
  await expect(field(page, '下次联系')).toHaveValue(today)
  await button(page, '保存跟进').click()
  await expect(page.locator('.ld-customer').first()).toContainText(customer)
  const exported = (await capture(page, '导出 3 家', '.csv')).toString('utf8')
  for (const value of [customer, owner, nextAction, today, inquiry, '500 pcs', '不再联系'])
    assert.ok(exported.includes(value), value)
  assert.equal(exported.split(customer).length - 1, 1)
  await button(page, '返回首页').click()
  await reminder(page)
  const project = await capture(page, '保存项目', '.json')
  const archive = JSON.parse(project.toString('utf8'))
  const key = 'leads-' + archive.active + '-' + archive.market
  const rows = archive.data[key]?.items
  assert.equal(rows?.length, 3)
  assert.equal(archive.products.find((x) => x.id === archive.active)?.name, product)
  assert.equal(archive.mode, 'factory')
  const lead = rows.find((r) => r.company === customer)
  assert.equal(lead.owner, owner)
  assert.equal(lead.next, today)
  assert.equal(lead.todo, nextAction)
  assert.equal(lead.stage, '有询盘')
  assert.equal(lead.inquiry, inquiry)
  await page.context().close()

  // Reopen in a new profile, so local UI state cannot mask a failed JSON import.
  const restored = await start(390)
  await expect(restored.getByText(customer, { exact: false })).toHaveCount(0)
  const openProject = button(restored, '导入项目')
  await openProject.focus()
  await expect(openProject).toBeFocused()
  const [chooser] = await Promise.all([restored.waitForEvent('filechooser'), openProject.press('Enter')])
  await chooser.setFiles({
    name: 'restored.json',
    mimeType: 'application/json',
    buffer: project,
  })
  await expect(restored.getByText(/3 条客户记录/)).toBeVisible()
  await button(restored, '确认导入').click()
  await expect(restored.locator('.od-product')).toContainText(product)
  await reminder(restored)
  await button(restored, /继续跟进 3 家客户/).click()
  await expect(restored.locator('.ld-customer')).toHaveCount(3)
  await restored.locator('.ld-customer').filter({ hasText: customer }).click()
  for (const [name, value] of [
    ['负责人', owner],
    ['买家询盘原文', inquiry],
    ['下次联系', today],
    ['下一步', nextAction],
    ['采购数量', '500 pcs'],
    ['跟进阶段', '有询盘'],
  ]) {
    await expect(field(restored, name)).toHaveValue(value)
  }
  // A new follow-up date must remove today's reminder without losing the customer.
  await field(restored, '跟进阶段').selectOption('已报价')
  await button(restored, '一周后').click()
  await button(restored, '保存跟进').click()
  const updated = restored.locator('.ld-customer').filter({ hasText: customer })
  await expect(updated).toContainText('已报价')
  await expect(updated).toContainText(future)
  await button(restored, '返回首页').click()
  await expect(restored.locator('.od-product')).toContainText(product)
  await expect(restored.locator('.od-today button, .od-urgent').filter({ hasText: '等待跟进' })).toHaveCount(
    0,
  )
  assert.deepEqual(errors, [])
  assert.deepEqual(blocked, [])
  console.log(
    'PASS · 工厂计划 → 找海外客户 → 导入 3 家、去重 1 家 → 询盘跟进 → CSV 导出 → 首页仅 1 家待办 → JSON 在新环境恢复 → 改期后待办消失',
  )
} finally {
  await browser.close()
}
