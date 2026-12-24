// Operator-only build step. A resource name or share link is not an ID.
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const path = fileURLToPath(
  new URL('../doubao/merchant-workbench/com.doubao/workbench/preinstall-resources.json', import.meta.url),
)

const eligible = (row) =>
  row &&
  ((row.source === 'official' && row.type === 'skill') ||
    (row.source === 'store' && ['plugin', 'skill'].includes(row.type))) &&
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
      const key = [source, type, id].join(':')
      if (found.has(key) && found.get(key).name !== name)
        throw new Error('检索结果中同一资源有多个名称，请人工核对。')
      found.set(key, { source, type, id, name })
    } else if (Array.isArray(data)) data.forEach(visit)
    else if (!('source' in data)) visit(data.items ?? data.data)
  }
  visit(json)
  return [...found.values()]
}

export function select(rows, wanted) {
  const matches = rows.filter((x) => eligible(x) && [x.source, x.type, x.id].join(':') === wanted)
  if (matches.length !== 1) throw new Error('未在这次官方检索结果中匹配到指定资源，请核对来源、类型和 ID。')
  const { source, type, id } = matches[0]
  return { source, type, id }
}

function dbx(args) {
  try {
    return execFileSync(process.env.DBX || 'dbx', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 4 * 1024 * 1024,
      timeout: 30000,
    })
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('找不到 dbx，请安装豆包开发 CLI 或设置 DBX 路径。')
    throw new Error('dbx 执行失败，请检查登录状态、网络和资源权限。未写入清单。')
  }
}

export function requireLogin() {
  // dbx 1.0.10 can exit successfully even when signed out. Never print the account ID.
  if (
    !dbx(['auth', 'status'])
      .split(/\r?\n/)
      .some((line) => line.trim() === '已登录')
  )
    throw new Error('未确认 dbx 已登录，请手动运行 dbx auth login 后重试。未写入清单。')
}

export function search(query, sources) {
  const result = dbx(['workbench', 'resource', 'search', query, '--source', ...sources, '--json'])
  let data
  try {
    data = JSON.parse(result)
  } catch {
    throw new Error('无法解析 dbx 检索结果。未写入清单。')
  }
  return resources(data).filter((row) => sources.includes(row.source))
}

export function readEntries() {
  if (!existsSync(path)) return []
  const data = JSON.parse(readFileSync(path, 'utf8'))
  const rows = data?.preinstallResources
  if (
    !Array.isArray(rows) ||
    Object.keys(data).length !== 1 ||
    !rows.every((x) => eligible(x) && Object.keys(x).length === 3)
  )
    throw new Error('现有清单只能包含官方技能、商店技能或商店插件的 type、id、source。')
  if (new Set(rows.map((x) => x.type + ':' + x.id)).size !== rows.length)
    throw new Error('现有清单中存在重复的类型与 ID，请先核对。')
  return rows
}

export function mergeEntries(entries, choices) {
  const merged = [...entries]
  for (const choice of choices) {
    if (!eligible(choice)) throw new Error('资源类型或来源不符合预装要求。')
    const { type, id, source } = choice
    const existing = merged.find((x) => x.type === type && x.id === id)
    if (!existing) merged.push({ type, id, source })
    else if (existing.source !== source) throw new Error('同一资源的来源与现有清单冲突，请人工核对。')
  }
  return merged
}

export function saveEntries(entries, choices) {
  const merged = mergeEntries(entries, choices)
  if (merged.length === entries.length) return console.log('没有新增资源。未写入清单。')
  if (JSON.stringify(readEntries()) !== JSON.stringify(entries)) throw new Error('清单已被修改，请重新预览。')
  const temp = path + '.' + process.pid + '.tmp'
  try {
    writeFileSync(temp, JSON.stringify({ preinstallResources: merged }, null, 2) + '\n', { flag: 'wx' })
    renameSync(temp, path)
  } finally {
    rmSync(temp, { force: true })
  }
  console.log(
    '已追加 %d 项本地预装声明。请核对后运行 npm run build。没有上传或授权。',
    merged.length - entries.length,
  )
}

function main([query, wanted, ...rest]) {
  if (!query?.trim() || query.startsWith('-') || rest.length)
    throw new Error('用法：node scripts/bind-resources.mjs 搜索词 [source:type:id]')
  requireLogin()
  const rows = search(query, ['official', 'store'])
  if (!rows.length) throw new Error('未找到字段完整的官方或商店资源。请核对 dbx 登录、账号权限和输出格式。')
  if (!wanted) {
    for (const x of rows) console.log(x.name, [x.source, x.type, x.id].join(':'))
    return
  }
  saveEntries(readEntries(), [select(rows, wanted)])
}
if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
