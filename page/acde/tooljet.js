export class ActionFailure extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export const fail = (code, message) => {
  throw new ActionFailure(code, message)
}

const parse = (text) => {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return text
  }
}

const messageOf = (data) => {
  if (Array.isArray(data?.message)) return data.message.join('; ')
  if (typeof data?.message === 'string') return data.message
  return typeof data === 'string' && data ? data.slice(0, 300) : null
}

export async function currentWorkspace() {
  const res = await fetch('/api/session')
  if (!res.ok) fail('not_signed_in', '请先在 ToolJet 窗口里登录')
  const session = await res.json()
  if (session.no_workspace_attached_in_the_session) fail('no_workspace', '当前账号没有可用的工作区，先建一个工作区')
  return {
    id: session.current_organization_id,
    slug: session.current_organization_slug,
    name: session.current_organization_name,
  }
}

export async function api(workspace, path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'tj-workspace-id': workspace.id, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = parse(await res.text())
  if (res.status === 401) fail('not_signed_in', '登录已失效，请先在 ToolJet 窗口里重新登录')
  if (res.status === 403) fail('forbidden', messageOf(data) ?? '当前账号没有权限做这件事')
  if (!res.ok) fail('upstream_error', messageOf(data) ?? `ToolJet 返回 ${res.status}`)
  return data
}

export function pick(items, wanted, kind, nameOf = (item) => item.name) {
  const key = String(wanted).trim()
  const byId = items.find((item) => item.id === key)
  if (byId) return byId
  const named = items.filter((item) => nameOf(item).toLowerCase() === key.toLowerCase())
  if (named.length === 1) return named[0]
  if (named.length > 1) {
    fail('ambiguous', `有 ${named.length} 个${kind}叫“${key}”，请用编号：${named.map((i) => i.id).join('、')}`)
  }
  const known = items.map(nameOf).slice(0, 20).join('、')
  fail('not_found', `没有叫“${key}”的${kind}${known ? `；现有：${known}` : ''}`)
}

export function text(args, key, { required = true, max = 255, pattern, hint } = {}) {
  const value = args[key]
  if (value === undefined || value === null || value === '') {
    if (required) fail('bad_args', `缺少参数 ${key}`)
    return undefined
  }
  if (typeof value !== 'string') fail('bad_args', `参数 ${key} 应为文字`)
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) fail('bad_args', `参数 ${key} 不能为空，且不超过 ${max} 个字符`)
  if (pattern && !pattern.test(trimmed)) fail('bad_args', `参数 ${key} 格式不对${hint ? `：${hint}` : ''}`)
  return trimmed
}

const EDITOR = /^\/[^/]+\/apps\//

export function showPath(path) {
  history.pushState(null, '', path)
  dispatchEvent(new PopStateEvent('popstate', { state: null }))
}

export function navigate(path) {
  if (!EDITOR.test(location.pathname)) showPath(path)
}

export function reloadAt(path) {
  setTimeout(() => location.assign(path), 300)
}
