import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { inventory, orders, VERSION, LIMIT } from './shopify.mjs'

const entry = fileURLToPath(new URL('./server.mjs', import.meta.url))
const env = { SHOPIFY_SHOP: 'example.myshopify.com', SHOPIFY_ACCESS_TOKEN: 'test-only-placeholder' }

async function connect(t, args = [entry], environment = {}) {
  // Never inherit shop credentials from a developer's shell.
  const transport = new StdioClientTransport({ command: process.execPath, args, env: environment })
  const client = new Client({ name: 'merchant-desk-test', version: '1.0.0' })
  t.after(() => client.close())
  await client.connect(transport)
  return (name, args = {}) =>
    client.callTool({ name, arguments: args }).then((response) => {
      if (!response.isError)
        assert.deepEqual(JSON.parse(response.content[0].text), response.structuredContent)
      return response
    })
}

function page(resource, nodes, endCursor = null) {
  return Response.json(
    {
      data: { [resource]: { nodes, pageInfo: { hasNextPage: Boolean(endCursor), endCursor } } },
    },
    { headers: { 'X-Shopify-API-Version': VERSION } },
  )
}

function order(id, amount, currencyCode = 'USD', extra = {}) {
  return {
    id: 'gid://shopify/Order/' + id,
    test: false,
    createdAt: new Date(Date.now() - 60000).toISOString(),
    cancelledAt: null,
    displayFulfillmentStatus: 'FULFILLED',
    currentTotalPriceSet: { shopMoney: { currencyCode, amount } },
    ...extra,
  }
}

function variant(id, quantity, tracked = true) {
  return {
    id: 'gid://shopify/ProductVariant/' + id,
    inventoryQuantity: quantity,
    inventoryItem: { tracked },
  }
}

test('stdio discovers read-only tools, rejects unknown parameters and gives an actionable connection error', async (t) => {
  const client = new Client({ name: 'merchant-desk-test', version: '1.0.0' })
  t.after(() => client.close())
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [entry], env: {} }))
  const { tools } = await client.listTools()
  assert.deepEqual(
    tools.map((t) => t.name),
    ['merchant_fx_rate', 'shopify_orders', 'shopify_inventory'],
  )
  assert.ok(tools.every((t) => t.annotations.readOnlyHint && !t.inputSchema.additionalProperties))
  for (const name of ['shopify_orders', 'shopify_inventory']) {
    const result = await client.callTool({ name, arguments: {} })
    assert.equal(result.isError, true)
    assert.match(result.content[0].text, /尚未连接 Shopify/)
  }
  for (const [name, args] of [
    ['merchant_fx_rate', { market: 'AU' }],
    ['merchant_fx_rate', {}],
    ['shopify_orders', { days: 31 }],
    ['shopify_orders', { days: null }],
    ['shopify_inventory', { threshold: 2.5 }],
    ['shopify_inventory', { threshold: -1 }],
    ['shopify_orders', { token: 'hidden' }],
    ['shopify_inventory', { url: 'hidden' }],
    ['hidden', {}],
  ]) {
    const result = await client.callTool({ name, arguments: args })
    assert.equal(result.isError, true)
    assert.doesNotMatch(JSON.stringify(result), /hidden|尚未连接/)
  }
})

test('stdio returns aggregates and low-stock variant IDs from a simulated shop and forbids redirects', async (t) => {
  // Install an isolated synthetic transport in the test process, never in the shipped server.
  const fixture = `
    const VERSION = ${JSON.stringify(VERSION)}
    ${page.toString()}
    ${variant.toString()}
    ${order.toString()}
    globalThis.fetch = async (url, init) => {
      if (url !== 'https://example.myshopify.com/admin/api/' + VERSION + '/graphql.json'
        || init.method !== 'POST' || init.redirect !== 'error' || init.cache !== 'no-store'
        || init.headers['X-Shopify-Access-Token'] !== process.env.SHOPIFY_ACCESS_TOKEN) throw new Error()
      const { query, variables } = JSON.parse(init.body)
      if (!query.startsWith('query ') || /customer|email|phone|address|mutation/i.test(query)) throw new Error()
      if (query.includes('productVariants')) {
        if (!query.includes('product_status:ACTIVE')) throw new Error()
        return page('productVariants', [variant(7, -1), variant(8, 0, false), variant(9, null), variant(10, 5), variant(11, 6)])
      }
      if (!variables.filter.includes('created_at:>=') || !variables.filter.includes('created_at:<')) throw new Error()
      if (variables.after === null) return page('orders', [
        order(1, '0.10'), order(2, '100', 'JPY'), order(3, '50', 'USD', { test: true })
      ], 'continue')
      if (variables.after !== 'continue') throw new Error()
      return page('orders', [
        order(4, '0.2', 'USD', {displayFulfillmentStatus: 'UNFULFILLED'}),
        order(5, '100', 'USD', {cancelledAt: new Date().toISOString()})
      ])
    }
    await import(${JSON.stringify(new URL('./server.mjs', import.meta.url).href)})
  `
  const call = await connect(t, ['--input-type=module', '--eval', fixture], env)
  const results = [await call('shopify_orders'), await call('shopify_inventory')]
  assert.doesNotMatch(JSON.stringify(results), /test-only-placeholder|gid:|example\.myshopify\.com/)
  const [sales, stock] = results.map((r) => r.structuredContent)
  assert.equal(sales.scanned, 5)
  assert.equal(sales.excludedTest, 1)
  assert.equal(sales.excludedCancelled, 1)
  assert.equal(sales.orderCount, 3)
  assert.equal(Date.parse(sales.untilExclusive) - Date.parse(sales.fromInclusive), 7 * 86400000)
  assert.deepEqual(sales.currentOrderAmount, [
    { currency: 'USD', amount: '0.30', orders: 2 },
    { currency: 'JPY', amount: '100', orders: 1 },
  ])
  assert.deepEqual(sales.fulfillment, { FULFILLED: 2, UNFULFILLED: 1 })
  assert.equal(stock.truncated, false)
  assert.equal(stock.unavailable, 1)
  assert.equal(stock.untracked, 1)
  assert.equal(stock.measured, 3)
  assert.equal(stock.nonPositive, 1)
  assert.deepEqual(stock.lowest, [
    { variantId: '7', quantity: -1 },
    { variantId: '10', quantity: 5 },
  ])
})

