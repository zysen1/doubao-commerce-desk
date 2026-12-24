import test from 'node:test'
import assert from 'node:assert/strict'
import { hasInquiry, leadTrial, pieceCount, referenceLimit } from '../src/lead-pricing.js'
import { estimate, quotation } from '../src/economics.js'

const row = {
  productId: 'fold-box',
  company: 'Buyer A',
  quantity: '1,000 pcs',
  currency: 'USD',
  price: '0.55',
  specs: '350 gsm',
  destination: 'New York',
  wanted: 'July 1',
  terms: 'FOB Shanghai',
  validity: '2027-05-01',
}

test('a company, source label, stage or public listing price does not confirm a real inquiry', () => {
  assert.equal(hasInquiry({ ...row, source: '客户来询', stage: '有询盘', inquiry: ' ' }), false)
  assert.equal(hasInquiry({ ...row, inquiryConfirmed: 'false' }), false)
  assert.equal(hasInquiry({ ...row, inquiry: 'Please quote 500 pieces.' }), true)
  assert.equal(hasInquiry({ ...row, inquiryConfirmed: true }), true)
})

test('internal reference shows gross first and a conservative all-in cap without inventing profit', () => {
  const input = { price: '0.55', units: '1000' }
  assert.equal(referenceLimit(input, 'US').gross, 55000)
  assert.equal(referenceLimit(input, 'US').cny, undefined)
  const { result, cny } = referenceLimit({ ...input, exchange: '6.7' }, 'US')
  assert.equal(cny, '3,685.00')
  assert.equal(result.profit, undefined)
  assert.deepEqual(result.missing, ['cost', 'freight'])
  assert.equal(quotation({ result }), '')
  assert.equal(referenceLimit({ price: '100', units: '3', exchange: '0.047899' }, 'JP').cny, '14.36')
  assert.equal(referenceLimit({ price: '0,55', units: '10', exchange: '7,2' }, 'DE').cny, '39.60')
})

test('no guessed amount for missing, invalid or mismatched units and currency precision', () => {
  for (const input of [{}, { price: '0' }, { units: '12 kg' }, { units: '1.5' }, { price: '0.005' }]) {
    const base = Object.keys(input).length ? { price: '1.5', units: '10' } : {}
    const value = referenceLimit({ ...base, ...input, exchange: '7.2' }, 'US')
    assert.equal(value.gross, undefined)
    assert.equal(value.cny, undefined)
  }
  assert.equal(referenceLimit({ price: '10', units: '50', exchange: '0' }, 'US').cny, undefined)
})

function withTrial(lead = row) {
  const { source, sheet } = leadTrial(lead, 'US')
  Object.assign(sheet.input, { freight: '200', exchange: '6.7', cost: '1.35' })
  return { ...lead, trial: { source, factory: { ...sheet, saved: [{ ...sheet }] } } }
}

test('only single whole piece counts fit the batch worksheet', () => {
  for (const [input, expected] of [
    ['1,000 pcs', '1000'],
    ['７５０件', '750'],
    ['100000', '100000'],
    ['25 units', '25'],
    ['500 Stück', '500'],
  ])
    assert.equal(pieceCount(input), expected)
  for (const input of [
    '0',
    '1,00',
    '100001 pcs',
    '500-1000',
    '500 pcs / 200 pcs',
    '4.5',
    '5 kg',
    '10 pairs',
    '3套',
  ])
    assert.equal(pieceCount(input), '')
})

test('carry confirmed details only, with no demo numbers, guessed terms or promised arrival dates', () => {
  const { sheet, warnings, summary } = leadTrial(row, 'US')
  assert.deepEqual(warnings, [])
  assert.match(summary, /New York/)
  assert.equal(sheet.example, false)
  assert.equal(sheet.input.units, '1000')
  assert.equal(sheet.input.price, '0.55')
  assert.equal(sheet.input.cost, '')
  assert.equal(sheet.input.exchange, '')
  assert.deepEqual(sheet.terms, {
    buyer: 'Buyer A',
    seller: '',
    details: '350 gsm',
    delivery: 'FOB Shanghai',
    expiry: '2027-05-01',
    leadTime: '',
    paymentTerms: '',
  })
})

