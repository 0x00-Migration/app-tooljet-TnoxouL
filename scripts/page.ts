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
