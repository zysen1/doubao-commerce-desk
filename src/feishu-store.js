// The host owns Feishu OAuth. No bearer token or client secret belongs in the workbench.
// The owner hash is a discovery key, never proof of ownership or a substitute for access controls.
import { encodeCloud, decodeCloud } from './cloud-codec.js'

function fail(code) {
  const message = {
    AUTH: '飞书工具未授权或不可用。',
    IDENTITY: '无法核实飞书账号或文档归属，已停止同步。',
    NETWORK: '未能确认飞书存档结果，请稍后重新读取。',
    CONFLICT: '找到重复存档或其他修改，请先重新读取。',
    CORRUPT: '飞书存档不完整，已保留原文档。',
    FORMAT: '飞书返回的数据格式暂时无法识别。',
    QUOTA: '飞书文档超过可用容量。',
  }
  throw Object.assign(new Error(message[code]), { code })
}

const object = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const clean = (x) => (typeof x === 'string' ? x.trim() : '')

function serviceError(x) {
  const text = [x?.code, x?.message, x?.error?.code, x?.error?.message, x?.error, x?.content?.[0]?.text].join(
    ' ',
  )
  if (/unauthor|oauth|permission|access denied|forbidden|登录|授权|权限|\b(401|403)\b/i.test(text))
    fail('AUTH')
  if (/quota|too large|storage full|容量|超出限制/i.test(text)) fail('QUOTA')
  if (/selection|match|conflict|not found|不存在|匹配|定位失败/i.test(text)) fail('CONFLICT')
  if (/invalid param|参数|schema/i.test(text)) fail('FORMAT')
  fail('NETWORK')
}

// Official remote MCP responses can wrap one JSON text in a CallToolResult. Never
// interpret malformed replies or auth prompts as "no documents" on first use.
function unpack(input) {
  let v = input
  for (let layer = 0; layer < 8; layer++) {
    if (typeof v === 'string') {
      try {
        v = JSON.parse(v)
      } catch {
        fail('FORMAT')
      }
      continue
    }
    if (Array.isArray(v)) return v
    if (!object(v)) fail('FORMAT')
    if (
      v.isError ||
      v.error ||
      v.success === false ||
      v.ok === false ||
      (v.code != null && ![0, '0', 200, '200'].includes(v.code))
    )
      serviceError(v)
    if (v.structuredContent != null) v = v.structuredContent
    else if (Array.isArray(v.content)) {
      if (
        !v.content.length ||
        v.content.some((item) => item?.type !== 'text' || typeof item.text !== 'string')
      )
        fail('FORMAT')
      v = v.content.map((item) => item.text).join('')
    } else if (v.result != null) v = v.result
    else if (v.data != null) v = v.data
    else return v
  }
  fail('FORMAT')
}

async function hashOwner(id) {
  if (!globalThis.crypto?.subtle) fail('IDENTITY')
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id))
  return Array.from(new Uint8Array(bytes).slice(0, 12), (n) => n.toString(16).padStart(2, '0')).join('')
}