test('do not invent an exchange, silently round a wholesale price or remove date qualifications', () => {
  for (const [market, currency, price] of [
    ['US', 'EUR', '1'],
    ['US', 'USD', '0.005'],
    ['JP', 'JPY', '7.01'],
  ]) {
    const { sheet, warnings } = leadTrial(
      { ...row, price, currency, validity: '2027-05-01 14:00 UTC' },
      market,
    )
    assert.equal(sheet.input.price, '')
    assert.equal(sheet.terms.expiry, '')
    assert.equal(warnings.length, 2)
  }
  assert.equal(leadTrial({ ...row, validity: '2027-02-29' }, 'US').sheet.terms.expiry, '')
  assert.equal(leadTrial({ ...row, specs: 'x'.repeat(181) }, 'US').sheet.terms.details, '')
})

test('another buyer, product or market cannot inherit private terms, costs or comparison slots', () => {
  const a = withTrial()
  a.trial.factory.terms.details = 'Confidential A'
  a.trial.factory.terms.paymentTerms = 'Net 90'
  const b = { ...a, company: 'Buyer B', price: '0.75', quantity: '50,000 pieces', specs: '280 gsm' }
  for (const [lead, market] of [
    [b, 'US'],
    [{ ...a, productId: 'jar' }, 'US'],
    [a, 'DE'],
  ]) {
    const { sheet, saved } = leadTrial(lead, market)
    assert.equal(sheet.input.cost, '')
    assert.equal(sheet.terms.details, lead.specs)
    assert.equal(sheet.terms.paymentTerms, '')
    assert.equal(saved, undefined)
  }
  const { sheet } = leadTrial(b, 'US')
  const result = estimate({ ...sheet.input, freight: '400', exchange: '6.8', cost: '1.28' }, 'US', 'factory')
  const quote = quotation({ result, terms: sheet.terms, example: false })
  assert.match(quote, /Buyer B/)
  assert.match(quote, /USD 37500.00/)
  assert.doesNotMatch(quote, /Buyer A|Confidential|Net 90/)
})

test('refresh unchanged links but preserve edited trial fields until a deliberate restore', () => {
  const lead = withTrial()
  lead.trial.factory.input.price = '0.88'
  lead.trial.factory.terms.details = 'Variant 81'
  const changed = { ...lead, quantity: '500件', price: '0.63', specs: '400 gsm' }
  const { sheet, restore, differences } = leadTrial(changed, 'US')
  assert.equal(sheet.input.units, '500')
  assert.equal(sheet.input.price, '0.88')
  assert.equal(sheet.terms.details, 'Variant 81')
  assert.deepEqual(differences, ['单价', '规格'])
  assert.equal(restore.input.price, '0.63')
  assert.equal(restore.terms.details, '400 gsm')
  assert.equal(restore.input.cost, '1.35')
  assert.equal(changed.trial.factory.input.units, '1000')
  assert.equal(changed.price, '0.63')
})

test('new inquiries can be named after pricing, saved, reopened, and kept apart', () => {
  const draft = withTrial({ ...row, company: '' })
  const restored = JSON.parse(JSON.stringify({ ...draft, company: 'New account', id: 'saved' }))
  const { sheet } = leadTrial(restored, 'US')
  assert.equal(sheet.terms.buyer, 'New account')
  assert.equal(sheet.input.cost, '1.35')
  assert.equal(leadTrial({ ...row, company: '' }, 'US').sheet.input.cost, '')
})

test('equivalent decimal formatting is not a price change', () => {
  const a = withTrial({ ...row, price: '0.70' })
  a.trial.factory.input.price = '0.7'
  assert.deepEqual(leadTrial(a, 'US').differences, [])
  a.trial.factory.input.price = '0.71'
  assert.deepEqual(leadTrial(a, 'US').differences, ['单价'])
})
