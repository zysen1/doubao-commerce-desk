import React, { useEffect, useRef, useState } from 'react'
import { HardDrive, AlertCircle } from 'lucide-react'
import { markets, validateProject } from './domain.js'
import { resumeView } from './resume-view.js'
import { openArchiveStore } from './archive-store.js'
import { openFeishuStore } from './feishu-store.js'
import { openNotionStore } from './notion-store.js'
import { openStore } from './device-store.js'

// Only surface saved customers, not unsaved inquiry buffers or orphaned records.
export function leadFolders(project) {
  const folders = []
  for (const product of project.products) {
    for (const market of Object.keys(markets)) {
      const rows = project.data['leads-' + product.id + '-' + market]?.items
      if (!Array.isArray(rows) || !rows.length) continue
      const group = { product, market, count: rows.length }
      if (product.id === project.active && market === project.market) folders.unshift(group)
      else folders.push(group)
    }
  }
  return folders
}

// The host iframe never uses the browser store. An embedded save only succeeds
// after the authenticated service acknowledges a verified revision.
const fault = (code) => Object.assign(new Error(code), { code })
const same = (a, b) => a?.project === b?.project && JSON.stringify(a?.view) === JSON.stringify(b?.view)
const known = {
  AUTH: '请先在豆包工作中授权存档服务。若企业限制授权，请联系管理员。',
  CONFIG: '个人包的存档配置无效。请重新导入本人生成的完整个人包。',
  NETWORK: '连接中断，尚未确认最新改动。',
  FORMAT: '存档服务返回的格式无法核对。',
  IDENTITY: '账号已切换或身份无法核实。已暂停写入，请切回原账号或退出工作台再重开。',
  CORRUPT: '无法核对存档内容，已保留原件。',
  CONFLICT: '存档已变更，已暂停写入以免覆盖其他进度。',
  QUOTA: '存档空间不足或项目过大，上一份已确认的进度仍保留。',
  UNSUPPORTED: '此环境不支持本机自动保存。',
}
const setupRequest =
  '请在本机使用 merchant-private-setup 技能，通过 Lark CLI 用我当前的飞书账号创建仅本人可访问的飞书妙搭存档，生成可导入豆包工作的个人工作台包。只做建档，不读取或迁移业务数据，不在会话中索要或展示登录凭据。'
