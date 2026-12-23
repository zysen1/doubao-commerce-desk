import assert from 'node:assert/strict'
import test from 'node:test'
import {
  amountString,
  estimate,
  marketMoney,
  prepareInputs,
  quotation,
  regions,
  scenarios,
  sheetFor,
} from '../src/economics.js'

const base = { price: '40', cost: '50', freight: '20', exchange: '7', fee: '10', ads: '4', target: '20' }
const product = { name: '紫色手袋', enName: 'Violet Bag', sku: 'BAG-2', facts: 'INTERNAL VALUE' }
test('retail profit, both acquisition ceilings and quote solve the same order', () => {
  const e = estimate(base)
  assert.equal(e.status, 'ok')
  assert.deepEqual([e.local, e.gross, e.charges, e.profit], [1000, 4000, 400, 2200])
  assert.deepEqual([e.adLimit, e.goalLimit, e.floorPrice, e.targetPrice], [2600, 1800, 1556, 2000])
  assert.equal(e.margin, 55)
  assert.equal(e.hitsGoal, true)
  const noAds = estimate({ ...base, ads: '0' })
  assert.equal(noAds.adLimit, e.adLimit)
  assert.equal(noAds.goalLimit, e.goalLimit)
  assert.ok(noAds.floorPrice < e.floorPrice)
})
test('factory quantities multiply production and packing, never freight or one-time fees', () => {
  const x = {
    price: '10',
    cost: '20',
    pack: '1',
    exchange: '7',
    freight: '560',
    setup: '140',
    units: '100',
    ads: '50',
    fixed: '20',
  }
  const e = estimate(x, 'US', 'factory')
  assert.equal(e.local, 40000)
  assert.equal(e.profit, 53000)
  assert.equal(e.floorPrice, 470)
  const smaller = estimate({ ...x, units: 50 }, 'US', 'factory')
  assert.equal(smaller.local, 25000)
  assert.equal(smaller.floorPrice, 640)
  assert.equal(smaller.profit, 18000)
  assert.equal(estimate(x, 'US', 'shop').units, 1)
})
test('buyer freight is revenue, commission minimum and creator commission have distinct bases', () => {
  const e = estimate({
    price: '20',
    cost: 0,
    exchange: 1,
    freight: 0,
    buyerFreight: '4',
    fee: 5,
    minimum: '2',
    payment: 2,
    partner: 10,
    reserve: 1,
    fixed: '1',
  })
  assert.equal(e.gross, 2400)
  assert.equal(e.charges, 200 + 48 + 200 + 24)
  assert.equal(e.profit, 1828)
  assert.equal(e.floorPrice, 0)
  const cheaper = estimate({ ...base, price: 9, minimum: 5 })
  assert.equal(cheaper.floorPrice, 1900)
  assert.equal(cheaper.targetPrice, 2375)
  assert.equal(cheaper.adLimit, null)
})
test('zero-cost, no-budget and impossible target conditions are explicit', () => {
  const noCost = estimate({ price: '1', cost: '0', freight: '0', exchange: '1', target: '20' })
  assert.equal(noCost.floorPrice, 0)
  assert.equal(noCost.targetPrice, 1)
  const noBudget = estimate({ ...base, price: '10', fee: '0' })
  assert.equal(noBudget.adLimit, 0)
  assert.equal(noBudget.goalLimit, null)
  assert.equal(noBudget.profit, -400)
  const impossible = estimate({ ...base, target: 80, fee: 20 })
  assert.equal(impossible.status, 'ok')
  assert.equal(impossible.targetPrice, null)
  assert.equal(impossible.goalLimit, null)
  assert.equal(quotation({ product, result: impossible, useTarget: true }), '')
})
test('FX rounds once per batch, not once per unit. Japan uses whole yen', () => {
  const yen = estimate(
    { price: '800', units: '3', cost: '1', freight: '0', exchange: '.048' },
    'JP',
    'factory',
  )
  assert.equal(yen.local, 63)
  assert.equal(yen.floorPrice, 21)
  assert.equal(marketMoney('JP', yen.gross), 'JP¥2,400')
  assert.equal(estimate({ ...base, price: '12.03' }, 'JP').status, 'invalid')
  assert.equal(estimate({ ...base, price: '12,04', fee: '8,5', exchange: '7,4' }, 'DE').price, 1204)
  assert.equal(estimate({ ...base, price: '１２．０４' }, 'GB').price, 1204)
})
test('bad or incomplete input never masquerades as a usable quotation', () => {
  for (const [name, bad] of [
    ['cost', '-1'],
    ['price', 0],
    ['exchange', '0'],
    ['exchange', '1e2'],
    ['payment', '8.555'],
    ['ads', '1,000.25'],
    ['target', '100'],
    ['reserve', true],
    ['buyerFreight', NaN],
    ['minimum', Infinity],
  ]) {
    const e = estimate({ ...base, [name]: bad })
    assert.equal(e.status, 'invalid', name)
    assert.equal(quotation({ product, result: e }), '')
  }
  for (const units of ['0', '1.5', '100001', '-4'])
    assert.equal(estimate({ ...base, units }, 'US', 'factory').status, 'invalid')
  for (const fee of ['99', '98.50']) assert.equal(estimate({ ...base, fee, partner: 2 }).status, 'invalid')
  assert.equal(estimate({ ...base, price: '' }).status, 'empty')
  assert.equal(
    estimate({ ...base, cost: '99999999', units: '100000', exchange: '0.000001' }, 'US', 'factory').status,
    'invalid',
  )
  assert.throws(() => estimate(base, 'ZZ'), /市场/)
  assert.equal(marketMoney('US', null), '—')
})
test('recommended prices are achievable and the immediately lower amount fails', () => {
  for (let i = 1; i <= 200; i++) {
    const market = Object.keys(regions)[i % 4]
    const mode = i % 3 ? 'shop' : 'factory'
    const inputs = {
      ...prepareInputs(mode, market),
      units: String(1 + (i % 17)),
      cost: (i * 0.271).toFixed(2),
      freight: String(i % 13),
      buyerFreight: String(i % 5),
      target: String(5 + (i % 35)),
      minimum: String(i % 6),
      payment: '1.27',
      partner: '7.24',
      reserve: '3.21',
      fee: String(i % 19),
    }
    const e = estimate(inputs, market, mode)
    const at = (amount) => estimate({ ...inputs, price: amountString(market, amount) }, market, mode)
    for (const [price, passes] of [
      [e.floorPrice, (v) => v.profit >= 0],
      [e.targetPrice, (v) => v.hitsGoal],
    ]) {
      if (price > 0) assert.ok(passes(at(price)), market + ' ' + i)
      if (price > 1) assert.ok(!passes(at(price - 1)), market + ' ' + i)
    }
  }
})
test('comparisons are independent edits and preserve currency precision', () => {
  const x = { ...base }
  const rows = scenarios(x, 'US', 'shop')
  assert.deepEqual(
    rows.map((r) => [r.result.price, r.result.freight, r.result.ads]),
    [
      [3600, 2000, 400],
      [4000, 2400, 400],
      [4000, 2000, 520],
    ],
  )
  assert.deepEqual(base, x)
  assert.equal(scenarios({ ...x, units: '5' }, 'US', 'factory').at(-1).result.units, 2)
  assert.equal(scenarios({ ...x, units: '1' }, 'US', 'factory').length, 2)
  assert.equal(scenarios({}, 'US', 'factory').length, 0)
})
test('manual profiles do not inherit example fees or example quotes', () => {
  const blank = sheetFor({ example: false, input: { price: '30' } }, 'shop', 'US')
  assert.equal(blank.input.fee, '')
  assert.equal(blank.input.cost, '')
  assert.equal(estimate(blank.input).status, 'empty')
  assert.equal(sheetFor({ channel: '__proto__' }, 'factory', 'US').channel, 'direct')
  assert.equal(sheetFor({ example: false, input: { cost: {} } }, 'shop', 'US').input.cost, '?')
  for (const mode of ['factory', 'shop'])
    for (const market of Object.keys(regions)) {
      const sample = sheetFor({}, mode, market)
      assert.equal(sample.example, true)
      assert.equal(estimate(sample.input, market, mode).status, 'ok')
    }
})
test('customer export includes only public terms, selected amount and actual order quantity', () => {
  const result = estimate(
    { ...base, units: 10, freight: '200', ads: '321.01', buyerFreight: '9.08' },
    'US',
    'factory',
  )
  const terms = {
    seller: 'New\nBrand',
    delivery: 'FCA Shenzhen',
    leadTime: '10 days',
    secret: 'COST SECRET',
    expiry: '2031-04-15',
  }
  const quote = quotation({ product, result, terms, example: false })
  assert.match(quote, /Violet Bag/)
  assert.match(quote, /Quantity\s+10/)
  assert.match(quote, /USD 409.08/)
  assert.match(quote, /FCA Shenzhen/)
  assert.match(quote, /2031-04-15/)
  assert.match(quote, /New Brand/)
  assert.doesNotMatch(quote, /INTERNAL VALUE|SECRET|321.01|profit|cost|margin|Sample only|CNY|undefined/i)
  const goal = quotation({ product, result, terms, useTarget: true })
  assert.ok(goal.includes('USD ' + amountString('US', result.targetPrice)))
  assert.match(goal, /Sample only/)
  assert.match(quotation({ product, result, language: 'zh' }), /示例试算/)
  assert.match(quotation({ product, result, language: 'de' }), /Nur als Beispiel/)
  assert.match(quotation({ product, result, language: 'ja' }), /試算例/)
})
