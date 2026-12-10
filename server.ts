import { join } from 'node:path'
import { startPostgres } from './src/server/postgres'
import { startPostgrest, startValkey } from './src/server/services'
import { databaseUri, prepareDatabases, secrets, startTooljet } from './src/server/tooljet'
import { isUpgrade, relay, relayHandler, type Link } from './src/server/websocket'
import { Changes } from './src/server/changes'

const vendor = join(import.meta.dir, 'vendor')
const server = join(vendor, 'tooljet', 'server')
const data = process.cwd()
const sockets = process.env.ACDE_APP_SOCKETS ?? join(data, 'sockets')
const appPage = Bun.file(join(import.meta.dir, 'dist', 'index.html'))

const HOP_BY_HOP = ['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']

async function start(): Promise<string> {
  const keys = await secrets(join(data, 'secrets.json'))
  await startPostgres(join(vendor, 'postgres'), join(data, 'postgres'), sockets, keys.PG_PASSWORD)
  const valkey = await startValkey(join(vendor, 'valkey'), data, keys.REDIS_PASSWORD)
  const wiring = { postgresBin: join(vendor, 'postgres', 'bin'), sockets, secrets: keys, redisPort: valkey.port }
  await prepareDatabases(server, wiring)
  const postgrest = await startPostgrest(join(vendor, 'postgrest'), databaseUri(sockets, keys.PG_PASSWORD), keys.PGRST_JWT_SECRET)
  return startTooljet(server, { ...wiring, postgrestPort: postgrest.port })
}

const tooljet = start()
tooljet.catch((error) => {
  console.error(error)
  process.exit(1)
})

const under = (path: string, root: string) => path === root || path.startsWith(`${root}/`)
const isApi = (path: string) => under(path, '/api')
const isSocket = (path: string) => under(path, '/ws') || under(path, '/yjs')
const ASSETS = '/assets/'
const assetFromBase = (path: string) => {
  const at = path.indexOf(ASSETS)
  return at > 0 ? path.slice(at) : null
}

async function forward(req: Request, url: URL): Promise<Response> {
  const origin = await tooljet
  const headers = new Headers(req.headers)
  for (const name of HOP_BY_HOP) headers.delete(name)
  const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : req.body
  return fetch(`${origin}${url.pathname}${url.search}`, { method: req.method, headers, body, redirect: 'manual', decompress: false })
}

const changes = new Changes(forward, join(data, 'dopame', 'changes.json'))

Bun.serve<Link>({
  port: 3000,
  idleTimeout: 0,
  error(error) {
    console.warn(`request failed: ${error.message}`)
    return new Response('ToolJet is not answering', { status: 503 })
  },
  fetch(req, server) {
    const url = new URL(req.url)
    if (isSocket(url.pathname) && isUpgrade(req)) {
      return tooljet.then((origin) => relay(req, server, `${origin.replace(/^http/, 'ws')}${url.pathname}${url.search}`))
    }
    if (changes.handles(url)) return changes.handle(req, url)
    if (changes.records(req, url)) return changes.record(req, url)
    if (isApi(url.pathname)) return forward(req, url)
    const asset = assetFromBase(url.pathname)
    if (asset) return new Response(null, { status: 302, headers: { location: asset } })
    if (req.method === 'GET') return new Response(appPage, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    return new Response('Not found', { status: 404 })
  },
  websocket: relayHandler,
})
