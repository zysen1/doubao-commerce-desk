import { readTable } from './readTable.js'
import React, { useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Truck,
  X,
} from 'lucide-react'
import { statuses, orderStats, encodeCSV, localDay } from './operations.js'
import './fulfillment.css'

const headers = {
  id: '订单号',
  qty: '件数',
  date: '承诺发货日',
  status: '状态',
  source: '渠道',
  carrier: '物流商',
  tail: '运单尾号',
  shipped: '实际发货日',
  sku: 'SKU',
  market: '市场',
}
const aliases = {
  id: ['单号', '订单编号', '订单ID', 'order', 'orderid', 'ordernumber', 'orderno', '订单参考号'],
  qty: ['数量', '订单数量', '商品数量', 'quantity', 'units'],
  date: [
    '发货日',
    '发货日期',
    '应发日期',
    '最晚发货日',
    '发货期限',
    '承诺发货日期',
    'shipby',
    'shipbydate',
    'deadline',
  ],
  source: ['平台', '来源', 'channel'],
  status: ['订单状态', '进度', '发货状态', '履约状态', 'fulfillmentstatus'],
  carrier: ['承运商', '快递公司'],
  tail: ['运单后四位', '尾号', 'trackinglast4'],
  shipped: ['实际发货日期', 'shippeddate'],
}
const types = {
  pending: '待发货',
  unfulfilled: '待发货',
  fulfilled: '已发货',
  shipped: '已发货',
  delivered: '已签收',
  closed: '已关闭',
  canceled: '已取消',
  cancelled: '已取消',
  aftersales: '售后中',
}
const clean = (v) => (['string', 'number'].includes(typeof v) ? String(v).normalize('NFKC').trim() : '')
const canonical = (v) =>
  clean(v)
    .toLowerCase()
    .replace(/[ _-]+/g, '')
const orderKey = (v) => clean(v).toUpperCase()
const columns = new Map(
  Object.keys(headers).flatMap((k) => [headers[k], k, ...(aliases[k] || [])].map((t) => [canonical(t), k])),
)
const count = (v) => (/^\d{1,9}$/.test(clean(v)) ? Number(clean(v)) : null)
const initialOrder = () => ({
  id: '',
  qty: '1',
  date: localDay(),
  status: '待发货',
  carrier: '',
  tail: '',
  source: '',
  shipped: '',
})

function normalizeDate(value) {
  const m = clean(value).match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/)
  if (!m || +m[1] < 1000) return ''
  const iso = m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0')
  const date = new Date(iso + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : ''
}