const cloudIssue = {
  AUTH: '飞书云文档尚未授权。请在豆包工作中授权本人飞书账号，再点「重新连接」。',
  NETWORK: '暂时连不上飞书云文档。请检查网络后点「重新连接」，确认最新进度。',
}
function restore(record) {
  const value = record?.value
  if (!record || value?.removed === true) return null
  try {
    const project = validateProject(value?.project ?? value)
    return { project, view: resumeView(project, value?.view) }
  } catch {
    throw fault('CORRUPT')
  }
}
export function useDevice(snapshot, notify, embedded = false, host, resume, hasUpdates = false) {
  const [info, show] = useState({ status: 'reading' })
  const [setup, setSetup] = useState({})
  const sending = useRef(false)
  const current = useRef(snapshot),
    first = useRef(snapshot),
    ctx = useRef(null)
  const boundScope = useRef(null)
  const confirmOwner = useRef(false)
  const dirty = useRef(false),
    apply = useRef(resume),
    changed = useRef(hasUpdates)
  current.current = snapshot
  apply.current = resume
  changed.current = hasUpdates
  function transition(x, fields) {
    if (x === ctx.current) {
      x.status = fields.status
      show(fields)
    }
  }
  function fail(x, e) {
    if (x !== ctx.current) return
    x.on = false
    x.saving = false
    clearTimeout(x.timer)
    const code = Object.hasOwn(known, e?.code) ? e.code : 'NETWORK'
    transition(x, {
      status: 'error',
      code,
      text: known[code],
      unsaved: dirty.current,
    })
    if (dirty.current) notify('进度尚未保存。请在「我的项目」检查连接或下载备份。')
  }
  async function write(x, removing = false) {
    if (!x || x !== ctx.current || !x.store || x.saving || (!x.on && !removing)) return
    clearTimeout(x.timer)
    if (!removing && same(x.saved, current.current)) return
    x.saving = true
    transition(x, { status: 'saving' })
    try {
      do {
        const v = current.current
        if (!removing) validateProject(v.project)
        const result = await x.store.write(removing ? { removed: true } : v, x.rev)
        if (x !== ctx.current) return
        x.rev = result.rev
        x.at = result.at
        if (removing) {
          x.on = false
          x.saved = null
          dirty.current = false
          transition(x, { status: 'idle' })
          break
        }
        x.saved = v
        if (same(v, current.current)) {
          dirty.current = false
          transition(x, { status: 'saved', at: x.at, rev: x.rev })
          break
        }
      } while (x.on)
      x.saving = false
    } catch (e) {
      fail(x, e)
    }
  }
  function adopt(x, v) {
    confirmOwner.current = false
    x.on = true
    x.saved = v
    dirty.current = false
    current.current = v
    apply.current(v)
    transition(x, { status: 'saved', at: x.at, rev: x.rev, recovered: true })
  }
  function dispose(x) {
    if (!x) return
    x.on = false
    clearTimeout(x.timer)
    x.detach?.()
    x.store?.close()
  }
  async function start(retry = false) {
    const old = ctx.current
    if (old?.saving) return
    dispose(old)
    const x = { rev: 0, saving: false, status: 'reading' }
    ctx.current = x
    transition(x, { status: 'reading' })
    try {
      const bridge = embedded ? await host : null
      if (x !== ctx.current) return
      x.cloud = !!bridge?.cloud
      x.privateDesk = !!bridge?.privateDesk
      if (bridge?.invalidConnector) throw fault('CONFIG')
      if (embedded && !bridge?.projectCall) throw fault('AUTH')
      x.shared = !!bridge?.shared
      x.direct = !!bridge?.direct
      x.notion = !!bridge?.notion
      const store = !embedded
        ? await openStore()
        : bridge.personal || x.shared
          ? await openArchiveStore(bridge.projectCall, {
              shared: x.shared,
              scope: boundScope.current,
            })
          : bridge.notion
            ? await openNotionStore(bridge.projectCall, {
                scope: boundScope.current,
              })
            : await openFeishuStore(bridge.projectCall, {
                scope: boundScope.current,
              })
      if (x !== ctx.current) {
        store?.close()
        return
      }
      if (!store) throw fault('UNSUPPORTED')
      // A document provider can authenticate successfully before searching fails.
      // Bind that identity now so a retry cannot resume the same edits under another login.
      if (retry && !boundScope.current) confirmOwner.current = true
      if (x.direct && store.scope) {
        if (boundScope.current && boundScope.current !== store.scope) throw fault('IDENTITY')
        boundScope.current = store.scope
      }
      x.store = store
      const rec = await store.read()
      if (x !== ctx.current) return
      if (x.shared || x.direct) {
        if (!store.scope || (boundScope.current && boundScope.current !== store.scope))
          throw fault('IDENTITY')
        boundScope.current = store.scope
      }
      x.rev = rec?.rev ?? 0
      x.at = rec?.at
      const v = restore(rec)
      if (embedded && bridge.onLeave) {
        void bridge
          .onLeave(() => {
            if (dirty.current) void write(x)
          })
          .then((detach) => {
            if (x === ctx.current) x.detach = detach
            else detach?.()
          })
          .catch(() => null)
      }
      if (v) {
        // A slow connection must not replace edits made while the request was in flight.
        if (!same(first.current, current.current) || (retry && changed.current)) {
          x.pending = v
          transition(x, {
            status: 'resume',
            at: x.at,
            rev: x.rev,
            value: v.project,
          })
        } else adopt(x, v)
      } else if (
        rec ||
        (embedded && ((!x.shared && !x.direct) || (confirmOwner.current && changed.current)))
      ) {
        transition(x, { status: 'idle' })
      } else {
        x.on = true
        transition(x, { status: 'ready' })
        if (changed.current || (!embedded && !same(first.current, current.current))) void write(x)
      }
    } catch (e) {
      fail(x, e)
    }
  }
  useEffect(() => {
    void start()
    const flush = () => {
      const x = ctx.current
      if (dirty.current && x?.on) void write(x)
    }
    const hide = () => {
      if (document.hidden) flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hide)
      dispose(ctx.current)
      ctx.current = null
    }
  }, [])
  useEffect(() => {
    const x = ctx.current
    if (!x?.on || (!x.rev && !hasUpdates) || same(x.saved, snapshot)) return
    dirty.current = true
    clearTimeout(x.timer)
    if (!x.saving) {
      transition(x, { status: 'saving' })
      // Start local IndexedDB transactions immediately. Coalesce keystrokes on remote storage.
      if (embedded) x.timer = setTimeout(() => write(x), x.store.kind === 'archive' ? 550 : 950)
      else void write(x)
    }
  }, [snapshot, hasUpdates])
  const canSetUp = !!(embedded && ctx.current?.cloud && info.status === 'error' && cloudIssue[info.code])
  async function requestSetup() {
    if (!canSetUp || sending.current || setup.sent) return
    sending.current = true
    setSetup({ pending: true })
    try {
      const bridge = await host
      // Never include project state, personal identifiers, or login details in chat.
      await bridge.send(setupRequest)
      setSetup({ sent: true, note: '已提交建档请求。请在豆包会话中查看进度，完成后导入个人包。' })
      notify('已提交建档请求，请在豆包会话中查看进度。')
    } catch (error) {
      const note = error?.message || '未能发送建档请求，请检查豆包会话。'
      setSetup({ note })
      notify(note)
    } finally {
      sending.current = false
    }
  }
  return {
    info,
    embedded,
    canSetUp,
    requestSetup,
    setup,
    privateDesk: ctx.current?.privateDesk,
    personal: ctx.current?.store?.kind === 'archive',
    shared: ctx.current?.shared,
    notion: ctx.current?.notion,
    enable: () => {
      const x = ctx.current
      if (!x?.store || !['idle', 'resume'].includes(x.status)) return
      confirmOwner.current = false
      x.on = true
      dirty.current = true
      void write(x)
    },
    retry: () => start(true),
    remove: () => write(ctx.current, true),
    resume: () => {
      const x = ctx.current
      if (x?.pending) adopt(x, x.pending)
    },
    flush: () => write(ctx.current),
  }
}

