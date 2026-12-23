import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { demo } from '../src/domain.js'
import { compose } from '../src/offers.js'
const b = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await b.newPage({ viewport: { width: 960, height: 794 } })
  const errors = []
  page.setDefaultTimeout(12500)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/^https?:\/\//, (r) => r.abort())
  page.setDefaultNavigationTimeout(40000)
  await page.goto(pathToFileURL(resolve('交付/跨境电商运营工作台预览.html')).href)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const task = async (title) => {
    await page.locator('.od-search').click()
    await page.locator('.od-find').getByText(title, { exact: true }).first().click()
  }
  const click = (name) => button(name).click()
  const back = () => click('返回首页')
  const el = (name) => page.getByLabel(name, { exact: true })
  const screen = async (name, w = 960) => {
    await page.setViewportSize({ width: w, height: 800 })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    const x = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (x > 0) errors.push(name + ' overflow ' + x)
    if (name) await page.screenshot({ path: '.scratch/qa-' + name + '.png' })
  }
  const shot = async (name) => {
    await screen(name + '-small', 355)
    await screen(name)
  }
  const dl = async (name) => {
    const [handle] = await Promise.all([page.waitForEvent('download'), click(name)])
    return await readFile(await handle.path(), 'utf8')
  }
  const brief = async () => {
    await page.locator('dialog .original summary').click()
    const text = await el('豆包任务').inputValue()
    await click('关闭')
    return text
  }
  await shot('home')
  await task('写广告文案')
  await shot('ad')
  assert.equal(await el('营销文案').inputValue(), compose(demo, 'US', 'ads').text)
  await click('细节')
  await el('营销文案').fill('A folding handle, ready for a quick trail break.')
  await el('精修补充').fill('Not for a separate version.')
  await click('粘贴豆包成稿')
  await el('待采用的文案').fill('Replace this version')
  await click('顾虑')
  assert.equal(await el('待采用的文案').count(), 0)
  assert.equal(await el('精修补充').inputValue(), '')
  await click('细节')
  assert.match(await el('营销文案').inputValue(), /trail break/)
  assert.match(await dl('下载3版'), /trail break/)
  await click('粘贴豆包成稿')
  await el('待采用的文案').fill('A fresh draft about the carry handle.')
  await click('采用到「细节」')
  assert.match(await el('营销文案').inputValue(), /fresh draft/)
  await el('投放平台').selectOption('Meta')
  await click('让豆包精修')
  assert.match(await brief(), /渠道 Meta/)
  await back()
  await task('7 天营销计划')
  await el('选择营销目标').selectOption('repeat')
  await page.getByRole('button', { name: /写一封购后关怀邮件/ }).click()
  assert.equal(await el('营销文案').inputValue(), compose(demo, 'US', 'email', '购后').text)
  await click('回到计划')
  await el('选择营销目标').selectOption('sales')
  await shot('week')
  await page.getByRole('checkbox', { name: /完成找出流量/ }).click()
  assert.match(await dl('下载计划'), /\[x\] 第 2 天/)
  await page.getByRole('button', { name: /写一封购物车提醒/ }).click()
  assert.equal(await el('营销文案').inputValue(), compose(demo, 'US', 'email', '弃购').text)
  await back()
  await task('算广告费上限')
  await shot('budget')
  await el('广告后台截图').setInputFiles('public/renders/box.png')
  await click('让豆包复盘')
  assert.equal(
    await page
      .locator('dialog img')
      .getAttribute('src')
      .then((x) => x.slice(0, 10)),
    'data:image',
  )
  assert.match(await page.locator('dialog').innerText(), /附上已脱敏的广告截图/)
  assert.match(await brief(), /若未收到图片/)
  await back()
  await page.locator('.od-search').click()
  await el('搜索任务').fill('没订单')
  assert.ok(await page.locator('dialog').getByText('哪里出了问题').isVisible())
  await click('清除搜索')
  assert.ok((await page.locator('.od-option').count()) >= 36)
  await click('关闭')
  for (const id of [
    '找同类商品和达人',
    '处理退款争议',
    '规划广告投放',
    '排查账号异常',
    '筹备 TikTok Shop',
    '检查搜索曝光',
    '写开发信',
    '回复买家',
    '邀约达人',
    '优化商品页',
    '写带货口播',
  ]) {
    await task(id)
    await screen(null, 353)
    await screen(null, 960)
    if (await button('预览豆包任务').isVisible()) {
      if (id === '找同类商品和达人') await shot('discover')
      await click('预览豆包任务')
      assert.ok((await brief()).includes(id))
    } else assert.ok((await el('营销文案').inputValue()).length > 10)
    await back()
  }
  await task('写广告文案')
  await click('换成我的商品')
  await page.getByPlaceholder('有图或链接时可以稍后补充').fill('云纹礼盒')
  await page.getByPlaceholder('粘贴公开商品链接，可选').fill('https://us.shop.example/box')
  await page.locator('dialog details summary').click()
  await page.getByPlaceholder('用于当地店铺').fill('Cloud Pattern Gift Box')
  await page.getByPlaceholder('美元').fill('40')
  await click('添加到素材库')
  const own = await el('营销文案').inputValue()
  assert.doesNotMatch(own, /VE(LA|-01)|handle|backpack/i)
  assert.match(own, /Cloud Pattern/)
  await shot('own-copy')
  await click('让豆包精修')
  let detail = await brief()
  assert.match(detail, /\$40\.00/)
  await el('切换市场').selectOption('DE')
  await click('让豆包精修')
  assert.doesNotMatch(await brief(), /Cloud Pattern|us\.shop|\$40|VE-01/)
  await el('切换市场').selectOption('US')
  assert.equal(await el('营销文案').inputValue(), own)
  await back()
  await task('算广告费上限')
  assert.equal(await el('每单实收').inputValue(), '')
  await el('每单实收').fill('40')
  await el('每单非广告成本').fill('25')
  await el('目标每单利润').fill('5')
  const str = await page.locator('.ad-coach').innerText()
  assert.match(str, /2.67/)
  assert.match(str, /\$10/)
  await click('返回首页')
  await task('7 天营销计划')
  await page.getByRole('checkbox', { name: /完成写三版/ }).click()
  await back()
  await task('写顾客邮件')
  await click('购后')
  await el('营销文案').fill('After delivery, take a look at the pattern.')
  await click('让豆包精修')
  assert.doesNotMatch(await brief(), /25[.,]00|预算分析/)
  await back()
  const archive = await dl('保存项目')
  assert.ok(archive.includes('After delivery'))
  assert.doesNotMatch(archive, /data:image/)
  await page.reload()
  await click('我的项目')
  await page
    .locator('input[accept=".json"]')
    .setInputFiles({ name: 'demo.json', mimeType: 'application/json', buffer: Buffer.from(archive) })
  await click('确认导入')
  await task('7 天营销计划')
  assert.equal(await page.getByRole('checkbox', { name: /完成写三版/ }).isChecked(), true)
  await back()
  await task('写顾客邮件')
  assert.match(await el('营销文案').inputValue(), /After delivery/)
  await back()
  await task('算广告费上限')
  assert.equal(await el('每单非广告成本').inputValue(), '25')
  assert.deepEqual(errors, [])
  console.log(
    'PASS  36 task entries, 4 goals, copy variants, localized product, safe screenshot, plan progress, profit, archive recovery, small screens',
  )
} finally {
  await b.close()
}
