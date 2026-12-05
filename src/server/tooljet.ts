import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { USER } from './postgres'
import { freePort, run, spawn, waitFor } from './process'

const ORIGIN = 'http://acde.local'
const APP_DB = 'tooljet_production'
export const TOOLJET_DB = 'tooljet_db'
const READY_TIMEOUT_MS = 180_000

const SECRET_BYTES = { LOCKBOX_MASTER_KEY: 32, SECRET_KEY_BASE: 64, PGRST_JWT_SECRET: 32, REDIS_PASSWORD: 32, PG_PASSWORD: 32 } as const
export type Secrets = Record<keyof typeof SECRET_BYTES, string>

export async function secrets(file: string): Promise<Secrets> {
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8')) as Secrets
  const made = Object.fromEntries(Object.entries(SECRET_BYTES).map(([name, bytes]) => [name, randomBytes(bytes).toString('hex')])) as Secrets
  await writeFile(file, JSON.stringify(made, null, 2), { mode: 0o600 })
  return made
}

export const databaseUri = (sockets: string, password: string) =>
  `postgres://${USER}:${password}@/${TOOLJET_DB}?host=${encodeURIComponent(sockets)}`

interface Wiring {
  readonly postgresBin: string
  readonly sockets: string
  readonly secrets: Secrets
  readonly redisPort: number
  readonly postgrestPort?: number
}

const environment = (
  { postgresBin, sockets, secrets, redisPort, postgrestPort }: Wiring,
  port: number,
): Record<string, string> => ({
  PATH: `${postgresBin}:${process.env.PATH ?? ''}`,
  NODE_ENV: 'production',
  TOOLJET_HOST: ORIGIN,
  SERVE_CLIENT: 'false',
  LISTEN_ADDR: '127.0.0.1',
  PORT: String(port),
  LOCKBOX_MASTER_KEY: secrets.LOCKBOX_MASTER_KEY,
  SECRET_KEY_BASE: secrets.SECRET_KEY_BASE,
  PG_HOST: sockets,
  PG_PORT: '5432',
  PG_USER: USER,
  PG_PASS: secrets.PG_PASSWORD,
  PG_DB: APP_DB,
  TOOLJET_DB,
  TOOLJET_DB_HOST: sockets,
  TOOLJET_DB_PORT: '5432',
  TOOLJET_DB_USER: USER,
  TOOLJET_DB_PASS: secrets.PG_PASSWORD,
  PGRST_HOST: postgrestPort ? `http://127.0.0.1:${postgrestPort}` : '',
  PGRST_JWT_SECRET: secrets.PGRST_JWT_SECRET,
  PGRST_DB_URI: databaseUri(sockets, secrets.PG_PASSWORD),
  REDIS_HOST: '127.0.0.1',
  REDIS_PORT: String(redisPort),
  REDIS_PASSWORD: secrets.REDIS_PASSWORD,
  CHECK_FOR_UPDATES: 'false',
  DISABLE_TOOLJET_TELEMETRY: 'true',
})

export async function prepareDatabases(server: string, wiring: Wiring): Promise<void> {
  const env = environment(wiring, 0)
  await run([process.execPath, 'dist/scripts/create-database.js'], env, server)
  await run([process.execPath, 'dist/src/migration-helpers/run-all-migrations.js'], env, server)
}

export async function startTooljet(server: string, wiring: Wiring): Promise<string> {
  const port = await freePort()
  const origin = `http://127.0.0.1:${port}`
  spawn([process.execPath, 'dist/src/main.js'], environment(wiring, port), server)
  await waitFor('ToolJet', async () => (await fetch(`${origin}/api/health`)).ok, READY_TIMEOUT_MS)
  return origin
}
