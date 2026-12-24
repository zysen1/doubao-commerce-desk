// The MCP service scopes each record to its authenticated user. Only the snapshot
// is compressed. The revision and millisecond timestamp belong to the server.
const maxPayload = 32000
const maxPlain = 22 * 1024 * 1024
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const messages = {
  AUTH: '个人存档未连接或没有权限。',
  IDENTITY: '当前账号与存档归属不一致，已暂停同步。',
  NETWORK: '未能确认保存结果，请重新读取个人存档。',
  FORMAT: '存档服务返回了无法识别的数据。',
  CONFLICT: '存档版本已变化，请先重新读取。',
  QUOTA: '项目超出个人存档容量。',
  CORRUPT: '个人存档内容不完整，已保留原件。',
}

function fail(code) {
  throw Object.assign(new Error(messages[code]), { code })
}

function checkValue(value) {
  if (!object(value)) fail('CORRUPT')
  if (value.removed === true) {
    if (Object.keys(value).length !== 1) fail('CORRUPT')
  } else if (!object(value.project) || !object(value.view)) fail('CORRUPT')
  return value
}

// Cap streamed output before allocating a full buffer, including on decompression.
async function transform(bytes, stream, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader()
  let count = 0
  const parts = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    count += value.byteLength
    if (count > limit) {
      await reader.cancel().catch(() => {})
      fail('QUOTA')
    }
    parts.push(value)
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

export async function encodeArchive(value) {
  try {
    const json = JSON.stringify(checkValue(value))
    if (json.length > maxPlain) fail('QUOTA')
    const bytes = new TextEncoder().encode(json)
    if (bytes.length > maxPlain) fail('QUOTA')
    const compressed = await transform(bytes, new CompressionStream('gzip'), (maxPayload * 3) / 4)
    return base64url(compressed)
  } catch (error) {
    // Serialization and codec errors may contain excerpts of customer data.
    fail(error?.code === 'QUOTA' ? 'QUOTA' : 'CORRUPT')
  }
}

export async function decodeArchive(payload) {
  try {
    if (typeof payload !== 'string') fail('CORRUPT')
    if (payload.length > maxPayload) fail('QUOTA')
    if (!/^[a-zA-Z0-9_-]+$/.test(payload)) fail('CORRUPT')
    const raw = atob(payload.replaceAll('-', '+').replaceAll('_', '/'))
    const compressed = Uint8Array.from(raw, (c) => c.charCodeAt(0))
    if (base64url(compressed) !== payload) fail('CORRUPT')
    const bytes = await transform(compressed, new DecompressionStream('gzip'), maxPlain)
    return checkValue(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  } catch (error) {
    fail(error?.code === 'QUOTA' ? 'QUOTA' : 'CORRUPT')
  }
}

function remoteError(error) {
  const code = typeof error === 'string' ? error : error?.code
  if (typeof code === 'string' && Object.hasOwn(messages, code)) fail(code)
  if (code === 401 || code === 403 || /unauthor|oauth|permission|forbidden|授权|权限/i.test(code || ''))
    fail('AUTH')
  fail('NETWORK')
}

function extract(raw) {
  let reply = raw
  let isError = false
  for (let i = 0; i < 8; i++) {
    if (typeof reply === 'string') {
      try {
        reply = JSON.parse(reply)
      } catch {
        if (isError) remoteError(reply)
        fail('FORMAT')
      }
      continue
    }
    if (!object(reply)) fail('FORMAT')
    isError ||= reply.isError === true
    if (reply.error != null) remoteError(reply.error)
    if (reply.structuredContent != null) reply = reply.structuredContent
    else if (Array.isArray(reply.content)) {
      if (
        !reply.content.length ||
        reply.content.some((p) => p?.type !== 'text' || typeof p.text !== 'string')
      )
        fail(isError ? 'NETWORK' : 'FORMAT')
      reply = reply.content.map((p) => p.text).join('')
    } else if (reply.result != null) reply = reply.result
    else if (reply.data != null) reply = reply.data
    else {
      if (isError || reply.success === false) remoteError(reply)
      return reply
    }
  }
  fail('FORMAT')
}

function metadata(reply) {
  const { rev, at } = reply
  if (!Number.isSafeInteger(rev) || rev < 1 || !Number.isSafeInteger(at) || at < 1 || at > 8640000000000000)
    fail('FORMAT')
  return { rev, at }
}

const validScope = (scope) => typeof scope === 'string' && /^[A-Za-z0-9_-]{16,96}$/.test(scope)

export async function openArchiveStore(call, options = {}) {
  if (typeof call !== 'function') fail('AUTH')
  const shared = options.shared === true
  const expectedScope = options.scope
  if (shared && expectedScope != null && !validScope(expectedScope)) fail('IDENTITY')
  // An expected scope pins a retry. Only a successful authenticated read can
  // authorize writes, even when the caller has remembered a previous scope.
  let scope,
    verifiedScope = false
  let closed = false,
    busy = false,
    uncertain = false,
    revision = 0
  function live() {
    if (closed) fail('AUTH')
  }
  async function invoke(name, args) {
    live()
    try {
      const raw = await call(name, args)
      live()
      const data = extract(raw)
      if (shared) {
        const pinned = scope ?? expectedScope
        if (!validScope(data.scope) || (pinned != null && pinned !== data.scope)) fail('IDENTITY')
      }
      return data
    } catch (error) {
      if (error?.code === 'AUTH' || error?.code === 'IDENTITY') verifiedScope = false
      throw error
    }
  }
  function accept(data) {
    if (shared) {
      scope = data.scope
      verifiedScope = true
    }
    revision = data.rev
    uncertain = false
  }
  async function run(operation) {
    live()
    if (busy) fail('CONFLICT')
    busy = true
    try {
      return await operation()
    } finally {
      busy = false
    }
  }
  return {
    kind: 'archive',
    get scope() {
      return scope
    },
    close() {
      closed = true
    },
    read: () =>
      run(async () => {
        verifiedScope = false
        const data = await invoke('project_read', {})
        if (data.rev === 0) {
          if (data.payload != null || data.at != null) fail('FORMAT')
          if (revision > 0) fail('CONFLICT')
          accept(data)
          return null
        }
        const meta = metadata(data)
        if (meta.rev < revision) fail('CONFLICT')
        const value = await decodeArchive(data.payload)
        live()
        accept(data)
        return { ...meta, value }
      }),
    write: (value, expectedRev) =>
      run(async () => {
        if (shared && !verifiedScope) fail('IDENTITY')
        if (uncertain || expectedRev !== revision || expectedRev >= Number.MAX_SAFE_INTEGER) fail('CONFLICT')
        const payload = await encodeArchive(value)
        // Only a fresh read may resolve an interrupted write. Never replay blindly.
        uncertain = true
        // project_save must compare scope with the authenticated server identity
        // and check the expected revision in the same operation as the write.
        const args = { expectedRev, payload }
        if (shared) args.scope = scope
        const saved = metadata(await invoke('project_save', args))
        if (saved.rev !== expectedRev + 1) fail('CONFLICT')
        const remote = await invoke('project_read', {})
        if (remote.rev === 0) fail('CONFLICT')
        const verified = metadata(remote)
        if (verified.rev !== saved.rev || verified.at !== saved.at || remote.payload !== payload)
          fail('CONFLICT')
        revision = saved.rev
        uncertain = false
        return saved
      }),
  }
}
