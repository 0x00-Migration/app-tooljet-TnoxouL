import { api, currentWorkspace, reloadAt, text } from '../tooljet.js'

const SLUG = /^[a-z0-9-]{1,50}$/

const slugOf = (name) => {
  const ascii = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return `${ascii || 'workspace'}-${crypto.randomUUID().slice(0, 6)}`
}

export async function list_workspaces() {
  const current = await currentWorkspace()
  const { organizations } = await api(current, '/organizations?status=active')
  const workspaces = organizations.map((o) => ({ id: o.id, name: o.name, slug: o.slug, current: o.id === current.id }))
  return { workspaces, summary: `共 ${workspaces.length} 个工作区，当前是“${current.name}”` }
}

export async function create_workspace(args) {
  const name = text(args, 'name', { max: 50 })
  const slug = text(args, 'slug', { required: false, max: 50, pattern: SLUG, hint: '只能用小写字母、数字和连字符' }) ?? slugOf(name)
  const current = await currentWorkspace()
  const made = await api(current, '/organizations', { method: 'POST', body: { name, slug } })
  reloadAt(`/${made.current_organization_slug}`)
  return {
    id: made.organization_id,
    name,
    slug: made.current_organization_slug,
    summary: `已建工作区“${name}”，并切换到这个工作区`,
  }
}
