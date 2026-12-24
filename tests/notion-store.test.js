import test from 'node:test'
import assert from 'node:assert/strict'
import { openNotionStore } from '../src/notion-store.js'
import { encodeCloud } from '../src/cloud-codec.js'

const userId = '11111111-1111-4111-b111-111111111111'
const workspaceId = '22222222-2222-4222-b222-222222222222'
const pageId = '33333333-3333-4333-b333-333333333333'
const otherId = '44444444-4444-4444-b444-444444444444'
const compact = pageId.replaceAll('-', '')
const url = 'https://www.notion.so/fake-' + compact
const value = { project: { name: '纸盒样品（测试）' }, view: { page: 'leads' } }

// A synthetic CallToolResult transport only. No actual account or MCP endpoint.
function fixture() {
  const db = {
    user: { type: 'person', id: userId },
    workspace: { id: workspaceId },
    rows: [],
    text: '',
    requests: [],
    mutations: () =>
      db.requests.filter(({ name }) => ['notion-create-pages', 'notion-update-page'].includes(name)),
    async call(name, args) {
      db.requests.push({ name, args })
      const override = await db.override?.(name, args)
      if (override !== undefined) return override
      switch (name) {
        case 'notion-get-self':
          return { structuredContent: { user: db.user, workspace: db.workspace } }
        case 'notion-list-pages':
          if (!args.cursor) return { results: [], nextCursor: 'second' }
          return { results: db.rows }
        case 'notion-create-pages': {
          const page = args.pages[0]
          db.rows.push({ type: 'page', title: page.properties.title, url })
          db.text = page.content
          return { pages: [{ id: pageId, url, properties: page.properties }] }
        }
        case 'notion-fetch': {
          const record = {
            metadata: { type: 'page' },
            title: db.rows[0]?.title,
            url,
            text: '<page>\n<content>\n' + db.text + '\n</content>\n</page>',
          }
          return { content: [{ type: 'text', text: JSON.stringify(record) }] }
        }
        case 'notion-update-page': {
          const edit = args.content_updates[0]
          if (edit.old_str !== db.text) return { isError: true, code: 'no_match' }
          db.text = edit.new_str
          return { page_id: pageId }
        }
        default:
          throw new Error('Unexpected tool')
      }
    },
  }
  return db
}

async function create() {
  const db = fixture()
  const store = await openNotionStore(db.call)
  assert.equal(await store.read(), null)
  const saved = await store.write(value, 0)
  return { db, store, saved }
}

test('private draft, paginated lookup, exact replacement and reopen with the same identity', async () => {
  const { db, store, saved } = await create()
  assert.equal(saved.rev, 1)
  assert.match(store.scope, /^[a-f0-9]{24}$/)
  const [draft, update] = db.mutations()
  assert.equal(draft.name, 'notion-create-pages')
  assert.equal(draft.args.creation_mode, 'draft')
  assert.ok(!('parent' in draft.args))
  assert.equal(draft.args.pages[0].content, 'CommerceDeskNewV1' + store.scope)
  assert.deepEqual(update.args, {
    page_id: compact,
    command: 'update_content',
    content_updates: [{ old_str: draft.args.pages[0].content, new_str: db.text }],
  })
  store.close()
  await assert.rejects(store.read(), { code: 'AUTH' })
  const reopened = await openNotionStore(db.call, { scope: store.scope })
  assert.deepEqual(await reopened.read(), { ...saved, value })
  const original = db.text
  assert.equal((await reopened.write({ removed: true }, 1)).rev, 2)
  assert.equal(db.mutations().length, 3)
  assert.equal(db.mutations()[2].args.content_updates[0].old_str, original)
  assert.deepEqual((await reopened.read()).value, { removed: true })
  for (const { name, args } of db.requests) {
    if (name === 'notion-list-pages') {
      assert.equal(args.source, 'private')
      assert.equal(args.limit, 200)
      assert.ok(!args.cursor || args.cursor === 'second')
    }
    if (name === 'notion-fetch') assert.deepEqual(args, { id: compact })
  }
})

test('bot, missing workspace, unverified write, and mismatched retry scope fail closed', async () => {
  const db = fixture()
  db.user.type = 'bot'
  await assert.rejects(openNotionStore(db.call), { code: 'IDENTITY' })
  db.user.type = 'person'
  db.workspace = {}
  await assert.rejects(openNotionStore(db.call), { code: 'IDENTITY' })
  db.workspace.id = workspaceId
  const store = await openNotionStore(db.call)
  await assert.rejects(store.write(value, 0), { code: 'IDENTITY' })
  for (const key of ['workspace', 'user']) {
    const old = db[key].id
    db[key].id = otherId
    await assert.rejects(openNotionStore(db.call, { scope: store.scope }), { code: 'IDENTITY' })
    await assert.rejects(store.read(), { code: 'IDENTITY' })
    db[key].id = old
  }
  assert.equal(db.mutations().length, 0)
})

