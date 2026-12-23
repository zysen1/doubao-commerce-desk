import React, { useRef, useState } from 'react'
import { FileUp, MessageSquareQuote, Film, FileText } from 'lucide-react'
import { markets } from './domain'
import { reviewBrief, reviewReport } from './reviews'
import './reviews.css'

const pageSize = 8

// A different product or market gets a fresh in-memory session.
export default function Reviews({ ask, product, market }) {
  return (
    <ReviewSession
      key={JSON.stringify([product.id, product.sku, market])}
      ask={ask}
      product={product}
      market={market}
    />
  )
}

function ReviewSession({ ask, product, market }) {
  const [raw, setRaw] = useState('')
  const [report, setReport] = useState(null)
  const [selected, setSelected] = useState([])
  const [filter, setFilter] = useState('全部')
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  function organize(text, type) {
    try {
      setReport(reviewReport(text, type))
      setRaw('')
      setError('')
    } catch (err) {
      setError(err.message)
    }
  }

  async function upload(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!/\.(csv|tsv)$/i.test(file.name)) return setError('请将文件另存为 CSV 或 TSV。')
    if (file.size > 3_000_000) return setError('文件超过 3 MB，请仅保留评论列或分批导入。')
    setBusy(true)
    try {
      organize(await file.text(), 'table')
    } catch {
      setError('无法读取文件，请检查权限或直接粘贴评论正文。')
    } finally {
      setBusy(false)
    }
  }

  function switchFilter(next) {
    setFilter(next)
    setPage(0)
  }

  function startOver() {
    setReport(null)
    setSelected([])
    setError('')
    switchFilter('全部')
  }

  function prepare(target) {
    try {
      const body = reviewBrief(report, selected, target)
      setError('')
      ask(target === 'video' ? '用评论写短视频' : '用评论写商品页', body, false)
    } catch (err) {
      setError(err.message)
    }
  }

  const scope = [product.name, markets[market]].filter(Boolean).join(' · ')
  if (!report)
    return (
      <section className="reviewDesk reviewInput">
        <h2>
          <MessageSquareQuote />
          买家最在意什么？
        </h2>
        <p className="hint">{scope}。请使用同一款商品的评论，先移除姓名、联系方式和订单号。</p>
        <textarea
          aria-label="粘贴评论"
          rows={7}
          disabled={busy}
          value={raw}
          spellCheck={false}
          autoComplete="off"
          placeholder="粘贴评论原话，每行一条。支持中文、英文、德文和日文。"
          onChange={(e) => {
            setRaw(e.target.value)
            setError('')
          }}
        />
        <div className="reviewBar">
          <small>仅在本页暂存，离开或切换商品、市场后清空。</small>
          <div className="reviewButtons">
            <input
              ref={fileRef}
              hidden
              type="file"
              accept=".csv,.tsv"
              aria-label="评论文件"
              onChange={upload}
            />
            <button className="btn" disabled={busy} onClick={() => fileRef.current.click()}>
              <FileUp />
              {busy ? '正在读取…' : '导入 CSV / TSV'}
            </button>
            <button
              className="btn primary"
              disabled={busy || !raw.trim()}
              onClick={() => organize(raw, 'text')}
            >
              整理评论
            </button>
          </div>
        </div>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <p className="hint">多列表格请用「评论内容」或 Review 作为正文列名。只读取正文列进行统计。</p>
      </section>
    )
  const rows =
    filter === '全部'
      ? report.rows
      : filter === '已选'
        ? report.rows.filter((row) => selected.includes(row.id))
        : report.rows.filter((row) => row.topics.includes(filter))
  const current = Math.min(page, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  const filters = [
    { name: '全部', count: report.rows.length },
    ...report.topics,
    { name: '已选', count: selected.length },
  ]
  return (
    <section className="reviewDesk">
      <div className="reviewBar">
        <h2>整理出 {report.rows.length} 条评论</h2>
        <button className="textBtn" onClick={startOver}>
          清空并重新导入
        </button>
      </div>
      <p className="hint">
        {scope} · 已去重 {report.duplicates} 条。按关键词归类，同一条可提及多个主题，每个主题只计一次。
      </p>
      <div className="reviewFilters" role="group" aria-label="按主题筛选">
        {filters.map(({ name, count }) => (
          <button key={name} aria-pressed={filter === name} onClick={() => switchFilter(name)}>
            {name} <b>{count}</b>
          </button>
        ))}
      </div>
      <div className="reviewAction">
        <div className="reviewBar">
          <strong aria-live="polite">已勾选 {selected.length} 条原话</strong>
          <div className="reviewButtons">
            <button className="btn primary" disabled={!selected.length} onClick={() => prepare('listing')}>
              <FileText />
              写商品页
            </button>
            <button className="btn" disabled={!selected.length} onClick={() => prepare('video')}>
              <Film />
              写短视频
            </button>
          </div>
        </div>
        <p className="hint">
          请勾选能说明同一问题的两条以上原话。单条只作线索。发送给豆包后，勾选的原话随任务文字存入草稿。
        </p>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
      </div>
      {rows.slice(current * pageSize, (current + 1) * pageSize).map((row) => (
        <label key={row.id} className="reviewQuote">
          <input
            type="checkbox"
            checked={selected.includes(row.id)}
            aria-label={'选择原话 ' + row.id}
            onChange={(e) => {
              setError('')
              setSelected(e.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))
            }}
          />
          <span>
            <span dir="auto">{row.text}</span>
            <small>
              {row.id}　{row.topics.join(' · ')}
            </small>
          </span>
        </label>
      ))}
      {!rows.length && (
        <button className="textBtn" onClick={() => switchFilter('全部')}>
          返回全部评论勾选原话
        </button>
      )}
      {rows.length > pageSize && (
        <div className="reviewBar">
          <button className="btn" disabled={!current} onClick={() => setPage(current - 1)}>
            上一页
          </button>
          <small>
            第 {current + 1} 页，共 {Math.ceil(rows.length / pageSize)} 页
          </small>
          <button
            className="btn"
            disabled={(current + 1) * pageSize >= rows.length}
            onClick={() => setPage(current + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </section>
  )
}
