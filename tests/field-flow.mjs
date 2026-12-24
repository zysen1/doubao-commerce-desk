// Local acceptance run. Pass a private UTF-8 TSV (three verified public leads) and a private output folder.
// Only the benchmark listing, the vendor shipping policy and the USD/CNY reference rate use the network.
import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buffer } from 'node:stream/consumers'

const preview = new URL('../交付/跨境电商运营工作台预览.html', import.meta.url).href
const source = resolve(
  process.argv[2] || fileURLToPath(new URL('../.scratch/market-test.tsv', import.meta.url)),
)
const dir = resolve(process.argv[3] || fileURLToPath(new URL('../../交付/运营实测/', import.meta.url)))
const project = '美国定制折叠纸盒.json'
const leadTable = '美国潜在客户-可导入.tsv'
const name = '定制折叠纸盒'
const en = 'Custom Folding Cartons'
const checked = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' })
const website = 'https://urgentcustomboxes.com/collections/custom-folding-carton-boxes/'
const terms = 'https://urgentcustomboxes.com/contact-us/'
const fxUrl = 'https://api.frankfurter.dev/v2/providers/ecb/rate/USD/CNY'

const [header, ...tsv] = (await readFile(source, 'utf8'))
  .replace(/^\uFEFF/, '')
  .trimEnd()
  .split(/\r?\n/)
assert.equal(header, '公司\t官网\t匹配依据\t来源\t阶段\t下一步')
assert.equal(tsv.length, 3)
const firms = tsv.map((line) => {
  const fields = line.split('\t')
  assert.equal(fields.length, 6)
  const [company, url, evidence, origin, stage, action] = fields
  assert.ok(
    [company, url, evidence, origin, action].every((value) => value.trim() && !/^\s*[=+@-]/.test(value)),
  )
  assert.equal(new URL(url).protocol, 'https:')
  assert.equal(stage, '待核实')
  return { company, url, evidence, action }
})
assert.equal(new Set(firms.map((f) => f.company)).size, 3)

async function publicText(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(25000) })
  assert.equal(r.status, 200)
  return (await r.text())
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
}
const [catalog, policy] = await Promise.all([publicText(website), publicText(terms)])
const match = catalog.match(
  /500 boxes \$([\d.]+) per box 1,000 boxes \$([\d.]+) per box Straight tuck end, reverse tuck end and tuck top tab lock\. CMYK outside\. Final price depends on size and board\. Prices updated ([A-Za-z]+ \d{4})/i,
)
assert.ok(match, '请重新核对供应商的盒型、印刷方式、数量档及适用日期')
assert.match(policy, /free shipping on US orders/i)
const prices = [500, 1000].map((qty, i) => {
  const price = Number(match[i + 1])
  assert.ok(Number.isFinite(price) && price > 0)
  return { qty, price, total: price * qty }
})
const first = firms[0].company
const letter = `Subject: Folding carton supplier qualification

Hello ${first} team,

Does your team currently review international suppliers for custom printed folding cartons? If so, could you point me to your supplier qualification process?

For a first review, would you prefer an unprinted fit sample or a printed mockup? If you have a standard sample brief, it would help to know the inside dimensions, board grade and whether you use hand or automated packing.

Thank you for your time.`
const posts = [
  [
    'tiktok',
    'Will the flap stay closed?',
    'That last millimeter matters. Watch the top panel as the product goes in. A bow in the lid is a reason to revisit the fit before printing.',
    'What do you check on a first sample?',
    '0–2 秒，特写纸盒顶盖回弹。只拍真实试装结果。\n2–7 秒，侧拍空白盒装入实物，展示顶盖和插舌。\n7–12 秒，定格顶盖和尺子，标出需复核的尺寸。',
  ],
  [
    'youtube',
    'A folding carton fit check in three moves',
    'Measure the widest point of the product. Slide it into the blank without forcing it. Close the tuck flap and look for a bulge or excess movement.',
    'Test again with the actual insert in place.',
    '0–4 秒，卡尺拍摄产品最宽处。\n4–10 秒，不加速，示范试装。\n10–16 秒，加入内托，侧面复查，保留真实结果。',
  ],
  [
    'x',
    'Before you send a carton dieline',
    'Mark the glue flap, opening direction and inside dimensions. Fold a blank. Can you still see the front panel when the box is sitting on the shelf?',
    'Save a photo of the folded sample with the file.',
    '自制无品牌刀线，明确折线与裁线。\n拍折好后正面，遮挡识别码。',
  ],
  [
    'instagram',
    'One folding carton or a full case?',
    'A shelf carton holds a product. The outer case holds the packed cartons for shipping. Put them side by side, then label the inside measurements of each one.',
    'How many retail cartons go into your shipping case?',
    '拍零售折叠盒和运输外箱并排。\n分镜展示两种包装的内尺寸。\n俯拍装箱方式，标注实测每箱只数。',
  ],
  [
    'reddit',
    'How do you test folding cartons for a packing line?',
    'I’m comparing hand-fit checks with short line trials for tuck-end cartons. A hand check can catch a tight lid, but it might miss issues with feeding the flat blanks. What do you record during the first trial?',
    'I’d appreciate examples of checks that helped you catch a problem early.',
    '先阅读社区规则，确认可发讨论帖并按要求说明商业身份。\n不附营销链接，不索取私信或联系方式。',
  ],
  [
    'facebook',
    'Is that the same shade?',
    'Place a printed carton next to the approved color sample. Photograph both together in daylight and again under store lighting. A phone photo can flag a mismatch, but use the agreed physical reference for sign-off.',
    'What reference do you need from a buyer before approving color?',
    '获得授权后取同一套色样和纸盒。\n在两种光源下固定机位并锁定白平衡。\n两组照片注明光源，不加滤镜。',
  ],
  [
    'linkedin',
    'Why two folding carton quotes can be hard to compare',
    'A quote for 1,000 cartons might cover one design or four versions of 250. Before comparing unit prices, align the inside dimensions, board, print sides, finish and number of artwork versions. Ask for tooling, freight and proof costs on separate lines.',
    'Which line item do you always check first?',
    '画出单图 1,000 只与四图各 250 只的区别。\n配一张不含客户名称和金额的询价清单。',
  ],
]
await mkdir(dir, { recursive: true })
await writeFile(
  join(dir, leadTable),
  '\uFEFF' + [header + '\t市场', ...tsv.map((line) => line + '\tUS')].join('\r\n') + '\r\n',
)

