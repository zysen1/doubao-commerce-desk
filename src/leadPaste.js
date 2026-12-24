// A pasted reply may include the prose before and after the actual table.
// Leave raw spreadsheets to the quoted CSV/TSV reader, including embedded newlines.
const fence = /^\s*(`{3,}|~{3,})(.*)$/
const ambiguous = '发现多张客户表，请只复制其中一张，连同表头一起粘贴。'

function plain(value) {
  const s = value.trim()
  for (const marker of ['**', '__', '`']) {
    if (s.startsWith(marker) && s.endsWith(marker) && s.length > marker.length * 2) {
      return s.slice(marker.length, -marker.length).trim()
    }
  }
  return s
}

function pipes(line) {
  const cells = line.trim().split(/(?<!\\)\|/)
  if (cells[0] === '') cells.shift()
  if (cells.at(-1) === '') cells.pop()
  return cells.map((v) => plain(v.replaceAll('\\|', '|')))
}

function heading(line, keyOf) {
  const separator = line.includes('\t') ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ','
  const fields = line.split(separator).map((field) => keyOf(plain(field.trim().replace(/^"(.*)"$/, '$1'))))
  return fields.includes('company') && (fields.length === 1 || fields.filter(Boolean).length > 1)
}

export function readLeadPaste(source, keyOf, readDelimited) {
  const lines = source.split('\n')
  const candidates = []
  // Parse the entire spreadsheet before looking for fences or Markdown in any
  // notes column. Quoted buyer messages can contain their own examples.
  if (heading(lines[0], keyOf)) {
    const rows = readDelimited(source)
    if (
      rows.slice(1).some((row) => {
        if (row.length === 1 && row[0].includes('|') && pipes(row[0]).some((v) => keyOf(v) === 'company'))
          return true
        const keys = row.map(keyOf)
        return keys.includes('company') && keys.filter(Boolean).length > 1
      })
    )
      throw Error(ambiguous)
    return rows
  }
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(fence)
    if (open) {
      const start = ++i
      while (i < lines.length && lines[i].trim() !== open[1]) i++
      const block = lines.slice(start, i).join('\n').trim()
      if (!block) continue
      const first = block.split('\n', 1)[0].replace(/^\uFEFF/, '')
      if (
        heading(first, keyOf) ||
        (first.includes('|') && pipes(first).some((v) => keyOf(v) === 'company'))
      ) {
        if (i === lines.length) throw Error('代码块不完整，请重新复制客户表。')
        candidates.push({ block })
      }
      continue
    }
    if (lines[i].includes('|') && lines[i + 1]?.includes('|')) {
      const cols = pipes(lines[i])
      const rule = pipes(lines[i + 1])
      if (
        cols.some((v) => keyOf(v) === 'company') &&
        rule.length === cols.length &&
        rule.every((v) => /^:?-+:?$/.test(v))
      ) {
        const rows = [cols]
        i++
        while (lines[i + 1]?.includes('|')) {
          const row = pipes(lines[i + 1])
          if (row.length !== cols.length || row.every((v) => /^:?-+:?$/.test(v))) {
            throw Error('请检查表格列数，并且只粘贴一张客户表。')
          }
          rows.push(row)
          i++
        }
        candidates.push({ rows })
      }
    } else if (lines[i].includes('\t') && heading(lines[i], keyOf)) {
      const start = i
      while (lines[i + 1]?.includes('\t')) i++
      candidates.push({ block: lines.slice(start, i + 1).join('\n') })
    }
  }
  if (candidates.length > 1) throw Error(ambiguous)
  const candidate = candidates[0]
  if (!candidate) return readDelimited(source)
  if (candidate.rows) return candidate.rows
  // Fenced Markdown is handled as a single standalone table.
  return readLeadPaste(candidate.block.replace(/^\uFEFF/, ''), keyOf, readDelimited)
}

export function leadWebsite(value) {
  const site = plain(value)
  const link = /^\[[^\]]*\]\((https?:\/\/[^\s]+)\)$/i.exec(site)
  const raw = /^<(https?:\/\/[^\s<>]+)>$/i.exec(site)
  return link?.[1] || raw?.[1] || site
}
