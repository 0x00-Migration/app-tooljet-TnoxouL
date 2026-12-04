import { generateFormApp } from '../actions/apps.js'
import { IDENTIFIER, tablesOf } from '../actions/database.js'
import { backupName, backupWorkspace, restoreBackup } from '../features/backup.js'
import { changesOf, describeChange, undoChange } from '../features/changes.js'
import { createTableFromCsv, tableFromCsv } from '../features/csv-table.js'
import { chooseText, saveDocument } from '../features/files.js'
import { currentWorkspace } from '../tooljet.js'
import { attempt, button, h, section, statusLine, toast } from './ui.js'

const PANEL = 'dopamePanel'
const CSV_FILTER = [{ name: 'CSV', globs: ['*.csv'] }]
const JSON_FILTER = [{ name: 'JSON', globs: ['*.json'] }]
const SHOWN_CHANGES = 20

const select = (label, options) =>
  h(
    'select',
    { class: 'dopameSelect', 'aria-label': label },
    options.map(([value, text]) => h('option', { value }, text)),
  )

const input = (label, value = '') =>
  h('input', { type: 'text', class: 'dopameInput', 'aria-label': label, placeholder: label, value })

const tableNameFrom = (file) => {
  const base = file
    .replace(/\.csv$/i, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
  return IDENTIFIER.test(base) ? base.slice(0, 32) : 'imported'
}

function formAppSection(workspace, tables, close) {
  const status = statusLine()
  const table = select(
    '数据表',
    tables.map((t) => [t.id, t.name]),
  )
  const name = input('应用名称（留空用“表名 form”）')
  const make = button('生成表单应用', () =>
    attempt(status, async () => {
      const chosen = tables.find((t) => t.id === table.value)
      await generateFormApp(workspace, chosen, name.value.trim() || `${chosen.name} form`, (_, note) => {
        status.textContent = note
      })
      close()
    }),
  )
  make.disabled = !tables.length
  return section('从数据表生成表单应用', table, name, make, status)
}

function changesSection(tables) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  const names = new Map(tables.map((t) => [t.id, t.name]))
  const time = (at) => new Date(at).toLocaleString()
  const row = (change) => {
    const label = `${time(change.at)} ${change.table} ${change.label}`
    const undo = button('撤销', () => attempt(status, async () => (await undoChange(change.id), load())), {
      'aria-label': `撤销 ${label}`,
    })
    return h('li', {}, h('span', {}, `${label}${change.undone ? '（已撤销）' : ''}`), !change.undone && undo)
  }
  const load = async () => {
    const changes = (await changesOf()).slice(0, SHOWN_CHANGES).map((c) => describeChange(c, names))
    list.replaceChildren(...changes.map(row))
    return changes.length ? `最近 ${changes.length} 次改动` : '还没有记录到改动'
  }
  const refresh = button('刷新', () => attempt(status, load), { 'aria-label': '刷新变更记录' })
  refresh.click()
  return section('数据变更记录', refresh, status, list)
}

function csvSection(workspace) {
  const status = statusLine()
  const list = h('ul', { class: 'dopameList' })
  const name = input('新表名')
  let pending = null
  const make = button(
    '建表并导入',
    () =>
      attempt(status, async () => {
        const made = await createTableFromCsv(workspace, name.value.trim(), pending, (_, note) => {
          if (note) status.textContent = note
        })
        const rows = pending.rows.length
        pending = null
        make.disabled = true
        list.replaceChildren()
        return `已建表 ${made.table_name}，写入 ${rows} 行`
      }),
    { disabled: '' },
  )
  const choose = button('选择 CSV 文件…', () =>
    attempt(status, async () => {
      const chosen = await chooseText('选择 CSV 文件', CSV_FILTER)
      if (!chosen) return '没有选文件'
      pending = tableFromCsv(chosen.text)
      name.value = tableNameFrom(chosen.name)
      make.disabled = false
      list.replaceChildren(...pending.columns.map((c) => h('li', {}, `${c.title} → ${c.name}（${c.type}）`)))
      return `${chosen.name}：${pending.rows.length} 行，${pending.columns.length} 列`
    }),
  )
  return section('从 CSV 建表', choose, name, make, status, list)
}

function backupSection(workspace) {
  const status = statusLine()
  const save = button('备份到“文档”', () =>
    attempt(status, async () => {
      const backup = await backupWorkspace(workspace, (_, note) => note && (status.textContent = note))
      const file = await saveDocument(backupName(backup), JSON.stringify(backup, null, 2))
      return `已备份 ${backup.tables.length} 张表到“文档”：${file}`
    }),
  )
  const restore = button('从备份恢复…', () =>
    attempt(status, async () => {
      const chosen = await chooseText('选择备份文件', JSON_FILTER)
      if (!chosen) return '没有选文件'
      const { restored, skipped } = await restoreBackup(
        workspace,
        chosen.text,
        (_, note) => note && (status.textContent = note),
      )
      return `已恢复 ${restored.length} 张表${skipped.length ? `；${skipped.join('、')} 已存在，没有覆盖` : ''}`
    }),
  )
  return section('备份与恢复', save, restore, status)
}

export async function openPanel() {
  document.querySelector(`.${PANEL}`)?.remove()
  try {
    const workspace = await currentWorkspace()
    const tables = await tablesOf(workspace)
    const close = () => panel.remove()
    const panel = h(
      'div',
      { class: PANEL, role: 'dialog', 'aria-label': 'Dopame 工具' },
      h(
        'div',
        { class: 'dopamePanelBody' },
        h('header', {}, h('h2', {}, 'Dopame 工具'), button('关闭', close, { 'aria-label': '关闭 Dopame 工具' })),
        formAppSection(workspace, tables, close),
        changesSection(tables),
        csvSection(workspace),
        backupSection(workspace),
      ),
    )
    panel.addEventListener('keydown', (event) => event.key === 'Escape' && close())
    document.body.append(panel)
  } catch (error) {
    toast(error.message)
  }
}
