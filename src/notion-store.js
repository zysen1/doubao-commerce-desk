// Only use the authenticated remote Notion MCP. A page title is a lookup key,
// never an access check. The private sidebar, not a search hit, is authoritative.
// https://developers.notion.com/guides/mcp/tools-search-reference
// https://developers.notion.com/guides/mcp/tools-pages-reference
import { decodeCloud, encodeCloud } from './cloud-codec.js'

const messages = {
  AUTH: 'Notion 尚未授权或连接已关闭。',
  IDENTITY: '无法核实 Notion 账号、工作区或私有页面，已暂停同步。',
  NETWORK: '无法确认 Notion 存档结果，请稍后重新读取。',
  CONFLICT: '存档已变更或存在重复页面，请先重新读取。',
  CORRUPT: 'Notion 存档不完整，已停止写入。',
  FORMAT: '无法识别 Notion 返回的内容。',
  QUOTA: '项目超出 Notion 存档容量。',
}
function fail(code) {
  throw Object.assign(new Error(messages[code]), { code })
}

const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)

// Do not surface server text: validation errors may echo the page or inputs.
function serviceError(error) {
  const detail = [error?.code, error?.message, error?.error?.code, error?.content?.[0]?.text].join(' ')
  if (/auth|permission|forbidden|401|403|授权|权限/i.test(detail)) fail('AUTH')
  if (/conflict|no_match|validation_error|not_found|404|409/i.test(detail)) fail('CONFLICT')
  if (/quota|too large|413/i.test(detail)) fail('QUOTA')
  fail('NETWORK')
}

function unpack(data) {
  for (let n = 0; n < 7; n++) {
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data)
      } catch {
        fail('FORMAT')
      }
      continue
    }
    if (!object(data)) fail('FORMAT')
    if (
      data.isError ||
      data.error ||
      data.success === false ||
      data.ok === false ||
      (data.code != null && ![0, '0', 200, '200'].includes(data.code))
    )
      serviceError(data)
    if (data.warnings != null && (!Array.isArray(data.warnings) || data.warnings.length)) fail('CONFLICT')
    if (data.task_id || data.async_task) fail('NETWORK')
    if (data.truncated || data.has_more || data.unknown_block_count) fail('FORMAT')
    if (data.structuredContent != null) data = data.structuredContent
    else if (Array.isArray(data.content)) {
      if (data.content.length !== 1 || data.content[0]?.type !== 'text') fail('FORMAT')
      data = data.content[0].text
    } else if (data.result != null) data = data.result
    else return data
  }
  fail('FORMAT')
}

function uuid(value) {
  if (
    typeof value !== 'string' ||
    !/^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i.test(value)
  )
    fail('IDENTITY')
  const id = value.replaceAll('-', '').toLowerCase()
  if (/^0+$/.test(id)) fail('IDENTITY')
  return id
}