function PrivateSetup({ device }) {
  const [confirm, setConfirm] = useState(false)
  const { pending, sent, note } = device.setup
  return (
    <section className="od-private-setup" aria-label="个人存档">
      <div>
        <b>{confirm ? '确认发送建档请求？' : '也可用飞书妙搭单独建档'}</b>
        <p>
          {confirm
            ? '豆包将在本机通过 Lark CLI，使用当前飞书账号创建仅本人可访问的妙搭项目。只发送固定建档指令，不发送业务数据或登录信息。'
            : note || '需要在本机登录飞书。建档请求不发送业务数据。'}
        </p>
        {!sent && <p>首次需在豆包工作额外导入一次个人包。现有内容不会自动迁移，请先导出项目。</p>}
      </div>
      {!sent &&
        (confirm ? (
          <span className="od-setup-buttons">
            <button className="btn" onClick={() => setConfirm(false)}>
              取消
            </button>
            <button
              className="btn primary"
              onClick={() => {
                setConfirm(false)
                void device.requestSetup()
              }}
            >
              确认发送建档请求
            </button>
          </span>
        ) : (
          <button className="btn" disabled={pending} onClick={() => setConfirm(true)}>
            {pending ? '正在发送…' : '用 Lark CLI 建个人存档'}
          </button>
        ))}
    </section>
  )
}

