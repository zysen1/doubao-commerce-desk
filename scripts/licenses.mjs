// Run from a clean install with "node scripts/licenses.mjs" or append --check.
// Match the frontend entry and production settings in build.mjs without
// rewriting the installable workbench, mock data, or any working directory.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const target = join(root, 'THIRD_PARTY_NOTICES.txt')
const outputs = await build({
  root,
  publicDir: false,
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    minify: 'esbuild',
    lib: { entry: 'src/main.jsx', name: 'MerchantApp', formats: ['iife'] },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})

// Rollup's output graph excludes build tools and modules removed by tree
// shaking. Discover the actual installed copy, including nested dependencies.
const directories = new Set()
for (const result of [outputs].flat()) {
  for (const chunk of result.output) {
    if (chunk.type !== 'chunk') continue
    for (const id of Object.keys(chunk.modules)) {
      const path = id.replaceAll('\\', '/').replace(/^\0/, '')
      const match = path.match(/^(.+\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
      if (match) directories.add(match[1])
    }
  }
}
if (!directories.size) throw new Error('No third-party modules found in the production bundle')

const notices = new Map()
for (const directory of directories) {
  const { name, version } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
  const component = name + '@' + version
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter((file) => file.isFile() && /^(licen[cs]e|notice|copying)([.-].*)?$/i.test(file.name))
    .map((file) => file.name)
    .sort()
  if (!files.some((file) => /^(licen[cs]e|copying)/i.test(file)))
    throw new Error('Missing license for ' + component)
  const lines = ['='.repeat(72), component, 'https://www.npmjs.com/package/' + name + '/v/' + version]
  for (const file of files) {
    const body = (await readFile(join(directory, file), 'utf8')).replaceAll('\r\n', '\n').trimEnd()
    if (!body) throw new Error('Empty notice for ' + component)
    lines.push('', file, '', body)
  }
  const section = lines.join('\n')
  if (notices.has(component) && notices.get(component) !== section)
    throw new Error('Conflicting licenses for ' + component)
  notices.set(component, section)
}

const components = [...notices.keys()].sort()
const text = [
  'THIRD-PARTY SOFTWARE NOTICES',
  '',
  'The workbench frontend bundles code from the following packages.',
  'These components retain their respective licenses and notices.',
  'The build process selects modules, bundles and minifies the code.',
  '',
  ...components,
  '',
  ...components.map((component) => notices.get(component) + '\n'),
].join('\n')
if (process.argv.includes('--check')) {
  const previous = (await readFile(target, 'utf8')).replaceAll('\r\n', '\n')
  if (previous !== text) throw new Error('Outdated notices. Run node scripts/licenses.mjs')
} else {
  await writeFile(target, text)
}
console.log('THIRD_PARTY_NOTICES.txt — ' + components.length + ' bundled packages')
