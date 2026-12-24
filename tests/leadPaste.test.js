import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'vite'

const server = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true },
})
const { parseLeads, leadsCSV } = await server.ssrLoadModule('/src/Leads.jsx')
await server.close()

const product = { id: 'card-stock', sku: 'FOLD-01' }
const parse = (text, existing = []) => parseLeads(text, product, 'US', existing)
const header = '公司\t官网\t匹配依据\t来源\t阶段\t下一步'
const entry = 'Acme\t[企业官网](https://acme.example/cartons)\t定制纸盒\t豆包公开调研\t待核实\t核实采购'
const table = [
  '| **公司** | 官网 | 匹配依据 | 来源 | 阶段 | 下一步 | 市场 |',
  '| :--- | --- | ---: | --- | --- | --- | --- |',
  '| **Acme** | [商品目录](https://acme.example/boxes_(fold)) | 彩盒 \\| 纸盒 | 官网 | 待核实 | 核对采购 | US |',
  '| West | <https://west.example> | 纸制品 | 官网 | 待核实 | 核对地区 | GB |',
].join('\n')
const fenced = (body, language = 'tsv') => ['```' + language, body, '```'].join('\n')
test('A single Markdown company table is recovered from a research reply and checked by market', () => {
  const report = parse('以下是我查到的两家企业。\n\n' + table + '\n请先核对企业官网。')
  assert.equal(report.items.length, 1)
  const [lead] = report.items
  assert.equal(lead.company, 'Acme')
  assert.equal(lead.evidence, '彩盒 | 纸盒')
  assert.equal(lead.site, 'https://acme.example/boxes_(fold)')
  assert.equal(lead.market, 'US')
  assert.equal(lead.todo, '核对采购')
  assert.match(report.issues[0], /GB.*美国/)
  assert.equal(parse(fenced(table, 'markdown')).items.length, 1)
})
test('A six-column TSV works alone, as a copied code block, or alongside non-table text', () => {
  const text = header + '\n' + entry
  for (const s of [
    text,
    '结果\n' + fenced(text, 'text') + '\n其他说明',
    fenced(text),
    fenced(text, ''),
    '可导入\n' + text + '\n请核对',
  ]) {
    const result = parse(s)
    assert.equal(result.items.length, 1)
    const lead = result.items[0]
    assert.equal(lead.site, 'https://acme.example/cartons')
    assert.equal(lead.stage, '待核实')
    assert.equal(lead.market, 'US')
    assert.equal(lead.source, '豆包公开调研')
    assert.equal(lead.evidence, '定制纸盒')
    assert.equal(lead.todo, '核实采购')
    assert.deepEqual(result.ignored, [])
  }
})
test('The seven-column reply keeps matching leads and flags the other market before deduplication', () => {
  const input = header + '\t市场\n' + entry + '\tJP\n' + entry + '\tUS'
  const report = parse('下面是企业调研结果。\n' + fenced(input) + '\n没有联系这些企业。')
  assert.equal(report.items.length, 1)
  assert.equal(report.items[0].market, 'US')
  assert.equal(report.issues.length, 1)
  assert.match(report.issues[0], /JP.*美国/)
})
test('Multiple customer tables are ambiguous, including separate and repeated TSV headers', () => {
  const text = header + '\n' + entry
  for (const s of [
    table + '\n\n' + fenced(text),
    fenced(text) + '\n' + fenced(text),
    table + '\n\n' + table,
    text + '\n' + text,
    text + '\n\n' + table,
  ]) {
    assert.throws(() => parse(s), /多张客户表/)
  }
  assert.throws(() => parse('结果\n```tsv\n' + text), /不完整/)
})
test('Imported markdown and TSV go through the same duplicate and do-not-contact checks', () => {
  const [prev] = parse(table).items
  assert.deepEqual(parse(fenced(header + '\n' + entry), [prev]).items, [])
  const report = parse(
    fenced(header + '\n' + entry + '\n' + entry.replace('Acme', 'Name B').replace('待核实', '不再联系')),
  )
  assert.equal(report.items.length, 0)
  assert.ok(report.issues.some((x) => /停联/.test(x)))
})
test('Quoted CSV and TSV preserve embedded Markdown, commas, tabs, escaped quotes and newlines', () => {
  const text = '测试, "样品"\n' + fenced(header + '\n' + entry) + '\n' + table
  const csv = leadsCSV([{ company: 'Acme, Inc', inquiry: text, stage: '有询盘' }])
  assert.equal(parse(csv).items[0].inquiry, text)
  const tsv = '公司\t询盘原文\nAcme\t"' + text.replaceAll('"', '""') + '"'
  assert.equal(parse(tsv).items[0].inquiry, text)
  assert.equal(
    parse(
      fenced(tsv, 'tsv')
        .replace(/^```tsv/, '~~~~tsv')
        .replace(/```$/, '~~~~'),
    ).items[0].inquiry,
    text,
  )
})
test('Website markup does not bypass the HTTPS and user-info checks', () => {
  const rows = [
    '[官网](http://acme.example)',
    '[官网](https://name:pwd@acme.example)',
    '[官网](javascript:noop())',
  ]
  const result = parse(
    header +
      '\n' +
      rows
        .map((x, i) =>
          entry.replace('[企业官网](https://acme.example/cartons)', x).replace('Acme', 'Acme' + i),
        )
        .join('\n'),
  )
  assert.equal(result.items.length, 0)
  assert.equal(result.issues.length, 3)
})

test('an explanatory footer is skipped without inventing an extra company', () => {
  const source = header + '\n' + entry + '\n以上只供参考，需核实采购意向。'
  const report = parse(source)
  assert.deepEqual(
    report.items.map((r) => r.company),
    ['Acme'],
  )
  assert.match(report.issues[0], /一列/)
  assert.equal(parse('公司\nAcme\nWest').items.length, 2)
})
