import { columnOf, createTable, IDENTIFIER, insertRows } from '../actions/database.js'
import { fail } from '../tooljet.js'
import { parseCsv } from './csv.js'

const BATCH = 200
const MAX_ROWS = 5000
const TRUE = ['true', 'yes', '是', '1']
const FALSE = ['false', 'no', '否', '0']

const TESTS = [
  ['integer', (v) => /^-?\d{1,15}$/.test(v)],
  ['number', (v) => v !== '' && Number.isFinite(Number(v))],
  ['boolean', (v) => TRUE.includes(v.toLowerCase()) || FALSE.includes(v.toLowerCase())],
  ['datetime', (v) => /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?/.test(v) && !Number.isNaN(Date.parse(v))],
]

const typeOf = (values) => {
  const filled = values.filter((v) => v !== '')
  if (!filled.length) return 'text'
  return TESTS.find(([, test]) => filled.every(test))?.[0] ?? 'text'
}

const valueOf = (raw, type) => {
  if (raw === '') return null
  if (type === 'integer' || type === 'number') return Number(raw)
  if (type === 'boolean') return TRUE.includes(raw.toLowerCase())
  if (type === 'datetime') return new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00` : raw).toISOString()
  return raw
}

const columnName = (header, index, taken) => {
  let name = header
    .trim()
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
  if (!name || !IDENTIFIER.test(name) || name === 'id') name = `column_${index + 1}`
  let unique = name.slice(0, 28)
  for (let n = 2; taken.has(unique); n++) unique = `${name.slice(0, 26)}_${n}`
  taken.add(unique)
  return unique
}

export function tableFromCsv(text) {
  const [header, ...rows] = parseCsv(text)
  if (!header || !rows.length) fail('bad_csv', 'CSV 至少要有表头和一行数据')
  if (rows.length > MAX_ROWS) fail('bad_csv', `一次最多导入 ${MAX_ROWS} 行，这个文件有 ${rows.length} 行`)
  const taken = new Set()
  const columns = header.map((title, index) => {
    const type = typeOf(rows.map((row) => (row[index] ?? '').trim()))
    return { title: title.trim(), name: columnName(title, index, taken), type }
  })
  const records = rows.map((row) =>
    Object.fromEntries(columns.map((c, index) => [c.name, valueOf((row[index] ?? '').trim(), c.type)])),
  )
  return { columns, rows: records }
}

export async function createTableFromCsv(workspace, name, table, onProgress = () => {}) {
  onProgress(0, '建表')
  const made = await createTable(
    workspace,
    name,
    table.columns.map((c) => columnOf(c.name, c.type)),
  )
  for (let start = 0; start < table.rows.length; start += BATCH) {
    onProgress(start / table.rows.length, `写入第 ${start + 1} 行起`)
    await insertRows(workspace, made.id, table.rows.slice(start, start + BATCH))
  }
  onProgress(1)
  return made
}
