import { build } from 'vite'
import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { gzipSync } from 'node:zlib'
import sharp from 'sharp'
const dest = 'native-build/'
await build({
  publicDir: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    outDir: dest,
    emptyOutDir: true,
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    minify: 'esbuild',
    lib: {
      entry: 'src/main.jsx',
      name: 'MerchantApp',
      formats: ['iife'],
      fileName: () => 'app.js',
      cssFileName: 'style',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
const art = 'public/art/',
  ren = 'public/renders/'
const scripts = [],
  inline = []
let images = '',
  inlineImages = ''
await mkdir(dest + 'art', { recursive: true })
for (const name of (await readdir(art)).filter((x) => x.endsWith('.jpg'))) {
  if (name === 'cover.jpg') continue
  const src = art + name
  const compressed = await sharp(src)
    .resize({ width: name === 'cover.jpg' ? 1480 : 640, withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer()
  const output = name.replace('.jpg', '.webp')
  await writeFile(dest + 'art/' + output, compressed)
  const tag = `<img hidden alt="" id="art-${name.split('.')[0]}" src="./art/${output}">`
  images += tag
  inlineImages += tag.replace('./art/' + output, 'data:image/webp;base64,' + compressed.toString('base64'))
}
const hero = await sharp('public/harbor.png').resize(1632).webp({quality:84}).toBuffer()
await writeFile(dest + 'art/harbor.webp',hero)
images += '<img hidden alt="" id="art-harbor" src="./art/harbor.webp">'
inlineImages += '<img hidden alt="" id="art-harbor" src="data:image/webp;base64,'+hero.toString('base64')+'">'
const media = [
  'vela.glb',
  'can.glb',
  'box.glb',
  'vela.blend',
  'can.blend',
  'box.blend',
  'mini.mp4',
  'front.png',
  'angle.png',
  'detail.png',
  'coral.png',
  'sage.png',
  'hero.png',
]
for (const name of media) {
  const src = name.endsWith('.png') ? 'data/thumbnails/' + name : ren + (name === 'mini.mp4' ? 'compact.mp4' : name)
  if (!existsSync(src)) throw Error('缺少素材 ' + src)
  let body = await readFile(src)
  if (name.endsWith('.png')) body = await sharp(body).webp({ quality: 90, alphaQuality: 100 }).toBuffer()
  if (name.endsWith('.glb')) {
    // Byte-plane shuffling makes neighboring float components compressible.
    // Prefix the stride so decoding can restore the original GLB exactly.
    const stride = name === 'can.glb' ? 4 : 12
    const shuffled = Buffer.allocUnsafe(body.length)
    let pos = 0
    for (let offset = 0; offset < stride; offset++)
      for (let i = offset; i < body.length; i += stride) shuffled[pos++] = body[i]
    body = Buffer.concat([Buffer.from([stride]), gzipSync(shuffled, { level: 9 })])
  }
  const code =
    'window.MERCHANT=window.MERCHANT||{};window.MERCHANT[' + JSON.stringify(name) + ']="' + body.toString('base64') + '";'
  const filename = 'media-' + name.replace('.', '-') + '.js'
  if (code.length > 2000000) throw Error('Asset too large: ' + name)
  await writeFile(dest + filename, code)
  scripts.push(filename)
  inline.push(code)
}
const header =
  '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>跨境电商运营工作台</title>'
const body = '</head><body><div id="root"></div>'
const end = '</body></html>'
await writeFile(
  dest + 'index.html',
  header +
    '<meta name="project-service" content="cloud"><link rel="stylesheet" href="./style.css">' +
    body +
    images +
    [...scripts, 'app.js'].map((n) => '<script defer src="./' + n + '"></script>').join('') +
    end,
)
await mkdir('交付', { recursive: true })
await writeFile(
  '交付/跨境电商运营工作台预览.html',
  header +
    '<style>' +
    (await readFile(dest + 'style.css', 'utf8')) +
    '</style>' +
    body +
    inlineImages +
    '<script>' +
    inline.join('\n') +
    (await readFile(dest + 'app.js', 'utf8')).replace(/<\/script>/gi, '<\\/script>') +
    '</script>' +
    end,
)
execFileSync('python3', ['doubao/package.py'], { stdio: 'inherit' })
await copyFile('doubao/merchant-workbench.zip', '交付/跨境电商运营工作台.zip')
