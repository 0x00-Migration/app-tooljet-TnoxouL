import { showPath } from './tooljet.js'

const pathOf = (url) => {
  const target = new URL(String(url), location.href)
  if (target.origin !== location.origin) return null
  return target.pathname + target.search + target.hash
}

const nativeOpen = window.open.bind(window)
window.open = (url, target, features) => {
  const path = url === undefined ? null : pathOf(url)
  if (path === null || target === '_self') return nativeOpen(url, target, features)
  showPath(path)
  return null
}