export function DeviceRow({ device, resume }) {
  const { info, enable, remove, embedded, retry } = device
  const [confirm, C] = useState('')
  const { status, at, value, text } = info
  const where = device.privateDesk
    ? '飞书妙搭'
    : device.notion
      ? 'Notion'
      : device.shared
        ? '商家云存档'
        : device.personal
          ? '飞书妙搭'
          : embedded
            ? '飞书'
            : '这台设备'
  const name = value?.products.find((p) => p.id === value.active)?.name
  const choice = status === 'resume'
  const message = {
    reading: '正在检查上次的存档…',
    ready: device.privateDesk
      ? '已连接。首次编辑后，项目会自动保存到你本人的飞书妙搭。下次请用同一飞书账号打开这个个人包。'
      : device.shared
        ? '已连接。首次编辑后，商品、客户、报价和草稿会自动保存到当前飞书账号。'
        : device.notion
          ? '首次编辑后自动保存到当前 Notion 工作区的私人页面。请勿分享或移动存档。'
          : embedded
            ? '首次编辑后自动保存到你本人的飞书云文档。请勿分享、改名或移动存档。'
            : '第一次编辑后将保存到当前浏览器。下次请在同一个浏览器打开。',
    saved:
      '下次打开时，自动回到上次的项目与页面。' +
      (device.notion
        ? '下次请使用同一账号和 Notion 工作区。'
        : embedded
          ? '存档归当前飞书账号。'
          : '清理浏览器站点数据会移除本机存档。'),
    saving: '正在保存最新进度，显示「已自动保存」后可关闭。',
    resume: '找到「' + name + '」的存档。打开前请先备份本次改动。',
    idle: device.privateDesk
      ? '请确认当前飞书账号。开启后将把本次改动保存到你本人的飞书妙搭。'
      : device.notion
        ? '请确认当前 Notion 账号和工作区。开启后将把本次改动保存到该账号的私人页面。'
        : device.shared
          ? '请确认当前飞书账号。开启后将把本次改动保存到该账号的商家存档。'
          : device.personal
            ? '开启后，商品、客户、草稿和当前页面将保存在本人的飞书妙搭存档中。'
            : embedded
              ? '首次开启会把本项目的商品、客户、草稿与进度保存到你本人的飞书云文档。请勿分享或改动存档文档。'
              : '本机副本已关闭。开启后下次可直接继续。',
    error: (device.canSetUp ? cloudIssue[info.code] : text) + ' 可以继续编辑，离开前请先下载备份。',
  }[status]
  return (
    <section className="od-device" aria-live="polite">
      {status === 'error' ? <AlertCircle /> : <HardDrive />}
      <div>
        <b>
          {status === 'saved'
            ? '已自动保存到' + where
            : status === 'error'
              ? '未能自动保存'
              : where + '自动保存'}
        </b>{' '}
        {at && (
          <small>
            {new Date(at).toLocaleString('zh-CN')} · 第 {info.rev} 版
          </small>
        )}
        {device.shared && !device.privateDesk && (
          <p>
            请用本人账号。每个账号保留一个最新项目，其他商家无法查看。存档服务由工作台提供方管理，请勿填写密码或未获授权的资料。
          </p>
        )}
        <p>
          {confirm === 'replace'
            ? '此操作会用当前项目替换原存档。请先确认备份。'
            : confirm === 'remove'
              ? '只清除本机副本并停止自动保存，当前页面和已下载文件保留。'
              : message}
        </p>
      </div>
      {confirm ? (
        <>
          <button className="btn" onClick={() => C('')}>
            取消
          </button>
          <button
            className="btn"
            onClick={() => {
              confirm === 'remove' ? remove() : enable()
              C('')
            }}
          >
            {confirm === 'replace' ? '替换并开启' : '确认清除副本'}
          </button>
        </>
      ) : (
        <>
          {choice && (
            <button className="btn primary" onClick={resume}>
              恢复上次项目
            </button>
          )}
          {status === 'idle' && (
            <button className="btn primary" onClick={enable}>
              开启自动保存
            </button>
          )}
          {choice && (
            <button className="btn" onClick={() => C('replace')}>
              改存当前项目
            </button>
          )}
          {status === 'error' && (
            <button className="btn" onClick={retry} disabled={device.setup?.pending}>
              重新连接
            </button>
          )}
          {!embedded && ['saved', 'resume', 'ready'].includes(status) && (
            <button className="textBtn" onClick={() => C('remove')}>
              清除副本
            </button>
          )}
        </>
      )}
      {device.canSetUp && <PrivateSetup device={device} />}
    </section>
  )
}
export function SaveState({ device, open }) {
  const { status, at, rev } = device.info
  const title = {
    reading: '读取中',
    ready: '自动保存',
    saving: '保存中…',
    saved: '已自动保存',
    idle: '开启自动保存',
    resume: '发现存档',
    error: '未自动保存',
  }[status]
  const when = at ? ' · ' + new Date(at).toLocaleTimeString('zh-CN') + ' · 第 ' + rev + ' 版' : ''
  return (
    <button
      className={'flat project-state ' + status}
      title={title + when + '，查看项目存档'}
      onClick={open}
      aria-label={'存档状态，' + title + when}
    >
      <i aria-hidden="true" />
      <span aria-live="polite">{title}</span>
    </button>
  )
}
