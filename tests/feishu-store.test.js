import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { openFeishuStore } from '../src/feishu-store.js'
import { encodeCloud } from '../src/cloud-codec.js'

const person = 'ou_testuserA'
const ownerHash = createHash('sha256').update(person).digest('hex').slice(0, 24)
const title = '跨境电商运营工作台-' + ownerHash
const project = { project: { market: 'US', products: [{ name: 'shipping box' }] }, view: { page: 'leads' } }
const draft = { ...project, view: { page: 'profit' } }
const jsonReply = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] })

function feishu() {
  const state = { calls: [], docs: [], me: person, pageLength: 20000 }
  state.invoke = async (name, args) => {
    state.calls.push({ name, args })
    const override = await state.onCall?.(name, args)
    if (override !== undefined) return override
    switch (name) {
      case 'get-user':
        assert.deepEqual(args, {})
        return { structuredContent: { user: { open_id: state.me } } }
      case 'search-doc':
        assert.deepEqual(args, { query: title, owner_ids: [person] })
        return jsonReply({ data: { items: state.docs, has_more: false } })
      case 'create-doc': {
        assert.equal(args.title, title)
        assert.deepEqual(Object.keys(args).sort(), ['markdown', 'title'])
        const doc = { ...args, doc_id: 'doxcnCreated', owner_id: state.me }
        state.docs.push(doc)
        return jsonReply({ doc_id: doc.doc_id, doc_url: 'https://www.feishu.cn/docx/' + doc.doc_id })
      }
      case 'fetch-doc': {
        const doc = state.docs.find((d) => d.doc_id === args.doc_id)
        assert.ok(doc)
        assert.ok(Number.isInteger(args.offset) && args.limit > 0)
        const end = args.offset + Math.min(state.pageLength, args.limit)
        return jsonReply({
          title: doc.title,
          markdown: doc.markdown.slice(args.offset, end),
          has_more: end < doc.markdown.length,
        })
      }
      case 'update-doc': {
        assert.equal(args.mode, 'replace_range')
        const doc = state.docs.find((d) => d.doc_id === args.doc_id)
        const [start, end] = args.selection_with_ellipsis.split('...')
        assert.ok(doc.markdown.startsWith(start) && doc.markdown.endsWith(end))
        doc.markdown = args.markdown
        return jsonReply({ doc_id: doc.doc_id, mode: args.mode, message: 'success' })
      }
      default:
        assert.fail('unexpected tool ' + name)
    }
  }
  state.open = () => openFeishuStore(state.invoke)
  state.mutations = () => state.calls.filter(({ name }) => name === 'create-doc' || name === 'update-doc')
  return state
}

test('Feishu private project round trip checks its stored content and resumes in a new instance', async () => {
  const f = feishu()
  f.pageLength = 97
  const a = await f.open()
  assert.equal(a.kind, 'feishu')
  assert.equal(await a.read(), null)
  assert.equal(f.mutations().length, 0)
  const receipt = await a.write(project, 0)
  assert.equal(receipt.rev, 1)
  assert.ok(f.docs[0].markdown.includes(ownerHash))
  assert.ok(!f.docs[0].title.includes(person))
  a.close()
  await assert.rejects(a.read(), { code: 'AUTH' })
  const b = await f.open()
  assert.deepEqual(await b.read(), { ...receipt, value: project })
  const second = await b.write(draft, 1)
  assert.equal(second.rev, 2)
  b.close()
  const c = await f.open()
  assert.deepEqual(await c.read(), { ...second, value: draft })
  const removed = await c.write({ removed: true }, 2)
  assert.deepEqual(await (await f.open()).read(), { ...removed, value: { removed: true } })
  assert.deepEqual(
    f.mutations().map((x) => x.name),
    ['create-doc', 'update-doc', 'update-doc'],
  )
})

