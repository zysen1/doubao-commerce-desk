import test from 'node:test'
import assert from 'node:assert/strict'
import { resources, select } from '../scripts/bind-resources.mjs'

test('Preinstall only an explicitly selected, visible and redistributable resource', () => {
  const result = resources({
    items: [
      { name: 'Shop', id: 'sample', source: 'personal', type: 'plugin' },
      { name: 'Shop', id: 'store-example', source: 'store', type: 'plugin', extra: 'discard' },
      { name: 'Shop', id: 'other', source: 'enterprise', type: 'skill' },
      { name: 'Shop', id: 'skill-example', source: 'official', type: 'skill' },
    ],
  })
  assert.equal(result.length, 2)
  assert.throws(() => select(result, 'store:plugin:sample'))
  assert.throws(() => select(result, 'Shop'))
  assert.deepEqual(select(result, 'store:plugin:store-example'), {
    source: 'store',
    type: 'plugin',
    id: 'store-example',
  })
})
