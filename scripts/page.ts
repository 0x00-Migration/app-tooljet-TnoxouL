import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const ROOT = join(import.meta.dir, '..')
const BUILD = join(ROOT, 'vendor', 'tooljet', 'frontend', 'build')
const DIST = join(ROOT, 'dist')
const SUB_PATH = /__REPLACE_SUB_PATH__\/api|__REPLACE_SUB_PATH__/g

await rm(DIST, { recursive: true, force: true })
await cp(BUILD, DIST, { recursive: true })
const placeheld = (name: string) => name === 'index.html' || /^(runtime|main)(\.[a-f0-9]+)?\.js$/.test(name)
for (const name of (await readdir(DIST)).filter(placeheld)) {
  const file = join(DIST, name)
  const root = name === 'index.html' ? '/' : ''
  const code = await readFile(file, 'utf8')
  await writeFile(file, code.replace(SUB_PATH, (m) => (m.endsWith('/api') ? `${root.replace(/\/$/, '')}/api` : root)))
}

const RELATIVE_ASSET = /\b(src|href)="(?!\/|[a-z]+:|#)([^"]+)"/g
const PUBLIC_PATH = '__webpack_require__.p=""'

const WINDOWS_SCRIPT = 'acde-windows.js'
const index = join(DIST, 'index.html')
await cp(join(ROOT, 'page', WINDOWS_SCRIPT), join(DIST, WINDOWS_SCRIPT))
const html = (await readFile(index, 'utf8')).replace(RELATIVE_ASSET, '$1="/$2"')
await writeFile(index, html.replace('<head>', `<head><script type="module" src="/${WINDOWS_SCRIPT}"></script>`))
for (const name of (await readdir(DIST)).filter((n) => /^runtime(\.[a-f0-9]+)?\.js$/.test(n))) {
  const file = join(DIST, name)
  const code = await readFile(file, 'utf8')
  if (!code.includes(PUBLIC_PATH)) throw new Error(`${name}: the webpack public path to set is not there`)
  await writeFile(file, code.replace(PUBLIC_PATH, '__webpack_require__.p="/"'))
}
