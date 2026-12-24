import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { initial, demo, validateProject } from '../src/domain.js'
import { fitProject } from '../src/archive.js'

const server = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
})
const { DeviceRow, leadFolders, useDevice } = await server.ssrLoadModule('/src/Device.jsx')
await server.close()

test('Embedded workbench explains file recovery and offers no device autosave', () => {
  function Embedded() {
    const device = useDevice(initial, () => {}, true)
    return React.createElement(DeviceRow, { device })
  }
  const page = renderToStaticMarkup(React.createElement(Embedded))
  assert.match(page, /这里不会自动保存/)
  assert.match(page, /「我的项目」→「导入项目」/)
  assert.doesNotMatch(page, /开启自动保存|已自动保存|<button/)
  const device = { info: { status: 'idle' } }
  const standalone = renderToStaticMarkup(React.createElement(DeviceRow, { device }))
  assert.match(standalone, /开启自动保存/)
})

test('Restored customer lists prioritize the active product and market, excluding unsaved drafts', async () => {
  const project = {
    ...initial,
    products: [{ ...demo, id: 'second' }, demo],
    data: {
      ['leads-' + demo.id + '-US']: { items: [{ company: 'A' }, { company: 'B' }] },
      'leads-second-DE': { items: [{ company: 'C' }] },
      'leads-second-JP': { buffers: { inquiry: { company: 'Draft' } } },
      'leads-removed-GB': { items: [{ company: 'Other' }] },
    },
  }
  const restored = validateProject(JSON.parse((await fitProject(project)).json))
  const groups = (s) => leadFolders(s).map(({ product, market, count }) => [product.id, market, count])
  const us = [demo.id, 'US', 2]
  const de = ['second', 'DE', 1]
  assert.deepEqual(groups(restored), [us, de])
  assert.deepEqual(groups({ ...restored, active: 'second', market: 'DE' }), [de, us])
  assert.deepEqual(groups(initial), [])
})
