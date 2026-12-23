// Run with "node v3/tests/path-retail.mjs". Uses the packaged HTML and a fresh local browser context.
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { buffer } from 'node:stream/consumers'

const preview = new URL('../交付/跨境电商运营工作台预览.html', import.meta.url)
const image = fileURLToPath(new URL('../data/thumbnails/box.png', import.meta.url))
const original = await readFile(image)
const name = 'Miro Gift Box'
const title = 'One last detail before the party'
const caption = 'Tuck a note inside, then add the ribbon. "Open me last."'
const cta = 'Which ribbon would you choose?'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--disable-background-networking'],
})
try {
  const ctx = await browser.newContext({
    viewport: { width: 1050, height: 790 },
    acceptDownloads: true,
    serviceWorkers: 'block',
  })
  await ctx.route(/^https?:/i, (request) => request.abort())
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(8500)
  const button = (label) => page.getByRole('button', { name: label, exact: true })
  const click = (label) => button(label).click()
  const field = (label) => page.getByLabel(label, { exact: true })
  const home = () => click('返回首页')
  const openCalendar = () => page.locator('.od-rail').getByText('七天发布日历', { exact: true }).click()
  const pngBytes = (src) => Buffer.from(src.split(',')[1], 'base64')
  const download = async (label, extension) => {
    const [file] = await Promise.all([page.waitForEvent('download'), click(label)])
    try {
      assert.ok(file.suggestedFilename().endsWith(extension))
      assert.equal(await file.failure(), null)
      return await buffer(await file.createReadStream())
    } finally {
      await file.delete()
    }
  }

  await page.goto(preview.href, { waitUntil: 'domcontentloaded', timeout: 40000 })
  await click('网店零售')
  await page.locator('.od-start input[type=file]').setInputFiles(image)
  await page.locator('.od-image img').waitFor()
  await field('产品名或商品链接').fill(name)
  await click('制定计划')
  await page.locator('.od-summary').getByText(name, { exact: true }).waitFor()
  await page.getByText('先验证能不能赚钱', { exact: true }).waitFor()
  await home()
  await page.locator('.od-tile').getByText('开店与上架', { exact: true }).click()
  await page.locator('.od-find').getByText('制作商品图', { exact: true }).click()

  await click('社媒方图')
  await click('松石绿')
  await field('品牌').fill('Miro')
  await field('标题').fill('Make it personal')
  const png = await download('下载 PNG', '.png')
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(png.readUInt32BE(16), 1080)
  assert.equal(png.readUInt32BE(20), 1080)
  const rendered = await page.locator('.vi canvas').evaluate((canvas) => canvas.toDataURL('image/png'))
  assert.deepEqual(png, pngBytes(rendered))
  await click('存入素材库')
  await page.locator('.vi-images img').nth(1).waitFor()
  await home()
  await click('产品资料')
  const pictures = page.locator('.picture img')
  await pictures.nth(1).waitFor()
  assert.equal(await pictures.count(), 2)
  assert.deepEqual(pngBytes(await pictures.first().getAttribute('src')), original)
  assert.deepEqual(pngBytes(await pictures.last().getAttribute('src')), png)
  console.log('PASS  Retail product intake → PNG download → catalog retains original and finished image')

  await home()
  await openCalendar()
  await field('第一天日期').fill('2026-12-29')
  const platform = field('选择当天平台')
  const progress = field('手动标记发帖进度')
  assert.equal(await platform.inputValue(), 'tiktok')
  await platform.selectOption('instagram')
  await click('改文案')
  await page.getByRole('textbox', { name: '标题' }).fill(title)
  await page.getByRole('textbox', { name: '正文' }).fill(caption)
  await page.getByRole('textbox', { name: '结尾引导' }).fill(cta)
  await click('完成改稿')
  await progress.selectOption('稿件就绪')
  await click('存草稿')
  await platform.selectOption('x')
  assert.equal(await progress.inputValue(), '待准备')
  assert.ok(!(await page.locator('.cw-text').innerText()).includes(caption))
  await platform.selectOption('instagram')
  const checkDraft = async () => {
    assert.equal(await platform.inputValue(), 'instagram')
    assert.equal(await progress.inputValue(), '稿件就绪')
    for (const value of [title, caption, cta]) {
      await page.locator('.cw-text').getByText(value, { exact: true }).waitFor()
    }
  }
  await checkDraft()
  const csv = await download('导出整周', '.csv')
  // Exported fields can contain embedded line feeds. Only CRLF terminates a record.
  const rows = csv
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trim()
    .split('\r\n')
    .map((line) => [...line.matchAll(/"((?:[^"]|"")*)"(?:,|$)/g)].map((m) => m[1].replaceAll('""', '"')))
  assert.equal(rows.length, 8)
  assert.ok(rows.every((row) => row.length === rows[0].length))
  const first = Object.fromEntries(rows[0].map((key, i) => [key, rows[1][i]]))
  assert.equal(first.日期, '2026-12-29')
  assert.equal(rows.at(-1)[0], '2027-01-04')
  assert.equal(first.平台, 'Instagram Reels')
  assert.equal(first.标题, title)
  assert.equal(first.正文, caption)
  assert.equal(first.行动引导, cta)
  assert.equal(first['进度（手工）'], '稿件就绪')
  assert.ok(rows.slice(1).every((row) => row[rows[0].indexOf('商品')] === name))
  assert.doesNotMatch(csv.toString(), /VELA|保温壶|VE-01/)
  console.log(
    'PASS  Calendar channel switching → separate edits and status → seven-day CSV across year-end',
  )

  const archive = await download('保存项目', '.json')
  const s = JSON.parse(archive.toString())
  assert.equal(s.mode, 'shop')
  const p = s.products.find((x) => x.id === s.active)
  assert.equal(p.name, name)
  assert.equal(p.images.length, 2)
  assert.deepEqual(pngBytes(p.images[0]), original)
  assert.deepEqual(pngBytes(p.images[1]), png)
  assert.ok(s.drafts.some((d) => d.sku === s.active && d.text.includes(caption)))
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 40000 })
  await click('我的项目')
  await page.locator('input[accept=".json"]').setInputFiles({
    name: 'retail.json',
    mimeType: 'application/json',
    buffer: archive,
  })
  await click('确认导入')
  await openCalendar()
  await checkDraft()
  assert.deepEqual(await download('导出整周', '.csv'), csv)
  assert.deepEqual(errors, [])
  console.log('PASS  JSON round trip → original image, design, draft and identical calendar export')
} finally {
  await browser.close()
}