const browser = await chromium.launch({ headless: true, channel: 'chrome' })
const failures = []
let page
async function fresh(width) {
  const ctx = await browser.newContext({
    acceptDownloads: true,
    viewport: { width, height: 830 },
    serviceWorkers: 'block',
    timezoneId: 'Asia/Shanghai',
  })
  await ctx.route(/^https?:\/\//, (route) =>
    route.request().url() === fxUrl && route.request().method() === 'GET' ? route.continue() : route.abort(),
  )
  page = await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('popup', (tab) => {
    failures.push('unexpected tab')
    tab.close().catch(() => {})
  })
  await page.goto(preview, { waitUntil: 'domcontentloaded', timeout: 45000 })
  await label('产品名或商品链接').waitFor()
}
const label = (n) => page.getByLabel(n, { exact: true })
const button = (n) => page.getByRole('button', { name: n, exact: typeof n === 'string' }).first()
const click = (n) => button(n).click()
async function download(n, file) {
  const [d] = await Promise.all([page.waitForEvent('download'), click(n)])
  const b = await buffer(await d.createReadStream())
  assert.equal(await d.failure(), null)
  if (file) await writeFile(join(dir, file), b)
  return b
}
const leads = async () => {
  await click(/找海外客户/)
  await page.getByText('导入客户名单', { exact: true }).click()
}
const calendar = () => page.locator('.od-rail').getByText('七天发布日历', { exact: true }).click()
const leadField = (n) =>
  page
    .locator('label.ld-field')
    .filter({ has: page.getByText(n, { exact: true }) })
    .locator('input,textarea,select')
