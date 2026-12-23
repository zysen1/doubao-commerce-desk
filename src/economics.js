// Prices use the market's smallest currency units. Yuan expenses use fen.
// All multiplication and division involving rates use exact integer arithmetic.
export const regions = {
  US: { currency: 'USD', precision: 2, rate: '7.2', retail: '39.90', batch: '10.50', ad: '6.50', lead: '50' },
  GB: { currency: 'GBP', precision: 2, rate: '9.1', retail: '32', batch: '8.60', ad: '5', lead: '40' },
  DE: { currency: 'EUR', precision: 2, rate: '7.8', retail: '36.90', batch: '9.80', ad: '6', lead: '45' },
  JP: { currency: 'JPY', precision: 0, rate: '0.048', retail: '5900', batch: '1560', ad: '960', lead: '7300' },
}

export const channels = {
  other: { name: '自定义渠道', note: '找一张已结算订单，逐项核对实际扣款。运费只算卖家实际承担的费用。' },
  amazon: {
    name: 'Amazon',
    note: '按类目核对佣金和最低收费。FBA 配送、入仓和仓储费用按单分摊，别在运费里重复填。',
    url: 'https://sell.amazon.com/pricing/estimate',
  },
  shopify: {
    name: 'Shopify',
    note: '先查所用支付方式是否另收平台交易费，再填收款手续费。换汇费已计入到手汇率时不要重复填。',
    url: 'https://help.shopify.com/en/manual/international/pricing/fees',
  },
  site: {
    name: '自建独立站',
    note: '支付通道可能同时收比例费和单笔固定费。域名、插件和服务器可按预计订单量分摊。',
    url: 'https://stripe.com/payments/pricing',
  },
  tiktok: {
    name: 'TikTok Shop',
    note: '分别核对平台费、达人佣金和自投广告。物流补贴从实际物流支出中扣除，寄样成本按预期成交摊销。',
    url: 'https://seller-us.tiktok.com/university/essay?knowledge_id=2163045977507636&lang=en',
  },
  etsy: {
    name: 'Etsy',
    note: '刊登费按成交分摊，支付费另填。只有归因订单才计站外广告费，建议另存一版有广告的方案。',
    url: 'https://www.etsy.com/legal/fees/',
  },
  direct: {
    name: '工厂直供',
    note: '按一次实际发货的数量分摊费用。先确认交货地、贸易条款、运费和关税各由谁承担。',
    url: 'https://www.trade.gov/pro-forma-invoice',
  },
}

export const numberKeys = [
  'price',
  'units',
  'cost',
  'freight',
  'exchange',
  'fee',
  'ads',
  'target',
  'pack',
  'setup',
  'payment',
  'minimum',
  'fixed',
  'partner',
  'reserve',
  'buyerFreight',
]
export const quoteKeys = ['seller', 'buyer', 'delivery', 'paymentTerms', 'leadTime', 'expiry', 'details']
export const text = (value, limit = 140) =>
  ['string', 'number'].includes(typeof value)
    ? String(value)
        .replace(/[\s\u0000-\u001f]+/gu, ' ')
        .trim()
        .slice(0, limit)
    : ''

export function prepareInputs(mode, market, example = true) {
  if (!Object.hasOwn(regions, market)) throw new Error('请选择支持的市场')
  const region = regions[market],
    batch = mode === 'factory'
  const data = Object.fromEntries(numberKeys.map((k) => [k, '']))
  return example
    ? {
        ...data,
        price: batch ? region.batch : region.retail,
        units: batch ? '500' : '1',
        cost: batch ? '40' : '62',
        freight: batch ? '2400' : '58',
        exchange: region.rate,
        fee: batch ? '0' : '10',
        ads: batch ? region.lead : region.ad,
        target: '20',
        pack: batch ? '2' : '4',
        setup: batch ? '600' : '',
        payment: batch ? '1' : '2',
        reserve: batch ? '' : '2',
      }
    : data
}

// Project imports are not trusted. Never mix missing manual costs with example defaults.
export function sheetFor(source, mode, market) {
  const sample = source?.example !== false
  const input = prepareInputs(mode, market, sample)
  for (const k of numberKeys) {
    const value = source?.input?.[k]
    if (value != null)
      input[k] = ['string', 'number'].includes(typeof value) ? String(value).slice(0, 26) : '?'
  }
  const channel =
    typeof source?.channel === 'string' && Object.hasOwn(channels, source.channel)
      ? source.channel
      : mode === 'factory'
        ? 'direct'
        : 'other'
  const terms = Object.fromEntries(
    quoteKeys.map((k) => [k, typeof source?.terms?.[k] === 'string' ? source.terms[k].slice(0, 180) : '']),
  )
  return { input, channel, example: sample, terms }
}

const ceilDiv = (n, d) => (n <= 0n ? n / d : (n + d - 1n) / d)
const largest = 999999999999999n
const max = (...xs) => xs.reduce((a, b) => (a > b ? a : b))
const pct = 10000n