export function normalizeOrder(item) {
  const id = clean(item?.id),
    qty = count(item?.qty),
    date = normalizeDate(item?.date)
  const raw = clean(item?.status) || '待发货'
  const status = types[canonical(raw)] || raw
  const source = clean(item?.source),
    carrier = clean(item?.carrier),
    tail = clean(item?.tail),
    shipped = normalizeDate(item?.shipped)
  if (!/^#?[\p{L}\p{N}][\p{L}\p{N}_./-]{0,59}$/u.test(id)) throw Error('订单号请用字母、数字或简短内部编号')
  if (!qty) throw Error('件数须为正整数，最多 9 位')
  if (!date) throw Error('请填写有效的承诺发货日，格式为 YYYY-MM-DD')
  if (!statuses.includes(status)) throw Error('未知状态，请按模板中的状态填写')
  if (clean(item.shipped) && !shipped) throw Error('实际发货日无效')
  if (shipped && ['待发货', '已取消'].includes(status)) throw Error('待发或已取消订单不能有实际发货日')
  if (
    [source, carrier].some(
      (s) =>
        s && (!/^[\p{L}\p{N}][\p{L}\p{N} &./_-]{0,31}$/u.test(s) || s.includes('://') || /\d{8}/.test(s)),
    )
  )
    throw Error('渠道和物流商请只填简称')
  if (tail && !/^[A-Za-z0-9]{1,6}$/.test(tail)) throw Error('只记录运单末尾 1 至 6 位字母或数字')
  return { id, qty, date, status, source, carrier, tail, shipped }
}

export function parseOrders(raw, existing = [], sku = '', market = '') {
  const table = readTable(raw)
  const head = (table[0] || []).map((h) => columns.get(canonical(h)))
  const hasHeader = head.includes('id') || head.filter(Boolean).length >= 2
  const keys = hasHeader ? head : ['id', 'qty', 'date', 'status']
  if (!['id', 'qty', 'date'].every((k) => keys.includes(k)))
    throw Error('表头至少包含订单号、件数、承诺发货日')
  if (new Set(keys.filter(Boolean)).size !== keys.filter(Boolean).length)
    throw Error('同一列出现多次，请核对表头')
  if (hasHeader) table.shift()
  if (!table.length) throw Error('表头下至少需要一行订单')
  const seen = new Set(existing.map((row) => orderKey(row.id)))
  const rows = [],
    issues = []
  let duplicates = 0
  table.forEach((cells, i) => {
    const line = i + (hasHeader ? 2 : 1)
    try {
      if (!hasHeader && cells.length > 4) throw Error('多于四列，请附上表头')
      const rawItem = {}
      keys.forEach((key, k) => {
        if (key) rawItem[key] = cells[k] || ''
      })
      for (const [k, id] of [
        ['sku', sku],
        ['market', market],
      ]) {
        if (rawItem[k] && id && orderKey(rawItem[k]) !== orderKey(id))
          throw Error('与当前' + headers[k] + '不符')
      }
      const row = normalizeOrder(rawItem)
      const token = orderKey(row.id)
      if (seen.has(token)) {
        duplicates++
        return
      }
      seen.add(token)
      rows.push(row)
    } catch (e) {
      issues.push({ line, reason: e.message })
    }
  })
  return { rows, issues, duplicates, ignored: keys.filter((k) => !k).length }
}

export function orderCSV(rows, sku, market) {
  return encodeCSV([
    Object.values(headers),
    ...rows.map((raw) => {
      const row = { ...normalizeOrder(raw), sku: clean(sku), market: clean(market) }
      return Object.keys(headers).map((k) => row[k])
    }),
  ])
}

// Existing shipments entered from a ledger are already reflected by the physical count.
// Only a new shipment transition in this view can debit it, once.
export function changeOrder(rows, stock, id, status, deduct = true, today = localDay()) {
  const old = rows.find((r) => r.id === id)
  if (!old || !statuses.includes(status)) throw Error('找不到订单或状态')
  const allowed = {
    待发货: ['已发货', '已取消'],
    已发货: ['已签收', '售后中'],
    已签收: ['售后中', '已关闭'],
    售后中: ['已关闭'],
    已关闭: [],
    已取消: [],
  }
  if (!allowed[old.status]?.includes(status)) throw Error('该订单已更新，请核对当前状态')
  const next = { ...old, status }
  let balance = stock ?? ''
  if (status === '已发货') {
    next.shipped = today
    if (deduct && balance !== '') {
      if (count(balance) == null || Number(balance) < Number(old.qty))
        throw Error('实盘不足，请先核对库存。若已线下出库，请取消勾选同步扣减。')
      balance = String(Number(balance) - Number(old.qty))
    }
  }
  return { stock: balance, rows: rows.map((row) => (row === old ? next : row)) }
}

function EditOrder({ draft, setDraft, commit, editing, close, error }) {
  const field = (name, options = {}) => (
    <label key={name}>
      {headers[name]}
      <input
        aria-label={headers[name]}
        value={draft[name] ?? ''}
        onChange={(e) => setDraft((prev) => ({ ...prev, [name]: e.target.value }))}
        {...options}
      />
    </label>
  )
  return (
    <form
      className="fl-edit"
      onSubmit={(e) => {
        e.preventDefault()
        commit()
      }}
    >
      <div className="fl-fields">
        {field('id', { placeholder: '如 PO-1024', maxLength: 60 })}
        {field('qty', { inputMode: 'numeric', maxLength: 9 })}
        {field('date', { type: 'date' })}
        <label>
          当前状态
          <select
            aria-label="当前状态"
            value={draft.status}
            disabled={editing}
            onChange={(e) => setDraft((prev) => ({ ...prev, status: e.target.value, shipped: '' }))}
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <details>
        <summary>渠道和物流信息（选填）</summary>
        <div className="fl-fields">
          {field('source', { maxLength: 32, placeholder: '如 Amazon' })}
          {field('carrier', { maxLength: 32, placeholder: '如 DHL' })}
          {field('tail', { maxLength: 6, placeholder: '只留末 6 位' })}
          {!['待发货', '已取消'].includes(draft.status) && field('shipped', { type: 'date' })}
        </div>
      </details>
      {error && (
        <p role="alert" className="fl-negative">
          {error}
        </p>
      )}
      <div className="fl-row">
        <p>录入历史单或改件数不会扣实盘。请勿填写买家姓名、电话、地址或完整运单。</p>
        <div className="fl-buttons">
          <button className="btn" type="button" onClick={close}>
            取消
          </button>
          <button className="btn primary" type="submit">
            <Check />
            {editing ? '保存修改' : '添加订单'}
          </button>
        </div>
      </div>
    </form>
  )
}

function ImportOrders({ rows, product, market, append, copy, close }) {
  const [raw, setRaw] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  function preview() {
    try {
      setResult(parseOrders(raw, rows, product.sku, market))
      setError('')
    } catch (e) {
      setError(e.message)
      setResult(null)
    }
  }
  return (
    <div className="fl-import">
      <div className="fl-row">
        <p>从表格复制下方四列，状态留空按待发货处理。请先移除客户资料。</p>
        <button className="fl-link" onClick={() => copy('订单号\t件数\t承诺发货日\t状态')}>
          复制表头
        </button>
      </div>
      <textarea
        rows="4"
        aria-label="粘贴订单表格"
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value)
          setError('')
          setResult(null)
        }}
        placeholder={'订单号\t件数\t承诺发货日\t状态\nPO-1024\t20\t' + localDay() + '\t待发货'}
      />
      <p>支持制表符与 CSV。可填状态为{statuses.join('、')}。同一订单号仅保留首次记录，已有订单不会被覆盖。</p>
      {error && (
        <p className="fl-negative" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="fl-preview" role="status">
          <strong>
            可导入 {result.rows.length} 笔 · 重复 {result.duplicates} 笔 · 异常 {result.issues.length} 笔
          </strong>
          {result.ignored > 0 && <p>已忽略 {result.ignored} 列未识别信息。</p>}
          {result.rows.slice(0, 3).map((r) => (
            <p key={r.id}>
              {r.id} · {r.qty} 件 · {r.date} · {r.status}
            </p>
          ))}
          {result.issues.length > 0 && (
            <details open>
              <summary>以下行会跳过</summary>
              {result.issues.map((i) => (
                <p key={i.line}>
                  第 {i.line} 行 · {i.reason}
                </p>
              ))}
            </details>
          )}
        </div>
      )}
      <div className="fl-buttons">
        <button className="btn" onClick={close}>
          取消
        </button>
        {result ? (
          <button className="btn primary" disabled={!result.rows.length} onClick={() => append(result.rows)}>
            导入 {result.rows.length} 笔
          </button>
        ) : (
          <button className="btn primary" onClick={preview} disabled={!raw.trim()}>
            预览并查重
          </button>
        )}
      </div>
    </div>
  )
}