test('No same-name shared, unverifiable, duplicated or malformed document may become the store', async () => {
  for (const [doc, code] of [
    [{ owner_id: 'ou_stranger' }, 'IDENTITY'],
    [{ owner_id: null }, 'IDENTITY'],
    [{ owner_id: null, creator_id: person }, 'IDENTITY'],
    [{ creator_id: 'ou_stranger' }, 'IDENTITY'],
    [{ markdown: 'replaced manually' }, 'CORRUPT'],
  ]) {
    const f = feishu()
    const a = await f.open()
    await a.write(project, 0)
    Object.assign(f.docs[0], doc)
    await assert.rejects((await f.open()).read(), { code })
    await assert.rejects(a.write(draft, 1), { code })
    assert.equal(f.mutations().length, 1)
  }
  const f = feishu()
  await (await f.open()).write(project, 0)
  f.docs.push({ ...f.docs[0], doc_id: 'second' })
  await assert.rejects((await f.open()).read(), { code: 'CONFLICT' })
  assert.equal(f.mutations().length, 1)
})

test('Lost auth, account switch, invalid envelopes, or incomplete search do not mean empty', async () => {
  const f = feishu()
  const a = await f.open()
  f.me = 'ou_another'
  await assert.rejects(a.write(project, 0), { code: 'IDENTITY' })
  f.me = person
  for (const answer of [
    { content: [] },
    jsonReply({ status: 'unknown' }),
    jsonReply({ results: [], has_more: true }),
    jsonReply({ results: [], total: 2 }),
    { content: [{ type: 'text', text: 'not JSON' }] },
  ]) {
    f.onCall = (name) => (name === 'search-doc' ? answer : undefined)
    await assert.rejects(a.write(project, 0), { code: 'FORMAT' })
  }
  f.onCall = () => ({ isError: true, content: [{ type: 'text', text: 'OAuth required' }] })
  await assert.rejects(a.read(), { code: 'AUTH' })
  const error = Object.assign(new Error('offline'), { code: 'NETWORK' })
  f.onCall = () => {
    throw error
  }
  await assert.rejects(a.read(), { code: 'NETWORK' })
  f.onCall = () => {
    throw new Error('OAuth required')
  }
  await assert.rejects(a.read(), { code: 'AUTH' })
  assert.equal(f.mutations().length, 0)
})

test('A retry must keep the original owner scope before discovering or opening documents', async () => {
  const f = feishu()
  const a = await f.open()
  assert.equal(a.scope, ownerHash)
  await a.write(project, 0)
  a.close()
  f.me = 'ou_another'
  const before = f.calls.length
  await assert.rejects(openFeishuStore(f.invoke, { scope: a.scope }), { code: 'IDENTITY' })
  assert.deepEqual(f.calls.slice(before), [{ name: 'get-user', args: {} }])
  f.me = person
  const b = await openFeishuStore(f.invoke, { scope: a.scope })
  assert.deepEqual((await b.read()).value, project)
  assert.equal(f.mutations().length, 1)
})

test('A changed account during the initial empty search cannot enable first-edit autosave', async () => {
  const f = feishu()
  const a = await f.open()
  f.onCall = (name) => {
    if (name === 'search-doc') f.me = 'ou_another'
  }
  await assert.rejects(a.read(), { code: 'IDENTITY' })
  assert.equal(f.mutations().length, 0)
})

test('Conflicting changes, including a different payload at the same revision, leave remote data intact', async () => {
  const f = feishu()
  const a = await f.open()
  await a.write(project, 0)
  const b = await f.open()
  await b.read()
  await a.write(draft, 1)
  await assert.rejects(b.write(project, 1), { code: 'CONFLICT' })
  const altered = (await encodeCloud({ value: project, rev: 2, at: Date.now() }, ownerHash)).markdown
  f.docs[0].markdown = altered
  await assert.rejects(a.write(project, 2), { code: 'CONFLICT' })
  assert.equal(f.docs[0].markdown, altered)
  assert.equal(f.mutations().length, 2)
})

