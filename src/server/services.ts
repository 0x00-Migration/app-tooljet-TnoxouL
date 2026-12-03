import { join } from 'node:path'
import { freePort, spawn, waitFor } from './process'

const READY_TIMEOUT_MS = 60_000

export interface Service {
  readonly port: number
}

export async function startValkey(home: string, data: string, password: string): Promise<Service> {
  const port = await freePort()
  const args = ['--bind', '127.0.0.1', '--port', String(port), '--requirepass', password, '--dir', data, '--save', '', '--appendonly', 'no']
  spawn([join(home, 'bin', 'valkey-server'), ...args])
  const ping = async () => (await Bun.$`${join(home, 'bin', 'valkey-cli')} -p ${port} -a ${password} --no-auth-warning ping`.quiet().text()).trim() === 'PONG'
  await waitFor('Valkey', ping, READY_TIMEOUT_MS)
  return { port }
}

export async function startPostgrest(home: string, databaseUri: string, jwtSecret: string): Promise<Service> {
  const port = await freePort()
  spawn([join(home, 'postgrest')], {
    PGRST_DB_URI: databaseUri,
    PGRST_DB_PRE_CONFIG: 'postgrest.pre_config',
    PGRST_JWT_SECRET: jwtSecret,
    PGRST_SERVER_HOST: '127.0.0.1',
    PGRST_SERVER_PORT: String(port),
  })
  await waitFor('PostgREST', async () => (await fetch(`http://127.0.0.1:${port}/`)).status < 500, READY_TIMEOUT_MS)
  return { port }
}