test('account or workspace switch just before update cannot put content into the draft', async () => {
  for (const key of ['user', 'workspace']) {
    const db = fixture()
    const store = await openNotionStore(db.call)
    await store.read()
    db.override = (name) => {
      if (name === 'notion-fetch') db[key].id = otherId
    }
    await assert.rejects(store.write(value, 0), { code: 'IDENTITY' })
    assert.equal(db.mutations().length, 1)
    assert.equal(db.text, 'CommerceDeskNewV1' + store.scope)
  }
})

test('private sidebar must contain exactly one verified copy of the bound page', async () => {
  for (const edit of [
    (db) => db.rows.pop(),
    (db) => db.rows.push({ ...db.rows[0], url: 'https://www.notion.so/' + otherId }),
    (db) => (db.rows[0].type = 'database'),
    (db) => (db.rows[0].owner = { id: otherId }),
    (db) => (db.rows[0].public_url = 'https://example.com'),
    (db) => (db.rows[0].source = 'shared'),
    (db) => (db.rows[0].url = 'https://invalid.example/' + compact),
    (db) => (db.rows[0].id = otherId),
    (db) => (db.override = (name) => (name === 'notion-fetch' ? { id: otherId, text: db.text } : undefined)),
    (db) =>
      (db.override = (name) => {
        if (name === 'notion-fetch') db.rows[0].shared = true
      }),
  ]) {
    const { store, db } = await create()
    edit(db)
    await assert.rejects(store.write(value, 1), (e) => ['CONFLICT', 'IDENTITY'].includes(e.code))
    assert.equal(db.mutations().length, 2)
  }
})

test('incomplete listings, repeated cursor and authentication challenges are never empty archives', async () => {
  for (const response of [
    { missing: true },
    { results: [], nextCursor: 'loop' },
    { results: [], truncated: true },
    { results: [], source: 'shared' },
    { content: [{ type: 'text', text: 'Login required' }] },
    { isError: true, content: [{ type: 'text', text: 'OAuth expired' }] },
  ]) {
    const db = fixture()
    const store = await openNotionStore(db.call)
    db.override = (name) => (name === 'notion-list-pages' ? response : undefined)
    await assert.rejects(store.read())
    await assert.rejects(store.write(value, 0), { code: 'IDENTITY' })
    assert.equal(db.mutations().length, 0)
  }
})

test('changed data, foreign owner or partial markdown blocks replacement', async () => {
  const { store, db } = await create()
  const original = db.text
  const record = { value: { removed: true }, rev: 1, at: 1 }
  db.text = (await encodeCloud(record, store.scope)).markdown
  await assert.rejects(store.write(value, 1), { code: 'CONFLICT' })
  await assert.rejects(store.read(), { code: 'CONFLICT' })
  db.text = (await encodeCloud(record, 'f'.repeat(24))).markdown
  await assert.rejects(store.read(), { code: 'CORRUPT' })
  db.text = original.slice(0, -1)
  await assert.rejects(store.read(), { code: 'CORRUPT' })
  db.text = original + '\nuser notes'
  await assert.rejects(store.read(), { code: 'CORRUPT' })
  assert.equal(db.mutations().length, 2)
})

test('warnings, a lost response or a mismatched reread never acknowledge or replay a write', async () => {
  for (const mode of ['fuzzy_match', 'timeout', 'unchanged']) {
    const { store, db } = await create()
    db.override = (name, args) => {
      if (name !== 'notion-update-page') return
      if (mode === 'timeout') {
        db.text = args.content_updates[0].new_str
        throw new Error('private text')
      }
      if (mode === 'fuzzy_match') return { page_id: compact, warnings: [{ code: mode }] }
      return { page_id: compact }
    }
    await assert.rejects(
      store.write(value, 1),
      (e) => ['NETWORK', 'CONFLICT'].includes(e.code) && !e.message.includes('private text'),
    )
    await assert.rejects(store.write(value, 1), { code: 'CONFLICT' })
    assert.equal(db.mutations().length, 3)
    assert.equal((await store.read()).rev, mode === 'timeout' ? 2 : 1)
  }
})