const titleOf = {
  已发货: '标记发货',
  已签收: '标记签收',
  售后中: '转售后',
  已关闭: '办结',
  已取消: '取消订单',
}
function OrdersPage({ state = {}, update, product, market, go, toast, copy, save }) {
  const today = localDay()
  const rows = useMemo(() => {
    const valid = [],
      seen = new Set()
    for (const source of Array.isArray(state.rows) ? state.rows : []) {
      try {
        const row = normalizeOrder(source),
          key = orderKey(row.id)
        if (!seen.has(key)) {
          valid.push(row)
          seen.add(key)
        }
      } catch {
        /* Imported projects can contain invalid or legacy records. */
      }
    }
    return valid
  }, [state.rows])
  const ignored = Array.isArray(state.rows) ? state.rows.length - rows.length : 0
  const stock = count(state.stock) == null ? '' : String(state.stock)
  const stats = orderStats(rows, stock, today)
  const [tab, setTab] = useState(rows.length ? '' : 'one')
  const [draft, setDraft] = useState(initialOrder)
  const [editing, setEditing] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('全部')
  const [page, setPage] = useState(0)
  const deduct = state.deduct !== false
  const [previous, setPrevious] = useState(null)
  const editor = useRef(null)
  const due = (r) => r.status === '待发货' && r.date <= today
  const rank = (r) =>
    due(r) ? 0 : r.status === '售后中' ? 1 : r.status === '待发货' ? 2 : r.status === '已发货' ? 3 : 4
  const shown = rows
    .filter(
      (r) =>
        (status === '全部' || r.status === status || (status === '到期' && due(r))) &&
        orderKey([r.id, r.carrier, r.source, r.tail].join(' ')).includes(orderKey(search)),
    )
    .sort((a, b) => rank(a) - rank(b) || a.date.localeCompare(b.date))
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / 12) - 1))
  const close = () => {
    setTab('')
    setEditing('')
    setDraft(initialOrder())
    setError('')
  }
  function begin(next, row) {
    if (next === tab && !row && !editing) return
    setTab(next)
    setEditing(row?.id || '')
    setDraft(row || initialOrder())
    setError('')
    requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'nearest' }))
  }
  function commit(changes, message) {
    setPrevious({ rows: state.rows || [], stock })
    update({ ...state, ...changes })
    toast(message)
  }
  function append(newRows) {
    const seen = new Set(rows.map((r) => orderKey(r.id)))
    const incoming = newRows.filter((r) => !seen.has(orderKey(r.id)))
    if (!incoming.length) {
      setError('订单号已存在，请在下方订单表中修改。')
      return
    }
    commit({ rows: [...incoming, ...rows] }, '已登记 ' + incoming.length + ' 笔订单')
    setStatus('全部')
    setPage(0)
    setSearch('')
    close()
  }
  function submit() {
    try {
      const row = normalizeOrder(draft)
      if (!editing) {
        append([row])
        return
      }
      if (rows.some((r) => r.id !== editing && orderKey(r.id) === orderKey(row.id))) throw Error('订单号重复')
      const old = rows.find((r) => r.id === editing)
      if (!old || old.status !== row.status) throw Error('状态已更新，请重新打开修改')
      commit({ rows: rows.map((r) => (r === old ? row : r)) }, '已保存订单')
      close()
    } catch (e) {
      setError(e.message)
    }
  }
  function move(row, next) {
    try {
      const changes = changeOrder(rows, stock, row.id, next, deduct, today)
      commit(
        changes,
        row.id + ' · ' + next + (stock !== changes.stock ? '，实盘已减 ' + row.qty + ' 件' : ''),
      )
      if (row.id === editing) close()
    } catch (e) {
      toast(e.message)
    }
  }
  function filter(s) {
    setStatus(s)
    setPage(0)
    setSearch('')
  }
  function exportCSV() {
    try {
      save(
        (product.sku || '商品') + '-' + market + '-订单.csv',
        'text/csv;charset=utf-8',
        orderCSV(rows, product.sku, market),
      )
    } catch (e) {
      toast('请核对订单中的异常字段。' + e.message)
    }
  }
  return (
    <div className="fl-board">
      <section className="fl-panel">
        <div className="fl-metrics">
          <label>
            当前实盘（件）
            <input
              inputMode="numeric"
              aria-label="当前实盘"
              placeholder="未盘点"
              value={stock}
              maxLength={9}
              onChange={(e) => {
                const v = e.target.value.normalize('NFKC')
                if (/^\d{0,9}$/.test(v)) {
                  setPrevious(null)
                  update({ ...state, stock: v })
                } else toast('实盘请填非负整数')
              }}
            />
          </label>
          <button onClick={() => filter('待发货')}>
            待发占用<b>{stats.reserved} 件</b>
          </button>
          <span>
            可接新单
            <b className={stats.free < 0 ? 'fl-negative' : ''}>
              {stats.free == null
                ? '待盘点'
                : stats.free < 0
                  ? '缺 ' + -stats.free + ' 件'
                  : stats.free + ' 件'}
            </b>
          </span>
          <button onClick={() => filter('到期')}>
            到期未发<b className={stats.due.length ? 'fl-negative' : ''}>{stats.due.length} 笔</b>
          </button>
          <button onClick={() => filter('售后中')}>
            售后中<b>{stats.service} 笔</b>
          </button>
        </div>
        <p>实盘填当前在库合格品，包含待发预留，扣除待发占用后才是可接新单量。不同市场的库存独立记录。</p>
        <label className="fl-deduct">
          <input
            type="checkbox"
            checked={deduct}
            onChange={(e) => update({ ...state, deduct: e.target.checked })}
          />
          标记发货时同步扣减已填实盘
        </label>
        {ignored > 0 && (
          <div className="fl-warn">
            项目中有 {ignored} 条异常或重复记录未计入库存。请先核对原台账，更新时仅保留有效记录。
          </div>
        )}
        {stats.free < 0 && (
          <div className="fl-warn">
            库存短缺。先核对最早到期订单，确认补货日后再回复客户。
            <button className="fl-link" onClick={() => go('reply')}>
              准备回复
              <ArrowRight />
            </button>
          </div>
        )}
      </section>
      <div className="fl-row fl-top" ref={editor}>
        <div className="fl-buttons">
          <button className={'btn' + (tab === 'one' ? ' primary' : '')} onClick={() => begin('one')}>
            <Plus />
            登记订单
          </button>
          <button className={'btn' + (tab === 'import' ? ' primary' : '')} onClick={() => begin('import')}>
            <ClipboardList />
            粘贴表格
          </button>
        </div>
        <div className="fl-buttons">
          {previous && (
            <button
              className="fl-link"
              onClick={() => {
                update({ ...state, ...previous })
                setPrevious(null)
                close()
                filter('全部')
                toast('已撤销上一步')
              }}
            >
              <RotateCcw />
              撤销上一步
            </button>
          )}
          <button className="fl-link" disabled={!rows.length} onClick={exportCSV}>
            <Download />
            导出全部
          </button>
        </div>
      </div>
      {tab && (
        <section className="fl-panel fl-entry">
          <div className="fl-row">
            <strong>{editing ? '修改订单' : tab === 'one' ? '登记一笔订单' : '批量登记订单'}</strong>
            <button aria-label="关闭编辑" onClick={close}>
              <X />
            </button>
          </div>
          {tab === 'one' ? (
            <EditOrder {...{ draft, setDraft, commit: submit, editing, close, error }} />
          ) : (
            <ImportOrders {...{ rows, product, market, append, copy, close }} />
          )}
        </section>
      )}
      {rows.length > 0 && (
        <section className="fl-panel">
          <div className="fl-row fl-list-head">
            <strong>订单记录 · {shown.length} 笔</strong>
            <div className="fl-filters">
              <label>
                <Search />
                <input
                  type="search"
                  value={search}
                  placeholder="搜索单号或尾号"
                  aria-label="搜索订单"
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setPage(0)
                  }}
                />
              </label>
              <select aria-label="筛选订单" value={status} onChange={(e) => filter(e.target.value)}>
                {['全部', '到期', ...statuses].map((s) => (
                  <option value={s} key={s}>
                    {s === '到期' ? '到期未发' : s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {shown.slice(current * 12, current * 12 + 12).map((r) => (
            <div className="fl-order" key={r.id}>
              <div>
                <b>{r.id}</b>
                <small>
                  {r.qty} 件{r.source ? ' · ' + r.source : ''}
                </small>
              </div>
              <div>
                <span className={due(r) ? 'fl-negative' : ''}>
                  {due(r)
                    ? r.date === today
                      ? '今天发货'
                      : '已逾期'
                    : r.status === '售后中'
                      ? '待跟进售后'
                      : '承诺发货日'}
                </span>
                <small>{r.date}</small>
              </div>
              <div>
                <span className={'fl-status' + (r.status === '售后中' ? ' fl-pending' : '')}>{r.status}</span>
                {(r.carrier || r.tail || r.shipped) && (
                  <small>
                    {[r.carrier, r.tail ? '尾号 ' + r.tail : '', r.shipped].filter(Boolean).join(' · ')}
                  </small>
                )}
              </div>
              <div className="fl-buttons">
                {(
                  {
                    待发货: ['已发货', '已取消'],
                    已发货: ['已签收', '售后中'],
                    已签收: ['售后中', '已关闭'],
                    售后中: ['已关闭'],
                  }[r.status] || []
                ).map((next) => (
                  <button key={next} className="fl-link" onClick={() => move(r, next)}>
                    {next === '已发货' && <Truck />}
                    {titleOf[next]}
                  </button>
                ))}
                {r.status === '售后中' && (
                  <button className="fl-link" onClick={() => go('support')}>
                    处理售后
                  </button>
                )}
                <button aria-label={'修改订单 ' + r.id} onClick={() => begin('one', r)}>
                  <Pencil />
                </button>
              </div>
            </div>
          ))}
          {!shown.length && (
            <div className="fl-blank">
              当前没有匹配订单。
              <button className="fl-link" onClick={() => filter('全部')}>
                查看全部
              </button>
            </div>
          )}
          {shown.length > 12 && (
            <div className="fl-pager">
              <button aria-label="上一页" disabled={!current} onClick={() => setPage(current - 1)}>
                <ChevronLeft />
              </button>
              {current + 1} / {Math.ceil(shown.length / 12)}
              <button
                aria-label="下一页"
                disabled={(current + 1) * 12 >= shown.length}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </section>
      )}
      <div className="fl-row fl-footer">
        <p>这里只更新本地台账。请在店铺后台完成发货和退款，退货验收后再重盘库存。</p>
        <div className="fl-buttons">
          <button className="fl-link" onClick={() => go('reply')}>
            回复买家
            <ArrowRight />
          </button>
          <button className="fl-link" onClick={() => go('support')}>
            处理售后
            <ArrowRight />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Fulfillment(props) {
  return <OrdersPage key={props.product.id + '-' + props.market} {...props} />
}
