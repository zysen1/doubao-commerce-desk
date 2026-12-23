// Operator-only build step. A resource name or share link is not an ID.
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const eligible = (row) =>
  row &&
  ['official', 'store'].includes(row.source) &&
  ['plugin', 'skill'].includes(row.type) &&
  typeof row.id === 'string' &&
  row.id.trim() === row.id &&
  row.id.length > 0

export function resources(json) {
  const found = new Map()
  function visit(data) {
    if (!data || typeof data !== 'object') return
    if (eligible(data)) {
      const { source, type, id } = data
      const name =
        [data.displayName?.zh, data.displayName, data.title, data.name].find((v) => typeof v === 'string') ||
        ''
      found.set([source, type, id].join(':'), { source, type, id, name })
    } else Object.values(data).forEach(visit)
  }
  visit(json)
  return [...found.values()]
}

export function select(rows, wanted) {
  const matches = rows.filter((x) => [x.source, x.type, x.id].join(':') === wanted)
  if (matches.length !== 1) throw new Error('未在这次官方检索结果中匹配到指定资源，请核对来源、类型和 ID。')
  const { source, type, id } = matches[0]
  return { source, type, id }
}

function main([query, wanted]) {
  if (!query || query.startsWith('-'))
    throw new Error('用法：node scripts/bind-resources.mjs 搜索词 [source:type:id]')
  const path = new URL(
    '../doubao/merchant-workbench/com.doubao/workbench/preinstall-resources.json',
    import.meta.url,
  )
  const result = execFileSync(
    process.env.DBX || 'dbx',
    ['workbench', 'resource', 'search', query, '--source', 'official', 'store', '--json'],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 },
  )
  const rows = resources(JSON.parse(result))
  if (!rows.length) throw new Error('未找到字段完整的官方或商店资源。请核对 dbx 登录、账号权限和输出格式。')
  if (!wanted) {
    for (const x of rows) console.log(x.name, [x.source, x.type, x.id].join(':'))
    return
  }
  const choice = select(rows, wanted)
  const entries = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).preinstallResources : []
  if (!entries.every(eligible)) throw new Error('现有清单含不可公开的资源，请先核对。')
  if (!entries.some((x) => x.type === choice.type && x.id === choice.id)) entries.push(choice)
  writeFileSync(path, JSON.stringify({ preinstallResources: entries }, null, 2) + '\n')
  console.log('已写入本地预装清单，请核对资源后运行 npm run build。没有上传或授权。')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
