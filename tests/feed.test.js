import test from 'node:test'
import assert from 'node:assert/strict'
import { fetchLive, searchLinks, suggestVisual } from '../src/feed.js'

const NOW = Date.parse('2026-01-01T09:00:00Z')

function videos(...titles) {
  return Response.json({
    list: titles.map((title, index) => ({
      title,
      id: 'demo' + index + title.length,
      country: 'GB',
      language: 'en',
      created_time: NOW / 1000 - 3600,
      views_total: 1200,
      explicit: false,
    })),
  })
}

test('Browser feeds preserve source, scope, original time, metric and visual evidence', async (t) => {
  t.mock.method(Date, 'now', () => NOW)
  const mock = t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.cache, 'no-store')
    const { hostname, searchParams } = new URL(url)
    if (hostname === 'public.api.bsky.app') {
      return Response.json({
        trends: [
          {
            topic: 'a',
            displayName: 'Hiking in Europe',
            link: '//bad.example/',
            postCount: 0,
            startedAt: '2026-01-01T03:00:00+03:00',
          },
        ],
      })
    }
    assert.equal(hostname, 'api.dailymotion.com')
    assert.equal(searchParams.get('timeframe'), '172800')
    switch (searchParams.get('search')) {
      case 'bungee jumping':
        return videos('Bungee jump in May', 'Bungee Jump goes wrong', 'Bungee Cord Battery')
      case 'car stunt':
        return videos('Car stunt over the river', 'Car stunt level 50')
      case 'video transition':
        return videos('Smooth transition', 'Transition to clean energy')
      case 'unboxing':
        return videos('Perfume unboxing')
      default:
        assert.equal(searchParams.get('country'), 'gb')
        return videos('Hiking with friends', 'Hiking with friends')
    }
  })
  const report = await fetchLive('gb')
  assert.equal(mock.mock.callCount(), 6)
  assert.equal(report.items.length, 6)
  assert.ok(report.sources.every((s) => s.ok && s.count === 1))
  const sample = report.items.find((i) => i.visual === '蹦极回弹')
  assert.equal(sample.market, 'GLOBAL')
  assert.deepEqual(sample.matched, ['Bungee'])
  assert.equal(sample.metric, '1,200 播放')
  assert.equal(sample.published_at, '2026-01-01T08:00:00Z')
  assert.equal(sample.language, 'en')
  assert.equal(sample.freshness, 'recent')
  assert.ok(report.sources.every((s) => s.checked_at === '2026-01-01T09:00:00Z'))
  const social = report.items.find((i) => i.kind === 'social')
  assert.equal(social.metric, '0 帖')
  assert.equal(new URL(social.url).hostname, 'bsky.app')
  assert.equal(social.published_at, '2026-01-01T00:00:00Z')
  assert.equal(report.items.find((i) => i.source === 'Dailymotion').market, 'GB')
})

test('Browser localized searches keep direct links usable during partial failure', async (t) => {
  t.mock.method(Date, 'now', () => NOW)
  t.mock.method(globalThis, 'fetch', async (url) => {
    const term = new URL(url).searchParams.get('search')
    if (term === 'バンジージャンプ') return new Response('', { status: 429 })
    return videos('Bungee jumping downtown', 'Wrong result')
  })
  const report = await fetchLive('JP', ' 蹦极 ')
  assert.equal(report.search_term, 'バンジージャンプ')
  assert.equal(report.sources.length, 4)
  assert.match(report.sources[0].error, /429/)
  assert.equal(report.items.length, 1)
  assert.ok(report.links.some((link) => link.name === 'Reddit'))
  const direct = searchLinks('DE', '转场').find((r) => r.name === 'X')
  assert.equal(new URL(direct.url).searchParams.get('q'), 'Video Übergang')
  assert.throws(() => searchLinks('INVALID'))
  assert.equal(suggestVisual('スキー事故').visual, '')
  assert.equal(suggestVisual('New ski resort').visual, '雪线切换')
  assert.equal(suggestVisual('Trickier').visual, '')
  assert.equal(suggestVisual('What I Think About When I Think About Christmas | Movie clip').visual, '')
  assert.equal(suggestVisual('A holiday gift for the whole family').visual, '')
  assert.equal(suggestVisual('Holiday gift unboxing').visual, '一镜开箱')
})