async function research() {
  await page.locator('.od-search').click()
  await page.locator('.od-find').getByText('选品与竞品对比', { exact: true }).first().click()
}
try {
  await fresh(1080)
  await click('工厂接单')
  await label('产品名或商品链接').fill(name)
  await click('制定计划')
  await expect(label('英文品名')).toHaveValue(en)
  await click('确认并沿用')
  await click('补充或修改资料')
  await expect(page.getByPlaceholder('用于当地店铺')).toHaveValue(en)
  await page.getByPlaceholder('主要购买人群').fill('US contract packagers and packaging buyers')
  await click('保存修改')
  await click('返回首页')
  await research()
  await label('竞品关键词').fill('custom printed folding cartons')
  for (const [i, { qty, price, total }] of prices.entries()) {
    if (i) await click('竞品 2')
    await label('商品与规格').fill(`${qty} 只 · Urgent Custom Boxes · 插口折叠盒外侧四色印刷 · 单只价`)
    await label('售价').fill(String(price))
    await label('运费').fill('0')
    await label('商品链接').fill(website)
    await label('评论里的痛点和改进机会').fill(
      `同一供应商的数量档，${match[3]} 公开参考价，${checked} 核对。${qty} 只合计 $${total.toFixed(2)}，税费未确认，尺寸和纸板另核。美国订单免运费说明见 ${terms}`,
    )
  }
  const comparison = await download('导出对比', '美国同行报价对照.csv')
  await click('按我的成本算利润')
  if (await button('换成我的数据').isVisible()) await click('换成我的数据')
  await click('查参考汇率')
  await button('带入参考汇率').waitFor({ timeout: 22000 })
  const fx = (await page.locator('.ec-rate .ec-row').innerText()).match(
    /1 USD ≈ ([\d.]+) CNY · (\d{4}-\d{2}-\d{2})/,
  )
  assert.ok(fx)
  const rate = Number(fx[1])
  await click('带入参考汇率')
  await expect(label('1 USD 换人民币')).toHaveValue(String(rate))
  for (const f of ['单件生产成本', '整批运费', '对客单价']) await expect(label(f)).toHaveValue('')
  await click('返回首页')
  await leads()
  await page.locator('.ld-root input[type=file]').setInputFiles(join(dir, leadTable))
  await click('确认导入 3 家')
  await page.locator('.ld-customer').filter({ hasText: first }).click()
  await click('内部试算')
  const reference = prices[1]
  await label('同行参考单价').fill(String(reference.price))
  await label('参考件数').fill(String(reference.qty))
  await label('1 USD 换人民币').fill(String(rate))
  await label('参考来源').fill(website + ' · 外侧 CMYK 插口盒 · ' + checked + ' 核对 · ECB ' + fx[2])
  await expect(page.locator('.ec-results')).toContainText('$' + reference.total.toFixed(2))
  const ceiling = Math.floor(reference.total * rate * 100 + 1e-7) / 100
  await expect(page.locator('.ec-results')).toContainText(
    '¥' + ceiling.toLocaleString('zh-CN', { minimumFractionDigits: 2 }),
  )
  await click('回到客户，安排下一步')
  await expect(leadField('跟进阶段')).toHaveValue('待核实')
  const next = new Date(checked)
  next.setUTCDate(next.getUTCDate() + 4)
  while ([0, 6].includes(next.getUTCDay())) next.setUTCDate(next.getUTCDate() + 1)
  const followOn = next.toISOString().slice(0, 10)
  await leadField('下次联系').fill(followOn)
  await leadField('跟进记录').fill(
    checked +
      ' 官网线索，尚未联系。已按同行公开价内部试算。没有买家询价，待核对资格、纸板和内尺寸、出厂价及到仓运费。',
  )
  await leadField('可编辑草稿').fill(letter)
  await click('存草稿')
  await click('保存跟进')
  const contacts = await download('导出 3 家', '美国线索跟进.csv')
  await click('返回首页')
  await calendar()
  await label('第一天日期').fill(checked)
  for (const [i, [network, title, body, cta, shoot]] of posts.entries()) {
    await page.locator('.cw-grid button').nth(i).click()
    await label('选择当天平台').selectOption(network)
    await click('改文案')
    for (const [field, value] of Object.entries({ 标题: title, 正文: body, 结尾引导: cta, 准备步骤: shoot }))
      await page.getByRole('textbox', { name: field, exact: true }).fill(value)
    await click('完成改稿')
    await click('存草稿')
  }
  const week = await download('导出整周', '七天社媒草稿.csv')
  await click('返回首页')
  const snapshot = JSON.parse(await download('保存项目', project))
  assert.equal(snapshot.market, 'US')
  assert.equal(snapshot.mode, 'factory')
  assert.equal(snapshot.products.find((p) => p.id === snapshot.active)?.enName, en)
  const rows = snapshot.data['leads-' + snapshot.active + '-US'].items
  assert.equal(rows.length, 3)
  const scheduled = rows.find((x) => x.company === first)
  assert.equal(scheduled.next, followOn)
  assert.equal(scheduled.trial.reference.input.units, String(reference.qty))
  assert.equal(scheduled.trial.reference.input.price, String(reference.price))
  assert.equal(scheduled.trial.reference.input.exchange, String(rate))
  for (const { company, url, evidence, action } of firms) {
    const row = rows.find((x) => x.company === company)
    assert.ok(
      row &&
        row.stage === '待核实' &&
        !row.inquiry &&
        !row.quantity &&
        !row.price &&
        !row.contact &&
        !row.address,
    )
    for (const value of [url, evidence, action]) assert.ok(Object.values(row).includes(value))
  }
  const drafts = snapshot.drafts.filter((d) => d.sku === snapshot.active).reverse()
  assert.equal(drafts.length, 8)
  assert.ok(drafts[0].text.includes(first))
  for (const [, title] of posts) assert.ok(week.toString().includes(title))
  await page.context().close()
  await fresh(980)
  await click('我的项目')
  await page.locator('input[type=file][accept=".json"]').setInputFiles(join(dir, project))
  await click('确认导入')
  await expect(page.locator('.od-product')).toContainText(name)
  await research()
  assert.ok((await download('导出对比')).equals(comparison))
  await click('按我的成本算利润')
  await expect(label('1 USD 换人民币')).toHaveValue(String(rate))
  await click('返回首页')
  await leads()
  await click(/客户跟进\s*·\s*3/)
  assert.ok((await download('导出 3 家')).equals(contacts))
  await page.locator('.ld-customer').filter({ hasText: first }).click()
  await expect(leadField('下次联系')).toHaveValue(followOn)
  await click('内部试算')
  await expect(label('同行参考单价')).toHaveValue(String(reference.price))
  await expect(label('参考件数')).toHaveValue(String(reference.qty))
  await click('返回跟进')
  await click('保存跟进')
  await click('返回首页')
  await calendar()
  assert.ok((await download('导出整周')).equals(week))
  await click('返回首页')
  const restored = JSON.parse(await download('保存项目'))
  assert.deepEqual(restored.drafts.filter((d) => d.sku === restored.active).reverse(), drafts)
  assert.deepEqual(failures, [])
  await writeFile(
    join(dir, '开发信和社媒草稿.md'),
    '# 美国定制折叠纸盒 · 待审草稿\n\n未发送或发布。发信前核实企业接洽渠道，补齐真实发件人、公司、地址和退订方式。视频内容须按实物和试装结果复核。\n\n' +
      drafts.map((d) => '## ' + d.title + '\n\n' + d.text).join('\n\n') +
      '\n',
  )
  await writeFile(
    join(dir, '实测说明.md'),
    `# 美国市场 · 定制折叠纸盒

${checked} 在打包预览中以工厂身份建档，在空白浏览器环境导入项目后，逐字节核对竞品表、客户表和七天社媒表，核对参考汇率和 8 份草稿。没有联系企业、发帖或产生订单。

## 接着使用

在「我的项目」里导入同目录的「${project}」即可恢复。已有自己的项目时先备份。如果只需要这三条线索，在美国市场选择「找海外客户」里的「导入客户名单」，使用「${leadTable}」。两者选一个即可。

## 同行公开参考价

[Urgent Custom Boxes 价目表](${website}) 标注 ${match[3]}，两行来自同一美国供应商。插口折叠纸盒，外侧 CMYK 印刷，最终价随尺寸、纸板变化。[供应商说明](${terms}) 称美国订单免运费，税费待确认。[欧洲央行日参考汇率](${fxUrl}) 的数据日为 ${fx[2]}，1 美元折合 ${rate} 元人民币。

| 数量 | 美元/只 | 美元小计 | 折合人民币 |
| ---: | ---: | ---: | ---: |
${prices.map((p) => '| ' + p.qty + ' | ' + p.price.toFixed(2) + ' | ' + p.total.toFixed(2) + ' | ' + (p.total * rate).toFixed(2) + ' |').join('\n')}

这些是同行标价，不能据此认定成交价。请先确认客户纸盒内尺寸、纸板、表面处理、每款数量和收货邮编，再填写工厂实际成本及运费。项目的对客单价和利润均留空。

已为 ${first} 保存内部参考试算，核实日期定为 ${followOn}。届时先确认供应商准入和试样要求，没有设置自动外联。

## 供应关系待核实

${firms.map((f) => '- [' + f.company + '](' + f.url + ') ' + f.evidence + ' 下一步可' + f.action + '。').join('\n')}

开发信仅向第一家询问供应商准入流程。发布日历从纽约时间 ${checked} 开始，用于排稿。拍摄前需取得样品并确认素材使用权。
`,
  )
  console.log('Verified three US leads, two listing tiers, eight drafts and restored exports.', fx[2], rate)
} catch (error) {
  if (page && !page.isClosed()) console.error((await page.locator('body').innerText()).slice(-550))
  throw error
} finally {
  await browser.close()
}
