import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { extras } from '../src/operations.js'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const p = await browser.newPage({ viewport: { width: 1090, height: 788 } })
const log = []
p.setDefaultTimeout(11000)
p.on('pageerror', (e) => {
  log.push(e.message)
  console.error('ERROR', e.message.slice(0, 135))
})
await mkdir('.scratch/capture', { recursive: true })
await p.route(/^https?:\/\//, (r) => r.abort())
const by = (name) => p.getByRole('button', { name, exact: true }).first()
const btn = (s) => by(s).click()
const home = () => btn('返回首页')
const css = (sel) => p.locator(sel)
const field = (s) => p.getByLabel(s, { exact: true })
const task = async (t) => {
  await css('button.od-search').click()
  await css('.od-find').getByText(t, { exact: true }).first().click()
  await css('.subhead').waitFor()
}
async function shot(id, w = 950, h = 790, fullPage = false) {
  await p.setViewportSize({ width: w, height: h })
  await p.screenshot({ path: '.scratch/capture/' + id + '.png', fullPage })
}
try {
  await p.goto(pathToFileURL(resolve('交付/跨境电商运营工作台预览.html')).href, {
    timeout: 45000,
    waitUntil: 'domcontentloaded',
  })
  await css('.od-hero').waitFor()
  await shot('home', 1120, 734, true)
  await shot('phone', 372, 810, true)
  await shot('home930', 930, 660, true)
  await btn('网店零售')
  await shot('shop', 901, 740, true)
  await btn('工厂接单')
  await field('产品名或商品链接').fill('云纹纸盒')
  await btn('制定计划')
  await shot('route')
  await p.getByText('确认谁会批量采购', { exact: false }).first().click()
  await shot('channels')
  await btn('回到计划')
  await css('.od-step input').first().check()
  await home()
  await shot('current')
  const tasks = [
    ...Object.values(extras).map((r) => r[0]),
    '写广告文案',
    '邀约达人',
    '算广告费上限',
    '写带货口播',
    '回复买家',
    '写顾客邮件',
    '优化商品页',
    '写开发信',
    '做广告短片',
    '热点雷达',
    '社媒运营',
    '获客复盘',
    '店铺上新',
    '3D 建模',
    '商品素材',
    '7 天营销计划',
    '规划广告投放',
    '筹备 TikTok Shop',
    '处理退款争议',
    '排查账号异常',
    '找同类商品和达人',
    '检查搜索曝光',
  ]
  for (const t of tasks) {
    await task(t)
    if (process.env.CAPTURE) await shot(t)
    const issues = []
    for (let w of [355, 620, 920]) {
      await p.setViewportSize({ width: w, height: 780 })
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (overflow > 1) issues.push([w, overflow])
    }
    if (issues.length) console.log('overflow', t, issues)
    await home()
  }
  console.log('Finished', tasks.length, 'routes')
  assert.equal(log.length, 0)
} finally {
  await browser.close()
}