test('No blind retry after unknown creation status or a write that returned a false positive', async () => {
  const f = feishu()
  const a = await f.open()
  f.onCall = (name) => {
    if (name === 'create-doc') throw Object.assign(new Error('timeout'), { code: 'NETWORK' })
  }
  await assert.rejects(a.write(project, 0), { code: 'NETWORK' })
  await assert.rejects(a.write(project, 0), { code: 'CONFLICT' })
  await assert.rejects(a.read(), { code: 'CONFLICT' })
  assert.equal(f.mutations().length, 1)
  const g = feishu()
  const b = await g.open()
  await b.write(project, 0)
  g.onCall = (name) => (name === 'update-doc' ? jsonReply({ doc_id: g.docs[0].doc_id }) : undefined)
  await assert.rejects(b.write(draft, 1), { code: 'CONFLICT' })
  assert.deepEqual((await b.read()).value, project)
})

test('Supports highlighted search titles, scoped pagination and a slow index for our own new document', async () => {
  const f = feishu()
  const a = await f.open()
  await a.write(project, 0)
  f.onCall = (name) => (name === 'search-doc' ? jsonReply({ results: [] }) : undefined)
  await a.write(draft, 1)
  assert.equal(f.docs.length, 1)
  f.onCall = (name, args) => {
    if (name !== 'search-doc') return
    if (!args.page_token)
      return jsonReply({ items: [{ title: title + ' copy' }], has_more: true, page_token: 'more' })
    return jsonReply({
      items: [
        {
          title_highlighted: '<em>' + title + '</em>',
          result_meta: { owner_id: person, url: 'https://example.feishu.cn/docx/doxcnCreated' },
        },
      ],
      has_more: false,
    })
  }
  assert.deepEqual((await (await f.open()).read()).value, draft)
})

test('Search index disappearance after a confirmed lookup does not trigger an unverified update', async () => {
  const f = feishu()
  const a = await f.open()
  await a.write(project, 0)
  await a.read()
  f.onCall = (name) => (name === 'search-doc' ? jsonReply({ items: [] }) : undefined)
  await assert.rejects(a.write(draft, 1), { code: 'CONFLICT' })
  assert.equal(f.mutations().length, 1)
})

test('Rejects concurrent writers and a closing session before it can send data', async () => {
  const f = feishu()
  const a = await f.open()
  const b = a.write(project, 0)
  await assert.rejects(a.write(project, 0), { code: 'CONFLICT' })
  a.close()
  await assert.rejects(b, { code: 'AUTH' })
  assert.equal(f.mutations().length, 0)
})

test('Never writes to a document replaced by a same-title copy after restoring', async () => {
  const f = feishu()
  const a = await f.open()
  await a.write(project, 0)
  f.docs[0].doc_id = 'newid'
  await assert.rejects(a.write(draft, 1), { code: 'CONFLICT' })
  assert.equal(f.mutations().length, 1)
})

test('Rejects foreign ownership even when a secondary result field claims otherwise', async () => {
  const f = feishu()
  await (await f.open()).write(project, 0)
  f.docs[0].owner_id = 'ou_not_me'
  f.docs[0].result_meta = { owner_id: person }
  await assert.rejects((await f.open()).read(), { code: 'IDENTITY' })
  assert.equal(f.mutations().length, 1)
})

test('Poll an asynchronous task without creating a second document', async () => {
  const f = feishu()
  const a = await f.open()
  f.onCall = (name, args) => {
    if (name !== 'create-doc') return
    if (args.task_id) {
      assert.deepEqual(args, { task_id: 'check-task' })
      return jsonReply({ doc_id: 'doxcnAsync' })
    }
    f.docs.push({ ...args, doc_id: 'doxcnAsync', owner_id: person })
    return jsonReply({ task_id: 'check-task' })
  }
  assert.equal((await a.write(project, 0)).rev, 1)
  assert.equal(f.docs.length, 1)
  assert.deepEqual((await (await f.open()).read()).value, project)
})
