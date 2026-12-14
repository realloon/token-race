import { asNumber, asRecord, asString } from './json'

interface Usage {
  inputTokens: number | null
  outputTokens: number | null
}

interface ParsedChunk {
  text: string
  usage: Usage | null
  done: boolean
  error: string | null
}

interface PayloadArgs {
  model: string
  prompt: string
  instructions?: string
  stream: boolean
}

const EMPTY_CHUNK: ParsedChunk = {
  text: '',
  usage: null,
  done: false,
  error: null,
}

export function buildPayload(args: PayloadArgs): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    model: args.model,
    input: [{ role: 'user', content: args.prompt }],
    stream: args.stream,
  }

  if (args.instructions?.trim()) {
    payload.instructions = args.instructions
  }

  return payload
}

export function parseUsage(body: unknown): Usage | null {
  return usageOf(asRecord(body)?.usage)
}

export function parseStreamChunk(data: string): ParsedChunk {
  let parsed: unknown
  try {
    parsed = JSON.parse(data)
  } catch {
    return EMPTY_CHUNK
  }

  const record = asRecord(parsed)
  if (!record) return EMPTY_CHUNK

  const type = asString(record.type) ?? ''

  switch (type) {
    case 'response.output_text.delta':
      return { ...EMPTY_CHUNK, text: asString(record.delta) ?? '' }

    case 'response.completed':
    case 'response.incomplete':
      return {
        ...EMPTY_CHUNK,
        done: true,
        usage: usageOf(asRecord(record.response)?.usage),
      }

    case 'response.failed':
      return {
        ...EMPTY_CHUNK,
        done: true,
        error: errorMessage(asRecord(record.response)?.error),
      }

    case 'error':
      return { ...EMPTY_CHUNK, error: asString(record.message) ?? 'Stream error' }

    default:
      return EMPTY_CHUNK
  }
}

export function extractErrorMessage(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''

  try {
    const record = asRecord(JSON.parse(trimmed))
    const error = record?.error
    const message = asString(error) ?? asString(asRecord(error)?.message)
    if (message) return message
  } catch {
    // Not JSON.
  }

  return trimmed.slice(0, 300)
}

function usageOf(value: unknown): Usage | null {
  const usage = asRecord(value)
  if (!usage) return null

  const input = asNumber(usage.input_tokens)
  const output = asNumber(usage.output_tokens)

  if (input == null && output == null) return null
  return { inputTokens: input, outputTokens: output }
}

function errorMessage(value: unknown): string {
  const record = asRecord(value)
  if (!record) return asString(value) ?? 'Unknown error'

  return asString(record.message) ?? 'Unknown error'
}
