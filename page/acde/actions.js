import { actions } from 'acde:actions'
import * as apps from './actions/apps.js'
import * as extras from './actions/extras.js'
import * as database from './actions/database.js'
import * as workspaces from './actions/workspaces.js'
import { ActionFailure } from './tooljet.js'

const HANDLERS = {
  list_workspaces: workspaces.list_workspaces,
  create_workspace: workspaces.create_workspace,
  list_tables: database.list_tables,
  create_table: database.create_table,
  insert_rows: database.insert_rows,
  query_rows: database.query_rows,
  list_apps: apps.list_apps,
  create_form_app: apps.create_form_app,
  publish_app: apps.publish_app,
  open_app: apps.open_app,
  list_changes: extras.list_changes,
  undo_change: extras.undo_change,
  import_csv_table: extras.import_csv_table,
  backup_database: extras.backup_database,
  restore_database: extras.restore_database,
}

const NEXT = {
  create_workspace: () => ['用 create_table 在这个工作区建表'],
  create_table: () => ['用 insert_rows 写入数据，或用 create_form_app 按这张表生成表单应用'],
  insert_rows: () => ['用 query_rows 查看写入的数据；写错了可以用 undo_change 撤销'],
  import_csv_table: (out) =>
    out.id
      ? ['用 query_rows 查看导入的数据，或用 create_form_app 按这张表生成表单应用']
      : ['确认无误后去掉 preview 再调用一次，正式建表导入'],
  create_form_app: () => ['用 publish_app 发布，再用 open_app 打开使用'],
  publish_app: () => ['用 open_app 打开已发布的应用'],
  list_changes: (out) => (out.changes.some((c) => !c.undone) ? ['改错了可以用 undo_change 撤销最近一次改动'] : []),
}

const withNext = (name, output) => {
  const next = NEXT[name]?.(output) ?? []
  return next.length ? { ...output, next } : output
}

const asError = (error) =>
  error instanceof ActionFailure
    ? { error: { code: error.code, message: error.message } }
    : { error: { code: 'failed', message: String(error?.message ?? error) } }

for (const [name, run] of Object.entries(HANDLERS)) {
  actions.handle(name, async (args, call) => {
    try {
      return { ok: true, output: withNext(name, await run(args ?? {}, call)) }
    } catch (error) {
      return asError(error)
    }
  })
}
