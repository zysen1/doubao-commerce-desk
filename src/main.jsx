import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Globe2,
  ArrowRight,
  Box,
  Plus,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Images,
  Radar,
  Store,
  ChartNoAxesCombined,
  UsersRound,
  Clapperboard,
  Bookmark,
  Play,
  Download,
  FolderOpen,
  HelpCircle,
  X,
  Check,
  FileText,
  ImagePlus,
  Copy,
  Trash2,
  PackageOpen,
  Send,
  RefreshCw,
  ExternalLink,
  Search,
  Sparkles,
  AlarmClock,
  ScanEye,
  PenLine,
  FolderDown,
  FolderInput,
  Package,
} from 'lucide-react'
import {
  board,
  base64,
  context,
  demo,
  initial,
  locale,
  markets,
  platforms,
  radarBrief,
  readImage,
  scenes,
  safeUrl,
  validateProject,
  localStamp,
} from './domain'
import { fetchLive, searchLinks } from './feed'
import { exportStore, getStoreCopy } from './store'
import { connectHost } from './doubao'
import { fitProject } from './archive'
import channels from '../data/channels.json'
import Studio from './Studio'
import Social from './Social'
import Measure, { buildTrackingUrl, variantTags } from './Measure'
import './style.css'
import { Week, Writer, Tasks, Service, taskTitles } from './Marketing.jsx'
import { services, writers, listingPrice, switchListing } from './marketing.js'
import AdCoach from './AdCoach.jsx'
import './marketing.css'
import { Desk, Route, Finder, labels } from './Desk'
import { extras, groups } from './operations.js'
import { Transfer, Research, Diagnose } from './Business'
import Profit from './Profit'
import Leads from './Leads'
import Calendar from './Calendar'
import Fulfillment from './Fulfillment'
import Channels from './Channels'
import Visual from './Visual'
import { resumeView } from './resume-view.js'
import { useDevice, DeviceRow, leadFolders, SaveState } from './Device.jsx'
import './desk.css'
import { Connections } from './Live.jsx'
import Reviews from './Reviews.jsx'
import { assistFor } from './assist.js'
const embedded = window.parent !== window
document.documentElement.classList.toggle('host', embedded)
const host = connectHost((ctx) => {
  if (ctx.theme) document.documentElement.dataset.theme = ctx.theme
}).catch(() => null)
const art = (id) => document.getElementById('art-' + id)?.src
const media = (name, type = 'image/webp') =>
  window.MERCHANT?.[name] ? 'data:' + type + ';base64,' + window.MERCHANT[name] : ''
const film = media('mini.mp4', 'video/mp4')
const uid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)
const fields = {
  name: '商品名称',
  brand: '品牌',
  sku: 'SKU',
  enName: '目标市场商品名',
  audience: '目标人群',
  url: '商品链接',
  facts: '已核实卖点 · 每行一条',
}
const stock = [
  ['angle', '侧面主图'],
  ['front', '正面图'],
  ['detail', '旋盖细节'],
  ['hero', '悬空角度'],
  ['coral', '珊瑚橙'],
  ['sage', '鼠尾草绿'],
]
const tools = [
  ['library', '商品素材', Images, '商品档案和图片', 'teal'],
  ['studio', '3D 建模', Box, 'Blender 模型', 'purple'],
  ['radar', '热点雷达', Radar, '搜索与订阅', 'amber'],
  ['social', '社媒运营', UsersRound, '账号与排期', 'blue'],
  ['store', '店铺上新', Store, '独立站与亚马逊', 'red'],
  ['measure', '获客复盘', ChartNoAxesCombined, '归因与成本', 'green'],
]
const titles = Object.fromEntries(
  [...tools, ['creative', '创意工坊'], ['projects', '我的项目']].map((a) => a.slice(0, 2)),
)
Object.assign(titles, taskTitles, labels, { creative: '做广告短片', route: '我的经营计划' })
const productBrief =
  '优先用商品资料与图片识别品类、型号、规格、外观和人群，有公开商品链接时核实原页面。请把可验证的商品名、品牌、SKU、当地商品名、目标人群、逐行卖点整理成可以直接复制的商品卡。单独给出一段严格 JSON，字段名固定为 brand、name（中文）、enName（目标市场语言）、sku、audience、facts（当地语言的卖点字符串数组），未知用空字符串。另列最影响下单的三个待确认问题。不要把外观推测当成性能承诺。'
