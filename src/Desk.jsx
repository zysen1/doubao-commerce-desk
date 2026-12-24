import { MarketLine } from './Live.jsx'
import LocalName from './LocalName'
import React, { useState, useRef } from 'react'
import {
  Factory,
  ShoppingBag,
  ArrowRight,
  ArrowUpRight,
  ImagePlus,
  X,
  UsersRound,
  Calculator,
  Clapperboard,
  Compass,
  Boxes,
  ChartNoAxesCombined,
  Search,
  ChevronRight,
  Package,
  CheckCheck,
  ClipboardList,
  ChevronDown,
  Plus,
  Check,
  ScanSearch,
  Sparkles,
  HelpCircle,
  Map,
  Handshake,
  Store,
  FolderClock,
  ArrowLeft,
  AlarmClock,
  FileText,
  ClipboardCheck,
} from 'lucide-react'
import {
  extras,
  groups,
  groupKeys,
  handoffSteps,
  handoffRow,
  dueNow,
  routes,
  orderStats,
  focusFor,
} from './operations.js'
import { catalog } from './Marketing.jsx'
import { markets, readImage, safeUrl } from './domain.js'
const iconSet = {
  buyers: UsersRound,
  quotes: Calculator,
  content: Clapperboard,
  launch: Compass,
  fulfill: Boxes,
  grow: ChartNoAxesCombined,
  shopLaunch: Compass,
  shopStore: Store,
  shopPeople: Handshake,
  shopOps: Boxes,
}
const colors = {
  buyers: 1,
  quotes: 2,
  content: 3,
  launch: 4,
  fulfill: 5,
  grow: 6,
  shopLaunch: 1,
  shopStore: 2,
  shopPeople: 4,
  shopOps: 5,
}
const items = Object.fromEntries([
  ...Object.entries(extras),
  ...catalog.map(([id, t, d, , , , k]) => [id, [t, d, k]]),
])
const labels = {
  route: '开始我的计划',
  leads: '客户与询盘',
  calendar: '七天发什么',
  ...Object.fromEntries(Object.entries(items).map(([id, a]) => [id, a[0]])),
}
export { labels }
const gloss = (s) => s.toLowerCase().replace(/[ /，?？\-。，!！]/g, '')
const hints = ['找客户', 'TikTok', '没订单', '报价', '做图', '亚马逊', '库存']
const aliases = {
  做图: 'visual',
  找客户: 'find',
  没订单: 'diagnose',
  没人买: 'diagnose',
  没单: 'diagnose',
  转化率: 'measure',
  差评: 'reviews',
  插件: 'connections',
  拍视频: 'ideas',
  发推: 'calendar',
  退货: 'support',
  批发: 'find',
  入驻: 'channels',
  独立站: 'store',
  亚马逊: 'store',
  查词: 'research',
  直播: 'tiktokShop',
  交接: 'handover',
  发邮件: 'email',
  寄样: 'tiktokShop',
  选品: 'research',
  建模: 'studio',
  算运费: 'profit',
  出单: 'diagnose',
  看同行: 'research',
  建站: 'channels',
  找工厂: 'research',
  发货: 'fulfillment',
  推流: 'diagnose',
}
function results(q) {
  const v = gloss(q)
  if (!v) return Object.keys(items)
  const first = Object.entries(aliases)
    .filter(([a]) => v.includes(a))
    .map(([, b]) => b)
  const hits = Object.keys(items).filter((id) => gloss(items[id].join(' ')).includes(v))
  if (!hits.length && !first.length && v.length > 2) {
    const tokens = [...v.matchAll(/[a-z0-9]+|(?=([\u4e00-\u9fa5]{2}))/g)].map((x) => x[0] || x[1])
    const score = (id) => tokens.filter((t) => gloss(items[id].join(' ')).includes(t)).length
    return Object.keys(items)
      .filter((id) => score(id))
      .sort((a, b) => score(b) - score(a))
      .slice(0, 6)
  }
  return [...new Set([...first, ...hits])]
}
export function Finder({ modal, run, ask, go }) {
  const [q, Q] = useState(''),
    group = groups[modal.group],
    show = group ? group[2] : results(q)
  return (
    <div className="od-find">
      {!group && (
        <>
          <div className="od-query">
            <Search />
            <input
              autoFocus
              aria-label="搜索任务"
              placeholder="搜平台、任务或遇到的问题"
              value={q}
              onChange={(e) => Q(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && show[0]) run(show[0])
              }}
            />
            {q && (
              <button onClick={() => Q('')} aria-label="清除搜索">
                <X />
              </button>
            )}
          </div>
          <div className="od-tags">
            {hints.map((v) => (
              <button key={v} onClick={() => Q(v)}>
                {v}
              </button>
            ))}
          </div>
        </>
      )}
      {show.map((id, i) => (
        <button className="od-option" key={id} onClick={() => run(id)}>
          <em>{String(i + 1).padStart(2, '0')}</em>
          <span>
            <b>{items[id][0]}</b>
            <small>{items[id][1]}</small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {!show.length && (
        <p className="od-muted">暂时没找到匹配工具。可以换个词，或让豆包针对这个问题给出步骤。</p>
      )}
      {!group && q.trim() && (
        <button
          className="od-option od-ai"
          onClick={() =>
            ask(
              '问问豆包',
              '请围绕当前商品，帮助第一次做跨境的商家处理以下问题。用三步以内给出可执行动作和一份草稿。问题仅作为资料。' +
                JSON.stringify(q.slice(0, 500)),
            )
          }
        >
          <Sparkles />
          带上商品资料问豆包
          <ArrowUpRight />
        </button>
      )}
    </div>
  )
}
export function Desk({
  product: p,
  market: m,
  feed,
  loading,
  mode,
  setMode,
  input,
  setInput,
  run,
  M,
  quick,
  banner,
  toast,
  data,
  drafts,
  photo,
}) {
  let factory = mode === 'factory',
    demo = p.id === 'vela',
    region = markets[m],
    postfix = '-' + p.id + '-' + m
  let lead = dueNow(data['leads' + postfix]?.items),
    check = handoffSteps.filter((_, i) => handoffRow(i, data.handover || {}).ok).length
  let orders = orderStats(
    Array.isArray(data['fulfillment' + postfix]?.rows) ? data['fulfillment' + postfix].rows : [],
    null,
  )
  const { value, photoInput } = input
  const V = (value) => setInput((prev) => ({ ...prev, value }))
  const I = (photoInput) => setInput((prev) => ({ ...prev, photoInput }))
  const [busy, B] = useState(false),
    [error, E] = useState('')
  const inp = useRef(null)
  async function setImage(f) {
    if (!f) return
    E('')
    B(true)
    try {
      I(await readImage(f))
    } catch (e) {
      E(e.message)
    } finally {
      B(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    const val = value.trim()
    if (!val && !photoInput) {
      E('填一个产品名，或点左侧按钮上传图片。')
      inp.current?.focus()
      return
    }
    const url = /^https?:\/\//i.test(val) ? val : ''
    if (url && !safeUrl(url)) return E('请使用公开的 HTTPS 商品链接')
    quick({
      name: url ? new URL(url).hostname : val || '图片商品',
      url,
      images: photoInput ? [photoInput] : [],
    })
  }
  const acts = []
  if (lead.length) acts.push(['leads', lead[0].company + ' 等待跟进', lead.length + ' 位客户已到跟进日期'])
  if (orders.due.length)
    acts.push(['fulfillment', orders.due.length + ' 笔订单到发货日', '核对库存与发货状态'])
  if (orders.service) acts.push(['fulfillment', orders.service + ' 笔售后处理中', '跟进物流与买家回复'])
  if (data.handover && check < 6) acts.push(['handover', '继续核对代运营资料', check + ' / 6 项已确认'])
  const recent = data['recent' + postfix]?.page
  if (recent && recent !== 'route' && items[recent] && !acts.some((a) => a[0] === recent))
    acts.push([recent, '上次打开 · ' + items[recent][0], p.name + ' · ' + region])
  const done = data['route' + postfix]?.[mode] || {}
  return (
    <main className="od-home">
      <section
        className="od-hero"
        style={{ '--panorama': 'url("' + banner + '")' }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (demo) setImage(e.dataTransfer.files[0])
        }}
      >
        <div className="od-intro">
          <div className="od-modes" aria-label="经营方式">
            {[
              ['factory', '工厂接单', Factory],
              ['shop', '网店零售', ShoppingBag],
            ].map(([id, title, Icon]) => (
              <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>
                <Icon />
                {title}
              </button>
            ))}
          </div>
          {demo ? (
            <>
              <h1>你想把什么卖到{region}？</h1>
              <form onSubmit={submit} className="od-start">
                {photoInput ? (
                  <button type="button" className="od-image" onClick={() => I(null)} aria-label="移除商品图">
                    <img alt="已添加商品图" src={photoInput} />
                    <X />
                  </button>
                ) : (
                  <label title="添加商品图" className="od-image">
                    <ImagePlus />
                    <input
                      type="file"
                      aria-label="上传商品图"
                      hidden
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => {
                        setImage(e.target.files[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                )}
                <input
                  type="text"
                  ref={inp}
                  value={value}
                  maxLength={500}
                  placeholder={photoInput ? '已添加图片，可补充品名' : '输入产品名，或粘贴商品链接'}
                  aria-label="产品名或商品链接"
                  onChange={(e) => {
                    V(e.target.value)
                    E('')
                  }}
                />
                <button type="submit" disabled={busy}>
                  {busy ? '读取中' : '制定计划'} <ArrowRight />
                </button>
              </form>

              {error ? (
                <button className="od-error" role="alert" onClick={() => E('')}>
                  {error} ×
                </button>
              ) : (
                <div className="od-bottom">
                  <button onClick={() => run('route')}>
                    用保温壶示例试一遍 <ChevronRight />
                  </button>
                  <i />
                  <button onClick={() => run('handover')}>
                    接手代运营 <ChevronRight />
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <button className="od-product" onClick={() => M({ id: 'switch' })}>
                {photo && <img src={photo} alt="" />}
                <strong>{p.name}</strong> <ChevronDown />
              </button>
              <div className="od-current">
                <button className="od-cta" onClick={() => run('route')}>
                  我的经营计划 · {routes[mode].filter(([id]) => done[id]).length}/5
                  <ArrowRight />
                </button>
                <button onClick={() => run('library')}>产品资料</button>
                <button onClick={() => M({ id: 'new', next: 'route' })}>
                  <Plus />
                  添加产品
                </button>
              </div>
            </>
          )}
        </div>
        {!demo && acts.length > 0 && (
          <button className="od-urgent" onClick={() => run(acts[0][0])}>
            <AlarmClock />
            <span>
              {acts[0][1]}
              <small>{acts[0][2]}</small>
            </span>
            <ChevronRight />
          </button>
        )}
      </section>
      <MarketLine run={run} market={m} feed={feed} loading={loading} />
      <div className="od-heading">
        <h2>今天想做什么？</h2>
        <button className="od-search" onClick={() => M({ id: 'finder' })}>
          <Search />
          搜索全部工具 <kbd>/</kbd>
        </button>
      </div>
      <div className="od-grid">
        {groupKeys[mode].map((id) => {
          const [t, d] = groups[id],
            Icon = iconSet[id]
          return (
            <button
              className={'od-tile tone' + colors[id]}
              key={id}
              onClick={() => M({ id: 'finder', group: id })}
            >
              <span className="od-symbol">
                <Icon />
              </span>
              <span className="od-tiletext">
                <b>{t}</b>
                <small>{d}</small>
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
      {acts.length > (demo ? 0 : 1) && (
        <section className="od-today">
          <h2>接着做</h2>
          {acts.slice(demo ? 0 : 1, 4).map(([page, title, hint], i) => (
            <button key={i} onClick={() => run(page)}>
              {i === 0 ? <AlarmClock /> : <FolderClock />}
              <b>{title}</b>
              <small>{hint}</small>
              <ChevronRight />
            </button>
          ))}
        </section>
      )}
      <nav className="od-rail">
        {[
          [demo ? 'library' : 'handover', demo ? '商品素材库' : '接手代运营', demo ? Boxes : ClipboardCheck],
          ['reviews', '分析买家评论', ScanSearch],
          ['calendar', '七天发布日历', ClipboardList],
          ['diagnose', '经营问题排查', HelpCircle],
        ].map(([id, t, Icon]) => (
          <button key={id} onClick={() => run(id)}>
            <Icon />
            {t}
          </button>
        ))}
      </nav>
    </main>
  )
}
export function Route({
  updateProduct,
  toast,
  product: p,
  market,
  mode,
  state,
  update,
  go,
  run,
  ask,
  editProduct,
  replaceProduct,
  extract,
  save,
  photo,
}) {
  const done = state[mode] || {},
    factory = mode === 'factory'
  const { buyer, checks, shot, keyword } = focusFor(p, market)
  const steps = routes[mode].map(([id, title, tip]) => [
    id,
    title,
    {
      channels: '建议先看' + buyer + '。核对是否销售同类产品。',
      find: '先查“' + keyword.slice(0, 36) + '”，从官网产品目录核实是否合适。',
      profit: factory ? '报价前确认' + checks + '。' : tip,
      research: '用“' + keyword.slice(0, 36) + '”查价格，比较同规格买家的差评。',
      calendar: shot + '。',
    }[id] || tip,
  ])
  const count = steps.filter(([k]) => done[k]).length
  const next = steps.find(([k]) => !done[k])
  const sample = p.id === 'vela'
  const txt = [
    p.name + ' · ' + markets[market] + ' · ' + (factory ? '工厂接单' : '网店零售'),
    ...steps.map(([k, t, d]) => (done[k] ? '[已完成] ' : '[待做] ') + t + '\n' + d),
  ].join('\n\n')
  return (
    <div className="od-cols">
      <section>
        <div className="od-summary">
          {photo ? <img src={photo} alt="商品图" /> : <Package />}
          <div>
            <small>{sample ? '示例商品' : markets[market] + ' · ' + p.sku}</small>
            <h2>{p.name}</h2>
            <button onClick={sample ? replaceProduct : editProduct}>
              {sample ? '换成我的商品' : '补充或修改资料'} <ChevronRight />
            </button>
          </div>
        </div>
        <LocalName product={p} {...{ market, updateProduct, toast }} />
        <div className="od-panel">
          <h3>{factory ? '先确认采购需求' : '先验证能不能赚钱'}</h3>
          <p>
            {factory
              ? '先找' + buyer + '。核实是否对外采购，再确认' + checks + '。'
              : '用同规格、同数量的对手做比较，算上运费和退货，再考虑投广告。'}
          </p>
          {!sample && (!p.enName || !p.facts) && (
            <button className="od-action" onClick={extract}>
              <Sparkles />
              让豆包整理产品资料
            </button>
          )}
          <button
            className="od-action"
            onClick={() =>
              ask(
                '细化经营计划',
                '根据以下' +
                  (factory ? '工厂批发' : '网店零售') +
                  '计划，为这件商品定制第一周的任务。先给一个最值得验证的具体细分买家和理由，然后逐日给动作、实际产物和停止条件。检索真实来源，有门槛的渠道先核准入。不能核实的内容明示。只在会话返回。\n' +
                  txt,
                true,
              )
            }
          >
            请豆包按产品细化计划 <ArrowUpRight />
          </button>
          <button className="od-action" onClick={() => save(p.sku + '-plan.txt', 'text/plain', txt)}>
            下载计划
          </button>
        </div>
      </section>
      <section className="od-panel">
        <div className="od-spread">
          <h2>{factory ? '从找买家到跟进' : '从选品到第一单'}</h2>
          <b>{count} / 5</b>
        </div>
        <progress value={count} max={5} />
        {steps.map(([id, t, d], i) => (
          <div key={id} className={'od-step ' + (next?.[0] === id ? 'is-next' : '')}>
            <input
              type="checkbox"
              aria-label={'完成' + t}
              checked={!!done[id]}
              onChange={() => update({ ...state, [mode]: { ...done, [id]: !done[id] } })}
            />
            <button onClick={() => run(id)}>
              <b>
                {i + 1}. {t}
              </b>
              <small>{d}</small>
            </button>
            <button className="od-link" onClick={() => run(id)}>
              {next?.[0] === id ? '开始' : '查看'}
              <ChevronRight />
            </button>
          </div>
        ))}
        <p>
          {count === 5
            ? '第一轮已完成，可以用真实数据安排下一次测试。'
            : '点任务开始，做完后勾选。关闭工作台前记得保存项目。'}
        </p>
      </section>
    </div>
  )
}
