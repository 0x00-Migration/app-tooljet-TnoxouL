import { api, currentWorkspace, fail, navigate, pick, text } from '../tooljet.js'

export const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/
export const IDENTIFIER_HINT = '只能用字母、数字和下划线，以字母或下划线开头，最长 32 个字符'
const MAX_ROWS = 500
const SCHEMA_RETRIES = 5

export const COLUMN_TYPES = {
  text: 'character varying',
  integer: 'integer',
  number: 'double precision',
  boolean: 'boolean',
  datetime: 'timestamp with time zone',
  json: 'jsonb',
}
const TYPE_NAMES = {
  ...Object.fromEntries(Object.entries(COLUMN_TYPES).map(([name, type]) => [type, name])),
  serial: 'integer',
  bigint: 'integer',
}

const constraints = (primary) => ({ is_not_null: primary, is_primary_key: primary, is_unique: false })
const ID_COLUMN = { column_name: 'id', data_type: 'serial', constraints_type: constraints(true) }

export const tablesOf = async (workspace) => {
  const { result } = await api(workspace, `/tooljet-db/organizations/${workspace.id}/tables`)
  return result.map((table) => ({ id: table.id, name: table.table_name }))
}

export const schemaOf = async (workspace, name) => {
  const { result } = await api(workspace, `/tooljet-db/organizations/${workspace.id}/table/${encodeURIComponent(name)}`)
  return result.columns
}

export const pickTable = async (workspace, wanted) => pick(await tablesOf(workspace), wanted, '数据表')

export const describeColumn = (column) => ({
  name: column.column_name,
  type: TYPE_NAMES[column.data_type] ?? column.data_type,
  primary_key: Boolean(column.constraints_type?.is_primary_key),
})

const newColumn = (column, index) => {
  if (!column || typeof column !== 'object') fail('bad_args', `columns[${index}] 应为 {name, type}`)
  const name = text(column, 'name', { max: 32, pattern: IDENTIFIER, hint: IDENTIFIER_HINT })
  if (name.toLowerCase() === 'id') fail('bad_args', '不用给 id 列：每张表自动带自增主键 id')
  const type = column.type ?? 'text'
  if (!COLUMN_TYPES[type]) fail('bad_args', `columns[${index}].type 只能是 ${Object.keys(COLUMN_TYPES).join('、')}`)
  return columnOf(name, type)
}

const rowsOf = (args) => {
  const { rows } = args
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX_ROWS) fail('bad_args', `参数 rows 应为 1 到 ${MAX_ROWS} 个对象`)
  rows.forEach((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) fail('bad_args', `rows[${index}] 应为 {列名: 值}`)
  })
  return rows
}

const filterQuery = (filter) => {
  if (filter === undefined) return []
  if (!filter || typeof filter !== 'object' || Array.isArray(filter)) fail('bad_args', '参数 filter 应为 {列名: 值}')
  return Object.entries(filter).map(([column, value]) => {
    if (!IDENTIFIER.test(column)) fail('bad_args', `filter 里的列名“${column}”不合法`)
    if (value === null || typeof value === 'object') fail('bad_args', `filter.${column} 应为文字、数字或真假值`)
    return `${column}=eq.${encodeURIComponent(String(value))}`
  })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export const insertRows = async (workspace, tableId, rows) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await api(workspace, `/tooljet-db/proxy/${tableId}`, {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: rows,
      })
    } catch (error) {
      const fresh = /could not find the table in the postgrest schema cache/i.test(error.message)
      if (!fresh || attempt >= SCHEMA_RETRIES) throw error
      await sleep(1000)
    }
  }
}

export const columnOf = (name, type) => ({
  column_name: name,
  data_type: COLUMN_TYPES[type] ?? type,
  constraints_type: constraints(false),
})

export async function createTable(workspace, name, columns) {
  const { result } = await api(workspace, `/tooljet-db/organizations/${workspace.id}/table`, {
    method: 'POST',
    body: { table_name: name, columns: [ID_COLUMN, ...columns] },
  })
  return result
}

export async function list_tables() {
  const workspace = await currentWorkspace()
  const tables = await Promise.all(
    (await tablesOf(workspace)).map(async (table) => ({
      ...table,
      columns: (await schemaOf(workspace, table.name)).map(describeColumn),
    })),
  )
  navigate(`/${workspace.slug}/database`)
  const names = tables.map((t) => t.name).join('、')
  const summary = `工作区“${workspace.name}”有 ${tables.length} 张表${names ? `：${names}` : ''}`
  return { workspace: workspace.name, tables, summary }
}

export async function create_table(args) {
  const name = text(args, 'name', { max: 32, pattern: IDENTIFIER, hint: IDENTIFIER_HINT })
  if (!Array.isArray(args.columns) || !args.columns.length) fail('bad_args', '参数 columns 至少要有一列')
  const columns = args.columns.map(newColumn)
  const workspace = await currentWorkspace()
  const result = await createTable(workspace, name, columns)
  navigate(`/${workspace.slug}/database`)
  const columnNames = ['id', ...columns.map((c) => c.column_name)]
  return {
    id: result.id,
    name: result.table_name,
    columns: columnNames,
    summary: `已在工作区“${workspace.name}”建表 ${result.table_name}（${columnNames.join('、')}）`,
  }
}

export async function insert_rows(args) {
  const wanted = text(args, 'table')
  const rows = rowsOf(args)
  const workspace = await currentWorkspace()
  const table = await pickTable(workspace, wanted)
  const inserted = await insertRows(workspace, table.id, rows)
  navigate(`/${workspace.slug}/database`)
  return { table: table.name, rows: inserted, summary: `已向表 ${table.name} 写入 ${inserted.length} 行` }
}

export async function query_rows(args) {
  const wanted = text(args, 'table')
  const limit = args.limit ?? 50
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ROWS) fail('bad_args', `参数 limit 应为 1 到 ${MAX_ROWS} 的整数`)
  const conditions = filterQuery(args.filter)
  const workspace = await currentWorkspace()
  const table = await pickTable(workspace, wanted)
  const rows = await api(workspace, `/tooljet-db/proxy/${table.id}?${[...conditions, `limit=${limit}`].join('&')}`)
  return { table: table.name, rows, summary: `表 ${table.name} 查到 ${rows.length} 行` }
}