const fallback = '无法读取此项目，请选择从工作台导出的 JSON 文件'
const clean = (s) => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').slice(0, 92)
const dateTime = () => new Date().toISOString()
const isDemo = (p) => p.id === demo.id
function assets(p) {
  return [
    ...p.images.map((img, i) => [img, '素材 ' + (i + 1)]),
    ...(isDemo(p) ? stock.map(([id, t]) => [media(id + '.png'), t]) : []),
  ]
}
function Modal({ title, children, close, large = false }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current,
      focus = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      focus?.focus?.()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={large ? 'large' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="inner">
        <div className="modalTop">
          <h2>{title}</h2>
          <button className="ico" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
function Tabs({ items, active, pick }) {
  return (
    <div className="tabs">
      {Object.entries(items).map(([id, t]) => (
        <button key={id} className={active === id ? 'chosen' : ''} onClick={() => pick(id)}>
          {t}
        </button>
      ))}
    </div>
  )
}
function Select({ value, items, onChange, label }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(items).map(([key, v]) => (
        <option key={key} value={key}>
          {v}
        </option>
      ))}
    </select>
  )
}
const buyerResearch = (title, body) => title.startsWith('查找') && body.includes('导入客户表')
function summarize(title, body, m) {
  if (buyerResearch(title, body))
    return '只查公开来源。复制豆包返回的表格，在「导入客户表」粘贴并核对，确认后入库。不会联系买家。'
  if (title.endsWith('豆包精修'))
    return '豆包会根据商品资料改写正文。收到结果后，复制需要的部分，点「粘贴豆包成稿」即可保留。'
  if (title.includes('秒') && title.includes('短片'))
    return (
      '将分镜、商品资料和选中的图片交给豆包，制作' +
      locale[m] +
      '短片。若没有视频工具，先交付逐镜提示词和字幕文件。'
    )
  if (title === '安排热点晨报')
    return (
      '核对时间和范围后，由豆包准备自动任务。' +
      (body.match(/每天北京时间 .{5}/)?.[0] || '') +
      '，仅在本人的豆包内接收。'
    )
  if (title === '全网找选题') return '查找近期话题和视觉玩法，附原始链接。最后给出一条最值得试拍的分镜。'
  if (title === '从图片和链接提取卖点')
    return '按图片和商品页整理可核对的商品卡。收到结果后，点「修改商品资料」或「编辑商品」，展开「粘贴豆包返回的商品卡」即可。'
  if (title.includes('本地化上新'))
    return '核对现有卖点并改写为' + locale[m] + '，同时列出发布前仍需确认的事项。'
  if (title === '看截图复盘广告')
    return '仅读取你选择的广告截图，核对数据和成本，给出最多三项改进建议。不会修改广告账户。'
  if (title.includes('复盘')) return '分析当前渠道数据，给出两项优先行动和下一轮测试。'
  const simple = body.split('\n')[0].split('。')[0]
  return simple.length > 72 ? simple.slice(0, 72) + '…' : simple + '。'
}
// A standalone personal copy can carry an initial project. An existing device
// snapshot wins, and the distributable never includes a merchant's data.
function firstProject() {
  const seed = !embedded && document.getElementById('initial-project')
  if (seed)
    try {
      return validateProject(JSON.parse(seed.textContent))
    } catch {}
  return initial
}
const boot = firstProject()
const bootView = resumeView(boot)
function App() {
  const [s, set] = useState(boot),
    [page, P] = useState(bootView.page),
    [modal, M] = useState(null),
    [msg, N] = useState(''),
    [scene, L] = useState(scenes[0]),
    [channel, C] = useState('tiktok'),
    [topic, T] = useState(null),
    [tracking, setTracking] = useState(null),
    [packing, setPacking] = useState(false)
  const [entry, setEntry] = useState(bootView.entry),
    [leadView, setLeadView] = useState(null),
    [importSession, setImportSession] = useState(0),
    [priceView, setPriceView] = useState(null),
    [breadcrumb, crumb] = useState(null)
  const [input, setInput] = useState({ value: '', photoInput: null })
  const mode = s.mode === 'shop' ? 'shop' : 'factory'
  useEffect(() => {
    function hotkey(e) {
      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !modal &&
        !e.target.closest('input,textarea,select,[contenteditable]')
      ) {
        e.preventDefault()
        M({ id: 'finder' })
      }
    }
    window.addEventListener('keydown', hotkey)
    return () => window.removeEventListener('keydown', hotkey)
  }, [modal])
  const [fromWeek, from] = useState(false)
  const [feed, F] = useState(null),
    [loading, B] = useState(false),
    [term, Q] = useState(''),
    [feedError, E] = useState('')
  const { market, products, active, drafts, favs, data } = s,
    product = products.find((p) => p.id === active)
  const alertRef = useRef(),
    feedId = useRef(0)
  function toast(text) {
    clearTimeout(alertRef.current)
    N(text)
    alertRef.current = setTimeout(() => N(''), 3400)
  }
  function patch(fields) {
    set((old) => ({ ...old, ...fields }))
  }
  const close = () => M(null)
  function go(id, pair = null) {
    close()
    if (id === 'home' || id === 'projects' || id === breadcrumb) crumb(null)
    else if (['route', 'handover'].includes(page)) crumb(page)
    setEntry(null)
    setLeadView(null)
    setPriceView(null)
    if (labels[id] && id !== 'handover' && page !== id) {
      set((old) => ({
        ...old,
        data: { ...old.data, ['recent-' + old.active + '-' + old.market]: { page: id } },
      }))
    }
    setTracking(id === 'measure' ? pair : null)
    if (['home', 'week', 'projects'].includes(id)) from(false)
    P(id)
    document.getElementById('root').scrollTop = 0
    window.scrollTo(0, 0)
  }
  const creativeKey = 'creative-' + active + '-' + market
  const previous = data[creativeKey] || {}
  function create(ch, sc, src = null) {
    C(ch || (Object.hasOwn(platforms, previous.channel) ? previous.channel : 'tiktok'))
    L(sc || scenes.find((x) => x.id === previous.scene) || scenes[0])
    T(src)
    go('creative')
  }
  function openTask(id, viaPlan = false, variant) {
    if (variant && writers.includes(id)) {
      area('write-' + id + '-' + active + '-' + market).update((prev) => ({ ...prev, choice: variant }))
    }
    if (viaPlan === true) from(true)
    if (id === 'creative') create()
    else go(id)
  }
  function toggleFav(id) {
    patch({ favs: favs.includes(id) ? favs.filter((x) => x !== id) : [id, ...favs] })
  }
  function ask(title, body, photo = false) {
    M({
      id: 'ask',
      title,
      buyerTable: page === 'leads' && buyerResearch(title, body),
      summary: summarize(title, body, market),
      routeLabel: assistFor(title, page).label,
      text:
        (title === '排查账号异常' ? '' : context(product, market)) +
        '\n本次经营方式为' +
        (mode === 'factory' ? '工厂接单，面向企业采购。' : '网店零售，面向个人消费者。') +
        '\n\n' +
        body +
        '\n\n' +
        assistFor(title, page).instruction +
        '\n\n可以直接完成本次所需的内容和文件。公开发布、对外发送资料、注册、付款、连接新服务或使用付费额度前，请先向我确认。',
      photo: typeof photo === 'string' ? photo : photo ? assets(product)[0]?.[0] : null,
    })
  }
  async function copy(t) {
    try {
      await navigator.clipboard.writeText(t)
      toast('已复制')
    } catch {
      M({ id: 'copy', text: t })
    }
  }
  async function save(filename, mime, value) {
    try {
      let bytes =
        typeof value === 'string'
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? value
            : new Uint8Array(value)
      if (bytes.byteLength > 25 * 1024 * 1024) throw Error('文件超过 25 MB，请减少图片后分批导出')
      const bridge = await host
      if (embedded && !bridge) throw Error('未连接豆包，暂不能下载，请重新打开工作台')
      if (bridge) await bridge.save(clean(filename), mime.split(';')[0], base64(bytes))
      else {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([bytes], { type: mime }))
        link.download = clean(filename)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 20000)
      }
      toast('已提交下载 · ' + filename)
    } catch (e) {
      toast(e.message)
    }
  }
  async function open(url) {
    if (!url || !safeUrl(url)) return toast('请检查 HTTPS 链接')
    try {
      if (embedded) {
        const app = await host
        if (!app) throw Error('链接暂不可用，请复制地址')
        await app.open(url)
      } else window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      M({ id: 'copy', text: url })
    }
  }
  function downloadImage(src, title) {
    const [type, payload] = src.split(',')
    const mime = type.slice(5).split(';')[0]
    save(
      clean(product.sku || product.name) + '-' + title + '.' + mime.split('/')[1],
      mime,
      Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)),
    )
  }
  function updateProduct(updated) {
    patch({ products: products.map((p) => (p.id === updated.id ? updated : p)) })
  }
  function addImage(img) {
    if (!img?.startsWith('data:image/')) return toast('请重试')
    if (product.images.length >= 12) return toast('本商品已满 12 张，请先移除部分素材')
    updateProduct({ ...product, images: [...product.images, img] })
    toast('已添加至 ' + product.name + ' 素材库' + (product.images.length ? '，首图保持不变' : ''))
  }
  function addDraft(title, text, source = '创意工坊') {
    patch({
      drafts: [{ title, text, source, sku: active, id: uid(), market, at: dateTime() }, ...drafts],
    })
    toast('已加入项目草稿')
  }
  async function refresh(search = term) {
    const n = ++feedId.current
    search = search.replace(/\s+/gu, ' ').trim()
    Q(search)
    B(true)
    E('')
    try {
      const f = await fetchLive(market, search)
      if (n === feedId.current) F(f)
    } catch (err) {
      if (n === feedId.current) E(err.message)
    } finally {
      if (n === feedId.current) B(false)
    }
  }
  useEffect(() => {
    feedId.current++
    F(null)
    B(false)
    Q('')
    E('')
  }, [market])
  useEffect(() => {
    if (!['home', 'radar', 'ideas'].includes(page)) return
    // Never replay a product query on the home screen. Only fetch a public overview there.
    if (page === 'home' && term) return
    const interval = 15 * 60000
    function check() {
      if (document.hidden || navigator.onLine === false || loading) return
      if (!feed || feed.market !== market || Date.now() - Date.parse(feed.fetched_at) >= interval)
        refresh(term)
    }
    check()
    const timer = setInterval(check, 60000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [market, term, page, feed])
  const downloadArchive = (json, suffix = '') =>
    save(
      '跨境营销项目-' + clean(product.sku || product.name).slice(0, 44) + suffix + '.json',
      'application/json',
      json,
    )
  async function exportAll() {
    if (packing) return
    setPacking(true)
    try {
      const out = await fitProject(s)
      if (out.bytes > 25 * 1024 * 1024) throw Error('文字记录超过 25 MB，请先下载部分草稿。')
      if (out.mode === 'original') await downloadArchive(out.json)
      else M({ id: 'oversize', ...out })
    } catch (error) {
      toast(error.message)
    } finally {
      setPacking(false)
    }
  }
  async function load(file) {
    if (!file) return
    try {
      if (file.size > 25 * 1024 * 1024) throw Error('文件超过 25 MB')
      const v = validateProject(JSON.parse(await file.text()))
      M({ id: 'load', value: v })
    } catch (err) {
      toast(err instanceof SyntaxError ? fallback : err.message)
    }
  }
  const area = (key) => ({
    state: data[key] || {},
    update: (state) =>
      set((prev) => ({
        ...prev,
        data: { ...prev.data, [key]: typeof state === 'function' ? state(prev.data[key] || {}) : state },
      })),
  })
  const base = { product, market, ask, save, toast, open, create, copy, go, addDraft }
  const library = { ...base, products, active, addImage, updateProduct, M, downloadImage, patch }
  const radar = { ...base, feed, term, refresh, loading, feedError, M }
  const ad = data['budget-' + active + '-' + market] || {}
  const mk = {
    ...base,
    openTask,
    ad,
    extract: () => ask('从图片和链接提取卖点', productBrief, true),
    editProduct: () => M({ id: 'edit', next: page }),
    replaceProduct: () => M({ id: 'new', next: page }),
  }
  const weekProps = { ...mk, ...area('plan-' + active + '-' + market) }
  const showClip = () => M({ id: 'clip' })
  const switchProduct = (id) => {
    if (priceView && id !== active) leaveTrial()
    setTracking(null)
    T(null)
    patch({ active: id })
    close()
    if (page === 'projects') {
      crumb(null)
      go('home')
    }
  }
  const run = (id) => {
    if (page === 'handover' && isDemo(product) && ['import', 'fulfillment', 'measure'].includes(id)) {
      return M({
        id: 'new',
        next: id === 'import' ? 'leads' : id,
        entry: id === 'import' ? 'import' : null,
        transfer: true,
      })
    }
    if (
      page === 'home' &&
      isDemo(product) &&
      (input.value.trim() || input.photoInput) &&
      !['route', 'handover', 'library', 'projects'].includes(id)
    ) {
      const val = input.value.trim(),
        url = /^https?:\/\//i.test(val) ? val : ''
      if (url && !safeUrl(url)) {
        close()
        return toast('请检查商品链接，需完整 HTTPS 地址')
      }
      return quick(
        {
          name: url ? new URL(url).hostname : val || '图片商品',
          url,
          images: input.photoInput ? [input.photoInput] : [],
        },
        id,
      )
    }
    if (['find', 'inquiry', 'import', 'leads'].includes(id)) {
      go('leads')
      setEntry(id === 'leads' ? 'list' : id)
    } else openTask(id)
  }
  const quick = ({ name, url, images }, next = 'route') => {
    if (products.length >= 60) return toast('此项目已有 60 件产品，请先保存项目。')
    const id = uid()
    const p = {
      id,
      sku: 'SKU-' + id.slice(0, 6).toUpperCase(),
      name,
      url,
      images,
      brand: '',
      facts: '',
      audience: '',
      enName: !url && /^[a-zA-Z][a-zA-Z 0-9&+.'-]+$/.test(name) && ['US', 'GB'].includes(market) ? name : '',
      price: '',
    }
    patch({
      active: id,
      products: [
        p,
        ...products.filter(
          (x) =>
            !isDemo(x) ||
            x.images.length ||
            drafts.some((d) => d.sku === x.id) ||
            Object.keys(data).some((k) => k.includes('-' + x.id + '-') && !k.startsWith('recent-')) ||
            Object.keys(data.social || {}).some((k) => k.includes('_' + x.id + '_')),
        ),
      ],
    })
    setInput({ value: '', photoInput: null })
    if (['leads', 'find', 'inquiry', 'import'].includes(next)) {
      go('leads')
      setEntry(next === 'leads' ? 'list' : next)
    } else if (next === 'creative') {
      C('tiktok')
      L(scenes[0])
      T(null)
      go(next)
    } else go(next)
  }
  const projectFile = useRef(null)
  const restoreDevice = () => M({ id: 'load', device: true, value: device.info.value })
  const folders = page === 'home' || page === 'projects' ? leadFolders(s) : []
  const incoming = modal?.id === 'load' ? leadFolders(modal.value) : []
  function openCustomers(folder) {
    patch({
      active: folder.product.id,
      market: folder.market,
      ...(market === folder.market
        ? {}
        : { products: products.map((p) => switchListing(p, market, folder.market)) }),
    })
    go('leads')
    setEntry('list')
  }
  function receiveBuyerTable() {
    go('leads')
    // Returning from Find may already have 'import' as its original entry point.
    setImportSession((n) => n + 1)
    setEntry('import')
  }
  const common = { ...mk, mode, updateProduct, photo: assets(product)[0]?.[0], run, addImage }
  const scope = (name) => ({ ...common, ...area(name + '-' + active + '-' + market) })
  const leads = scope('leads')
  const trialRow =
    priceView?.active === active && priceView.market === market ? leads.state.buffers?.[priceView.view] : null
  function openTrial(view) {
    go('profit')
    setPriceView({ active, market, view })
  }
  function patchInquiry(change) {
    const { view } = priceView
    leads.update((prev) => {
      const row = prev.buffers?.[view]
      if (!row) return prev
      return { ...prev, buffers: { ...prev.buffers, [view]: { ...row, ...change(row) } } }
    })
  }
  function leaveTrial(view = 'list') {
    go('leads')
    setEntry(view)
  }
  const hasUpdates = Boolean(
    products.some((p) => !isDemo(p) || p.images.length) ||
    drafts.length ||
    favs.length ||
    Object.keys(data).some((k) => !k.startsWith('recent-')) ||
    s.mode,
  )
  const snapshot = useMemo(
    () => ({ project: s, view: resumeView(s, { page, entry: leadView ?? entry, priceView }) }),
    [s, page, entry, leadView, priceView],
  )
  function restoreSnapshot({ project, view }) {
    set(project)
    P(view.page)
    setEntry(view.entry)
    setLeadView(null)
    setPriceView(view.priceView)
    setImportSession((n) => n + 1)
    crumb(null)
    setTracking(null)
    from(false)
    setInput({ value: '', photoInput: null })
    const creative = project.data['creative-' + project.active + '-' + project.market] || {}
    C(Object.hasOwn(platforms, creative.channel) ? creative.channel : 'tiktok')
    L(scenes.find((x) => x.id === creative.scene) || scenes[0])
    T(null)
    Q('')
    close()
  }
  const device = useDevice(snapshot, toast, embedded, host, restoreSnapshot, hasUpdates)
  return (
    <div className={'shell v3 ' + (page === 'home' ? 'od-root' : '')}>
      <header className="mast">
        <button className="brand" onClick={() => go('home')}>
          <svg viewBox="0 0 40 40" className="od-mark" aria-hidden="true">
            <rect width="40" height="40" rx="11" fill="#245BE7" />
            <path fill="#fff" d="M6 17 33 7l-8 26-6-9 8-11-12 9z" />
            <path fill="#99cfff" d="m15 22 12-9-8 11-4 6z" />
          </svg>
          <span>
            跨境<span className="od-titlefull">电商</span>运营工作台
          </span>
        </button>
        <div className="row headerTools">
          <label className="region">
            <Globe2 />
            {markets[market]}市场
            <ChevronDown />
            <Select
              label="切换市场"
              value={market}
              items={markets}
              onChange={(m) => {
                if (priceView && m !== market) leaveTrial()
                patch({ market: m, products: products.map((p) => switchListing(p, market, m)) })
                setTracking(null)
                T(null)
                Q('')
              }}
            />
          </label>
          <i className="pipe" />
          <SaveState device={device} open={() => go('projects')} />
          {!hasUpdates && page === 'home' && (
            <button
              type="button"
              className="flat quickSave"
              onClick={() => projectFile.current?.click()}
              aria-label="导入项目"
              title="打开保存的项目 JSON，预览后再确认导入"
            >
              <FolderInput />
              <span>导入项目</span>
            </button>
          )}
          {hasUpdates && page !== 'projects' && (
            <button
              className="flat quickSave"
              onClick={exportAll}
              disabled={packing}
              title="下载一份项目备份"
              aria-label="保存项目"
            >
              <FolderDown />
              <span>{packing ? '整理中' : '备份'}</span>
            </button>
          )}
          <button className="flat" onClick={() => go('projects')}>
            <FolderOpen />
            我的项目{hasUpdates && <i className="dot" />}
          </button>
          <button
            className="ico help"
            title="使用指南"
            aria-label="使用指南"
            onClick={() => M({ id: 'help' })}
          >
            <HelpCircle />
          </button>
        </div>
      </header>
      <input
        ref={projectFile}
        hidden
        type="file"
        accept=".json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) load(file)
        }}
      />
      {page !== 'home' && (
        <div className="subhead">
          <button className="ico back" aria-label="返回首页" onClick={() => go('home')}>
            <ArrowLeft />
          </button>
          <h1>{titles[page]}</h1>
          {breadcrumb && breadcrumb !== page && (
            <button className="od-link od-back" onClick={() => go(breadcrumb)}>
              回到{breadcrumb === 'route' ? '计划' : '交接'}
            </button>
          )}
          <button
            className="ico od-global"
            aria-label="搜索全部工具"
            title="搜索全部工具"
            onClick={() => M({ id: 'finder' })}
          >
            <Search />
          </button>
          {fromWeek && (
            <button className="textBtn mk-back" onClick={() => go('week')}>
              回到计划
            </button>
          )}
          {page === 'measure' && tracking && (
            <button className="textBtn" onClick={() => go('creative')}>
              回到分镜
            </button>
          )}
          {page === 'studio' && (
            <button className="textBtn" onClick={() => go('library')}>
              查看素材库
            </button>
          )}
          {page !== 'projects' && (
            <button className="flat pick" onClick={() => M({ id: 'switch' })}>
              <Package />
              {isDemo(product) ? '示例 · ' : ''}
              {product.brand} {product.name}
              <ChevronDown />
            </button>
          )}
        </div>
      )}
      {page === 'home' && device.info.status === 'resume' && (
        <button className="od-resume" onClick={restoreDevice}>
          <FolderOpen /> 继续上次保存的项目 <ChevronRight />
        </button>
      )}
      {page === 'home' && folders.length > 0 && (
        <button className="od-resume" onClick={() => openCustomers(folders[0])}>
          <UsersRound />
          <span className="od-lead-folder">
            继续跟进 {folders[0].count} 家客户 · {markets[folders[0].market]} · {folders[0].product.name}
          </span>
          <ChevronRight />
        </button>
      )}
      {page === 'home' && (
        <Desk
          feed={feed}
          loading={loading}
          key={active}
          {...common}
          data={data}
          banner={art('harbor')}
          drafts={drafts}
          quick={quick}
          input={input}
          setInput={setInput}
          M={M}
          setMode={(mode) => patch({ mode })}
        />
      )}
      {page === 'route' && <Route key={active + market} {...scope('route')} />}
      {page === 'handover' && <Transfer {...common} {...area('handover')} />}
      {page === 'profit' &&
        (trialRow ? (
          <Profit
            {...common}
            mode="factory"
            inquiry={trialRow}
            update={(change) => patchInquiry((row) => ({ trial: change(row.trial || {}) }))}
            returnToInquiry={(price) => {
              if (price) patchInquiry((row) => (row.price || row.modified != null ? {} : { price }))
              leaveTrial(priceView.view)
            }}
          />
        ) : (
          <Profit key={active + market + mode} {...scope('profit')} />
        ))}
      {page === 'leads' && (
        <Leads
          key={active + market + (entry || '') + importSession}
          {...leads}
          entry={entry}
          onViewChange={setLeadView}
          openTrial={openTrial}
        />
      )}
      {page === 'calendar' && <Calendar key={active + market + mode} {...scope('calendar')} />}
      {page === 'reviews' && <Reviews key={active + market} {...scope('reviews')} />}
      {page === 'connections' && <Connections {...common} />}
      {page === 'research' && <Research key={active + market} {...scope('research')} />}
      {page === 'channels' && <Channels key={active + market + mode} {...scope('channels')} />}
      {page === 'fulfillment' && <Fulfillment key={active + market} {...scope('fulfillment')} />}
      {page === 'visual' && <Visual key={active + market} {...scope('visual')} />}
      {page === 'diagnose' && <Diagnose key={active + market} {...scope('diagnose')} />}
      {page === 'ideas' && (
        <>
          <div className="od-spread">
            <p>挑一个开场，换成自己的产品，写出第一版分镜。</p>
            <button className="btn primary" onClick={showClip}>
              <Play />
              看样片
            </button>
          </div>
          <section className="sec">
            <div className="lineHead">
              <h2>视觉灵感</h2>
              <span className="minor">选一个镜头，让产品出场</span>
              <button className="more" onClick={() => create()}>
                创意工坊
                <ChevronRight />
              </button>
            </div>
            <div className="sceneGrid">
              {scenes.map((sc) => (
                <div className="scene" key={sc.id}>
                  <button className="sceneOpen" onClick={() => create('tiktok', sc)}>
                    <img src={art(sc.id)} alt="" />
                    <div className="sceneText">
                      <b>{sc.title}</b>
                      <small>{sc.action}</small>
                    </div>
                  </button>
                  <button
                    className={'pin ' + (favs.includes(sc.id) ? 'marked' : '')}
                    aria-label={(favs.includes(sc.id) ? '取消收藏' : '收藏') + sc.title}
                    onClick={() => toggleFav(sc.id)}
                  >
                    <Bookmark fill={favs.includes(sc.id) ? 'currentColor' : 'none'} />
                  </button>
                </div>
              ))}
            </div>
          </section>
          <RadarView {...radar} compact />
        </>
      )}
      {modal?.id === 'finder' && (
        <Modal title={groups[modal.group]?.[0] || '全部工具'} close={close}>
          <Finder {...common} modal={modal} />
        </Modal>
      )}
      {page === 'projects' && (
        <>
          <div className="bar">
            <div className="grow">
              <b>当前项目</b>
              <p className="hint">项目文件包含客户与业务资料，请妥善保管。</p>
            </div>
            <button type="button" className="btn" onClick={() => projectFile.current?.click()}>
              <FolderInput />
              导入项目
            </button>
            <button className="btn primary" onClick={exportAll} disabled={packing}>
              <FolderDown />
              {packing ? '正在整理素材…' : '导出项目'}
            </button>
          </div>
          <DeviceRow device={device} resume={restoreDevice} />
          {folders.length > 0 && (
            <section className="sec">
              <h2>项目里的客户</h2>
              <div className="row wrap">
                {folders.map((folder) => (
                  <button
                    className="btn od-lead-folder"
                    key={folder.product.id + '-' + folder.market}
                    onClick={() => openCustomers(folder)}
                  >
                    {markets[folder.market]} · {folder.product.name} · {folder.count} 家客户 <ChevronRight />
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="lineHead">
            <h2>商品档案</h2>
            <button className="more" onClick={() => M({ id: 'new' })}>
              <Plus />
              添加商品
            </button>
          </div>
          <Products products={products} active={active} pick={switchProduct} />
          <section className="sec">
            <h2>收藏的灵感</h2>
            <div className="row wrap">
              {favs.length ? (
                scenes
                  .filter((sc) => favs.includes(sc.id))
                  .map((sc) => (
                    <button className="btn" key={sc.id} onClick={() => create('tiktok', sc)}>
                      {sc.title}
                      <ArrowRight />
                    </button>
                  ))
              ) : (
                <p className="hint">点击镜头右上角的书签，保留想试的创意。</p>
              )}
            </div>
          </section>
          <section className="sec">
            <h2>任务与草稿</h2>
            <Drafts items={drafts} show={(d) => M({ id: 'draft', d })} />
          </section>
        </>
      )}
      {page === 'week' && <Week {...weekProps} />}
      {writers.includes(page) && (
        <Writer
          kind={page}
          key={page + active + market}
          photo={assets(product)[0]?.[0]}
          {...mk}
          {...area('write-' + page + '-' + active + '-' + market)}
        />
      )}
      {Object.hasOwn(services, page) && (
        <Service
          id={page}
          key={page + active + market}
          {...mk}
          {...area('service-' + page + '-' + active + '-' + market)}
        />
      )}
      {page === 'budget' && (
        <AdCoach key={active + market} {...mk} {...area('budget-' + active + '-' + market)} />
      )}
      {page === 'library' && <Library {...library} />}
      {page === 'studio' && <Studio key={active} {...base} addImage={addImage} />}
      {page === 'creative' && (
        <Creative
          {...base}
          key={active + market}
          M={M}
          {...area(creativeKey)}
          changeScene={(sc) => {
            L(sc)
            T(null)
          }}
          changeChannel={C}
          scene={scene}
          channel={channel}
          topic={topic}
          showClip={showClip}
        />
      )}
      {page === 'radar' && <RadarView {...radar} />}
      {page === 'social' && <Social key={active + market} {...base} {...area('social')} />}
      {page === 'store' && (
        <Shop key={active + market} {...base} {...area('store-' + active + '-' + market)} />
      )}
      {page === 'measure' && (
        <Measure
          key={active + market}
          {...base}
          tracking={tracking}
          {...area('measure-' + active + '-' + market)}
        />
      )}
      {modal?.id === 'switch' && (
        <Modal title="切换商品" close={close}>
          <Products products={products} active={active} pick={switchProduct} />
          <div className="actions">
            <button className="btn" onClick={() => go('projects')}>
              <FolderOpen />
              导入项目
            </button>
            <button className="btn primary" onClick={() => M({ id: 'new' })}>
              <Plus />
              添加商品
            </button>
          </div>
        </Modal>
      )}
      {['new', 'edit'].includes(modal?.id) && (
        <ProductForm
          {...library}
          close={close}
          mode={modal.id}
          transfer={modal.transfer}
          onSave={(updated) => {
            const list =
              modal.id === 'edit'
                ? products.map((p) => (p.id === active ? updated : p))
                : [
                    updated,
                    ...products.filter(
                      (p) =>
                        !isDemo(p) ||
                        p.images.length ||
                        drafts.some((d) => d.sku === p.id) ||
                        Object.keys(data).some(
                          (key) => !key.startsWith('recent-') && key.includes('-' + p.id + '-'),
                        ) ||
                        Object.keys(data.social || {}).some((key) => key.includes('_' + p.id + '_')),
                    ),
                  ]
            setInput({ value: '', photoInput: null })
            patch({ products: list, active: updated.id })
            if (modal.next) {
              go(modal.next)
              if (modal.entry) setEntry(modal.entry)
            } else {
              go('library')
            }
            if (modal.next === 'home') crumb(null)
            toast(modal.id === 'edit' ? '商品已更新，已编辑的文案保留原样' : '已切换到你的商品')
          }}
        />
      )}
      {modal?.id === 'ask' && (
        <SendDialog {...base} {...modal} close={close} receiveBuyerTable={receiveBuyerTable} />
      )}
      {modal?.id === 'copy' && (
        <Modal title="选中后复制" close={close}>
          <textarea rows={6} autoFocus readOnly onFocus={(e) => e.target.select()} value={modal.text} />
        </Modal>
      )}
      {modal?.id === 'clip' && (
        <Modal title="蹦极回弹 · 三维样片" close={close}>
          <video src={film} controls autoPlay playsInline muted loop className="reel" />
          <div className="actions">
            <button
              className="btn"
              onClick={() =>
                save(
                  'VELA-reel.mp4',
                  'video/mp4',
                  Uint8Array.from(atob(window.MERCHANT['mini.mp4']), (c) => c.charCodeAt(0)),
                )
              }
            >
              <Download />
              下载样片
            </button>
            <button className="btn primary" onClick={() => create('tiktok', scenes[0])}>
              用这个镜头
              <ArrowRight />
            </button>
          </div>
        </Modal>
      )}
      {modal?.id === 'remove' && (
        <Modal title="从项目中移除这张图片？" close={close}>
          <img className="removePic" src={product.images[modal.i]} />
          <p>仅移除本次项目里的这张图片，原文件保留。</p>
          <div className="actions">
            <button className="btn" onClick={close}>
              取消
            </button>
            <button
              className="btn primary"
              onClick={() => {
                updateProduct({ ...product, images: product.images.filter((_, i) => i !== modal.i) })
                close()
              }}
            >
              移除图片
            </button>
          </div>
        </Modal>
      )}
      {modal?.id === 'image' && (
        <Modal title={modal.title} close={close}>
          <img className="fullPic" src={modal.img} />
          <div className="actions">
            <button className="btn" onClick={() => downloadImage(modal.img, modal.title)}>
              <Download />
              下载图片
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (modal.img !== product.images[0])
                  updateProduct({
                    ...product,
                    images: [modal.img, ...product.images.filter((x) => x !== modal.img)],
                  })
                close()
                toast('这张图将作为首选参考图')
              }}
            >
              设为首选参考图
            </button>
          </div>
        </Modal>
      )}
      {modal?.id === 'oversize' && (
        <Modal title="项目超过单文件 25 MB 限制" close={close}>
          <p>
            {modal.mode === 'compressed'
              ? '可导出一份图片压缩后的完整项目。'
              : '图片压缩后仍然超限。这份存档只含商品资料、草稿和运营记录，不含图片，请另行保存图片。'}
            当前项目原图不变。
          </p>
          <div className="actions">
            <button className="btn" onClick={close}>
              取消
            </button>
            <button
              className="btn primary"
              onClick={() => {
                close()
                downloadArchive(modal.json, modal.mode === 'compressed' ? '-压缩版' : '-无图片')
              }}
            >
              {modal.mode === 'compressed' ? '导出压缩副本' : '导出无图片副本'}
            </button>
          </div>
        </Modal>
      )}
      {modal?.id === 'load' && (
        <Modal title="打开存档" close={close}>
          <p>
            将载入 {modal.value.products.length} 个商品、{modal.value.drafts.length} 份草稿、
            {incoming.reduce((sum, group) => sum + group.count, 0)} 条客户记录。
            {incoming.length > 0 && '导入后可在首页继续跟进，在「我的项目」按商品和市场查看全部客户。'}
            导入会替换当前项目，未备份的改动将丢失。
            {device.info.status === 'saved' && !modal.device && '自动存档也会更新为导入内容。'}
          </p>
          <div className="actions">
            <button className="btn" onClick={exportAll}>
              先导出当前项目
            </button>
            <button
              className="btn primary"
              onClick={() => {
                if (modal.device) return device.resume()
                crumb(null)
                setInput({ value: '', photoInput: null })
                set({
                  ...modal.value,
                  products: modal.value.products.map((p) => ({
                    ...p,
                    offerPrice: listingPrice(p.price, modal.value.market),
                  })),
                })
                go('home')
              }}
            >
              确认导入
            </button>
          </div>
        </Modal>
      )}
      {modal?.id === 'draft' && (
        <EditDraft
          {...base}
          d={modal.d}
          close={close}
          update={(d) => {
            patch({ drafts: drafts.map((a) => (a.id === d.id ? d : a)) })
            close()
          }}
        />
      )}
      {modal?.id === 'help' && <Guide close={close} go={go} />}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </div>
  )
}
function Guide({ close, go }) {
  return (
    <Modal title="第一次使用" close={close}>
      <div className="guide">
        <h3>手头只有产品？</h3>
        <p>
          首页选「工厂接单」或「网店零售」，在右上角切换目标市场。输入品名、传图或粘贴公开链接，选「制定计划」。只传图或链接时，先让豆包核对商品资料。
        </p>
        <h3>从代运营手里接回来？</h3>
        <p>打开交接清单，复制待交接事项，核实哪些客户没回、订单没发、广告仍在花钱。</p>
        <h3>想完成一件具体的事？</h3>
        <p>
          点任务卡，或按 /
          搜「报价」「TikTok」「没订单」。点击带豆包的操作会先显示确认页。结果在豆包会话里查看，发帖、上架和付款需要另外操作。
        </p>
        <h3>下次继续</h3>
        <p>
          看右上角的存档状态。显示「已自动保存」后，下次打开会继续上次的工作。如果未连接，请先下载备份。项目含客户资料，请妥善保管。
        </p>
      </div>
      <div className="actions">
        <button className="btn" onClick={() => go('handover')}>
          接手代运营
        </button>
        <button className="btn primary" onClick={() => go('route')}>
          看经营计划
        </button>
      </div>
    </Modal>
  )
}
function Products({ products, active, pick }) {
  return (
    <div className="products">
      {products.map((p) => (
        <button className="prod" key={p.id} onClick={() => pick(p.id)}>
          {assets(p)[0] ? <img src={assets(p)[0][0]} alt="" /> : <Package />}
          <div>
            <b>
              {p.brand} {p.name}
            </b>
            <small>
              {isDemo(p) ? '示例 · ' : ''}
              {p.sku} · {assets(p).length} 张图片
            </small>
          </div>
          {p.id === active ? <Check /> : <ChevronRight />}
        </button>
      ))}
    </div>
  )
}
function Drafts({ items, show }) {
  return items.length ? (
    <div className="list">
      {items.map((d) => (
        <button key={d.id} className="listItem" onClick={() => show(d)}>
          <FileText />
          <b>{d.title}</b>
          <small>
            {markets[d.market]} · {d.source}
          </small>
          <span className="minor">{localStamp(d.at)}</span>
          <ChevronRight />
        </button>
      ))}
    </div>
  ) : (
    <p className="hint">保存的分镜和任务草稿会出现在这里。</p>
  )
}
function EditDraft({ d, close, update, save, copy }) {
  const [text, W] = useState(d.text)
  return (
    <Modal title={d.title} close={close} large>
      <textarea rows={14} value={text} onChange={(e) => W(e.target.value)} />
      <div className="actions">
        <button className="btn" onClick={() => copy(text)}>
          复制
        </button>
        <button className="btn" onClick={() => save(clean(d.title) + '.txt', 'text/plain', text)}>
          下载
        </button>
        <button className="btn primary" onClick={() => update({ ...d, text, at: dateTime() })}>
          保存修改
        </button>
      </div>
    </Modal>
  )
}
function SendDialog({
  title,
  buyerTable,
  receiveBuyerTable,
  text,
  photo,
  summary,
  routeLabel,
  product,
  market,
  copy,
  addDraft,
  close,
  toast,
}) {
  const [extra, H] = useState(''),
    [raw, V] = useState(text),
    [include, I] = useState(!!photo),
    [busy, W] = useState(false),
    [error, E] = useState('')
  const [caps, setCaps] = useState(undefined)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    let active = true
    if (embedded)
      host.then((app) => {
        if (!active) return
        setCaps(app?.capabilities || null)
        if (!app?.capabilities?.message?.image) I(false)
      })
    return () => {
      active = false
      mounted.current = false
    }
  }, [])
  const textOK = caps?.message && (Object.keys(caps.message).length === 0 || caps.message.text)
  const copyOnly = embedded && caps !== undefined && !textOK
  const manualImage = embedded && photo && caps !== undefined && !caps?.message?.image
  const value = raw + (extra.trim() ? '\n补充要求  ' + extra.trim() : '')
  async function submit() {
    W(true)
    E('')
    try {
      const app = await host
      if (!app) throw Error('豆包未连接。可复制任务，粘贴到豆包工作中继续。')
      const out = await app.send(value, include ? photo : null)
      if (!mounted.current) return
      addDraft(title, value, '豆包任务')
      if (buyerTable && out.status === 'submitted') {
        receiveBuyerTable()
        toast('调研已提交。等豆包回复后，复制表格和表头，粘贴到这里预览。')
        return
      }
      close()
      toast(
        buyerTable
          ? '请先在豆包会话确认提交。收到表格后到「导入客户表」粘贴。'
          : out.status === 'submitted'
            ? '已提交给豆包，请在会话查看进度'
            : '任务已交给豆包，请在会话确认',
      )
    } catch (e) {
      E(e.message)
    } finally {
      W(false)
    }
  }
  return (
    <Modal title={title} close={close} large>
      <div className="brief">
        <b>
          {product.brand} {product.name}　·　{markets[market]}
        </b>
        <p>{summary}</p>
        {routeLabel && <div className="mx-skill">任务用途 · {routeLabel}　执行能力以当前豆包会话为准</div>}
      </div>
      {photo && (
        <label className="refImage">
          <input
            type="checkbox"
            disabled={!!manualImage}
            checked={include}
            onChange={(e) => I(e.target.checked)}
          />
          <img alt="" src={photo} />
          {title === '看截图复盘广告' ? '附上已脱敏的广告截图' : '附上商品参考图'}
        </label>
      )}
      {copyOnly ? (
        <p className="notice">当前窗口无法直接提交，请复制到豆包会话，图片需手动添加。</p>
      ) : manualImage ? (
        <p className="notice">当前窗口只能发送文字。若要识别图片，请复制任务并在会话中手动附图。</p>
      ) : null}
      <input
        aria-label="补充要求"
        maxLength={500}
        placeholder="补充要求（可选）"
        value={extra}
        onChange={(e) => H(e.target.value)}
      />
      <details className="original">
        <summary>查看和修改完整指令</summary>
        <textarea
          aria-label="豆包任务"
          rows={7}
          value={raw}
          onChange={(e) => V(e.target.value)}
          maxLength={19000}
        />
      </details>
      <p className="hint">
        {embedded
          ? '发送后在豆包会话里查看结果。任务文字会存进项目，请先移除隐私信息。'
          : '独立预览可复制任务。在豆包工作中使用时，可直接发送给豆包。'}
      </p>
      {error && <p className="notice">{error}</p>}
      <div className="actions">
        <button
          className="btn"
          onClick={() => {
            addDraft(title, value, '豆包任务')
            close()
          }}
        >
          存草稿
        </button>
        <button className={'btn ' + (embedded && !copyOnly ? '' : 'primary')} onClick={() => copy(value)}>
          <Copy />
          复制任务
        </button>
        {embedded && !copyOnly && (
          <button
            className="btn primary"
            disabled={busy || !value.trim() || caps === undefined}
            onClick={submit}
          >
            <Send />
            {busy ? '提交中…' : '发送给豆包'}
          </button>
        )}
      </div>
    </Modal>
  )
}
function ProductForm({ product, close, onSave, mode, products, market, transfer }) {
  const [status, toast] = useState(''),
    [card, setCard] = useState('')
  function applyCard() {
    try {
      const obj = JSON.parse(card.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, ''))
      const values = {}
      for (const key of ['brand', 'name', 'enName', 'sku', 'audience', 'facts']) {
        const v =
          key === 'facts' && Array.isArray(obj[key])
            ? obj[key].filter((x) => typeof x === 'string').join('\n')
            : obj[key]
        if (
          typeof v === 'string' &&
          v.trim() &&
          !/^(待核验|待确认|未知|未提供|未披露|无|不详|待补)$/.test(v.trim())
        )
          values[key] = v.trim().slice(0, key === 'facts' ? 2400 : 100)
      }
      if (!Object.keys(values).length) throw Error()
      U({ ...p, ...values })
      setCard('')
      toast('已填入表单，请核对后保存。')
    } catch {
      toast('请粘贴豆包返回的整张 JSON 商品卡，包括两端的大括号。')
    }
  }
  const [p, U] = useState(
    mode === 'edit'
      ? product
      : {
          id: uid(),
          images: [],
          name: '',
          brand: '',
          enName: '',
          sku: '',
          facts: '',
          url: '',
          audience: '',
        },
  )
  const [busy, W] = useState(false)
  const field = (key, placeholder) => (
    <label className="field">
      {fields[key]}
      <input
        maxLength={key === 'url' ? 500 : 100}
        value={p[key]}
        onChange={(e) => U({ ...p, [key]: e.target.value })}
        placeholder={placeholder}
      />
    </label>
  )
  async function upload(file) {
    if (!file) return
    if (p.images.length >= 12) return toast('已有 12 张图，请在商品素材中先移除一张。')
    try {
      W(true)
      const img = await readImage(file)
      U((v) => (v.images.length >= 12 ? v : { ...v, images: [img, ...v.images] }))
    } catch (e) {
      toast(e.message)
    } finally {
      W(false)
    }
  }
  function commit() {
    if (!p.name.trim() && !p.url.trim() && !p.images.length)
      return toast('上传一张图，或填写名称、链接中的任意一项')
    if (!safeUrl(p.url)) return toast('请输入完整的 HTTPS 商品链接')
    if (p.sku.trim() && products.some((a) => a.id !== p.id && a.sku === p.sku.trim()))
      return toast('该 SKU 已存在，请切换商品或更换 SKU')
    if (mode === 'new' && products.length >= 60) return toast('每个项目最多 60 个商品，请另存后新建')
    const n =
      p.name.trim() ||
      (p.url ? new URL(p.url).hostname : '新商品 ' + (products.filter((x) => x.id !== 'vela').length + 1))
    const offerPrice = listingPrice(p.price, market)
    if (p.price?.trim() && !offerPrice)
      return toast(market === 'JP' ? '公开售价请填写正整数日元' : '公开售价只需填数字，最多两位小数')
    onSave({ ...p, offerPrice, name: n, sku: p.sku.trim() || 'SKU-' + p.id.slice(0, 5).toUpperCase() })
  }
  return (
    <Modal title={mode === 'edit' ? '编辑商品' : '添加商品'} close={close}>
      {mode === 'new' && (
        <p className="hint">
          {transfer
            ? '先填要交接的产品名，避免把业务记录存进示例商品。'
            : '图片、品名、公开链接，任选一项就能开始。'}
        </p>
      )}
      {mode === 'edit' && (
        <details className="cardPaste">
          <summary>粘贴豆包返回的商品卡</summary>
          <textarea
            rows={3}
            value={card}
            onChange={(e) => setCard(e.target.value)}
            placeholder="粘贴完整的 JSON 商品卡"
          />
          <button className="textBtn" onClick={applyCard}>
            填入表单
            <ArrowRight />
          </button>
        </details>
      )}
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          upload(e.dataTransfer.files[0])
        }}
      >
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => upload(e.target.files[0])}
        />
        {p.images[0] ? <img src={p.images[0]} /> : <ImagePlus />}
        <div>
          {busy ? '读取中…' : p.images[0] ? '选择新的首图' : '点击或拖入商品图'}
          <small>JPG、PNG、WebP · 最多 12 MB</small>
        </div>
      </label>
      {field('name', '有图或链接时可以稍后补充')}
      {field('url', '粘贴公开商品链接，可选')}
      <details open={mode === 'edit'}>
        <summary>当地品名、售价和更多资料</summary>
        <div className="duo">
          {field('brand', '品牌名称')}
          {field('sku', '留空自动生成')}
          {field('enName', '用于当地店铺')}
          {field('audience', '主要购买人群')}
          <label className="field">
            {markets[market]}站公开售价（选填）
            <input
              value={p.price || ''}
              maxLength={14}
              placeholder={{ US: '美元', GB: '英镑', DE: '欧元', JP: '日元' }[market]}
              inputMode="decimal"
              onChange={(e) => U({ ...p, price: e.target.value })}
            />
          </label>
          <p className="hint">品名译文、链接和公开售价按市场保存。其余商品资料共用。</p>
        </div>
        <label className="field">
          {fields.facts}
          <textarea
            rows={4}
            placeholder="只填写已核实的规格、材质、功能"
            value={p.facts}
            maxLength={2400}
            onChange={(e) => U({ ...p, facts: e.target.value })}
          />
        </label>
      </details>
      {status && <p className="notice">{status}</p>}
      <div className="actions">
        <button className="btn" onClick={close}>
          取消
        </button>
        <button disabled={busy} className="btn primary" onClick={commit}>
          {mode === 'edit' ? '保存修改' : '添加到素材库'}
          <ArrowRight />
        </button>
      </div>
    </Modal>
  )
}
function Library({ product: p, go, ask, M, downloadImage, toast, addImage, updateProduct, create }) {
  const list = assets(p)
  return (
    <>
      <div className="bar">
        <div className="grow">
          <h2>
            {p.brand} {p.name}
          </h2>
          <p className="hint">
            {isDemo(p) ? '示例 · ' : ''}
            {p.sku}　{p.enName}
          </p>
        </div>
        <button className="btn" onClick={() => M({ id: isDemo(p) ? 'new' : 'edit' })}>
          {isDemo(p) ? <Plus /> : <PenLine />}
          {isDemo(p) ? '添加我的商品' : '编辑商品'}
        </button>
        <button className="btn primary" onClick={() => ask('从图片和链接提取卖点', productBrief, true)}>
          <ScanEye />
          豆包提取卖点
        </button>
      </div>
      {!isDemo(p) && (
        <div className="nextTasks">
          <b>接下来做什么？</b>
          <button onClick={() => create()}>
            <Clapperboard />
            做一条 15 秒短片
            <ArrowRight />
          </button>
          <button onClick={() => go('radar')}>
            <Radar />
            找近期热点
            <ArrowRight />
          </button>
          <button onClick={() => go('store')}>
            <Store />
            写商品详情
            <ArrowRight />
          </button>
        </div>
      )}
      <div className="row wrap">
        {p.facts ? (
          p.facts.split('\n').map((x, i) => (
            <span className="chip" key={i}>
              {x}
            </span>
          ))
        ) : (
          <span className="hint">核对豆包提取的卖点后，在「编辑商品」中补充。</span>
        )}
      </div>
      <section className="sec">
        <div className="lineHead">
          <h2>商品图片</h2>
          <span className="minor">{list.length} 张</span>
          <button className="more" onClick={() => go('studio')}>
            <Box />
            3D 建模
            <ChevronRight />
          </button>
        </div>
        <div className="pictures">
          <label className="addPic">
            <ImagePlus />
            上传图片
            <input
              type="file"
              hidden
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                let f = e.target.files?.[0]
                if (!f) return
                try {
                  addImage(await readImage(f))
                } catch (err) {
                  toast(err.message)
                }
                e.target.value = ''
              }}
            />
          </label>
          {list.map(([img, title], i) => (
            <div className="picture" key={i}>
              <button onClick={() => M({ id: 'image', img, title })}>
                <img alt={title} src={img} />
                {i === 0 && <small>首选</small>}
              </button>
              <div className="row">
                <span>{title}</span>
                {i < p.images.length && (
                  <button className="ico" title="从项目移除" onClick={() => M({ id: 'remove', i })}>
                    <Trash2 />
                  </button>
                )}
                <button className="ico" title="下载图片" onClick={() => downloadImage(img, title)}>
                  <Download />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
      <div className="actions">
        <button
          className="btn"
          onClick={() =>
            ask(
              '生成一组商品图',
              '按同一 SKU 准备无字白底主图、日常使用场景图、商品细节图各一张。保持颜色、品牌、比例一致。可用时用已授权的生图工具，缺少参考图先收图，不能生图时给每张图的提示词和检查点。',
              true,
            )
          }
        >
          <Images />
          生成商品图
        </button>
        {isDemo(p) && (
          <button className="btn primary" onClick={() => create()}>
            <Clapperboard />
            制作短片
          </button>
        )}
      </div>
    </>
  )
}
function Creative({
  product,
  market,
  scene: sc,
  channel: ch,
  topic,
  ask,
  copy,
  save,
  addDraft,
  showClip,
  go,
  M,
  changeScene: L,
  changeChannel: C,
  state,
  update,
}) {
  // Remember the merchant's changes by product, market, reference and channel.
  const sec = [10, 15, 30].includes(state.sec) ? state.sec : 15
  const group = JSON.stringify([sc.title, topic?.url || '', ch])
  const hook = typeof state.hooks?.[group] === 'string' ? state.hooks[group] : ''
  const edits = state.edits || {}
  const landing =
    typeof state.landing === 'string' && state.originalUrl === product.url ? state.landing : product.url
  const remember = (patch) => update((old) => ({ ...old, channel: ch, scene: sc.id, ...patch }))
  const W = (landing) => remember({ landing, originalUrl: product.url })
  const S = (sec) => remember({ sec })
  const D = (edits) => remember({ edits })
  const H = (value) =>
    update((old) => ({ ...old, channel: ch, scene: sc.id, hooks: { ...old.hooks, [group]: value } }))
  const text = board(product, sc, market, ch, sec, hook, topic),
    k = group + '-' + sec,
    value = typeof edits[k] === 'string' ? edits[k] : text
  const title = product.name + ' · ' + sc.title + ' · ' + platforms[ch]
  const pair = {
    source: ch,
    medium: 'organic_social',
    campaign:
      (product.sku
        .replace(/[^a-z0-9-]/gi, '')
        .replace(/^-+/, '')
        .toLowerCase() || 'launch') +
      '_' +
      market.toLowerCase(),
    content: sc.id + '_a',
    contentB: sc.id + '_b',
    url: landing,
  }
  let links = [],
    linkErr = ''
  if (landing)
    try {
      links = ['A', 'B'].map((v) => buildTrackingUrl(landing, variantTags(pair, v)))
    } catch (e) {
      linkErr = e.message
    }
  const en = sc[market === 'DE' ? 'de' : market === 'JP' ? 'ja' : 'en']
  return (
    <>
      <div className="createHint">
        <span>
          {isDemo(product) ? '试用示例商品' : '已带入 ' + product.sku} · {sec} 秒分镜 +{' '}
          {isDemo(product) ? locale[market] + '文案' : '文案草稿，交给豆包转为' + locale[market]}
        </span>
        {isDemo(product) ? (
          <button className="textBtn" onClick={() => M({ id: 'new', next: 'creative' })}>
            换成我的商品
            <ArrowRight />
          </button>
        ) : (
          <button className="textBtn" onClick={() => go('library')}>
            {assets(product).length ? '换参考图' : '补一张商品图'}
            <ArrowRight />
          </button>
        )}
      </div>
      <div className="createGrid">
        <div>
          <div className="preview">
            <img src={art(sc.id)} />
            {topic && <span className="sampleLabel">示意图 · {sc.title}</span>}
            {film && sc.id === 'dive' && (
              <button className="film" onClick={showClip}>
                <Play fill="currentColor" />看 VELA 样片
              </button>
            )}
          </div>
          <div className="miniGrid">
            {scenes.map((x) => (
              <button
                className={sc.id === x.id ? 'selected' : ''}
                onClick={() => {
                  L(x)
                  remember({ scene: x.id })
                }}
                key={x.id}
              >
                {x.title}
              </button>
            ))}
          </div>
          {topic && (
            <details className="referenceNote">
              <summary>参考来源与建议拍法</summary>
              <p className="hint">
                {topic.title}
                <br />
                {topic.idea}
              </p>
            </details>
          )}
          <div className="duo">
            <label className="field">
              渠道
              <Select
                label="发布渠道"
                items={platforms}
                value={ch}
                onChange={(channel) => {
                  C(channel)
                  remember({ channel })
                }}
              />
            </label>
            <label className="field">
              时长
              <Select
                label="视频时长"
                items={{ 10: '10 秒', 15: '15 秒', 30: '30 秒' }}
                value={sec}
                onChange={(x) => S(+x)}
              />
            </label>
          </div>
          <label className="field">
            前两秒字幕
            <input
              value={hook}
              placeholder={en}
              onChange={(e) => {
                if (typeof edits[k] === 'string')
                  D({ ...edits, [k]: edits[k].replaceAll(hook || en, () => e.target.value || en) })
                H(e.target.value)
              }}
              maxLength={100}
            />
          </label>
          <button
            className="textBtn"
            onClick={() =>
              ask(
                '测试两版开头',
                `以下面分镜为基础，保留商品、受众、后续镜头、预算与落地页完全一致。A 版前两秒用${sc.title}，B 版用日常使用痛点直接开场。输出两版镜头、口播和目标语言字幕，给出如何按前三秒留存、商品点击、加购和单次获客成本判定取舍的测试表。\n${value}`,
                true,
              )
            }
          >
            <Sparkles />
            让豆包对比两版开头
          </button>
        </div>
        <div className="editor">
          <div className="lineHead">
            <h2>分镜和发布文案</h2>
            <button
              className="more textOnly"
              onClick={() =>
                ask(
                  '润色字幕和文案',
                  `请用${locale[market]}为这份 ${platforms[ch]} 草稿写可以直接使用的字幕和发布文案。只在当前会话返回文字，不访问链接、不操作文件、不使用付费工具、不生成视频、不发布。按原时间码写四句简短自然的字幕，沿用已填写的当地商品名，再给一条当地发布文案。照片仅用来核对可见细节，不猜测性能。\n${value}`,
                  true,
                )
              }
            >
              <Sparkles />
              润色字幕
            </button>
            <button className="more" onClick={() => copy(value)}>
              <Copy />
              复制
            </button>
          </div>
          <textarea
            value={value}
            rows={16}
            maxLength={12000}
            aria-label="可编辑分镜"
            onChange={(e) => D({ ...edits, [k]: e.target.value })}
          />
          <div className="actions">
            <button
              className="btn"
              onClick={() => save(clean(title) + '.txt', 'text/plain', value)}
              title="下载分镜"
            >
              <Download />
              下载
            </button>
            <button className="btn" onClick={() => addDraft(title, value)}>
              存草稿
            </button>
            <button
              className="btn primary"
              onClick={() =>
                ask(
                  '制作' + sec + '秒' + platforms[ch] + '短片',
                  `请按这版分镜制作${sec}秒短片。先核对商品图与标志，保持真实比例和颜色，把示例语句和所有字幕适配为${locale[market]}。高危动作使用原创合成镜头。先查当前可用工具，有原片时优先使用已连接的剪映做分轨剪辑和字幕。需要原创场景时可优先使用已授权的即梦，或用 LibTV 预演。调用需消耗额度的能力前说明预计用量并等待确认。缺少授权或额度时，交付逐镜提示词、时间轴、可保存的 SRT 和发布文案，明确缺失项。给出对应落地页首屏与一条可测的行动号召。\n${value}`,
                  true,
                )
              }
            >
              <Sparkles />
              交给豆包制作
            </button>
          </div>
        </div>
      </div>
      <details>
        <summary>给两版开头生成独立站追踪链接</summary>
        <label className="field">
          商品页地址
          <input type="url" placeholder="https://…" value={landing} onChange={(e) => W(e.target.value)} />
        </label>
        {linkErr && <p className="hint">{linkErr}</p>}
        {links.map((l, i) => (
          <div key={i} className="listItem">
            <b>{i ? 'B · 日常痛点' : 'A · ' + sc.title}</b>
            <small className="tracking">{l}</small>
            <button className="textBtn" onClick={() => copy(l)}>
              <Copy />
              复制
            </button>
          </div>
        ))}
        <button className="textBtn" onClick={() => go('measure', pair)}>
          看哪个开头更出单
          <ArrowRight />
        </button>
      </details>
    </>
  )
}
const shotSuggestions = {
  蹦极回弹: '绳索拉紧，商品顺着回弹的方向入画',
  飞车跃出: '让车身掠过镜头，商品从尘幕后跃出',
  遮挡转场: '手掌遮住镜头，移开时切到商品特写',
}
function RadarView({
  product,
  market,
  ask,
  create,
  open,
  go,
  feed,
  term,
  refresh,
  loading,
  feedError,
  compact,
}) {
  const [q, R] = useState(term),
    [tab, Z] = useState('visual'),
    [recentOnly, limit] = useState(false),
    [time, H] = useState('09:00'),
    [alarm, A] = useState(false)
  useEffect(() => {
    R(term)
  }, [term])
  const matches = feed?.market === market && feed?.query === term
  const all = matches ? feed.items : []
  const recent = all.filter((i) => i.freshness === 'recent')
  const entries = recentOnly ? recent : all
  const ok = matches ? feed.sources.filter((i) => i.ok).length : 0
  const isRef = (i) => i.market === 'GLOBAL' && i.kind === 'video'
  const score = (i) =>
    (i.products.some((k) => product.name.includes(k) || k.includes(product.name)) ? 4 : 0) +
    (isRef(i) ? 0 : 1) +
    (Number.parseInt(i.metric) > 0 ? 1 : 0)
  const vis = entries
    .filter((i) => i.visual)
    .sort(
      (a, b) =>
        Number(a.freshness === 'reference') - Number(b.freshness === 'reference') || score(b) - score(a),
    )
  const unique = vis.filter((v, i) => vis.findIndex((x) => x.visual === v.visual) === i)
  const items = compact ? (unique.length ? unique : entries).slice(0, 3) : tab === 'visual' ? vis : entries
  const links = searchLinks(market, q)
  const research = (auto = false) =>
    ask(auto ? '安排热点晨报' : '全网找选题', radarBrief(product, market, q.trim(), auto, time))
  const reuse = (i) => {
    const base = /跳|蹦|坠|回|落/.test(i.visual)
      ? scenes[0]
      : /飞|车|速/.test(i.visual)
        ? scenes[1]
        : /浪|水|冰|液|爆|慢镜/.test(i.visual)
          ? scenes[2]
          : scenes[3]
    const sc = /蹦极|飞车/.test(i.visual)
      ? base
      : {
          ...base,
          title: i.visual,
          en: 'Look closer.',
          de: 'Schau genauer hin.',
          ja: 'もっと近くで。',
          beats: [
            i.idea,
            '在动作切换点露出商品，保持手部、运动和光线方向一致。',
            '用一次实际操作展示商品细节，给出可验证的卖点。',
            '镜头后拉定格，保留标志和行动提示。',
          ],
        }
    create('tiktok', sc, i)
  }
  return (
    <section className={compact ? 'sec' : ''}>
      {compact ? (
        <div className="lineHead">
          <h2>热点与镜头参考</h2>
          {matches && entries.length > 0 && (
            <span className="minor">公开线索 · 更新于 {localStamp(feed.fetched_at).split(' ').pop()}</span>
          )}
          <button className="more" onClick={() => go('radar')}>
            更多热点
            <ChevronRight />
          </button>
        </div>
      ) : (
        <>
          <div className="row wrap query">
            <div className="queryField">
              <Search />
              <input
                value={q}
                maxLength={120}
                onChange={(e) => R(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    refresh(q.trim())
                    Z('all')
                  }
                }}
                placeholder="搜索公开视频，如蹦极、飞车、露营"
              />
            </div>
            <button
              className="btn primary"
              disabled={loading}
              onClick={() => {
                refresh(q.trim())
                Z('all')
              }}
            >
              搜索
            </button>
            <button className="btn" onClick={() => research()}>
              <Sparkles />
              豆包全网调研
            </button>
            <button className="btn" onClick={() => A(true)}>
              <AlarmClock />
              每日晨报
            </button>
          </div>
          <div className="row shortcuts wrap">
            {['开箱', '包装', '蹦极', '飞车', '露营', '滑雪', '转场'].map((k) => (
              <button
                key={k}
                onClick={() => {
                  R(k)
                  refresh(k)
                  Z('all')
                }}
              >
                {k}
              </button>
            ))}
            <button
              onClick={() => {
                R('')
                refresh('')
                Z('visual')
              }}
            >
              重置
            </button>
          </div>
          <div className="lineHead">
            <Tabs
              items={{ visual: '视觉线索 ' + vis.length, all: '全部话题 ' + entries.length }}
              active={tab}
              pick={Z}
            />
            <button className="more" disabled={loading} onClick={() => refresh()}>
              <RefreshCw />
              刷新
            </button>
          </div>
        </>
      )}
      {!compact && matches && (
        <div className="mx-state" aria-live="polite">
          <span>
            {loading
              ? '正在更新…'
              : ok
                ? '查于 ' +
                  localStamp(feed.fetched_at) +
                  ' · 近 48 小时 ' +
                  recent.length +
                  ' 条' +
                  (all.length > recent.length ? ' · 历史参考 ' + (all.length - recent.length) + ' 条' : '')
                : '本次没有连上公开来源，可重试或用豆包搜索'}
            {ok > 0 && ok < feed.sources.length ? ' · 部分来源不可用' : ''}
          </span>
          {(recentOnly || all.length > recent.length) && (
            <label>
              <input type="checkbox" checked={recentOnly} onChange={(e) => limit(e.target.checked)} />
              只看近 48 小时
            </label>
          )}
        </div>
      )}
      {matches && feedError && entries.length > 0 && (
        <p className="notice">刷新未成功，当前为上次查询结果。</p>
      )}
      {loading && !entries.length ? (
        <div className="loading">正在查找{markets[market]}热点和全球视觉参考…</div>
      ) : !items.length ? (
        <div className="emptyClick">
          <span>
            {feedError ||
              (entries.length
                ? '这次没有匹配到视觉转场，试试全部话题。'
                : '暂无可核验的公开结果，换一个关键词或让豆包继续搜索。')}
          </span>
          <button className="textBtn" onClick={() => (entries.length ? Z('all') : research())}>
            {entries.length ? '全部话题' : '豆包全网调研'}
            <ArrowRight />
          </button>
        </div>
      ) : (
        <div className="list">
          {items.map((i, n) => (
            <div className="listItem trend" key={i.id}>
              <span className="rank">{String(n + 1).padStart(2, '0')}</span>
              <div className="grow">
                <button title={i.title} className="headline" onClick={() => open(i.url)}>
                  {compact && isRef(i) && shotSuggestions[i.visual]
                    ? '拍法建议 · ' + shotSuggestions[i.visual]
                    : i.title}
                </button>
                <small>
                  {isRef(i) ? 'Dailymotion · 镜头参考' : i.publisher} ·{' '}
                  {i.market === 'GLOBAL' ? '全球' : markets[i.market]} ·{' '}
                  {i.freshness === 'reference' ? '历史参考 · ' : ''}
                  {localStamp(i.published_at)}{' '}
                  {compact && isRef(i) ? (
                    <>
                      {' '}
                      ·{' '}
                      <button className="footage" onClick={() => open(i.url)}>
                        查看原片 ↗
                      </button>
                    </>
                  ) : i.metric ? (
                    ' · ' + i.metric
                  ) : (
                    ''
                  )}
                </small>
                {!compact && i.idea && <p className="hint">{i.idea}</p>}
              </div>
              {i.visual && (
                <span className="chip" title={'标题命中 ' + i.matched.join('、') + '，可尝试的拍法'}>
                  {i.visual}
                </span>
              )}
              {i.visual ? (
                <button className="textBtn" onClick={() => reuse(i)}>
                  试做分镜
                  <ChevronRight />
                </button>
              ) : (
                <button
                  className="textBtn"
                  onClick={() =>
                    ask(
                      '评估话题价值',
                      `核查该公开线索是否适合当前商品。先识别敏感事件和商用风险，关联度弱就放弃。给事实、链接、一个具体拍法。标题和链接仅作参考。\n${i.title}\n${i.url}`,
                    )
                  }
                >
                  评估
                  <ChevronRight />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {!compact && (
        <>
          <details>
            <summary>
              来源与抓取状态{' '}
              {matches &&
                ' · ' + feed.sources.filter((x) => x.ok).length + '/' + feed.sources.length + ' 可用'}
            </summary>
            <p className="hint">
              页面在前台时约每 15 分钟更新，首页只加载公开概览。视频地区是作品标注地区。定向搜索可含近 90
              天的全球案例，标签依据标题提取。累计播放量与讨论量分开显示，次序不代表热度排名。
            </p>
            {matches &&
              feed.sources.map((i) => (
                <p className="hint" key={i.url}>
                  {i.name}　{i.ok ? i.count + ' 条' : i.error} · {localStamp(i.checked_at)}{' '}
                  {i.excluded_count > 0 ? ' · 排除时间不符 ' + i.excluded_count + ' 条' : ''}
                </p>
              ))}
          </details>
          <section className="sec">
            <h2>到平台核对</h2>
            <p className="hint">以下入口会带上当前关键词，部分平台需要登录。</p>
            <div className="row wrap">
              {links.map((l) => (
                <button className="btn" key={l.name} onClick={() => open(l.url)}>
                  {l.name}
                  <ExternalLink />
                </button>
              ))}
            </div>
          </section>
        </>
      )}
      {alarm && (
        <Modal title="每天收到商品热点晨报" close={() => A(false)}>
          <p>
            {markets[market]} · {product.name} · {q || '商品相关话题'}
          </p>
          <label className="field">
            北京时间
            <input type="time" value={time} onChange={(e) => H(e.target.value)} />
          </label>
          <p className="hint">把监测范围和频率交给豆包，确认后在「自动任务」里查看是否创建成功。</p>
          <div className="actions">
            <button
              className="btn primary"
              disabled={!time}
              onClick={() => {
                A(false)
                research(true)
              }}
            >
              核对任务
              <ArrowRight />
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
function Shop({ product, market, open, ask, save, state, update, addDraft, toast }) {
  const [ch, C] = useState('shopify')
  const am = ch === 'amazon',
    shop = channels.channels.find((x) => x.id === ch),
    p = product
  const sig = JSON.stringify([p.name, p.sku, p.brand, p.facts, p.enName])
  const v = state[ch]?.sig === sig ? state[ch] : getStoreCopy(p, market, ch)
  function field(k, t, rows) {
    const arr = Array.isArray(v[k]),
      common = {
        value: arr ? v[k].join('\n') : v[k],
        onChange: (e) =>
          update({
            ...state,
            [ch]: { ...v, sig, [k]: arr ? e.target.value.split('\n') : e.target.value },
          }),
      }
    return (
      <label className="field">
        {t}
        {rows ? <textarea rows={rows} {...common} /> : <input {...common} />}
      </label>
    )
  }
  const title = am ? 'Amazon' : 'Shopify'
  const brief = [v.title, ...v.bullets, v.description, v.seo, v.keywords.join(' / ')].join('\n')
  function download() {
    try {
      const out = exportStore(p, market, ch, v)
      save(out.filename, out.mime, out.content)
    } catch (e) {
      toast(e.message)
    }
  }
  return (
    <>
      <div className="lineHead">
        <Tabs items={{ shopify: '独立站 · Shopify', amazon: 'Amazon' }} active={ch} pick={C} />
        <button className="more" onClick={() => open(shop.console)}>
          商家后台
          <ExternalLink />
        </button>
      </div>
      {!isDemo(p) && (!p.enName || !p.facts) && (
        <div className="notice storeHint">
          <span>
            这是{markets[market]}站的草稿。{p.enName ? '' : '商品名还需核对当地写法。'}
            {p.facts ? '' : '请补充已核实的卖点。'}
          </span>
          <button
            className="textBtn"
            onClick={() =>
              ask(
                title + ' 本地化上新',
                `只在当前对话输出${locale[market]}版${title}商品标题、要点和简短描述，单独标注待补信息。仅使用已知商品信息或参考图可见特征，不编造参数、价格和承诺。\n${brief}`,
                true,
              )
            }
          >
            让豆包起草
            <ArrowRight />
          </button>
        </div>
      )}
      <div className="shopGrid">
        <div>
          {field('title', '商品标题')}
          {field('bullets', am ? '五点描述 · 每行一点' : '核心卖点 · 每行一点', 5)}
          {field('description', '商品描述', 3)}
          {field('seo', am ? '商品亮点' : '搜索摘要', 2)}
          {field('keywords', am ? '后台搜索词 · 每行一组' : '商品标签 · 每行一个', 2)}
        </div>
        <div className="checkPanel">
          <h3>上架前检查</h3>
          {(am
            ? ['核对类目、ASIN 或 GTIN', '白底主图与商品规格一致', '核实库存、售价和履约方式']
            : ['首屏与引流广告描述一致', '当地币种、运费与到货时间清楚', '可找到退换说明，手机结账流畅']
          ).map((a, i) => (
            <label className="tick" key={a}>
              <input
                type="checkbox"
                checked={!!state[ch + i]}
                onChange={(e) => update({ ...state, [ch + i]: e.target.checked })}
              />
              {a}
            </label>
          ))}
          <p className="hint">
            {am
              ? '导出的是审核表，正式上架需用对应类目模板。'
              : '仅生成单款新商品的未发布草稿，请先核对商品链接标识。'}
          </p>
          <button
            className="textBtn"
            onClick={() =>
              ask(
                '检查有访问却没订单的原因',
                `以移动端买家的身份，核对${title}商品页和当前广告。若有公开链接先读页面。区分访问→加购→发起结账→付款，各找出一处最应核查的阻力，核实广告与首屏一致性、当地币种、运费、承诺送达日、退换和付款方式。没有数据时不要猜原因。输出当天能完成的一项改动、先后对照和验证指标。\n${brief}`,
              )
            }
          >
            有访问没订单？检查商品页
            <ArrowRight />
          </button>
          <details>
            <summary>注册与店铺授权</summary>
            {shop.steps.map((x) => (
              <p key={x}>{x}</p>
            ))}
            <button className="textBtn" onClick={() => open(shop.signup)}>
              去开店
              <ExternalLink />
            </button>
          </details>
        </div>
      </div>
      <div className="actions">
        <button className="btn" onClick={() => addDraft(p.name + ' · ' + title, brief, '店铺上新')}>
          存草稿
        </button>
        <button className="btn" onClick={download}>
          <Download />
          {am ? '导出审核表' : '导出 Shopify CSV'}
        </button>
        <button
          className="btn primary"
          onClick={() =>
            ask(
              title + ' 本地化上新',
              `请基于这份草稿，为${markets[market]}的${title}重写${am ? '标题、商品亮点、五点描述、搜索词和主副图建议。可用时通过已授权卖家精灵做 ASIN 对照。' : '商品首屏、使用场景、购买理由、行动按钮和搜索摘要。补运费、送达时间、退换承诺的待填字段。'}核对购买者最在意的问题和证据，缺事实不要补写。\n${brief}`,
              true,
            )
          }
        >
          <Sparkles />
          豆包本地化
        </button>
      </div>
    </>
  )
}
class Recovery extends React.Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="shell">
        <h2>这份数据暂时无法显示</h2>
        <p>请检查项目格式，或重新打开工作台。</p>
        <button className="btn" onClick={() => this.setState({ failed: false })}>
          回到示例
        </button>
      </div>
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')).render(
  <Recovery>
    <App />
  </Recovery>,
)
