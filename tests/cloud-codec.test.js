import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { encodeCloud, decodeCloud } from '../src/cloud-codec.js'

const owner = '0123456789abcdef01234567'
const other = 'f'.repeat(24)
const project = { name: '工厂内部档案', note: 'A private customer 👩‍💻\n第二行' }
const record = { rev: 17, at: 1735852800000, value: { project, view: { page: 'leads', entry: 'list' } } }
const withNote = (note) => ({ ...record, value: { ...record.value, project: { note } } })
const corrupt = { code: 'CORRUPT' }
const quota = { code: 'QUOTA' }

test('stable range anchors distinguish same-revision edits and keep project details out of the notice', async () => {
  const { markdown, start, end, stamp } = await encodeCloud(record, owner)
  assert.ok(markdown.startsWith(start) && markdown.endsWith(end))
  for (const anchor of [start, end]) {
    assert.match(anchor, /^[A-Za-z0-9]+$/)
    assert.ok(anchor.includes(owner) && anchor.includes(String(record.rev)))
    assert.equal(markdown.split(anchor).length, 2)
  }
  assert.match(stamp, /^[a-f0-9]{64}$/)
  assert.doesNotMatch(markdown, /工厂内部档案|private customer|第二行/)
  assert.deepEqual(await decodeCloud(markdown, owner), { start, end, stamp, record })
  for (const another of [
    await encodeCloud(withNote('changed'), owner),
    await encodeCloud({ ...record, rev: record.rev + 1 }, owner),
    await encodeCloud(record, other),
  ]) {
    assert.notEqual(another.start, start)
    assert.notEqual(another.end, end)
    assert.notEqual(another.stamp, stamp)
  }
})

test('line breaks, code fence variants and a document title survive round trips', async () => {
  const { markdown, start, end, stamp } = await encodeCloud(record, owner)
  const lines = markdown.split('```text\n')[1].split('\n```')[0].split('\n')
  assert.ok(lines.length > 1)
  for (const line of lines) assert.match(line, /^[A-Za-z0-9_-]{1,96}$/)
  assert.ok(lines.slice(0, -1).every((line) => line.length === 96))
  for (const fence of ['```plain_text', '~~~', '']) {
    const formatted =
      '# 个人工作台\n\n' +
      markdown
        .replace('```text', fence)
        .replace('\n```\n', '\n' + fence.slice(0, 3) + '\n')
        .replaceAll('\n', '  \r\n')
    assert.deepEqual(await decodeCloud(formatted, owner), { start, end, stamp, record })
  }
})

test('rejects duplicates, incomplete ranges, mixed owners, corruption and invalid records', async () => {
  const { markdown, start, end } = await encodeCloud(record, owner)
  const second = await encodeCloud(record, other)
  await assert.rejects(decodeCloud(markdown, other), corrupt)
  for (const text of [
    '',
    null,
    markdown + '\n' + second.markdown,
    start + '\n' + markdown,
    markdown + '\n' + end,
    markdown.slice(1),
    markdown.slice(0, -1),
    markdown.replace(end, second.end),
    markdown.replaceAll('R17H', 'R18H'),
    markdown.replaceAll(owner, other),
    markdown.replace('H4sI', 'H4sX'),
    markdown.replace('H4sI', 'X='),
  ])
    await assert.rejects(decodeCloud(text, owner), corrupt)
  for (const hash of [null, '', owner.toUpperCase(), owner + 'a', 'q'.repeat(24)]) {
    await assert.rejects(encodeCloud(record, hash), corrupt)
    await assert.rejects(decodeCloud(markdown, hash), corrupt)
  }
  for (const patch of [
    { rev: -1 },
    { rev: 1.1 },
    { at: 0 },
    { value: {} },
    { value: { removed: true, project } },
  ])
    await assert.rejects(encodeCloud({ ...record, ...patch }, owner), corrupt)
  const removed = { ...record, value: { removed: true } }
  const saved = await encodeCloud(removed, owner)
  assert.deepEqual((await decodeCloud(saved.markdown, owner)).record, removed)
})

// Construct independent gzip fixtures for failure cases the writer must refuse to produce.
async function packedFixture(bytes) {
  const payload = gzipSync(bytes).toString('base64url')
  const id = owner + 'R17H'
  const hash = createHash('sha256')
    .update(id + payload)
    .digest('hex')
  const notice = (await encodeCloud(record, owner)).markdown.split('\n')[2]
  return [
    'CommerceDeskBeginV1' + id + hash.slice(0, 32),
    notice,
    payload,
    'CommerceDeskEndV1' + id + hash.slice(32),
  ].join('\n')
}

test('limits compressed markdown, UTF-8 input bytes and streamed decompression separately', async () => {
  const nearLimit = withNote(randomBytes(27000).toString('base64'))
  const saved = await encodeCloud(nearLimit, owner)
  assert.ok(saved.markdown.length > 35000 && saved.markdown.length <= 38000)
  assert.deepEqual((await decodeCloud(saved.markdown, owner)).record, nearLimit)
  await assert.rejects(encodeCloud(withNote(randomBytes(30000).toString('base64')), owner), quota)
  await assert.rejects(encodeCloud(withNote('字'.repeat(8 * 1024 * 1024)), owner), quota)
  const huge = await packedFixture(Buffer.alloc(22 * 1024 * 1024 + 1))
  assert.ok(huge.length < 38000)
  await assert.rejects(decodeCloud(huge, owner), quota)
})

test('malformed JSON cannot expose customer text through parse errors', async () => {
  const broken = await packedFixture('private customer data')
  await assert.rejects(
    decodeCloud(broken, owner),
    (e) => e.code === 'CORRUPT' && !/private|customer/.test(e.message),
  )
  const mismatched = await packedFixture(JSON.stringify({ ...record, rev: 18 }))
  await assert.rejects(decodeCloud(mismatched, owner), corrupt)
})
