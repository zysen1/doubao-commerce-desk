import { chromium } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 964, height: 825 } })
  p.setDefaultTimeout(20000)
  const errs = []
  p.on('pageerror', (e) => {
    console.error(e)
    errs.push(e)
  })
  await p.goto(pathToFileURL(resolve('交付/跨境电商运营工作台预览.html')).href, {
    waitUntil: 'domcontentloaded',
  })
  const task = async (title) => {
    await p.locator('.od-search').click()
    await p.locator('.od-find').getByText(title, { exact: true }).first().click()
  }
  const btn = (name) => p.getByRole('button', { name, exact: true }).first().click()
  async function shot(key, width = 964) {
    await p.setViewportSize({ width, height: 860 })
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await p.screenshot({ path: '.scratch/' + key + '.png' })
    const extra = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (extra) console.log('overflow', key, extra)
  }
  await task('挑一个视频开头')
  await p.locator('button.sceneOpen').first().click()
  await shot('creative')
  await btn('交给豆包制作')
  await shot('send')
  await btn('关闭')
  await btn('返回首页')
  for (let k of ['3D 建模', '商品素材', '社媒运营', '店铺上新', '获客复盘', '热点雷达']) {
    await task(k)
    if (k === '3D 建模') await p.waitForTimeout(800)
    await shot(k)
    await shot(k + '-small', 355)
    await btn('返回首页')
    await p.setViewportSize({ width: 964, height: 860 })
  }
  await shot('live', 1110)
  await p.screenshot({ path: 'docs/工作台首页.png', fullPage: true })
  await shot('mobile', 377)
  await shot('wide', 1320)
  assert.equal(errs.length, 0)
} finally {
  await browser.close()
}