function pageId(page) {
  if (!object(page)) fail('FORMAT')
  const ids = [page.id, page.page_id].filter((x) => x != null).map(uuid)
  if (page.url != null) {
    let url
    try {
      url = new URL(page.url)
    } catch {
      fail('FORMAT')
    }
    if (
      ![
        'https://www.notion.so',
        'https://notion.so',
        'https://www.notion.com',
        'https://notion.com',
      ].includes(url.origin)
    )
      fail('IDENTITY')
    const suffix = url.pathname.match(
      /(?:^|[/-])([a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/?$/i,
    )
    ids.push(uuid(suffix?.[1]))
  }
  if (new Set(ids).size !== 1) fail('IDENTITY')
  return ids[0]
}

async function scopeOf(workspace, user) {
  if (!globalThis.crypto?.subtle) fail('IDENTITY')
  const input = new TextEncoder().encode('notion:' + workspace + ':' + user)
  const hash = await crypto.subtle.digest('SHA-256', input)
  return Array.from(new Uint8Array(hash, 0, 12), (x) => x.toString(16).padStart(2, '0')).join('')
}

function extractMarkdown(page) {
  const text = page.text ?? page.markdown
  if (typeof text !== 'string' || !text || text.length > 100000) fail('CORRUPT')
  // Fetch can surround enhanced Markdown with Notion's XML page envelope.
  if (!text.includes('<content>') && !text.includes('</content>')) return text.trim()
  const parts = text.split(/<\/?content>/)
  if (parts.length !== 3 || text !== parts[0] + '<content>' + parts[1] + '</content>' + parts[2])
    fail('CORRUPT')
  return parts[1].trim()
}

export async function openNotionStore(call, { scope: expected } = {}) {
  if (typeof call !== 'function') fail('AUTH')
  let closed = false,
    busy = false,
    ready = false,
    uncertain = false
  let bound = '',
    seen = null
  function live() {
    if (closed) fail('AUTH')
  }
  async function invoke(name, args) {
    live()
    let output
    try {
      output = await call(name, args)
    } catch (error) {
      serviceError(error)
    }
    live()
    return unpack(output)
  }
  async function identity() {
    const self = await invoke('notion-get-self', {})
    if (self.user?.type !== 'person') fail('IDENTITY')
    return { user: uuid(self.user.id), workspace: uuid(self.workspace?.id) }
  }
  const { user, workspace } = await identity()
  const scope = await scopeOf(workspace, user)
  if (expected != null && expected !== scope) fail('IDENTITY')
  const title = '跨境电商运营工作台-' + scope
  const empty = 'CommerceDeskNewV1' + scope
  async function verifyIdentity() {
    const current = await identity()
    if (current.user !== user || current.workspace !== workspace) fail('IDENTITY')
  }
  function verifyPage(page) {
    if (!object(page)) fail('FORMAT')
    for (const meta of [page, page.metadata].filter((x) => x != null)) {
      if (!object(meta)) fail('FORMAT')
      if (meta.type != null && meta.type !== 'page') fail('IDENTITY')
      if (meta.title != null && meta.title !== title) fail('IDENTITY')
      if (meta.source != null && meta.source !== 'private') fail('IDENTITY')
      if (
        (meta.is_private != null && meta.is_private !== true) ||
        (meta.visibility != null && meta.visibility !== 'private') ||
        meta.is_public ||
        meta.public_url ||
        meta.is_shared ||
        meta.is_published ||
        meta.shared ||
        meta.archived ||
        meta.in_trash
      )
        fail('IDENTITY')
      if (meta.workspace_id != null && uuid(meta.workspace_id) !== workspace) fail('IDENTITY')
      for (const owner of [meta.owner_id, meta.owner, meta.created_by]) {
        if (owner != null && uuid(owner.id ?? owner) !== user) fail('IDENTITY')
      }
    }
    return pageId(page)
  }
  async function discover() {
    const cursors = new Set()
    let found = '',
      cursor
    for (let n = 0; n < 32; n++) {
      const args = { source: 'private', limit: 200 }
      if (cursor) args.cursor = cursor
      const page = await invoke('notion-list-pages', args)
      if (page.source != null && page.source !== 'private') fail('IDENTITY')
      const rows = page.results ?? page.pages
      if (!Array.isArray(rows) || page.next_cursor || (page.hasMore && !page.nextCursor)) fail('FORMAT')
      for (const row of rows) {
        if (!['page', 'database'].includes(row?.type) || typeof row.url !== 'string') fail('FORMAT')
        if (row.title != null && typeof row.title !== 'string') fail('FORMAT')
        if (row.title !== title) continue
        if (found) fail('CONFLICT')
        found = verifyPage(row)
        if (bound && bound !== found) fail('CONFLICT')
      }
      cursor = page.nextCursor
      if (cursor == null) {
        if (!found && (bound || uncertain)) fail('IDENTITY')
        return found
      }
      if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) fail('FORMAT')
      cursors.add(cursor)
    }
    fail('FORMAT')
  }
  async function fetchPage(id) {
    const page = await invoke('notion-fetch', { id })
    if (verifyPage(page) !== id) fail('IDENTITY')
    const markdown = extractMarkdown(page)
    if (markdown === empty) return { markdown }
    const snapshot = await decodeCloud(markdown, scope)
    if (!markdown.startsWith(snapshot.start) || !markdown.endsWith(snapshot.end)) fail('CORRUPT')
    return { ...snapshot, markdown }
  }
  async function run(operation) {
    live()
    if (busy) fail('CONFLICT')
    busy = true
    try {
      return await operation()
    } catch (error) {
      ready = false
      throw error
    } finally {
      busy = false
    }
  }
  return {
    kind: 'notion',
    get scope() {
      return scope
    },
    close() {
      closed = true
      seen = null
    },
    read: () =>
      run(async () => {
        await verifyIdentity()
        const id = await discover()
        const latest = id ? await fetchPage(id) : null
        await verifyIdentity()
        if (
          seen?.record &&
          (!latest?.record ||
            latest.record.rev < seen.record.rev ||
            (latest.record.rev === seen.record.rev && latest.stamp !== seen.stamp))
        )
          fail('CONFLICT')
        bound = id
        seen = latest
        ready = true
        uncertain = false
        return latest?.record ?? null
      }),
    write: (value, expectedRev) =>
      run(async () => {
        if (uncertain || (seen?.record?.rev ?? 0) !== expectedRev || expectedRev >= Number.MAX_SAFE_INTEGER)
          fail('CONFLICT')
        if (!ready) fail('IDENTITY')
        const record = { value, rev: expectedRev + 1, at: Date.now() }
        const next = await encodeCloud(record, scope)
        await verifyIdentity()
        if ((await discover()) !== bound) fail('CONFLICT')
        if (!bound) {
          // Create only an empty marker. No project contents leave the device
          // until the new page appears in the connected person's Private list.
          await verifyIdentity()
          uncertain = true
          const created = await invoke('notion-create-pages', {
            creation_mode: 'draft',
            pages: [{ properties: { title }, content: empty }],
          })
          if (!Array.isArray(created.pages) || created.pages.length !== 1) fail('FORMAT')
          bound = verifyPage(created.pages[0])
          if ((await discover()) !== bound) fail('IDENTITY')
        }
        const previous = await fetchPage(bound)
        if (previous.stamp !== seen?.stamp || (previous.record?.rev ?? 0) !== expectedRev) fail('CONFLICT')
        // MCP does not offer atomic identity/ACL checks with a write. Check
        // again immediately before mutation and re-read before acknowledging it.
        if ((await discover()) !== bound) fail('IDENTITY')
        await verifyIdentity()
        uncertain = true
        const updated = await invoke('notion-update-page', {
          page_id: bound,
          command: 'update_content',
          content_updates: [{ old_str: previous.markdown, new_str: next.markdown }],
        })
        if (verifyPage(updated) !== bound) fail('IDENTITY')
        if ((await discover()) !== bound) fail('IDENTITY')
        const saved = await fetchPage(bound)
        if (saved.stamp !== next.stamp || saved.record?.rev !== record.rev || saved.record.at !== record.at)
          fail('CONFLICT')
        await verifyIdentity()
        seen = saved
        uncertain = false
        return { rev: record.rev, at: record.at }
      }),
  }
}
