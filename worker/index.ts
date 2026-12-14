const MAX_BODY_BYTES = 1_000_000
const UPSTREAM_TIMEOUT_MS = 180_000

/**
 * The browser sends this envelope so the proxy stays generic: it knows nothing
 * about individual endpoints or their keys, only how to reach one upstream.
 */
interface ProxyRequest {
  url: string
  key?: string
  method?: string
  payload?: unknown
}

export default {
  async fetch(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/proxy') return proxy(request)
    if (pathname === '/api/health') return json({ ok: true })

    return new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler

async function proxy(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405, { allow: 'POST' })
  }

  const declaredLength = Number(request.headers.get('content-length') ?? 0)
  if (declaredLength > MAX_BODY_BYTES) {
    return json({ error: 'Request body too large' }, 413)
  }

  let body: ProxyRequest
  try {
    body = (await request.json()) as ProxyRequest
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }

  if (!isPlainObject(body)) {
    return json({ error: 'Request body must be a JSON object' }, 400)
  }

  let target: URL
  try {
    target = new URL(body?.url)
  } catch {
    return json({ error: 'Invalid target url' }, 400)
  }

  if (!isAllowedTarget(target)) {
    return json({ error: 'Only https targets are allowed' }, 400)
  }

  const method = body.method ?? (body.payload === undefined ? 'GET' : 'POST')
  if (method !== 'GET' && method !== 'POST') {
    return json({ error: 'Only GET and POST are allowed' }, 400, { allow: 'GET, POST' })
  }

  if (method === 'POST' && !isPlainObject(body.payload)) {
    return json({ error: 'payload must be a JSON object' }, 400)
  }

  const headers = new Headers()

  if (body.key) headers.set('authorization', `Bearer ${body.key}`)

  const streaming = method === 'POST' && isPlainObject(body.payload) && body.payload.stream === true
  headers.set('accept', streaming ? 'text/event-stream' : 'application/json')

  let requestBody: string | undefined
  if (method === 'POST') {
    headers.set('content-type', 'application/json')
    requestBody = JSON.stringify(body.payload)
  }

  let upstream: Response
  try {
    upstream = await fetch(target, {
      method,
      headers,
      body: requestBody,
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
  } catch (error) {
    return json({ error: describeError(error) }, 502)
  }

  const responseHeaders = new Headers({ 'cache-control': 'no-store' })

  const contentType = upstream.headers.get('content-type')
  if (contentType) responseHeaders.set('content-type', contentType)

  // Surface a few diagnostics that are useful when comparing endpoints.
  for (const name of [
    'x-request-id',
    'openai-processing-ms',
    'x-new-api-version',
  ]) {
    const value = upstream.headers.get(name)
    if (value) responseHeaders.set(name, value)
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  })
}

function isAllowedTarget(url: URL): boolean {
  if (url.username || url.password) return false
  if (url.protocol === 'https:') return true

  // Plain http is only tolerated for a locally hosted model server.
  const local = ['localhost', '127.0.0.1', '0.0.0.0']
  return url.protocol === 'http:' && local.includes(url.hostname)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return 'Upstream request timed out'
    }
    return error.message
  }
  return String(error)
}

function json(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extraHeaders },
  })
}
