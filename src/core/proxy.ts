import type { Endpoint } from './types'
import { upstreamUrl } from './url'

interface ProxyEnvelope {
  url: string
  key?: string
  method: 'GET' | 'POST'
  payload?: Record<string, unknown>
}

/**
 * Every upstream call goes through the Worker so the browser never has to deal
 * with CORS. The Worker is a dumb forwarder: the target URL and key travel in
 * the envelope and are never stored server-side.
 */
export function proxyFetch(
  endpoint: Endpoint,
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Response> {
  return send(endpoint, {
    url: upstreamUrl(endpoint.baseUrl),
    method: 'POST',
    payload,
  }, signal)
}

/** Read-only request used by capability probes. */
export function proxyGet(
  endpoint: Endpoint,
  url: string,
  signal?: AbortSignal,
  authenticated = true,
): Promise<Response> {
  return send(endpoint, { url, method: 'GET' }, signal, authenticated)
}

function send(
  endpoint: Endpoint,
  envelope: Omit<ProxyEnvelope, 'key'>,
  signal?: AbortSignal,
  authenticated = true,
): Promise<Response> {
  return fetch('/api/proxy', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...envelope,
      key: authenticated ? endpoint.apiKey || undefined : undefined,
    }),
    signal,
  })
}
