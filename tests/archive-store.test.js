import test from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { randomBytes } from 'node:crypto'
import { decodeArchive, encodeArchive, openArchiveStore } from '../src/archive-store.js'

const first = { project: { name: '虚构包装纸 🧪', sku: 'test-1' }, view: { page: 'library' } }
const second = { project: { ...first.project, sku: 'test-2' }, view: { page: 'leads' } }
const packed = (v) => gzipSync(Buffer.from(JSON.stringify(v), 'utf8')).toString('base64url')
const raw = (value) => value
const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value) }] })
const structured = (value) => ({ structuredContent: value, content: [{ type: 'text', text: 'summary' }] })

function service(wrapper = raw) {
  const state = { requests: [], record: { rev: 0 } }
  state.call = async (name, args) => {
    state.requests.push(name)
    if (name === 'project_read') {
      assert.deepEqual(args, {})
      return wrapper({ ...state.record })
    }
    assert.equal(name, 'project_save')
    assert.deepEqual(Object.keys(args).sort(), ['expectedRev', 'payload'])
    if (state.record.rev !== args.expectedRev) return wrapper({ error: 'CONFLICT' })
    const receipt = { rev: args.expectedRev + 1, at: Date.now() }
    state.record = { ...receipt, payload: args.payload }
    return wrapper(receipt)
  }
  return state
}

test('browser gzip/base64url is interoperable with Node and snapshots do not contain server metadata', async () => {
  const payload = await encodeArchive(first)
  assert.match(payload, /^[a-zA-Z0-9_-]{1,32000}$/)
  assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(payload, 'base64url')).toString('utf8')), first)
  assert.deepEqual(await decodeArchive(packed(second)), second)
  assert.deepEqual(await decodeArchive(packed({ removed: true })), { removed: true })
})

for (const wrapper of [raw, text, structured]) {
  test('personal archive restores project and view via ' + wrapper.name + ' responses', async () => {
    const server = service(wrapper)
    const tab = await openArchiveStore(server.call)
    assert.equal(tab.kind, 'archive')
    assert.equal(await tab.read(), null)
    const firstSave = await tab.write(first, 0)
    assert.equal(firstSave.rev, 1)
    assert.deepEqual(server.requests, ['project_read', 'project_save', 'project_read'])
    tab.close()
    await assert.rejects(tab.read(), { code: 'AUTH' })
    const other = await openArchiveStore(server.call)
    assert.deepEqual(await other.read(), { ...firstSave, value: first })
    const nextSave = await other.write(second, 1)
    assert.equal(nextSave.rev, 2)
    assert.deepEqual(await other.read(), { ...nextSave, value: second })
    other.close()
    const last = await openArchiveStore(server.call)
    assert.deepEqual(await last.read(), { ...nextSave, value: second })
  })
}

test('explicit service failures survive both success and error MCP envelopes', async () => {
  for (const code of ['CONFLICT', 'AUTH', 'QUOTA']) {
    for (const wrap of [raw, text, structured, (data) => ({ ...text(data), isError: true })]) {
      const conn = await openArchiveStore(async () => wrap({ error: code }))
      await assert.rejects(conn.write(first, 0), { code })
      await assert.rejects(conn.read(), { code })
    }
  }
  const error = Object.assign(new Error('offline'), { code: 'NETWORK' })
  const conn = await openArchiveStore(async () => {
    throw error
  })
  await assert.rejects(conn.read(), (e) => e === error)
  await assert.rejects(openArchiveStore(), { code: 'AUTH' })
})

test('missing, malformed and mixed error responses can never be treated as a new project', async () => {
  for (const response of [
    undefined,
    {},
    { rev: '0' },
    { rev: 0, payload: 'oops' },
    { rev: -1 },
    { rev: 3, at: 0 },
    { content: [] },
    { content: [{ type: 'text', text: 'broken' }] },
    { isError: true, ...structured({ rev: 0 }) },
    { result: text({ rev: 1, at: 1, payload: 'not-gzip' }) },
  ]) {
    const store = await openArchiveStore(async () => response)
    await assert.rejects(store.read(), (e) => ['FORMAT', 'NETWORK', 'CORRUPT'].includes(e.code))
  }
})

test('mismatched service receipt, version or content fails without replaying a pending write', async () => {
  for (const patch of [{ rev: 0 }, { rev: 2 }, { at: 12 }, { payload: packed(second) }]) {
    const server = service()
    let wrote = 0
    const store = await openArchiveStore(async (name, args) => {
      const data = await server.call(name, args)
      if (name === 'project_save') wrote++
      return name === 'project_read' ? { ...data, ...patch } : data
    })
    await assert.rejects(store.write(first, 0), { code: 'CONFLICT' })
    await assert.rejects(store.write(second, 0), { code: 'CONFLICT' })
    assert.equal(wrote, 1)
  }
  const invalid = await openArchiveStore(async () => ({ rev: 2, at: Date.now() }))
  await assert.rejects(invalid.write(first, 0), { code: 'CONFLICT' })
})

test('a lost receipt can only be recovered by an explicit authenticated read', async () => {
  const server = service()
  const store = await openArchiveStore(async (name, args) => {
    const data = await server.call(name, args)
    if (name === 'project_save') throw Object.assign(new Error('timeout'), { code: 'NETWORK' })
    return data
  })
  await assert.rejects(store.write(first, 0), { code: 'NETWORK' })
  await assert.rejects(store.write(first, 0), { code: 'CONFLICT' })
  assert.deepEqual(server.requests, ['project_save'])
  assert.deepEqual((await store.read()).value, first)
  await assert.rejects(store.write(second, 0), { code: 'CONFLICT' })
})

test('simultaneous writers use the server revision check; closing the session prevents later RPCs', async () => {
  const server = service()
  const a = await openArchiveStore(server.call)
  const b = await openArchiveStore(server.call)
  const pending = a.write(first, 0)
  await assert.rejects(a.write(second, 0), { code: 'CONFLICT' })
  await pending
  await assert.rejects(b.write(second, 0), { code: 'CONFLICT' })
  assert.deepEqual((await b.read()).value, first)
  const calls = server.requests.length
  const interrupted = b.write(second, 1)
  b.close()
  await assert.rejects(interrupted, { code: 'AUTH' })
  assert.equal(server.requests.length, calls)
  assert.deepEqual((await a.read()).value, first)
})

test('reject oversized input before any RPC, malformed snapshots and payloads leaking cleartext on errors', async () => {
  const server = service()
  const store = await openArchiveStore(server.call)
  await assert.rejects(
    store.write({ project: { data: randomBytes(26000).toString('base64') }, view: {} }, 0),
    { code: 'QUOTA' },
  )
  assert.equal(server.requests.length, 0)
  await assert.rejects(decodeArchive('b'.repeat(32001)), { code: 'QUOTA' })
  for (const value of [null, { removed: true, project: {} }, { project: {} }, { view: {} }, []]) {
    await assert.rejects(encodeArchive(value), { code: 'CORRUPT' })
    await assert.rejects(decodeArchive(packed(value)), { code: 'CORRUPT' })
  }
  for (const damaged of [
    packed(first) + '=',
    packed(first).slice(0, -9),
    gzipSync('SECRET-NOT-JSON').toString('base64url'),
  ]) {
    await assert.rejects(decodeArchive(damaged), (e) => e.code === 'CORRUPT' && !e.message.includes('SECRET'))
  }
})
