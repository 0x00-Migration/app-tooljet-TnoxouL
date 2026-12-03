import type { Server, ServerWebSocket, WebSocketHandler } from 'bun'

type Message = string | ArrayBuffer | Uint8Array

export interface Link {
  readonly upstream: WebSocket
  readonly pending: Message[]
}

export const isUpgrade = (req: Request) => req.headers.get('upgrade')?.toLowerCase() === 'websocket'

export function relay(req: Request, server: Server, target: string): Response | undefined {
  const cookie = req.headers.get('cookie')
  const upstream = new WebSocket(target, { headers: cookie ? { cookie } : {} })
  upstream.binaryType = 'arraybuffer'
  if (server.upgrade(req, { data: { upstream, pending: [] } satisfies Link })) return undefined
  upstream.close()
  return new Response('WebSocket upgrade failed', { status: 400 })
}

export const relayHandler: WebSocketHandler<Link> = {
  open(ws: ServerWebSocket<Link>) {
    const { upstream, pending } = ws.data
    upstream.onmessage = (event) => ws.send(event.data as Message)
    upstream.onclose = () => ws.close()
    upstream.onopen = () => {
      for (const message of pending.splice(0)) upstream.send(message)
    }
  },
  message(ws, message) {
    const { upstream, pending } = ws.data
    if (upstream.readyState === WebSocket.OPEN) upstream.send(message)
    else pending.push(message)
  },
  close(ws) {
    ws.data.upstream.close()
  },
}
