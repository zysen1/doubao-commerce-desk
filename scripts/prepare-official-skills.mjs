// Optional maintainer command. Never run on installation or as part of a build.
import { createHash } from 'node:crypto'
import { mergeEntries, readEntries, requireLogin, saveEntries, search } from './bind-resources.mjs'

const names = [
  '电商选品',
  '跨境商品信息优化',
  '跨境广告&内容运营增长',
  '跨境合规税务与履约',
  '电商视觉文案策划',
  '营销热点策略师',
  '物流表格分析',
  '电商商品素材',
  '短视频脚本与分镜',
  '电商客服方案',
  '产品海报设计师',
  '营销素材审核',
  '商机赢单策略',
]

function prepare(args) {
  if (args.length && (args.length !== 2 || args[0] !== '--apply' || !/^[a-f0-9]{12}$/.test(args[1])))
    throw new Error('先运行 node scripts/prepare-official-skills.mjs 预览，再使用输出中的确认命令。')

  requireLogin()
  const entries = readEntries()
  const choices = []
  for (const name of names) {
    const matches = search(name, ['official']).filter((x) => x.type === 'skill' && x.name === name)
    if (matches.length !== 1) {
      console.log('跳过', name, matches.length ? '存在同名技能' : '未找到精确匹配')
      continue
    }
    const row = matches[0]
    if (choices.some((x) => x.id === row.id))
      throw new Error('不同技能名称对应同一 ID，请人工核对。未写入清单。')
    choices.push(row)
    const exists = entries.some((x) => x.type === 'skill' && x.id === row.id && x.source === 'official')
    console.log(exists ? '已声明' : '待追加', name, 'official:skill:' + row.id)
  }

  const additions = mergeEntries(entries, choices).length - entries.length
  const code = createHash('sha256').update(JSON.stringify({ entries, choices })).digest('hex').slice(0, 12)
  if (args.length) {
    if (args[1] !== code) throw new Error('匹配结果或本地清单与预览不一致。未写入清单，请重新预览。')
    saveEntries(entries, choices)
  } else {
    console.log('预览完成，%d 项匹配，%d 项待追加。未写入清单。', choices.length, additions)
    if (additions) console.log('确认后手动运行 node scripts/prepare-official-skills.mjs --apply ' + code)
  }
}

try {
  prepare(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
