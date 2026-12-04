import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

type Forward = (req: Request, url: URL) => Promise<Response>
type Row = Record<string, unknown>
type Operation = 'insert' | 'update' | 'delete'

interface Change {
  readonly id: string
  readonly at: string
  readonly workspace: string
  readonly table: string
  readonly operation: Operation
  readonly before: Row[]
  readonly after: Row[]
  undone: boolean
}

const PROXY = /^\/api\/tooljet-db\/proxy\/([0-9a-f-]{36})$/
const OPERATIONS: Record<string, Operation> = { POST: 'insert', PATCH: 'update', DELETE: 'delete' }
const UNDO = 'x-dopame-undo'
const KEEP = 200
const WORKSPACE = 'tj-workspace-id'

const json = (body: unknown, status = 200) => Response.json(body, { status })
const failure = (status: number, message: string) => json({ message }, status)
const idsOf = (rows: Row[]) => rows.map((row) => row.id).filter((id) => id !== undefined && id !== null)

export class Changes {
  private log: Change[] | null = null

  constructor(
    private readonly forward: Forward,
    private readonly file: string,
  ) {}

  records(req: Request, url: URL): boolean {
    return PROXY.test(url.pathname) && req.method in OPERATIONS && !req.headers.has(UNDO)
  }

  handles(url: URL): boolean {
    return url.pathname === '/dopame/changes' || url.pathname === '/dopame/changes/undo'
  }

  async record(req: Request, url: URL): Promise<Response> {
    const table = PROXY.exec(url.pathname)![1]!
    const operation = OPERATIONS[req.method]!
    const workspace = req.headers.get(WORKSPACE) ?? ''
    const before = operation === 'insert' ? [] : await this.rows(req, url.search)
    const headers = new Headers(req.headers)
    const wantsRows = (headers.get('prefer') ?? '').includes('return=representation')
    if (operation === 'insert' && !wantsRows) headers.set('prefer', 'return=representation')
    const body = await req.arrayBuffer()
    const res = await this.forward(new Request(req.url, { method: req.method, headers, body }), url)
    if (!res.ok) return res
    const inserted = operation === 'insert' ? ((await res.clone().json()) as Row[]) : []
    const ids = idsOf(before)
    const after = operation === 'update' && ids.length ? await this.rows(req, `?id=in.(${ids.join(',')})`) : inserted
    if (before.length || after.length)
      await this.append({
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        workspace,
        table,
        operation,
        before,
        after,
        undone: false,
      })
    if (operation !== 'insert' || wantsRows) return res
    const plain = new Headers(res.headers)
    plain.delete('content-length')
    plain.delete('content-type')
    return new Response(null, { status: res.status, headers: plain })
  }

  async handle(req: Request, url: URL): Promise<Response> {
    const workspace = await this.workspaceOf(req)
    if (!workspace) return failure(401, 'not signed in')
    const mine = (await this.load()).filter((change) => change.workspace === workspace)
    if (url.pathname === '/dopame/changes' && req.method === 'GET') return json([...mine].reverse())
    if (url.pathname !== '/dopame/changes/undo' || req.method !== 'POST') return failure(405, 'method not allowed')
    const { id } = (await req.json().catch(() => ({}))) as { id?: unknown }
    const change = typeof id === 'string' ? mine.find((c) => c.id === id) : mine.findLast((c) => !c.undone)
    if (!change) return failure(404, typeof id === 'string' ? 'no such change' : 'nothing to undo')
    if (change.undone) return failure(409, 'this change was already undone')
    const rows = change.operation === 'insert' ? change.after : change.before
    if (idsOf(rows).length !== rows.length) return failure(409, 'rows without an id column cannot be undone')
    const failed = await this.revert(req, change)
    if (failed) return failed
    change.undone = true
    await this.save()
    return json(change)
  }

  private async revert(req: Request, change: Change): Promise<Response | null> {
    const path = `/api/tooljet-db/proxy/${change.table}`
    const send = async (method: string, search: string, body?: unknown) => {
      const headers = new Headers(req.headers)
      headers.set(UNDO, '1')
      headers.set('content-type', 'application/json')
      headers.set(WORKSPACE, change.workspace)
      headers.delete('content-length')
      const target = new URL(`${path}${search}`, req.url)
      const res = await this.forward(
        new Request(target, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }),
        target,
      )
      return res.ok ? null : res
    }
    if (change.operation === 'insert') return send('DELETE', `?id=in.(${idsOf(change.after).join(',')})`)
    if (change.operation === 'delete') return send('POST', '', change.before)
    for (const { id, ...values } of change.before) {
      const failed = await send('PATCH', `?id=eq.${id}`, values)
      if (failed) return failed
    }
    return null
  }

  private async rows(req: Request, search: string): Promise<Row[]> {
    const headers = new Headers(req.headers)
    for (const name of ['content-type', 'content-length', 'prefer']) headers.delete(name)
    const target = new URL(`${new URL(req.url).pathname}${search}`, req.url)
    const res = await this.forward(new Request(target, { method: 'GET', headers }), target)
    return res.ok ? ((await res.json()) as Row[]) : []
  }

  private async workspaceOf(req: Request): Promise<string | null> {
    const target = new URL('/api/session', req.url)
    const res = await this.forward(new Request(target, { headers: req.headers }), target)
    if (!res.ok) return null
    return ((await res.json()) as { current_organization_id?: string }).current_organization_id ?? null
  }

  private async load(): Promise<Change[]> {
    this.log ??= existsSync(this.file) ? (JSON.parse(await readFile(this.file, 'utf8')) as Change[]) : []
    return this.log
  }

  private async append(change: Change): Promise<void> {
    const log = await this.load()
    log.push(change)
    const kept = log.filter((c) => c.workspace === change.workspace)
    if (kept.length > KEEP) log.splice(log.indexOf(kept[0]!), 1)
    await this.save()
  }

  private async save(): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true })
    await writeFile(`${this.file}.part`, JSON.stringify(this.log))
    await rename(`${this.file}.part`, this.file)
  }
}
