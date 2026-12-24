import { estimate, regions, sheetFor } from './economics.js'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')

export const hasInquiry = (row) => Boolean(clean(row.inquiry)) || row.inquiryConfirmed === true

// Only public reference values live here. Do not supply zeroes for unknown production or freight costs.
export function referenceLimit(input, market) {
  const fields = { price: clean(input.price), units: clean(input.units), exchange: clean(input.exchange) }
  const result = estimate(fields, market, 'factory')
  const { precision } = regions[market]
  const scaled = (value, digits) => {
    const [whole, fraction = ''] = value.normalize('NFKC').replace(',', '.').split('.')
    return BigInt((whole || '0') + fraction.padEnd(digits, '0'))
  }
  if (!fields.price || !fields.units || result.errors.price || result.errors.units) return { result }
  const gross = scaled(fields.price, precision) * scaled(fields.units, 0)
  if (!fields.exchange || result.errors.exchange) return { result, gross: Number(gross) }
  // Round the maximum spend down to a whole fen so that it cannot exceed the gross value.
  const fen = (gross * scaled(fields.exchange, 6)) / 10n ** BigInt(precision + 4)
  const cny = (fen / 100n).toLocaleString('zh-CN') + '.' + String(fen % 100n).padStart(2, '0')
  return { result, gross: Number(gross), cny }
}

function sameValue(field, typed, source, market) {
  if (typed === source) return true
  if (field !== 'units' && field !== 'price') return false
  const value = market === 'DE' ? typed.replace(',', '.') : typed
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) && Number(source) === Number(value)
}

// The calculator works in individual pieces. A weight, a pair or a range needs a human decision.
export function pieceCount(value) {
  const match = clean(value)
    .normalize('NFKC')
    .match(/^(\d{1,3}(?:,\d{3})+|\d+)\s*(?:pc(?:s)?\.?|pieces?|units?|件|个|個|本|枚|stück)?$/iu)
  const n = match && Number(match[1].replaceAll(',', ''))
  return n > 0 && n <= 100000 ? String(n) : ''
}

export function leadTrial(row, market) {
  const { currency, precision } = regions[market]
  const company = clean(row.company)
  const quantity = clean(row.quantity)
  const price = clean(row.price)
  const units = pieceCount(quantity)
  const warnings = []
  const input = { units, price: '' }
  if (!units && quantity) warnings.push('请把「' + quantity + '」核实为 1 到 100000 的整件数。')
  if (row.currency !== currency) {
    warnings.push(
      '询盘用 ' + (row.currency || '未指定币种') + '，这里只按 ' + currency + ' 试算，单价未换算。',
    )
  } else if (price) {
    if (
      /^\d{1,8}(?:\.\d+)?$/.test(price) &&
      Number(price) > 0 &&
      (price.split('.')[1] || '').length <= precision
    )
      input.price = price
    else
      warnings.push('单价未带入。请核对金额，' + currency + (precision ? ' 最多两位小数。' : ' 只用整数。'))
  }
  const terms = {}
  for (const [key, label, value] of [
    ['buyer', '买方', company],
    ['details', '规格', clean(row.specs)],
    ['delivery', '交付条款', clean(row.terms)],
    ['leadTime', '交期', clean(row.leadTime)],
    ['expiry', '有效期', clean(row.validity)],
  ]) {
    terms[key] = value
    if (value.length > 180) {
      terms[key] = ''
      warnings.push(label + '过长，请精简后再填。')
    } else if (key === 'expiry' && value) {
      const date = new Date(value + 'T00:00:00Z')
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        !Number.isFinite(+date) ||
        date.toISOString().slice(0, 10) !== value
      ) {
        terms.expiry = ''
        warnings.push('请核对有效日期与时区后填写有效期。')
      }
    }
  }

  const source = { company, productId: row.productId, market, currency, input, terms }
  const previous = row.trial?.source
  const sameBuyer =
    previous &&
    (previous.company === company || (previous.company === '' && !row.trial.factory?.terms?.buyer))
  const raw =
    sameBuyer &&
    previous.market === market &&
    previous.productId === row.productId &&
    row.trial.factory?.example === false
      ? row.trial.factory
      : null
  const sheet = sheetFor(raw || { input, terms, example: false }, 'factory', market)
  const restore = { input: { ...sheet.input }, terms: { ...sheet.terms } }
  const differences = []
  // Only refresh previously linked values. An edited amount stays put until the merchant chooses otherwise.
  for (const [part, fields] of [
    ['input', { units: '数量', price: '单价' }],
    ['terms', { buyer: '买方', details: '规格', delivery: '交付条款', leadTime: '交期', expiry: '有效期' }],
  ]) {
    for (const [field, label] of Object.entries(fields)) {
      const next = source[part][field]
      if (sheet[part][field] === previous?.[part]?.[field]) sheet[part][field] = next
      restore[part][field] = sheet[part][field]
      if (next && !sameValue(field, sheet[part][field], next, market)) {
        differences.push(label)
        restore[part][field] = next
      }
    }
  }
  const summary = [
    quantity,
    price && [clean(row.currency), price].join(' '),
    clean(row.specs),
    clean(row.destination),
  ]
    .filter(Boolean)
    .join(' · ')
  return { company, source, sheet, summary, warnings, differences, restore, saved: raw?.saved }
}
