import test from 'node:test'
import assert from 'node:assert/strict'
import { demo, initial, validateProject } from '../src/domain.js'
import { resumeView } from '../src/resume-view.js'

const scope = { active: 'boxes', market: 'DE' }
const buyer = { id: 'b-1', productId: 'boxes', market: 'DE', company: 'Buyer 1', next: '', stage: '待核实' }
const detail = 'item:b-1'
const list = { ...scope, page: 'leads', entry: 'list', priceView: null }
const quote = { ...scope, page: 'profit', entry: null, priceView: { ...scope, view: detail } }
function project(fields = {}) {
  return validateProject({
    ...initial,
    ...scope,
    products: [demo, { ...demo, id: 'boxes' }],
    data: {
      'recent-boxes-DE': { page: 'leads' },
      'leads-boxes-DE': { items: [buyer], view: detail, ...fields },
      'leads-vela-DE': { items: [{ ...buyer, productId: 'vela', id: 'other' }] },
    },
  })
}

test('restores the active product and market, including from a snapshot without a route hint', () => {
  const s = project()
  const before = JSON.stringify(s)
  assert.equal(resumeView(initial).page, 'home')
  assert.deepEqual(resumeView(s), { ...list, entry: detail })
  assert.deepEqual(resumeView(s, { page: 'leads', entry: 'list' }), list)
  assert.equal(resumeView(s, { page: 'home' }).page, 'home')
  assert.equal(JSON.stringify(s), before)
})

test('only real screens can be reopened, and no modal, search, URL or command survives', () => {
  const s = project()
  for (const page of ['projects', 'route', 'ads', 'tiktokShop', 'studio', 'calendar', 'profit']) {
    const hint = { page, query: 'private', url: 'https://example.com', modal: { id: 'ask' }, entry: detail }
    assert.deepEqual(resumeView(s, hint), { ...scope, page, entry: null, priceView: null })
  }
  for (const page of ['ask', 'load', 'send', '__proto__', 'constructor', ['leads'], 1, false])
    assert.equal(resumeView(s, { page }).page, 'home')
  assert.deepEqual(resumeView(s, { page: 'import' }), list)
  assert.equal(resumeView(project({ items: [] }), { page: 'leads', entry: 'import' }).entry, 'find')
})

test('a scoped worksheet reopens on the same customer without copying customer data to the hint', () => {
  const s = project({ buffers: { [detail]: { ...buyer, notes: 'private' } } })
  const hint = resumeView(s, { page: 'profit', priceView: { ...quote.priceView, cost: '1.50' } })
  assert.deepEqual(hint, quote)
  assert.deepEqual(resumeView(s, JSON.parse(JSON.stringify(hint))), quote)
  assert.deepEqual(resumeView(s, { ...quote, page: 'leads' }), { ...list, entry: detail })
  assert.deepEqual(resumeView(project(), quote), { ...list, entry: detail })
})

test('a new inquiry can reopen its draft worksheet before assignment of an ID', () => {
  for (const view of ['inquiry', 'create']) {
    const s = project({ items: [], view, buffers: { [view]: { ...buyer, id: undefined, company: '' } } })
    const priceView = { ...scope, view }
    assert.equal(resumeView(s).entry, view)
    assert.deepEqual(resumeView(s, { page: 'profit', priceView }), { ...quote, priceView })
  }
})

test('a stale worksheet never jumps across customers, products or markets', () => {
  const s = project({ buffers: { [detail]: buyer } })
  for (const patch of [{ active: 'vela' }, { market: 'US' }]) {
    assert.deepEqual(resumeView(s, { ...quote, ...patch }), {
      ...scope,
      page: 'home',
      entry: null,
      priceView: null,
    })
    assert.deepEqual(resumeView(s, { ...quote, priceView: { ...quote.priceView, ...patch } }), list)
  }
  for (const patch of [{ id: 'other' }, { productId: 'vela' }, { market: 'US' }]) {
    assert.deepEqual(resumeView(project({ buffers: { [detail]: { ...buyer, ...patch } } }), quote), list)
    assert.deepEqual(resumeView(project({ items: [{ ...buyer, ...patch }] }), quote), list)
  }
  for (const view of ['item:other', '__proto__', 'item:../other', { id: 'b-1' }])
    assert.deepEqual(resumeView(s, { page: 'leads', entry: view }), list)
  assert.deepEqual(resumeView(project({ items: [], buffers: { [detail]: buyer } }), quote), {
    ...list,
    entry: 'find',
  })
})