test('Regional overview rejects wrong markets and missing, old or future source timestamps', async (t) => {
  t.mock.method(Date, 'now', () => NOW)
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('bsky.app'))
      return Response.json({
        trends: [
          { displayName: 'Unknown date' },
          { displayName: 'Old discussion', startedAt: '2025-11-29T10:20:00Z' },
        ],
      })
    const row = {
      title: 'A winter guide',
      id: 'de',
      language: 'EN',
      country: 'DE',
      created_time: NOW / 1000 - 100,
    }
    return Response.json({
      list: [
        row,
        { ...row, country: 'GB', id: 'gb', title: 'Wrong region' },
        { ...row, created_time: undefined },
        { ...row, created_time: NOW / 1000 - 172801 },
        { ...row, created_time: NOW / 1000 + 1 },
      ],
    })
  })
  const report = await fetchLive('DE')
  assert.deepEqual(
    report.items.map((i) => [i.market, i.language, i.title]),
    [['DE', 'en', 'A winter guide']],
  )
  assert.equal(report.sources[0].excluded_count, 3)
  assert.equal(report.sources[1].excluded_count, 2)
})

test('The latest search takes priority over popular historical content, without duplicate URLs', async (t) => {
  t.mock.method(Date, 'now', () => NOW)
  t.mock.method(globalThis, 'fetch', async (url) => {
    const fresh = { id: 'a', title: 'Bottle test', created_time: NOW / 1000 - 300 }
    return Response.json({
      list:
        new URL(url).searchParams.get('timeframe') === '172800'
          ? [fresh]
          : [
              { ...fresh, title: 'Bottle test with new title' },
              {
                id: 'b',
                title: 'Bottle Unboxing',
                created_time: NOW / 1000 - 7 * 86400,
                views_total: 123456789,
              },
              { id: 'c', title: 'Bottle test from last year', created_time: NOW / 1000 - 91 * 86400 },
            ],
    })
  })
  const report = await fetchLive('US', 'Bottle')
  assert.deepEqual(
    report.items.map((i) => [i.id, i.freshness]),
    [
      ['dm-a', 'recent'],
      ['dm-b', 'reference'],
    ],
  )
  assert.equal(report.sources[1].excluded_count, 1)
})

test('Browser timeout and unavailable data never produce simulated records', async (t) => {
  t.mock.method(globalThis, 'setTimeout', (cb, ms) => {
    assert.equal(ms, 5500)
    queueMicrotask(cb)
  })
  t.mock.method(
    globalThis,
    'fetch',
    async (_, { signal }) =>
      new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
  )
  const report = await fetchLive('US', '蹦极')
  assert.equal(report.items.length, 0)
  assert.equal(report.sources[0].error, '请求超时')
  assert.equal(report.sources[0].ok, false)
})

test(
  'Live public signals for four markets and product searches',
  { skip: process.env.RADAR_LIVE !== '1' },
  async () => {
    let retryAvailable = true
    for (const [market, query] of [
      ['US'],
      ['GB'],
      ['DE'],
      ['JP'],
      ['US', '水壶'],
      ['DE', '转场'],
      ['JP', '飞车'],
    ]) {
      const label = market + ' ' + (query || '概览')
      async function readAndCheck() {
        const report = await fetchLive(market, query)
        const sources = report.sources.map((s) => [s.name, s.market, s.error || s.count])
        console.log(label, sources)
        const detail = label + ' ' + JSON.stringify(sources)
        assert.ok(
          report.items.every((i) => i.url.startsWith('https://') && Date.parse(i.published_at) <= Date.now()),
          'Invalid URL or publication time: ' + detail,
        )
        if (!query)
          assert.ok(report.items.every((i) => i.freshness === 'recent'), 'Stale overview: ' + detail)
        return { report, detail }
      }
      let { report, detail } = await readAndCheck()
      // One live retry across all markets, only for a timed-out required regional source.
      if (
        retryAvailable &&
        !query &&
        !report.items.some((i) => i.market === market) &&
        report.sources.some((s) => s.market === market && s.error === '请求超时')
      ) {
        retryAvailable = false
        console.warn(label, '区域来源超时，重新请求一次')
        ;({ report, detail } = await readAndCheck())
      }
      assert.ok(report.items.length, 'No live results: ' + detail)
      if (!query)
        assert.ok(report.items.some((i) => i.market === market), 'No matching regional result: ' + detail)
    }
  },
)
