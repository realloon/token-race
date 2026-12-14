interface SseEvent {
  event: string | null
  data: string
}

const BOUNDARY = /\r?\n\r?\n/

/**
 * Incremental `text/event-stream` parser. Yields one event per blank-line
 * terminated block, tolerating CRLF, comment lines and a stream that ends
 * without a trailing blank line.
 */
export async function* parseSse(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<SseEvent> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()

      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })

      let boundary = BOUNDARY.exec(buffer)
      while (boundary) {
        const block = buffer.slice(0, boundary.index)
        buffer = buffer.slice(boundary.index + boundary[0].length)

        const event = parseBlock(block)
        if (event) yield event

        boundary = BOUNDARY.exec(buffer)
      }

      if (done) break
    }

    const tail = parseBlock(buffer)
    if (tail) yield tail
  } finally {
    try {
      await reader.cancel()
    } catch {
      // The stream was already closed or cancelled.
    }
  }
}

function parseBlock(block: string): SseEvent | null {
  if (!block.trim()) return null

  let event: string | null = null
  const data: string[] = []

  for (const line of block.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue

    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)

    if (field === 'data') data.push(value)
    else if (field === 'event') event = value
  }

  if (!data.length) return null
  return { event, data: data.join('\n') }
}