function documentId(row) {
  const id = clean(row.doc_id || row.document_id || row.doc_token || row.obj_token || row.token)
  if (id) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) fail('FORMAT')
    return id
  }
  const match = clean(row.doc_url || row.url).match(
    /^https:\/\/(?:[a-z0-9-]+\.)*(?:feishu\.cn|larksuite\.com|larkoffice\.com)\/docx\/([A-Za-z0-9_-]{1,128})(?:[/?#]|$)/i,
  )
  if (!match) fail('FORMAT')
  return match[1]
}

function ownerMatches(row, user, required) {
  const person = (p) => (typeof p === 'string' ? (p.startsWith('ou_') ? p : '') : p?.open_id)
  const owners = [
    row.owner_id,
    row.owner_open_id,
    row.owner_id?.open_id,
    person(row.owner),
    row.owner?.user_id?.open_id,
    person(row.owner_info),
  ]
  const authors = [
    row.creator_id,
    row.creator_open_id,
    person(row.creator),
    row.create_user_id,
    person(row.created_by),
    person(row.creator_info),
  ]
  const ids = owners.concat(authors).map(clean).filter(Boolean)
  // Even an exact match for the author cannot prove current ownership after a transfer.
  if (ids.some((id) => id !== user) || (required && !owners.some((id) => clean(id) === user)))
    fail('IDENTITY')
}

function rowsOf(page) {
  if (Array.isArray(page)) return page
  const list =
    page.items ?? page.docs ?? page.documents ?? page.results ?? page.doc_entities ?? page.res_units
  if (!Array.isArray(list)) fail('FORMAT')
  return list
}

function checked(record) {
  if (
    !Number.isSafeInteger(record?.rev) ||
    record.rev < 1 ||
    !Number.isSafeInteger(record.at) ||
    record.at < 1 ||
    record.value === undefined
  )
    fail('CORRUPT')
  return record
}

export async function openFeishuStore(call, { scope: expected } = {}) {
  if (typeof call !== 'function') fail('AUTH')
  let closed = false,
    busy = false,
    uncertain = false
  let bound = '',
    seen = null,
    created = ''
  function alive() {
    if (closed) fail('AUTH')
  }
  async function invoke(name, args) {
    alive()
    let raw
    try {
      raw = await call(name, args)
    } catch (error) {
      serviceError(error)
    }
    alive()
    return unpack(raw)
  }
  async function currentUser() {
    const me = await invoke('get-user', {})
    const id = clean((me.user || me.user_info || me).open_id)
    if (!/^ou_[A-Za-z0-9_-]{1,128}$/.test(id)) fail('IDENTITY')
    return id
  }
  const user = await currentUser()
  const hash = await hashOwner(user)
  if (expected != null && expected !== hash) fail('IDENTITY')
  const title = '跨境电商运营工作台-' + hash
  async function verifyIdentity() {
    if ((await currentUser()) !== user) fail('IDENTITY')
  }

  async function discover() {
    const found = new Set()
    let cursor = '',
      count = 0
    for (let n = 0; n < 8; n++) {
      const args = { query: title, owner_ids: [user] }
      if (cursor) args.page_token = cursor
      const page = await invoke('search-doc', args)
      const rows = rowsOf(page)
      count += rows.length
      for (const row of rows) {
        if (!object(row)) fail('FORMAT')
        const meta = { ...row, ...row.result_meta }
        const name = clean(meta.title || meta.title_highlighted || meta.doc_title || meta.name).replace(
          /<\/?(?:em|b|highlight)>/gi,
          '',
        )
        if (!name) fail('FORMAT')
        if (name !== title) {
          // Unknown search highlighting must not be mistaken for an absent file.
          if (name.replace(/<[^>]*>/g, '') === title) fail('FORMAT')
          continue
        }
        // Filtering by owner_ids alone is not a sufficient identity check.
        ownerMatches(row, user, false)
        ownerMatches(meta, user, true)
        const id = documentId(meta)
        found.add(id)
        if (found.size > 1 || (bound && bound !== id)) fail('CONFLICT')
      }
      if (!page.has_more) {
        if (Number(page.total) > count) fail('FORMAT')
        if (found.size) {
          created = ''
          return [...found][0]
        }
        // A freshly created document may not yet be visible in the search index.
        if (created && created === bound) return created
        if (bound || uncertain) fail('CONFLICT')
        return ''
      }
      const next = clean(page.next_page_token || page.page_token)
      if (!next || next === cursor) fail('FORMAT')
      cursor = next
    }
    fail('FORMAT')
  }

  async function fetchById(id) {
    let markdown = ''
    for (let n = 0; n < 48; n++) {
      const page = await invoke('fetch-doc', {
        doc_id: id,
        offset: markdown.length,
        limit: 20000,
      })
      if ((page.doc_id || page.document_id) && documentId(page) !== id) fail('CONFLICT')
      if (clean(page.title) !== title) fail('IDENTITY')
      ownerMatches(page, user, false)
      if (typeof page.markdown !== 'string' || !page.markdown) fail('CORRUPT')
      markdown += page.markdown
      if (markdown.length > 100000) fail('QUOTA')
      if (page.has_more) continue
      const snapshot = await decodeCloud(markdown, hash)
      checked(snapshot.record)
      return snapshot
    }
    fail('QUOTA')
  }

  // No native compare-and-swap is exposed by update-doc. An exact prior marker
  // pair narrows the replacement and a separate read confirms the revision.
  async function mutate(name, args) {
    let output = await invoke(name, args)
    for (let i = 0; output.task_id && !output.doc_id && i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 400 * (i + 1)))
      output = await invoke(name, { task_id: output.task_id })
    }
    if (output.task_id && !output.doc_id) fail('NETWORK')
    if (output.warnings?.length || (output.replace_count != null && output.replace_count !== 1))
      fail('CONFLICT')
    return output
  }

  async function run(op) {
    alive()
    if (busy) fail('CONFLICT')
    busy = true
    try {
      return await op()
    } finally {
      busy = false
    }
  }

  return {
    kind: 'feishu',
    scope: hash,
    close() {
      closed = true
      seen = null
    },
    read: () =>
      run(async () => {
        await verifyIdentity()
        const id = await discover()
        if (!id) {
          await verifyIdentity()
          return null
        }
        const latest = await fetchById(id)
        await verifyIdentity()
        bound = id
        seen = latest
        uncertain = false
        return latest.record
      }),
    write: (value, expectedRev) =>
      run(async () => {
        if (uncertain || (seen?.record.rev ?? 0) !== expectedRev) fail('CONFLICT')
        const record = checked({ rev: expectedRev + 1, at: Date.now(), value })
        const next = await encodeCloud(record, hash)
        await verifyIdentity()
        const id = await discover()
        if (id !== bound) fail('CONFLICT')
        const previous = id ? await fetchById(id) : null
        if (previous && (previous.record.rev !== expectedRev || previous.stamp !== seen?.stamp))
          fail('CONFLICT')
        await verifyIdentity()
        // No automatic repeat after a timeout: creation or replacement may have committed.
        uncertain = true
        if (!id) {
          const result = await mutate('create-doc', {
            title,
            markdown: next.markdown,
          })
          ownerMatches(result, user, false)
          created = bound = documentId(result)
        } else {
          const result = await mutate('update-doc', {
            doc_id: id,
            mode: 'replace_range',
            selection_with_ellipsis: previous.start + '...' + previous.end,
            markdown: next.markdown,
          })
          if (result.doc_id && documentId(result) !== id) fail('CONFLICT')
        }
        const verified = await fetchById(bound)
        if (
          verified.stamp !== next.stamp ||
          verified.record.rev !== record.rev ||
          verified.record.at !== record.at
        )
          fail('CONFLICT')
        await verifyIdentity()
        seen = verified
        uncertain = false
        return { rev: record.rev, at: record.at }
      }),
  }
}