function parseAmount(value, decimals, limit, comma) {
  if (!['string', 'number'].includes(typeof value)) return value == null ? null : undefined
  let s = String(value).normalize('NFKC').trim()
  if (comma) s = s.replace(',', '.')
  if (!s) return null
  if (s.length > 25 || !(decimals ? /^(?:\d+(?:\.\d*)?|\.\d+)$/ : /^\d+$/).test(s)) return undefined
  const [integer, fraction = ''] = s.split('.')
  if (fraction.length > decimals) return undefined
  const amount = BigInt((integer || '0') + fraction.padEnd(decimals, '0'))
  return amount <= limit ? amount : undefined
}

export function marketMoney(market, minor) {
  if (minor == null || !Number.isFinite(Number(minor))) return '—'
  const { currency, precision } = regions[market]
  const value = Number(minor) / 10 ** precision
  const number = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
  })
  return (
    (value < 0 ? '−' : '') +
    { USD: '$', GBP: '£', EUR: '€', JPY: 'JP¥' }[currency] +
    number.format(Math.abs(value))
  )
}
export function amountString(market, minor) {
  const digits = regions[market].precision
  return (minor / 10 ** digits).toFixed(digits)
}

export function estimate(input, market = 'US', mode = 'shop') {
  if (!Object.hasOwn(regions, market)) throw new Error('请选择支持的市场')
  const { currency, precision } = regions[market]
  const batch = mode === 'factory'
  const moneyScale = 10n ** BigInt(precision)
  const errors = {},
    missing = []
  const rateKeys = ['fee', 'target', 'payment', 'partner', 'reserve']
  const yuanKeys = ['cost', 'pack', 'freight', 'setup']
  const required = ['price', 'cost', 'freight', 'exchange', ...(batch ? ['units'] : [])]
  const raw = {}
  for (const k of numberKeys) {
    if (k === 'units' && !batch) {
      raw.units = 1n
      continue
    }
    const isRate = rateKeys.includes(k)
    const digits = k === 'units' ? 0 : k === 'exchange' ? 6 : isRate || yuanKeys.includes(k) ? 2 : precision
    const limit =
      k === 'units'
        ? 100000n
        : k === 'exchange'
          ? 10000000000n
          : isRate
            ? 9999n
            : 99999999n * 10n ** BigInt(digits)
    const n = parseAmount(input?.[k], digits, limit, market === 'DE')
    if (n === undefined)
      errors[k] = isRate
        ? '填 0 至 99.99，最多两位小数'
        : k === 'units'
          ? '填 1 至 100000 的整数'
          : k === 'exchange'
            ? '最多 6 位小数，不超过 10000'
            : digits
              ? '限非负金额，最多 8 位整数、2 位小数'
              : '填不超过 8 位的非负整数'
    else if (n === null && required.includes(k)) missing.push(k)
    else if (n === 0n && ['price', 'units', 'exchange'].includes(k)) errors[k] = '须大于 0'
    raw[k] = n ?? 0n
  }
  const {
    units,
    price,
    exchange,
    cost,
    pack,
    freight,
    setup,
    ads,
    buyerFreight,
    fixed,
    fee,
    minimum,
    payment,
    reserve,
    partner,
    target,
  } = raw
  const shared = payment + reserve
  if (shared + partner + fee >= pct) errors.fee = '抽佣、支付、达人和损耗合计须低于 100%'
  const base = { market, currency, mode, batch, errors, missing }
  if (Object.keys(errors).length || missing.length)
    return { ...base, status: Object.keys(errors).length ? 'invalid' : 'empty' }
  const goodsYuan = (cost + pack) * units
  const yuan = goodsYuan + freight + setup
  // One currency conversion on the entire order. Round the cost up once, not per unit.
  const convert = (fen) => ceilDiv(fen * moneyScale * 1000000n, 100n * exchange)
  const local = convert(yuan)
  const gross = price * units + buyerFreight
  const proportional = (order, merchandise) =>
    ceilDiv(max(order * fee, minimum * pct) + order * shared + merchandise * partner, pct)
  const charges = proportional(gross, price * units)
  const nonAd = local + charges + fixed
  const beforeAd = gross - nonAd
  const profit = beforeAd - ads
  if (max(gross, nonAd + ads, yuan) > largest)
    return { ...base, status: 'invalid', errors: { exchange: '总额过大，请核对汇率或拆成更小的批次' } }
  const targetAllowance = beforeAd - ceilDiv(gross * target, pct)
  function threshold(goal) {
    if (shared + partner + fee + goal >= pct) return null
    // A minimum channel fee and a percentage fee form two pricing floors.
    // Check both. Approval is based on the profit after rounding the order fee up.
    const boundary = (basis, minimumCharge) =>
      ceilDiv(
        (local + fixed + ads + minimumCharge) * pct - buyerFreight * (pct - shared - basis - goal),
        units * (pct - shared - basis - partner - goal),
      )
    let quote = max(goal ? 1n : 0n, boundary(fee, 0n), boundary(0n, minimum))
    for (; quote * units + buyerFreight <= largest; quote++) {
      const sales = quote * units + buyerFreight
      const left = sales - proportional(sales, quote * units) - fixed - local - ads
      if (left * pct >= goal * sales) return Number(quote)
    }
    return null
  }
  const details = {
    units,
    price,
    buyerFreight,
    gross,
    goodsYuan,
    yuan,
    local,
    freight,
    setup,
    fixed,
    ads,
    charges,
    nonAd,
    beforeAd,
    profit,
    targetAllowance,
  }
  return {
    ...base,
    status: 'ok',
    ...Object.fromEntries(Object.entries(details).map(([k, n]) => [k, Number(n)])),
    margin: (Number(profit) * 100) / Number(gross),
    goal: Number(target) / 100,
    adLimit: beforeAd < 0n ? null : Number(beforeAd),
    goalLimit: targetAllowance < 0n ? null : Number(targetAllowance),
    floorPrice: threshold(0n),
    targetPrice: threshold(target),
    hitsGoal: profit * pct >= gross * target,
    feeRate: Number(shared + partner + fee) / 100,
    goodsLocal: Number(convert(goodsYuan)),
    totalLogistics: Number(local - convert(goodsYuan)),
  }
}

