import { backupName, backupWorkspace, restoreBackup } from '../features/backup.js'
import { changesOf, describeChange, undoChange } from '../features/changes.js'
import { createTableFromCsv, tableFromCsv } from '../features/csv-table.js'
import { readText, saveDocument } from '../features/files.js'
import { currentWorkspace, fail, navigate, text } from '../tooljet.js'
import { IDENTIFIER, IDENTIFIER_HINT, tablesOf } from './database.js'

const FOLDERS = { documents: '文档', downloads: '下载' }
const MAX_CHANGES = 100

const folderOf = (args) => {
  const folder = args.folder ?? 'documents'
  if (!FOLDERS[folder]) fail('bad_args', `参数 folder 只能是 ${Object.keys(FOLDERS).join('、')}`)
  return folder
}

const fileText = async (args) => {
  const file = text(args, 'file', { max: 200 })
  const folder = folderOf(args)
  const content = await readText(folder, file).catch(() => fail('not_found', `“${FOLDERS[folder]}”里没有 ${file}`))
  return { file, content }
}

const tableNames = async (workspace) => new Map((await tablesOf(workspace)).map((t) => [t.id, t.name]))

export async function list_changes(args) {
  const wanted = text(args, 'table', { required: false, max: 64 })
  const limit = args.limit ?? 20
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CHANGES)
    fail('bad_args', `参数 limit 应为 1 到 ${MAX_CHANGES} 的整数`)
  const workspace = await currentWorkspace()
  const names = await tableNames(workspace)
  const changes = (await changesOf())
    .map((change) => describeChange(change, names))
    .filter((change) => !wanted || change.table === wanted)
    .slice(0, limit)
  const lines = changes.slice(0, 5).map((c) => `${c.table} ${c.label}${c.undone ? '（已撤销）' : ''}`)
  return { changes, summary: changes.length ? `最近的改动：${lines.join('；')}` : '还没有记录到改动' }
}

export async function undo_change(args) {
  const id = text(args, 'change', { required: false, max: 64 })
  const workspace = await currentWorkspace()
  const change = describeChange(await undoChange(id), await tableNames(workspace))
  navigate(`/${workspace.slug}/database`)
  return { ...change, summary: `已撤销表 ${change.table} 的${change.label}（${new Date(change.at).toLocaleString()}）` }
}

export async function import_csv_table(args, call) {
  const name = text(args, 'table', { max: 32, pattern: IDENTIFIER, hint: IDENTIFIER_HINT })
  const { file, content } = await fileText(args)
  const table = tableFromCsv(content)
  const renamed = (c) => (c.title.toLowerCase() === c.name ? '' : `${c.title}，`)
  const columns = table.columns.map((c) => `${c.name}（${renamed(c)}${c.type}）`).join('、')
  if (args.preview)
    return {
      columns: table.columns,
      rows: table.rows.length,
      summary: `${file}：${table.rows.length} 行，列 ${columns}`,
    }
  const workspace = await currentWorkspace()
  if ((await tablesOf(workspace)).some((t) => t.name === name)) fail('exists', `已经有表叫 ${name}，换个名字`)
  const made = await createTableFromCsv(workspace, name, table, (done, note) => call.progress(done, note ?? '完成'))
  navigate(`/${workspace.slug}/database`)
  return {
    id: made.id,
    name,
    columns: table.columns,
    rows: table.rows.length,
    summary: `已从 ${file} 建表 ${name}，${table.rows.length} 行，列 ${columns}`,
  }
}

export async function backup_database(args, call) {
  const workspace = await currentWorkspace()
  const backup = await backupWorkspace(workspace, (done, note) => call.progress(done, note ?? '完成'))
  const file = await saveDocument(backupName(backup), JSON.stringify(backup, null, 2))
  const rows = backup.tables.reduce((sum, t) => sum + t.rows.length, 0)
  return {
    file,
    tables: backup.tables.length,
    rows,
    summary: `已把工作区“${workspace.name}”的 ${backup.tables.length} 张表、${rows} 行备份到“文档”：${file}`,
  }
}

export async function restore_database(args, call) {
  const { file, content } = await fileText(args)
  const workspace = await currentWorkspace()
  const { restored, skipped } = await restoreBackup(workspace, content, (done, note) =>
    call.progress(done, note ?? '完成'),
  )
  navigate(`/${workspace.slug}/database`)
  const kept = skipped.length ? `；${skipped.join('、')} 已存在，没有覆盖` : ''
  return { restored, skipped, summary: `已从 ${file} 恢复 ${restored.length} 张表${kept}` }
}
