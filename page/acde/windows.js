const OPEN_KIND = 'open-path'

const modules = Promise.all([import('acde:open'), import('acde:window')])

const pathOf = (url) => {
  const target = new URL(String(url), location.href)
  if (target.origin !== location.origin) return null
  return target.pathname + target.search + target.hash
}

export async function openPath(path) {
  const [{ open }] = await modules
  await open('tooljet', { kind: OPEN_KIND, path }, { newWindow: true })
}

const nativeOpen = window.open.bind(window)
window.open = (url, target, features) => {
  const path = url === undefined ? null : pathOf(url)
  if (path === null || target === '_self') return nativeOpen(url, target, features)
  openPath(path).catch(() => location.assign(path))
  return null
}

const currentPath = () => location.pathname + location.search + location.hash

const isNewPath = (request) =>
  request.kind === OPEN_KIND &&
  typeof request.path === 'string' &&
  request.path.startsWith('/') &&
  request.path !== currentPath()

modules.then(([, { window: self }]) => {
  self.on('request', (request) => {
    if (isNewPath(request)) location.assign(request.path)
  })
})
