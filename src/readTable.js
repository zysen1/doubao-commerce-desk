export function readTable(raw) {
  const source = String(raw)
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/\r\n?/g, '\n')
  if (!source) throw Error('请先粘贴表格内容')
  if (source.length > 1000000) throw Error('表格过大，请分批粘贴')
  const first = source.split('\n', 1)[0]
  const sep = first.includes('\t') ? '\t' : first.includes(';') && !first.includes(',') ? ';' : ','
  const rows = []
  let value = '',
    line = [],
    quoted = false,
    closed = false
  for (let i = 0; i <= source.length; i++) {
    const c = source[i] ?? '\n'
    if (quoted) {
      if (c !== '"') value += c
      else if (source[i + 1] === '"') {
        value += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === sep || c === '\n') {
      line.push(value.trim())
      value = ''
      closed = false
      if (c === '\n') {
        if (line.some(Boolean)) rows.push(line)
        line = []
      }
    } else if (c === '"' && !value && !closed) quoted = true
    else if (closed && c.trim()) throw Error('引号或分隔符有误，请从表格重新复制')
    else value += c
  }
  if (quoted) throw Error('表格引号未闭合')
  return rows
}
