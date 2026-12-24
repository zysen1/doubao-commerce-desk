// Run after packaging: node tests/lead-pricing.mjs. No external requests or existing profiles.
import assert from 'node:assert/strict'
import { chromium, expect } from '@playwright/test'

const preview = new URL('../交付/跨境电商运营工作台预览.html', import.meta.url).href
const browser = await chromium.launch({ headless: true, channel: 'chrome' })
const unexpected = []
let page

async function start(width) {
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: { width, height: 850 },
    serviceWorkers: 'block',
    offline: true,
  })
  await context.route(/^https?:\/\//, (route) => {
    unexpected.push(route.request().url())
    return route.abort()
  })
  await context.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }))
  page = await context.newPage()
  page.on('pageerror', (e) => unexpected.push(e.message))
  page.setDefaultTimeout(8000)
  await page.goto(preview, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await label('产品名或商品链接').waitFor()
}

const click = (name) =>
  page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click()
const label = (name) => page.getByLabel(name, { exact: true })
const field = (name) =>
  page
    .locator('label.ld-field')
    .filter({ has: page.getByText(name, { exact: true }) })
    .locator('input,textarea,select')
const openBuyer = (name) => page.locator('.ld-customer').filter({ hasText: name }).click()
async function download(name) {
  const [file] = await Promise.all([page.waitForEvent('download'), click(name)])
  const chunks = []
  for await (const chunk of await file.createReadStream()) chunks.push(chunk)
  return Buffer.concat(chunks)
}
async function openProfit() {
  await click(/回询盘与报价/)
  await page.getByText('算利润与报价', { exact: true }).first().click()
}
async function costs(cost) {
  await label('单件生产成本').fill(cost)
  await label('整批运费').fill('200')
  await label('1 USD 换人民币').fill('6.7')
}

try {
  await start(1024)
  await label('产品名或商品链接').fill('Folding cartons')
  await click('制定计划')
  await click('返回首页')
  await click(/找海外客户/)
  await page.getByText('导入客户名单', { exact: true }).click()
  await page.locator('.ld-root textarea').first().fill('公司\t来源\nBuyer A\t询盘\nBuyer B\t询盘')
  await click('预览并检查重复')
  await click('确认导入 2 家')
  await openBuyer('Buyer A')
  await click('内部试算')
  await label('同行参考单价').fill('0.48')
  await label('参考件数').fill('1500')
  await expect(page.locator('.ec-results')).toContainText('$720.00')
  await label('1 USD 换人民币').fill('6.7')
  await label('参考来源').fill('Public wholesale listing')
  await expect(page.locator('.ec-results')).toContainText('¥4,824.00')
  await expect(page.locator('.ec-profit')).not.toContainText(/填入单价|生成报价单|对客报价单/)
  await click('返回跟进')
  await expect(field('跟进阶段')).toHaveValue('待核实')
  await expect(field('买家询盘原文')).toHaveValue('')
  await click('保存跟进')
  for (const [buyer, quantity, price, cost] of [
    ['Buyer A', '1,000 pcs', '0.55', '1.35'],
    ['Buyer B', '50,000 pcs', '0.75', '1.15'],
  ]) {
    await openBuyer(buyer)
    await click('内部试算')
    await expect(label('同行参考单价')).toHaveValue(buyer === 'Buyer A' ? '0.48' : '')
    await click('返回跟进')
    await field('买家询盘原文').fill('Can you quote ' + quantity + '?')
    await click('回复报价')
    await expect(field('单价')).toHaveValue('')
    await expect(field('采购数量')).toHaveValue('')
    await field('采购数量').fill(quantity)
    await field('单价').fill(price)
    await click('先核算报价')
    await expect(label('对客单价')).toHaveValue(price)
    await expect(label('本批数量')).toHaveValue(quantity.replace(/\D/g, ''))
    await expect(label('单件生产成本')).toHaveValue('')
    await costs(cost)
    await page.locator('.ec-quote summary').click()
    await expect(label('买方名称')).toHaveValue(buyer)
    if (buyer === 'Buyer A') await label('商品规格').fill('Confidential 81')
    else assert.doesNotMatch((await download('下载报价')).toString(), /Buyer A|Confidential/)
    await click('返回这条询盘')
    await expect(field('公司名或询盘编号')).toHaveValue(buyer)
    await click('保存跟进')
  }
  await openBuyer('Buyer A')
  await click('先核算报价')
  await label('对客单价').fill('0.88')
  await click('返回询盘')
  await expect(field('单价')).toHaveValue('0.55')
  await field('单价').fill('0.63')
  await click('先核算报价')
  await expect(label('对客单价')).toHaveValue('0.88')
  await click('按询盘重填差异项')
  await expect(label('对客单价')).toHaveValue('0.63')
  await click('撤销带入')
  await click('返回询盘')
  await click('保存跟进')
  assert.doesNotMatch((await download(/导出 2 家/)).toString(), /Confidential|1\.35|6\.7/)

  await click('回复新询盘')
  await click('回复报价')
  await expect(page.getByText('先核算报价', { exact: true })).toHaveCount(0)
  await click('确认已收到真实询盘')
  await field('采购数量').fill('500 pcs')
  await click('先核算报价')
  await label('对客单价').fill('.71')
  await costs('1.24')
  await click(/填入单价/)
  await expect(field('单价')).toHaveValue('0.71')
  await field('公司名或询盘编号').fill('Buyer C')
  await click('先核算报价')
  await expect(label('单件生产成本')).toHaveValue('1.24')
  await label('切换市场').selectOption('DE')
  await expect(page.locator('.ec-profit')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText('Buyer C')
  await label('切换市场').selectOption('US')
  await click('继续回复询盘')
  await expect(field('公司名或询盘编号')).toHaveValue('Buyer C')
  await click('放弃修改')
  await click('确认放弃')
  await click('回复新询盘')
  await click('回复报价')
  await click('确认已收到真实询盘')
  await field('采购数量').fill('12 kg')
  await field('币种').selectOption('JPY')
  await field('单价').fill('1500')
  await click('先核算报价')
  for (const key of ['单件生产成本', '对客单价', '本批数量']) await expect(label(key)).toHaveValue('')
  await expect(page.locator('.ec-banner')).toContainText('JPY')
  await expect(page.locator('.ec-banner')).toContainText('12 kg')

  await click('返回首页')
  await openProfit()
  await expect(label('对客单价')).toHaveValue('')
  await label('对客单价').fill('12.34')
  const archive = await download('保存项目')
  await page.context().close()
  await start(390)
  await click('我的项目')
  await page.locator('input[type=file][accept=".json"]').setInputFiles({
    name: 'restore.json',
    mimeType: 'application/json',
    buffer: archive,
  })
  await click('确认导入')
  await openProfit()
  await expect(label('对客单价')).toHaveValue('12.34')
  await click('返回首页')
  await click(/找海外客户/)
  await page.getByText('客户与询盘', { exact: true }).first().click()
  await openBuyer('Buyer A')
  await click('先核算报价')
  await expect(label('对客单价')).toHaveValue('0.88')
  await expect(label('单件生产成本')).toHaveValue('1.35')
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2))
  assert.deepEqual(unexpected, [])
  console.log('PASS · 两位客户报价隔离、未保存询盘、跨市场、独立核价、项目恢复')
} finally {
  await browser.close()
}
