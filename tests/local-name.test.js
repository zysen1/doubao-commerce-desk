import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localName } from '../src/local-name.js'
import { assistFor } from '../src/assist.js'
import { focusFor } from '../src/operations.js'
test('specific market labels are suggestions, never extrapolated specifications', () => {
  for (const market of ['US', 'GB', 'DE', 'JP']) assert.ok(localName('定制折叠纸盒', market))
  assert.equal(localName('定制折叠纸盒 5cm', 'US'), '')
  assert.equal(localName('纸盒', 'FR'), '')
  assert.equal(focusFor({ name: '折叠纸盒' }, 'US').keyword, 'folding cartons')
  assert.equal(
    focusFor({ name: '折叠纸盒', enName: 'Folding Carton Sample' }, 'US').keyword,
    'Folding Carton Sample',
  )
})
test('buyer research requests web checks even when opened under the leads tab', () => {
  const route = assistFor('查找美国的代包装商', 'leads')
  assert.equal(route.label, '联网核查')
  assert.match(route.instruction, /商机赢单策略/)
  assert.match(assistFor('查 TikTok 近期热门视频', 'connections').instruction, /营销热点策略师/)
  assert.match(assistFor('核对亚马逊库存', 'connections').instruction, /物流表格分析/)
})
