import { writers, services } from './marketing.js'
import { extras } from './operations.js'

// Only a route and scoped identifiers belong here. Never replay prompts, searches,
// file selections, confirmations, modal contents or other actions on startup.
const pages = new Set([
  'home',
  'projects',
  'week',
  'library',
  'studio',
  'radar',
  'social',
  'store',
  'measure',
  'creative',
  'budget',
  ...writers,
  ...Object.keys(services),
  ...Object.keys(extras),
])

const leadRoutes = new Set(['find', 'inquiry', 'import'])
const matches = (record, active, market) =>
  typeof record?.company === 'string' &&
  (record.productId == null || record.productId === active) &&
  (record.market == null || record.market === market)

// Call with the validated project both before writing a snapshot and on resume.
// The project owns the current product and market. A stale hint cannot switch them.
export function resumeView(project, hint) {
  const { active, market, data } = project
  const home = { active, market, page: 'home', entry: null, priceView: null }
  if ((hint?.active != null && hint.active !== active) || (hint?.market != null && hint.market !== market))
    return home

  const scope = active + '-' + market
  const page = hint == null ? data['recent-' + scope]?.page : hint.page
  if (!pages.has(page)) return home
  const trial = page === 'profit' ? hint?.priceView : null
  if (page !== 'leads' && !leadRoutes.has(page) && trial == null) return { ...home, page }

  const leads = data['leads-' + scope]
  const items = Array.isArray(leads?.items) ? leads.items : []
  const list = { ...home, page: 'leads', entry: items.length ? 'list' : 'find' }
  if (trial != null && (trial.active !== active || trial.market !== market)) return list
  const view = trial != null ? trial.view : leadRoutes.has(page) ? page : (hint?.entry ?? leads?.view)
  // An import preview is transient and must never be confirmed or recreated here.
  if (view === 'list' || view === 'find') return { ...list, entry: view }
  const draft = view === 'inquiry' || view === 'create'
  if (!draft && (typeof view !== 'string' || !/^item:[a-zA-Z0-9_-]{1,96}$/.test(view))) return list

  const id = draft ? null : view.slice(5)
  if (id) {
    const row = items.find((item) => item?.id === id)
    if (!row || !matches(row, active, market)) return list
  }
  const buffer = leads?.buffers?.[view]
  if (buffer != null && (!matches(buffer, active, market) || (buffer.id ?? null) !== id)) return list
  const editor = { ...list, entry: view }
  // An inquiry worksheet lives in the editor buffer, including for a brand-new
  // inquiry without an ID. Never substitute the generic profit calculator for it.
  if (trial == null || !buffer) return editor
  return { ...home, page: 'profit', priceView: { active, market, view } }
}
