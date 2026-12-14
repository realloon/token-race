function trimBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '')
}

export function joinUrl(baseUrl: string, path: string): string {
  const base = trimBaseUrl(baseUrl)
  const suffix = path.replace(/^\/+/, '')
  return suffix ? `${base}/${suffix}` : base
}

export function originOf(url: string): string | null {
  try {
    return new URL(url).origin
  } catch {
    return null
  }
}

export function upstreamUrl(baseUrl: string): string {
  return joinUrl(baseUrl, 'responses')
}
