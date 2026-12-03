const PORTS = { from: 20000, span: 40000, tries: 50 }

const answers = (port: number) =>
  Bun.connect({ hostname: '127.0.0.1', port, socket: { data() {} } }).then(
    (socket) => (socket.end(), true),
    () => false,
  )

export async function freePort(): Promise<number> {
  for (let i = 0; i < PORTS.tries; i++) {
    const port = PORTS.from + Math.floor(Math.random() * PORTS.span)
    if (!(await answers(port))) return port
  }
  throw new Error('no free port on 127.0.0.1')
}

export const spawn = (cmd: string[], env: Record<string, string> = {}, cwd?: string) =>
  Bun.spawn(cmd, { cwd, env: { ...process.env, ...env }, stdout: 'inherit', stderr: 'inherit' })

export async function run(cmd: string[], env: Record<string, string> = {}, cwd?: string): Promise<void> {
  const proc = spawn(cmd, env, cwd)
  if ((await proc.exited) !== 0) throw new Error(`${cmd.join(' ')} exited with ${proc.exitCode}`)
}

export async function waitFor(what: string, ready: () => Promise<boolean>, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await ready().catch(() => false)) return
    await Bun.sleep(300)
  }
  throw new Error(`${what} was not ready within ${timeoutMs / 1000} s`)
}
