// The workbench runs inside the Doubao host's opaque-origin iframe. Only the
// user can send/open files. Authorized stores sync edits via the host.
import { App } from '@modelcontextprotocol/ext-apps'

import { DoubaoExtensions } from '@doubao-dev/doubao-mcp-extensions'
const service =
  typeof document === 'undefined' ? null : document.querySelector('meta[name="project-service"]')?.content
const personal = service === 'archive'
const privateDesk = service === 'private360'
const cloud = service === 'cloud'
const shared = service === 'merchant' || privateDesk
const notion = service === 'notion'
const direct = notion || cloud
// A missing or malformed personal connector must not fall back to any other store.
function privateConnector() {
  const tags = document.querySelectorAll('meta[name="project-connector"]')
  const alias = tags.length === 1 ? tags[0].content : ''
  return /^deskprivate[0-9a-f]{12}$/.test(alias) ? alias : null
}
const server = privateDesk
  ? privateConnector()
  : shared
    ? 'deskteam351'
    : personal
      ? 'archive'
      : notion
        ? 'desknotion351'
        : cloud
          ? 'deskcloud360'
          : 'feishu'
const archiveTools =
  personal || shared
    ? new Set(['project_read', 'project_save'])
    : notion
      ? new Set([
          'notion-get-self',
          'notion-list-pages',
          'notion-fetch',
          'notion-create-pages',
          'notion-update-page',
        ])
      : new Set(['get-user', 'search-doc', 'create-doc', 'fetch-doc', 'update-doc'])
let connecting
const listeners = new Set()
let context = {}

function report(changes = {}) {
  context = { ...context, ...changes }
  for (const change of listeners) change(context)
}

async function start() {
  const app = new App(
    {
      name: privateDesk
        ? 'merchant-private-' + (server?.slice(-12) || 'invalid')
        : notion
          ? 'merchant-notion-v351'
          : cloud
            ? 'merchant-cloud-v360'
            : shared
              ? 'merchant-operations-v351'
              : personal
                ? 'merchant-archive-v340'
                : 'merchant-operations-v340',
      version: cloud || privateDesk ? '3.6.0' : shared || direct ? '3.5.1' : '3.4.0',
    },
    { availableDisplayModes: ['fullscreen'] },
    { autoResize: false },
  )
  const ext = new DoubaoExtensions(app)
  app.onhostcontextchanged = report
  await app.connect(undefined, { timeout: 15000 })
  const caps = app.getHostCapabilities() || {}
  report(app.getHostContext())
  console.info('工作台宿主握手完成')
  let lastMessage = -Infinity

  return {
    capabilities: caps,
    personal,
    cloud,
    privateDesk,
    invalidConnector: privateDesk && !server,
    shared,
    direct,
    notion,
    projectCall:
      server && ext.workbench?.callServerTool
        ? async (name, args) => {
            if (!archiveTools.has(name)) throw new Error('不支持的存档操作')
            return ext.workbench.callServerTool({ server, name, arguments: args }, { timeout: 45000 })
          }
        : null,
    onLeave: ext.pageVisibility?.isSupported() ? (cb) => ext.pageVisibility.onPageLeave(cb) : null,
    async send(text, imageDataURL) {
      if (!caps.message || (Object.keys(caps.message).length && !caps.message.text)) {
        throw new Error('当前宿主不支持提交文字，请复制任务到豆包输入框。')
      }
      if (typeof text !== 'string' || !text.trim() || text.length > 20000) {
        throw new Error('请填写 1 至 20000 个字符的任务。')
      }
      const content = [{ type: 'text', text }]
      if (imageDataURL) {
        if (!caps.message.image) {
          throw new Error('当前豆包版本不支持附图。请取消附图后发送，或在输入框手动添加图片。')
        }
        const match = /^data:(image\/(?:png|jpe?g|webp|gif));base64,/i.exec(imageDataURL)
        if (!match) throw new Error('附图仅支持 PNG、JPEG、WebP 或 GIF。请更换图片或取消附图。')
        const data = imageDataURL.slice(match[0].length)
        if (data.length > 4 * 1024 * 1024) throw new Error('图片超过 3 MB，请压缩后再发送或取消附图。')
        if (!data || data.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
          throw new Error('附图数据不完整，请重新选择图片或取消附图。')
        }
        content.push({
          type: 'image',
          mimeType: match[1].toLowerCase().replace('image/jpg', 'image/jpeg'),
          data,
        })
      }
      const now = performance.now()
      if (now - lastMessage < 2000) throw new Error('请间隔两秒再提交任务。')
      lastMessage = now
      let result
      try {
        result = await app.sendMessage({ role: 'user', content })
      } catch {
        // A timeout can occur after the host accepted a message. Never replay.
        throw new Error('未确认任务状态，请先检查豆包会话，避免重复发送。')
      }
      const status = result?._meta?.['doubao/message']?.status
      if (result?.isError || status === 'cancelled') throw new Error('豆包取消或拒绝了本次任务。')
      if (status === 'drafted') throw new Error('已填入豆包草稿，请在输入框中确认发送。')
      return { status: status || 'accepted' }
    },
    async open(url) {
      if (!caps.openLinks) throw new Error('当前宿主不支持打开链接。')
      const dest = new URL(url)
      if (dest.protocol !== 'https:' || dest.username || dest.password) {
        throw new Error('仅支持不含登录凭据的 HTTPS 链接。')
      }
      const result = await app.openLink({ url: dest.href })
      if (result?.isError) throw new Error('未能打开链接，请检查宿主权限。')
      return result
    },
    async save(filename, mime, base64) {
      if (!caps.downloadFile) throw new Error('当前宿主不支持文件下载。')
      const name = String(filename).trim()
      if (!name || name === '.' || name === '..' || /[\\/:*?"<>|\x00-\x1F]/.test(name)) {
        throw new Error('导出文件名不能含路径或特殊字符。')
      }
      const blob = String(base64).replace(/^data:[^,]*;base64,/i, '')
      const size = (blob.length / 4) * 3 - (blob.endsWith('==') ? 2 : blob.endsWith('=') ? 1 : 0)
      if (size > 25 * 1024 * 1024) throw new Error('单份文件超过豆包 25 MiB 上限，请分批导出。')
      if (!blob || blob.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(blob)) {
        throw new Error('导出文件无效，请重新生成。')
      }
      const result = await app.downloadFile({
        contents: [
          {
            type: 'resource',
            resource: {
              uri: 'file:///' + encodeURIComponent(name),
              mimeType: mime || 'application/octet-stream',
              blob,
            },
          },
        ],
      })
      if (result?.isError) throw new Error('文件下载已取消或被拒绝。')
      return result
    },
  }
}

// Top-level web preview has no host. Concurrent calls share one initialization.
export async function connectHost(onChange) {
  if (typeof window === 'undefined' || window.parent === window) return null
  if (typeof onChange === 'function') {
    listeners.add(onChange)
    if (Object.keys(context).length) onChange(context)
  }
  connecting ??= start()
  return connecting
}
