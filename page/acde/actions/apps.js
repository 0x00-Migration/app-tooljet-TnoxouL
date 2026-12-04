import { formAppImport } from '../form-app.js'
import { api, currentWorkspace, fail, navigate, pick, reloadAt, text } from '../tooljet.js'
import { openPath } from '../windows.js'
import { pickTable } from './database.js'

const appsOf = async (workspace, search = '') => {
  const query = `page=1&folder=&searchKey=${encodeURIComponent(search)}&type=front-end`
  const { apps } = await api(workspace, `/apps?${query}`)
  return apps.map((app) => ({ id: app.id, name: app.name, slug: app.slug, released: Boolean(app.current_version_id) }))
}

const findApp = async (workspace, wanted) => pick(await appsOf(workspace), wanted, '应用')

export async function list_apps(args) {
  const search = text(args, 'name', { required: false, max: 100 }) ?? ''
  const workspace = await currentWorkspace()
  const apps = await appsOf(workspace, search)
  navigate(`/${workspace.slug}`)
  return { workspace: workspace.name, apps, summary: `工作区“${workspace.name}”里有 ${apps.length} 个应用` }
}

export async function generateFormApp(workspace, table, appName, onProgress = () => {}) {
  onProgress(0.3, '按数据表生成应用定义')
  const { tooljet_database: [exported] } = await api(workspace, '/v2/resources/export', {
    method: 'POST',
    body: { organization_id: workspace.id, tooljet_database: [{ table_id: table.id }] },
  })
  const body = { organization_id: workspace.id, ...(await formAppImport(exported, appName)) }
  onProgress(0.6, '导入应用')
  const { imports } = await api(workspace, '/v2/resources/import', { method: 'POST', body })
  const id = imports.app[0].id
  const { slug } = await api(workspace, `/apps/${id}`)
  navigate(`/${workspace.slug}/apps/${slug}`)
  return id
}

export async function create_form_app(args, call) {
  const wanted = text(args, 'table')
  const workspace = await currentWorkspace()
  const table = await pickTable(workspace, wanted)
  const appName = text(args, 'app_name', { required: false, max: 50 }) ?? `${table.name} form`
  const id = await generateFormApp(workspace, table, appName, (done, note) => call.progress(done, note))
  return {
    id,
    name: appName,
    table: table.name,
    summary: `已按表 ${table.name} 生成应用“${appName}”：上面是表单，提交写入该表，下面的表格显示表里的数据`,
  }
}

export async function publish_app(args) {
  const wanted = text(args, 'app')
  const workspace = await currentWorkspace()
  const { id, name } = await findApp(workspace, wanted)
  const { editing_version: version } = await api(workspace, `/apps/${id}`)
  if (version.status !== 'PUBLISHED') {
    await api(workspace, `/v2/apps/${id}/versions/${version.id}`, {
      method: 'PUT',
      body: { name: version.name, status: 'PUBLISHED' },
    })
  }
  await api(workspace, `/apps/${id}/release`, { method: 'PUT', body: { versionToBeReleased: version.id } })
  return { id, name, version: version.name, summary: `已发布应用“${name}”的 ${version.name} 版本` }
}

export async function open_app(args) {
  const wanted = text(args, 'app')
  const workspace = await currentWorkspace()
  const { name, slug, released } = await findApp(workspace, wanted)
  if (!released) fail('not_released', `应用“${name}”还没发布，先发布再打开`)
  const path = `/applications/${slug}`
  try {
    await openPath(path)
    return { name, path, window: 'new', summary: `已在新窗口打开应用“${name}”` }
  } catch {
    reloadAt(path)
    return { name, path, window: 'current', summary: `没能开新窗口，已在当前窗口打开应用“${name}”` }
  }
}