export function scenarios(input, market, mode) {
  const base = estimate(input, market, mode)
  if (base.status !== 'ok') return []
  const cases = [
    ['售价打九折', 'price', amountString(market, Math.floor((base.price * 9 + 5) / 10))],
    ['运费涨 20%', 'freight', (Math.round(base.freight * 1.2) / 100).toFixed(2)],
    base.batch
      ? ['批量减半取整', 'units', String(Math.floor(base.units / 2))]
      : ['获客费涨 30%', 'ads', amountString(market, Math.round(base.ads * 1.3))],
  ]
  return cases
    .filter(([, k, value]) => Number(value) !== Number(String(input[k] ?? '').replace(',', '.')))
    .map(([label, k, value]) => {
      const changed = { ...input, [k]: value }
      return { label, input: changed, result: estimate(changed, market, mode) }
    })
    .filter((row) => row.result.status === 'ok')
}

const labels = {
  en: [
    'Indicative quotation',
    'Sample only • not an offer',
    'Product',
    'Quantity',
    'Unit price',
    'Separate shipping charge',
    'Order total',
    'Delivery terms and named place',
    'Payment terms',
    'Lead time',
    'Valid through',
    'Subject to confirmation',
    'Taxes and duties require separate confirmation.',
    'Seller',
    'Buyer',
    'Specifications',
  ],
  zh: [
    '参考报价单',
    '示例试算，不能作为正式要约',
    '商品',
    '数量',
    '单价',
    '另收运费',
    '订单合计',
    '交付条款与地点',
    '付款条件',
    '交期',
    '有效期至',
    '待确认',
    '税费和关税承担方式另行确认。',
    '供方',
    '买方',
    '规格',
  ],
  de: [
    'Unverbindliches Angebot',
    'Nur als Beispiel, kein verbindliches Angebot',
    'Produkt',
    'Stückzahl',
    'Stückpreis',
    'Zusätzliche Versandkosten',
    'Gesamtbetrag',
    'Lieferbedingungen und Lieferort',
    'Zahlungsbedingungen',
    'Lieferzeit',
    'Gültig bis',
    'Noch zu bestätigen',
    'Steuern und Zölle sind gesondert zu klären.',
    'Verkäufer',
    'Käufer',
    'Spezifikation',
  ],
  ja: [
    '参考見積書',
    '試算例です。正式な見積もりではありません。',
    '商品',
    '数量',
    '単価',
    '別途送料',
    '合計金額',
    '引渡条件・場所',
    '支払条件',
    '納期',
    '有効期限',
    '要確認',
    '税金・関税の負担は別途ご確認ください。',
    '販売者',
    '購入者',
    '仕様',
  ],
}

// Deliberate allowlist for customer-facing exports. Never serialize the private calculation.
export function quotation({
  product,
  result,
  terms = {},
  example = true,
  language = 'en',
  useTarget = false,
}) {
  if (result?.status !== 'ok') return ''
  const selected = useTarget ? result.targetPrice : result.price
  if (!Number.isSafeInteger(selected) || selected <= 0) return ''
  const local = typeof language === 'string' && Object.hasOwn(labels, language) ? labels[language] : labels.en
  const line = (index, value) => local[index] + '    ' + (text(value, 180) || local[11])
  const price = (n) => result.currency + ' ' + amountString(result.market, n)
  const name = text(language === 'zh' ? product?.name : product?.enName) || text(product?.name)
  return [
    local[0],
    example ? local[1] : null,
    '',
    text(terms?.seller) ? line(13, terms.seller) : null,
    text(terms?.buyer) ? line(14, terms.buyer) : null,
    line(2, name),
    text(product?.sku) ? 'SKU    ' + text(product.sku) : null,
    text(terms?.details) ? line(15, terms.details) : null,
    line(3, result.units),
    line(4, price(selected)),
    line(5, price(result.buyerFreight)),
    line(6, price(selected * result.units + result.buyerFreight)),
    '',
    line(7, terms?.delivery),
    line(8, terms?.paymentTerms),
    line(9, terms?.leadTime),
    line(10, terms?.expiry),
    '',
    local[12],
  ]
    .filter((item) => item != null)
    .join('\n')
}
