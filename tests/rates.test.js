import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchRate } from '../src/rates.js'
import { estimate, prepareInputs, regions } from '../src/economics.js'

const utcDate = (days = 0) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
const response = (row) => async () =>
  Response.json({ base: 'USD', quote: 'CNY', date: utcDate(), rate: 7.1234567, ...row })

test('reference prices use only the chosen currency pair and fit the worksheet', async () => {
  for (const [market, region] of Object.entries(regions)) {
    const base = region.currency
    const date = utcDate(-1)
    const fetchImpl = async (url, options) => {
      assert.equal(url, 'https://api.frankfurter.dev/v2/providers/ecb/rate/' + base + '/CNY')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.referrerPolicy, 'no-referrer')
      assert.equal(options.cache, 'no-store')
      assert.equal(options.redirect, 'error')
      return response({ base, date })()
    }
    const data = await fetchRate(market, { fetchImpl })
    assert.equal(data.market, market)
    assert.equal(data.base, base)
    assert.equal(data.quote, 'CNY')
    assert.equal(data.date, date)
    assert.equal(data.rate, 7.123457)
    assert.match(data.source, /ECB/)
    assert.ok(data.url.endsWith('?date=' + date))
    assert.ok(Date.parse(data.fetchedAt) <= Date.now())
    assert.equal(
      estimate({ ...prepareInputs('shop', market), exchange: String(data.rate) }, market).status,
      'ok',
    )
  }
})

test('invalid observations and unknown markets cannot fall back to demonstration values', async () => {
  for (const market of ['XX', '__proto__', 'constructor', ['US']])
    await assert.rejects(fetchRate(market, { fetchImpl: response({}) }), /支持的市场/)
  for (const row of [
    { base: 'GBP' },
    { quote: 'USD' },
    { date: utcDate(-5) },
    { date: utcDate(1) },
    { date: '2026-02-30' },
    { date: null },
    { date: 'not a date' },
    { rate: 0 },
    { rate: -2 },
    { rate: 10001 },
    { rate: 0.0000001 },
    { rate: '7.11' },
    { rate: null },
  ])
    await assert.rejects(fetchRate('US', { fetchImpl: response(row) }), /汇率/)
  await assert.rejects(fetchRate('US', { fetchImpl: response({ date: utcDate(-5) }) }), /旧汇率/)
  assert.equal((await fetchRate('US', { fetchImpl: response({ date: utcDate(-4) }) })).date, utcDate(-4))
})

test('offline, invalid JSON, HTTP errors, timeout and cancellation leave the sheet untouched', async () => {
  const offline = async () => {
    throw new Error('network down')
  }
  for (const fetchImpl of [
    offline,
    async () => new Response('<html>'),
    async () => new Response('', { status: 429 }),
  ])
    await assert.rejects(fetchRate('GB', { fetchImpl }), /手填/)
  const waiting = (_, { signal }) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  await assert.rejects(fetchRate('US', { fetchImpl: waiting, timeoutMs: 5 }), /超时/)
  const controller = new AbortController()
  const request = fetchRate('JP', { fetchImpl: waiting, signal: controller.signal })
  controller.abort()
  await assert.rejects(request, { name: 'AbortError' })
  await assert.rejects(fetchRate('JP', { fetchImpl: waiting, signal: controller.signal }), {
    name: 'AbortError',
  })
})

test(
  'live ECB reference is available for every supported market',
  { skip: process.env.RATES_LIVE !== '1' },
  async () => {
    await Promise.all(
      Object.keys(regions).map(async (market) => {
        const result = await fetchRate(market)
        assert.equal(result.base, regions[market].currency)
        assert.ok(result.rate > 0)
        assert.equal(result.quote, 'CNY')
        assert.ok(result.date <= utcDate())
      }),
    )
  },
)
