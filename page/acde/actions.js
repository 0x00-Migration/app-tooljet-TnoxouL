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

const asError = (error) =>
  error instanceof ActionFailure
    ? { error: { code: error.code, message: error.message } }
    : { error: { code: 'failed', message: String(error?.message ?? error) } }

for (const [name, run] of Object.entries(HANDLERS)) {
  actions.handle(name, async (args, call) => {
    try {
      return { ok: true, output: await run(args ?? {}, call) }
    } catch (error) {
      return asError(error)
    }
  })
}
