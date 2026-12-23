import { regions } from './economics.js'

const DAY = 86_400_000
const source = 'ECB · Frankfurter'

// ECB publishes on working days. Keep the observation date distinct from the
// retrieval time, and allow for a weekend plus a holiday before failing closed.
function validate(row, base, fetchedAt) {
  if (row?.base !== base || row?.quote !== 'CNY' || !Number.isFinite(row.rate))
    throw new Error('汇率数据与币种不匹配')
  const date = row.date
  const observation = typeof date === 'string' ? Date.parse(date) : NaN
  if (
    typeof date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(observation) ||
    new Date(observation).toISOString().slice(0, 10) !== date ||
    date > fetchedAt.slice(0, 10)
  )
    throw new Error('汇率日期无效')
  if (Date.parse(fetchedAt.slice(0, 10)) - observation > 4 * DAY)
    throw new Error('仅查到 ' + date + ' 的旧汇率，请用实际结算价')

  // Keep the rate compatible with the worksheet's 6-decimal fixed point input.
  const rate = Number(row.rate.toFixed(6))
  if (rate <= 0 || rate > 10_000) throw new Error('参考汇率超出试算范围')
  return { date, rate }
}

export async function fetchRate(market, { signal, timeoutMs = 8000, fetchImpl = fetch } = {}) {
  if (typeof market !== 'string' || !Object.hasOwn(regions, market)) throw new Error('请选择支持的市场')
  const base = regions[market].currency
  const url = 'https://api.frankfurter.dev/v2/providers/ecb/rate/' + base + '/CNY'
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) throw signal.reason
  signal?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, timeoutMs)
  let row
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    row = await response.json()
  } catch {
    if (signal?.aborted) throw signal.reason
    if (controller.signal.aborted) throw new Error('查询汇率超时，请重试')
    throw new Error('暂时查不到汇率，可手填结算价')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
  const fetchedAt = new Date().toISOString()
  const { date, rate } = validate(row, base, fetchedAt)
  return { market, base, quote: 'CNY', rate, date, fetchedAt, source, url: url + '?date=' + date }
}
