// Only fixed, read-only operations are exposed. No user-supplied URL, query or credential.
export const VERSION = '2026-10'
export const LIMIT = 500
const BATCH = 100

const QUERIES = {
  orders: `query RecentOrders($first: Int!, $after: String, $filter: String!) {
    orders(first: $first, after: $after, query: $filter, sortKey: CREATED_AT, reverse: true) {
      nodes {
        id createdAt test cancelledAt displayFulfillmentStatus
        currentTotalPriceSet { shopMoney { currencyCode amount } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  productVariants: `query ActiveVariants($first: Int!, $after: String) {
    productVariants(first: $first, after: $after, query: "product_status:ACTIVE", sortKey: ID) {
      nodes { id inventoryQuantity inventoryItem { tracked } }
      pageInfo { hasNextPage endCursor }
    }
  }`,
}

// Only messages we wrote may reach the model. Network errors can contain headers and URLs.
export class ToolError extends Error {}

function verify(ok) {
  if (!ok) throw new ToolError('Shopify 数据不完整或格式有变，本次不输出推算值。请重试或导入后台报表。')
}

async function readPages(resource, variables, { env = process.env, request = fetch, signal } = {}) {
  const shop = env.SHOPIFY_SHOP?.trim().toLowerCase()
  const token = env.SHOPIFY_ACCESS_TOKEN?.trim()
  if (!shop || !token) {
    throw new ToolError(
      '尚未连接 Shopify。请由管理员在 MCP 进程环境配置授权，或从店铺后台导出报表。请勿在聊天中发送令牌。',
    )
  }
  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.myshopify\.com$/.test(shop) ||
    !/^[\x21-\x7e]{1,1024}$/.test(token)
  ) {
    throw new ToolError('请检查 MCP 环境中的店铺域名（店名.myshopify.com）和授权配置。')
  }
  const endpoint = `https://${shop}/admin/api/${VERSION}/graphql.json`
  const deadline = AbortSignal.timeout(20000)
  const abort = signal ? AbortSignal.any([signal, deadline]) : deadline
  const scope = resource === 'orders' ? 'read_orders' : 'read_products'
  const seen = new Set()
  const rows = []
  let pages = 0
  let after = null
  let hasMore = false
  do {
    pages++
    const response = await request(endpoint, {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: abort,
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({
        query: QUERIES[resource],
        variables: { ...variables, first: BATCH, after },
      }),
    })
    if (response.status === 429) throw new ToolError('Shopify 请求过于频繁，请稍后再试。')
    if ([401, 403].includes(response.status))
      throw new ToolError(`Shopify 授权不可用，请核对令牌及 ${scope} 权限。`)
    if (!response.ok) throw new ToolError('Shopify 暂时无法访问，请核对店铺域名并稍后重试。')
    const version = response.headers.get('x-shopify-api-version')
    if (version && version !== VERSION) throw new ToolError('Shopify 接口版本已变更，请更新 MCP 服务。')
    const body = await response.json()
    if (body.errors?.length) {
      if (body.errors.some((e) => e.extensions?.code === 'THROTTLED')) {
        throw new ToolError('Shopify 查询达到频率上限，请稍后再试。')
      }
      throw new ToolError(`Shopify 拒绝本次查询，请检查 ${scope} 权限或服务版本。`)
    }
    verify(!body.extensions?.search?.some((s) => s.warnings?.length))
    const page = body.data?.[resource]
    verify(Array.isArray(page?.nodes) && page.nodes.length <= BATCH)
    verify(typeof page.pageInfo?.hasNextPage === 'boolean')
    for (const row of page.nodes) {
      verify(typeof row?.id === 'string' && !seen.has(row.id))
      seen.add(row.id)
      rows.push(row)
    }
    hasMore = page.pageInfo.hasNextPage
    if (hasMore) {
      const cursor = page.pageInfo.endCursor
      verify(page.nodes.length && typeof cursor === 'string' && cursor.length && cursor !== after)
      after = cursor
    }
  } while (hasMore && pages * BATCH < LIMIT)
  return {
    rows,
    meta: {
      source: `Shopify Admin GraphQL ${VERSION}`,
      fetchedAt: new Date().toISOString(),
      scanned: rows.length,
      limit: LIMIT,
      truncated: hasMore,
      coverage: hasMore ? '仅返回部分记录，不能推算全店或所选期间总量。' : '已读完本次筛选可见的记录。',
    },
  }
}

