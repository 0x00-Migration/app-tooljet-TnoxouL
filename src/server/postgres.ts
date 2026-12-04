import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { run, spawn } from './process'

const SETTINGS = ['-c', 'listen_addresses=', '-c', 'synchronous_commit=off']
const READY_TIMEOUT_MS = 60_000
export const USER = 'tooljet'

const readyAs = async (data: string, pid: number) => {
  const lines = (await readFile(join(data, 'postmaster.pid'), 'utf8').catch(() => '')).trim().split('\n')
  return Number(lines[0]) === pid && lines.at(-1)?.trim() === 'ready'
}

export async function startPostgres(home: string, data: string, sockets: string, password: string): Promise<void> {
  const bin = (name: string) => join(home, 'bin', name)
  if (!existsSync(join(data, 'PG_VERSION'))) {
    await mkdir(data, { recursive: true })
    const pwfile = join(data, '..', '.pgpass-init')
    await writeFile(pwfile, password, { mode: 0o600 })
    try {
      await run([bin('initdb'), '-D', data, '-U', USER, '--auth=scram-sha-256', `--pwfile=${pwfile}`, '--encoding=UTF8', '--locale=C'])
    } finally {
      await rm(pwfile, { force: true })
    }
  }
  await mkdir(sockets, { recursive: true })
  const deadline = Date.now() + READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    const server = spawn([bin('postgres'), '-D', data, '-k', sockets, ...SETTINGS])
    while (Date.now() < deadline && server.exitCode === null) {
      if (await readyAs(data, server.pid)) return
      await Bun.sleep(200)
    }
    await Bun.sleep(1000)
  }
  throw new Error(`PostgreSQL in ${data} was not ready within ${READY_TIMEOUT_MS / 1000} s`)
}
