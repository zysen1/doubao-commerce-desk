import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, beforeEach, describe, test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { transformWithEsbuild } from 'vite'

const merchant = new URL('../examples/merchant/', import.meta.url)
// Node 22.12 still requires a flag for direct TypeScript imports.
const identity = new URL('server/mcp/tools/identity.ts', merchant)
const { code } = await transformWithEsbuild(await readFile(identity, 'utf8'), identity.pathname, {
  format: 'esm',
})
const { principal } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
const alice = principal({ userId: '9007199254740992', tenantId: 7 })
const bob = principal({ userId: '9007199254740993', tenantId: 7 })

test('merchant identity keeps large IDs distinct and binds the stable scope to both tenant and user', () => {
  assert.deepEqual(bob, {
    id: '9007199254740993',
    scope: 'kbjoNT5dKh3EtTKmV7DWgpcfd8iyG4piDXGxryabo1g',
  })
  assert.notEqual(alice.scope, bob.scope)
  assert.notEqual(principal({ userId: bob.id, tenantId: 8 }).scope, bob.scope)
  assert.notEqual(principal({ userId: bob.id }).scope, bob.scope)
  assert.deepEqual(principal({ userId: bob.id, tenantId: 7, scope: alice.scope }), bob)
})

test('merchant identity rejects absent, anonymous, system and malformed principals', () => {
  for (const user of [
    undefined,
    null,
    {},
    ...['', '0', '01', '-1', ' 7', '7.5', '2'.repeat(41), 42].map((userId) => ({ userId })),
    ...['anonymous', 'ANON', 'Guest', 'SYSTEM'].map((userType) => ({ userId: bob.id, userType })),
    { userId: bob.id, tenantId: -1 },
    { userId: bob.id, isSystemAccount: true },
  ])
    assert.equal(principal(user), null)
})

describe('merchant_snapshots PostgreSQL row-level security', () => {
  let db
  before(async () => {
    db = await PGlite.create()
    // Supply only the roles and composite type normally provided by Miaoda.
    await db.exec(`
      CREATE TYPE user_profile AS (id text);
      CREATE ROLE authenticated;
      CREATE ROLE anon;
      CREATE ROLE service_role;
    `)
    await db.exec(await readFile(new URL('schema.sql', merchant), 'utf8'))
    // All roles can issue DML here, so denied reads/writes must come from RLS.
    await db.exec(`
      GRANT SELECT, INSERT, UPDATE, DELETE ON merchant_snapshots TO authenticated, anon, service_role;
    `)
  })
  after(async () => db?.close())

  async function as(role, id = '') {
    await db.exec(`RESET ROLE; SET ROLE ${role};`)
    await db.query("SELECT set_config('app.user_id', $1, false)", [id])
    const { rows } = await db.query(`
      SELECT current_user AS role, row_security_active('merchant_snapshots') AS active
    `)
    assert.deepEqual(rows, [{ role, active: true }])
  }

  // SQL equivalents of ArchiveService's create-if-absent and conditional update.
  async function create(owner, payload) {
    const { rows } = await db.query(
      `
      INSERT INTO merchant_snapshots (owner_id, account_scope, revision, saved_ms, payload)
      VALUES ($1, $2, 1, 1000, $3)
      ON CONFLICT (account_scope) DO NOTHING RETURNING revision
    `,
      [owner.id, owner.scope, payload],
    )
    return rows
  }
  async function save(owner, expected, payload) {
    const { rows } = await db.query(
      `
      UPDATE merchant_snapshots SET payload = $4, revision = revision + 1, saved_ms = 2000
      WHERE owner_id = $1 AND account_scope = $2 AND revision = $3 RETURNING revision
    `,
      [owner.id, owner.scope, expected, payload],
    )
    return rows
  }
  async function visible() {
    return (await db.query('SELECT payload FROM merchant_snapshots ORDER BY owner_id')).rows.map(
      (r) => r.payload,
    )
  }

  beforeEach(async () => {
    await as('service_role')
    await db.exec('DELETE FROM merchant_snapshots')
    await as('authenticated', alice.id)
    assert.deepEqual(await create(alice, 'A1'), [{ revision: 1 }])
    await as('authenticated', bob.id)
    assert.deepEqual(await create(bob, 'B1'), [{ revision: 1 }])
  })

  test('unfiltered reads isolate users while the service role can inspect both rows', async () => {
    await as('authenticated', bob.id)
    assert.deepEqual(await visible(), ['B1'])
    await as('authenticated', alice.id)
    assert.deepEqual(await visible(), ['A1'])
    await as('service_role')
    assert.deepEqual(await visible(), ['A1', 'B1'])
  })

  test('knowing another account, scope and revision cannot update, delete or impersonate its owner', async () => {
    await as('authenticated', alice.id)
    assert.deepEqual(await save(bob, 1, 'unauthorized'), [])
    const deleted = await db.query('DELETE FROM merchant_snapshots WHERE owner_id = $1 RETURNING id', [
      bob.id,
    ])
    assert.deepEqual(deleted.rows, [])
    // Use a fresh scope so the unique constraint cannot mask a missing WITH CHECK.
    const forged = principal({ userId: bob.id, tenantId: 8 })
    await assert.rejects(create(forged, 'forged'), { code: '42501' })
    await assert.rejects(db.query('UPDATE merchant_snapshots SET owner_id = $1', [bob.id]), { code: '42501' })
    await as('service_role')
    assert.deepEqual(await visible(), ['A1', 'B1'])
  })

  test('a duplicate first save and a stale editor both lose the revision race', async () => {
    await as('authenticated', alice.id)
    assert.deepEqual(await create(alice, 'duplicate'), [])
    assert.deepEqual(await save(alice, 1, 'A2'), [{ revision: 2 }])
    assert.deepEqual(await save(alice, 1, 'stale'), [])
    assert.deepEqual(await visible(), ['A2'])
    await as('authenticated', bob.id)
    assert.deepEqual(await save(bob, 1, 'B2'), [{ revision: 2 }])
    await as('service_role')
    assert.deepEqual(await visible(), ['A2', 'B2'])
  })

  test('anonymous roles and empty authenticated sessions cannot read, insert or change records', async () => {
    for (const [role, id] of [
      ['anon', ''],
      ['anon', alice.id],
      ['authenticated', ''],
    ]) {
      await as(role, id)
      assert.deepEqual(await visible(), [])
      await assert.rejects(create(principal({ userId: alice.id, tenantId: 8 }), 'forged'), { code: '42501' })
      assert.deepEqual(await save(alice, 1, 'unauthorized'), [])
      assert.deepEqual((await db.query('DELETE FROM merchant_snapshots RETURNING id')).rows, [])
    }
    await as('service_role')
    assert.deepEqual(await visible(), ['A1', 'B1'])
  })
})
