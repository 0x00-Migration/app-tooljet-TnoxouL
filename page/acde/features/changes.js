import { fail } from '../tooljet.js'

const OPERATIONS = { insert: '新增', update: '修改', delete: '删除' }

const request = async (path, options = {}) => {
  const res = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json' } })
  const data = await res.json().catch(() => null)
  if (res.status === 401) fail('not_signed_in', '请先在 ToolJet 窗口里登录')
  if (!res.ok) fail('undo_failed', data?.message ?? `撤销失败（${res.status}）`)
  return data
}

export const changesOf = () => request('/dopame/changes')

export const undoChange = (id) =>
  request('/dopame/changes/undo', { method: 'POST', body: JSON.stringify(id ? { id } : {}) })

export function describeChange(change, tableNames) {
  const rows = change.operation === 'insert' ? change.after : change.before
  return {
    id: change.id,
    at: change.at,
    table: tableNames.get(change.table) ?? '（已删除的表）',
    operation: change.operation,
    rows: rows.length,
    ids: rows.map((row) => row.id),
    undone: change.undone,
    label: `${OPERATIONS[change.operation]} ${rows.length} 行`,
  }
}