test('shop domain cannot redirect a credential to an arbitrary URL', async () => {
  for (const host of [
    'example.myshopify.com/path',
    'example.myshopify.com.evil.invalid',
    'other.example.myshopify.com',
    'example.myshopify.com:8443',
    'https://example.myshopify.com',
    'evil@example.myshopify.com',
    '-evil.myshopify.com',
    'example.myshopify.com\nx',
  ]) {
    let called = false
    await assert.rejects(
      inventory(5, {
        env: { ...env, SHOPIFY_SHOP: host },
        request: () => {
          called = true
        },
      }),
      /店铺域名/,
    )
    assert.equal(called, false)
  }
})

test('stdio keeps network errors containing private headers out of the result', async (t) => {
  const fixture = `
    globalThis.fetch = async (url, init) => { throw new Error(JSON.stringify(init.headers)) }
    await import(${JSON.stringify(new URL('./server.mjs', import.meta.url).href)})
  `
  const call = await connect(t, ['--input-type=module', '--eval', fixture], env)
  const result = await call('shopify_orders')
  assert.equal(result.isError, true)
  assert.doesNotMatch(JSON.stringify(result), /test-only-placeholder|X-Shopify-Access-Token/)
})

test('API error text, partial data, invalid money and out-of-window rows do not become merchant facts', async () => {
  const secret = 'do-not-echo'
  for (const request of [
    () => Response.json({ errors: [{ message: secret }] }),
    () => Response.json({ data: { orders: null } }),
    () => new Response(secret, { status: 403 }),
    () => new Response(secret, { status: 429 }),
    () => page('orders', [order(1, 'bad')]),
    () => page('orders', [order(1, '1', 'USD', { createdAt: '1990-01-01' })]),
    () => page('orders', [order(1, '1'), order(1, '2')]),
    () => page('orders', [], 'bad-cursor'),
  ]) {
    await assert.rejects(
      orders(7, { env, request }),
      (e) => /Shopify/.test(e.message) && !e.message.includes(secret),
    )
  }
})

test('handles incomplete windows and truncates only the itemized alert list', async () => {
  let nextId = 0
  const result = await inventory(0, {
    env,
    request: (url, init) =>
      page(
        'productVariants',
        Array.from({ length: JSON.parse(init.body).variables.first }, () => variant(++nextId, -nextId)),
        String(nextId),
      ),
  })
  assert.equal(result.scanned, LIMIT)
  assert.equal(result.atOrBelowThreshold, LIMIT)
  assert.equal(result.truncated, true)
  assert.equal(result.lowest.length, 20)
  assert.equal(result.lowest[0].quantity, -LIMIT)
})

test('stdio fetches a dated public exchange rate', { skip: process.env.MCP_LIVE !== '1' }, async (t) => {
  const call = await connect(t)
  const result = await call('merchant_fx_rate', { market: 'US' })
  assert.ok(!result.isError, result.content[0].text)
  const quote = result.structuredContent
  assert.equal(quote.base, 'USD')
  assert.equal(quote.quote, 'CNY')
  assert.ok(quote.rate > 0 && Date.parse(quote.date) <= Date.parse(quote.fetchedAt))
  assert.match(quote.url, /^https:/)
  t.diagnostic(
    `${quote.source} · ${quote.base}/${quote.quote} ${quote.rate} · ${quote.date} · fetched ${quote.fetchedAt}`,
  )
})
