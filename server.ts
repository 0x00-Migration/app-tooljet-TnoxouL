import { join } from 'node:path'
import type { Endpoint } from './src/server/process'
import { startPostgres } from './src/server/postgres'
import { startPostgrest, startValkey } from './src/server/services'
import { databaseUri, prepareDatabases, secrets, startTooljet } from './src/server/tooljet'

const vendor = join(import.meta.dir, 'vendor')
const server = join(vendor, 'tooljet', 'server')
const data = process.cwd()
const sockets = process.env.ACDE_APP_SOCKETS ?? join(data, 'sockets')
const appPage = Bun.file(join(import.meta.dir, 'dist', 'index.html'))

const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']

async function start(): Promise<Endpoint> {
  const keys = await secrets(join(data, 'secrets.json'))
  await startPostgres(join(vendor, 'postgres'), join(data, 'postgres'), sockets, keys.PG_PASSWORD)
  const valkey = await startValkey(join(vendor, 'valkey'), data, keys.REDIS_PASSWORD)
  const wiring = { sockets, secrets: keys, redisPort: valkey.port }
  await prepareDatabases(server, wiring)
  const postgrest = await startPostgrest(join(vendor, 'postgrest'), databaseUri(sockets, keys.PG_PASSWORD), keys.PGRST_JWT_SECRET)
  return startTooljet(server, { ...wiring, postgrestPort: postgrest.port })
}

const tooljet = start()
tooljet.catch((error) => {
  console.error(error)
  process.exit(1)
})

const isApi = (path: string) => path === '/api' || path.startsWith('/api/')
const ASSETS = '/assets/'
const assetFromBase = (path: string) => {
  const at = path.indexOf(ASSETS)
  return at > 0 ? path.slice(at) : null
}

async function forward(req: Request, url: URL): Promise<Response> {
  const { origin, unix } = await tooljet
  const headers = new Headers(req.headers)
  for (const name of HOP_BY_HOP) headers.delete(name)
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body
  return fetch(`${origin}${url.pathname}${url.search}`, { method: req.method, headers, body, redirect: 'manual', decompress: false, unix })
}

Bun.serve({
  port: 3000,
  idleTimeout: 0,
  fetch(req) {
    const url = new URL(req.url)
    if (isApi(url.pathname)) return forward(req, url)
    const asset = assetFromBase(url.pathname)
    if (asset) return new Response(null, { status: 302, headers: { location: asset } })
    if (req.method === 'GET') return new Response(appPage, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    return new Response('Not found', { status: 404 })
  },
})
