const maxMarkdown = 38000
const maxBytes = 22 * 1024 * 1024
const begin = 'CommerceDeskBegin'
const finish = 'CommerceDeskEnd'
const notice = '跨境电商运营工作台会自动更新这份存档。内容已压缩，未加密，请勿编辑、删除或分享。'
const encoder = new TextEncoder()

function fail(code = 'CORRUPT') {
  const message = code === 'QUOTA' ? '项目超出云端存档容量。' : '无法核对云端存档，已保留原件。'
  throw Object.assign(new Error(message), { code })
}

// JSON and decompressor exceptions can quote the input. Only expose a fixed message.
async function guarded(owner, fn) {
  if (typeof owner !== 'string' || !/^[a-f0-9]{24}$/.test(owner)) fail()
  try {
    return await fn()
  } catch (error) {
    fail(error?.code === 'QUOTA' ? 'QUOTA' : 'CORRUPT')
  }
}

const object = (x) => x != null && typeof x === 'object' && !Array.isArray(x)
function check(record) {
  const { rev, at, value } = record
  if (!Number.isSafeInteger(rev) || rev < 1 || !Number.isSafeInteger(at) || at < 1 || !object(value)) fail()
  if (value.removed === true) {
    if (Object.keys(value).length !== 1) fail()
  } else if (!object(value.project) || !object(value.view)) fail()
}

// Limit output while streaming so a very small gzip cannot expand without bound.
async function transform(input, stream, limit) {
  const reader = new Blob([input]).stream().pipeThrough(stream).getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > limit) {
      await reader.cancel().catch(() => {})
      fail('QUOTA')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(size)
  let pos = 0
  for (const chunk of chunks) {
    out.set(chunk, pos)
    pos += chunk.length
  }
  return out
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}

// Split the checksum between two exact-match anchors for the document range selector.
async function markers(owner, rev, body) {
  const id = owner + 'R' + rev + 'H'
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(id + body))
  const stamp = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  return { start: begin + 'V1' + id + stamp.slice(0, 32), end: finish + 'V1' + id + stamp.slice(32), stamp }
}

function render({ start, end }, body) {
  const lines = body.match(/.{1,96}/g)
  const markdown = [start, '', notice, '', '```text', ...lines, '```', '', end].join('\n')
  if (markdown.length > maxMarkdown) fail('QUOTA')
  return markdown
}

export function encodeCloud(record, ownerHash) {
  return guarded(ownerHash, async () => {
    check(record)
    const { rev } = record
    const json = JSON.stringify(record)
    if (json.length > maxBytes) fail('QUOTA')
    const bytes = encoder.encode(json)
    if (bytes.length > maxBytes) fail('QUOTA')
    const packed = await transform(bytes, new CompressionStream('gzip'), (maxMarkdown * 3) / 4)
    const body = base64url(packed)
    const tags = await markers(ownerHash, rev, body)
    return { markdown: render(tags, body), ...tags }
  })
}

export function decodeCloud(markdown, ownerHash) {
  return guarded(ownerHash, async () => {
    if (typeof markdown !== 'string') fail()
    // Allow the host to add a title, CRLF and trailing spaces. The normalized
    // snapshot itself must fit the same budget when written back.
    if (markdown.length > maxMarkdown * 2) fail('QUOTA')
    const lines = markdown
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    const starts = lines.filter((line) => line.startsWith(begin))
    const ends = lines.filter((line) => line.startsWith(finish))
    if (starts.length !== 1 || ends.length !== 1) fail()
    const start = starts[0],
      end = ends[0]
    const fields = /^V1([a-f0-9]{24})R([1-9]\d{0,15})H[a-f0-9]{32}$/.exec(start.slice(begin.length))
    if (!fields || fields[1] !== ownerHash) fail()
    const rev = Number(fields[2])
    if (!Number.isSafeInteger(rev)) fail()
    const block = lines.slice(lines.indexOf(start) + 1, lines.indexOf(end))
    if (block.shift() !== notice) fail()
    const body = block.filter((line) => !/^(?:`{3,}|~{3,})/.test(line)).join('')
    if (!/^[A-Za-z0-9_-]+$/.test(body)) fail()
    render({ start, end }, body)
    const tags = await markers(ownerHash, rev, body)
    if (start !== tags.start || end !== tags.end) fail()
    const raw = atob(body.replaceAll('-', '+').replaceAll('_', '/'))
    const packed = Uint8Array.from(raw, (ch) => ch.charCodeAt(0))
    if (base64url(packed) !== body) fail()
    const bytes = await transform(packed, new DecompressionStream('gzip'), maxBytes)
    const record = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    check(record)
    if (record.rev !== rev) fail()
    return { record, ...tags }
  })
}