// Shopify MoneyV2 uses decimal strings. Keep every decimal place, even across currencies.
function sumMoney(values) {
  const scale = Math.max(...values.map((v) => v.split('.')[1]?.length ?? 0))
  const total = values.reduce((sum, value) => {
    const [whole, fraction = ''] = value.split('.')
    return sum + BigInt(whole + fraction.padEnd(scale, '0'))
  }, 0n)
  const sign = total < 0n ? '-' : ''
  const digits = (total < 0n ? -total : total).toString().padStart(scale + 1, '0')
  return sign + (scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits)
}

export async function orders(days, options) {
  const end = Math.floor(Date.now() / 1000) * 1000
  const start = end - days * 86400000
  const from = new Date(start).toISOString()
  const until = new Date(end).toISOString()
  const filter = `created_at:>='${from}' AND created_at:<'${until}'`
  const { rows, meta } = await readPages('orders', { filter }, options)
  const amounts = new Map()
  const fulfillment = new Map()
  let excludedTest = 0,
    excludedCancelled = 0
  for (const row of rows) {
    const created = Date.parse(row.createdAt)
    verify(created >= start && created < end && typeof row.test === 'boolean')
    if (row.test) {
      excludedTest++
      continue
    }
    if (row.cancelledAt !== null) {
      verify(Number.isFinite(Date.parse(row.cancelledAt)))
      excludedCancelled++
      continue
    }
    const { currencyCode, amount } = row.currentTotalPriceSet?.shopMoney ?? {}
    const status = row.displayFulfillmentStatus
    verify(typeof amount === 'string' && /^-?\d{1,24}(?:\.\d{1,24})?$/.test(amount))
    verify(typeof currencyCode === 'string' && /^[A-Z]{3}$/.test(currencyCode))
    verify(typeof status === 'string' && /^[A-Z_]{1,60}$/.test(status))
    if (!amounts.has(currencyCode)) amounts.set(currencyCode, [])
    amounts.get(currencyCode).push(amount)
    fulfillment.set(status, (fulfillment.get(status) ?? 0) + 1)
  }
  return {
    ...meta,
    fromInclusive: from,
    untilExclusive: until,
    basis:
      '按创建时间倒序，滚动 UTC 时段。排除测试和取消订单。按店铺币种汇总当前订单金额，计入税、折扣和退货，包含未付款订单。实收、净销售额及利润需另核对。',
    excludedTest,
    excludedCancelled,
    orderCount: rows.length - excludedTest - excludedCancelled,
    currentOrderAmount: [...amounts].map(([currency, values]) => ({
      currency,
      amount: sumMoney(values),
      orders: values.length,
    })),
    fulfillment: Object.fromEntries(fulfillment),
  }
}

export async function inventory(threshold, options) {
  const { rows, meta } = await readPages('productVariants', {}, options)
  const alerts = []
  let untracked = 0,
    unavailable = 0,
    nonPositive = 0
  for (const row of rows) {
    verify(/^gid:\/\/shopify\/ProductVariant\/\d+$/.test(row.id))
    verify(typeof row.inventoryItem?.tracked === 'boolean')
    if (!row.inventoryItem.tracked) {
      untracked++
      continue
    }
    const quantity = row.inventoryQuantity
    if (quantity === null) {
      unavailable++
      continue
    }
    verify(Number.isSafeInteger(quantity))
    if (quantity <= 0) nonPositive++
    if (quantity <= threshold) alerts.push({ variantId: row.id.split('/').at(-1), quantity })
  }
  alerts.sort((a, b) => a.quantity - b.quantity)
  return {
    ...meta,
    basis:
      '按 ID 升序读取 ACTIVE 商品的款式。汇总跨地点可售库存，排除未跟踪和库存缺失的款式。低库存包含零库存和负库存，列出数量最低的前 20 款。',
    threshold,
    untracked,
    unavailable,
    measured: rows.length - untracked - unavailable,
    nonPositive,
    atOrBelowThreshold: alerts.length,
    lowest: alerts.slice(0, 20),
  }
}
