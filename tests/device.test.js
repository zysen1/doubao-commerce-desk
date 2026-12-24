import test from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { initial, demo, validateProject } from '../src/domain.js'
import { fitProject } from '../src/archive.js'
import { resumeView } from '../src/resume-view.js'

const server = await createServer({
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
})
const { DeviceRow, SaveState, leadFolders, useDevice } = await server.ssrLoadModule('/src/Device.jsx')
await server.close()

const row = (status, embedded = false, more = {}) =>
  renderToStaticMarkup(React.createElement(DeviceRow, { device: { embedded, info: { status, ...more } } }))

test('a pending account check makes no save claim and offers no destructive action', () => {
  function Embedded() {
    const device = useDevice({ project: initial, view: resumeView(initial) }, () => {}, true)
    return React.createElement(DeviceRow, { device })
  }
  const page = renderToStaticMarkup(React.createElement(Embedded))
  assert.match(page, /正在检查/)
  assert.doesNotMatch(page, /已自动保存|<button/)
})

test('browser storage starts automatically and stays off after explicit removal', () => {
  assert.match(row('ready'), /第一次编辑/)
  assert.doesNotMatch(row('ready'), /开启自动保存|已自动保存/)
  assert.match(row('saved'), /已自动保存到这台设备/)
  assert.match(row('saved'), /清除副本/)
  assert.match(row('idle'), /开启自动保存/)
  assert.doesNotMatch(row('idle'), /已自动保存|清除副本/)
})

test('cloud authorization, confirmed saves, failed writes and conflicting edits have distinct controls', () => {
  const idle = row('idle', true)
  assert.match(idle, /飞书/)
  assert.match(idle, /开启自动保存/)
  assert.doesNotMatch(idle, /清除副本|已自动保存/)
  const saved = row('saved', true)
  assert.match(saved, /已自动保存到飞书/)
  assert.doesNotMatch(saved, /清除副本|开启自动保存/)
  const error = row('error', true, { text: '连接中断' })
  assert.match(error, /连接中断/)
  assert.match(error, /重新连接/)
  assert.doesNotMatch(error, /清除副本|已自动保存/)
  const pending = row('resume', true, { value: initial })
  assert.match(pending, /恢复上次项目/)
  assert.match(pending, /改存当前项目/)
  assert.doesNotMatch(pending, /已自动保存/)
})

test('the header only confirms a completed write and shows its revision', () => {
  const state = (status) =>
    renderToStaticMarkup(React.createElement(SaveState, { device: { info: { status, rev: 9, at: 1234 } } }))
  for (const status of ['reading', 'ready', 'saving', 'idle', 'resume', 'error'])
    assert.doesNotMatch(state(status), /已自动保存/)
  assert.match(state('saved'), /aria-label="[^"]*已自动保存[^"]*第 9 版/)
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
