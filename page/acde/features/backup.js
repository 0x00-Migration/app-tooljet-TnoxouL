import { columnOf, createTable, describeColumn, insertRows, schemaOf, tablesOf } from '../actions/database.js'
import { api, fail } from '../tooljet.js'
import { safeName } from './files.js'

const FORMAT = 'dopame-tooljet-backup'
const PAGE = 1000
const BATCH = 200

const allRows = async (workspace, tableId) => {
  const rows = []
  for (let offset = 0; ; offset += PAGE) {
    const page = await api(workspace, `/tooljet-db/proxy/${tableId}?order=id&limit=${PAGE}&offset=${offset}`)
    rows.push(...page)
    if (page.length < PAGE) return rows
  }
}

export async function backupWorkspace(workspace, onProgress = () => {}) {
  const tables = await tablesOf(workspace)
  const saved = []
  for (const [index, table] of tables.entries()) {
    onProgress(index / tables.length, `读取 ${table.name}`)
    const columns = (await schemaOf(workspace, table.name)).map(describeColumn)
    saved.push({ name: table.name, columns, rows: await allRows(workspace, table.id) })
  }
  onProgress(1)
  return { format: FORMAT, version: 1, workspace: workspace.name, created: new Date().toISOString(), tables: saved }
}

const pad = (n) => String(n).padStart(2, '0')

export const backupName = (backup) => {
  const at = new Date(backup.created)
  const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
  const stamp = `${day} ${pad(at.getHours())}${pad(at.getMinutes())}`
  return safeName(`ToolJet 备份 ${backup.workspace} ${stamp}.json`)
}

const parsed = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function restoreBackup(workspace, text, onProgress = () => {}) {
  const backup = parsed(text)
  if (backup?.format !== FORMAT || !Array.isArray(backup.tables))
    fail('bad_backup', '这不是 Dopame 导出的 ToolJet 备份文件')
  const existing = new Set((await tablesOf(workspace)).map((t) => t.name))
  const restored = []
  const skipped = []
  for (const [index, table] of backup.tables.entries()) {
    onProgress(index / backup.tables.length, `恢复 ${table.name}`)
    if (existing.has(table.name)) {
      skipped.push(table.name)
      continue
    }
    const columns = table.columns.filter((c) => !c.primary_key).map((c) => columnOf(c.name, c.type))
    const made = await createTable(workspace, table.name, columns)
    const rows = table.rows.map(({ id, ...values }) => values)
    for (let start = 0; start < rows.length; start += BATCH) {
      await insertRows(workspace, made.id, rows.slice(start, start + BATCH))
    }
    restored.push({ name: table.name, rows: rows.length })
  }
  onProgress(1)
  return { restored, skipped }
}
