import type { Endpoint, Measurement, RunConfig } from './types'
import {
  buildPayload,
  extractErrorMessage,
  parseUsage,
  parseStreamChunk,
} from './responses'
import { proxyFetch } from './proxy'
import { parseSse } from './sse'

const REQUEST_TIMEOUT_MS = 120_000

const PROGRESS_INTERVAL_MS = 150

interface RunCallbacks {
  signal?: AbortSignal
  onProgress?: (measurement: Measurement) => void
}

export async function runEndpoint(
  endpoint: Endpoint,
  config: RunConfig,
  callbacks: RunCallbacks = {},
): Promise<Measurement> {
  const measurement = createMeasurement()
  callbacks.onProgress?.({ ...measurement })

  await runRequest(endpoint, config, measurement, callbacks)
  return measurement
}

async function runRequest(
  endpoint: Endpoint,
  config: RunConfig,
  sample: Measurement,
  callbacks: RunCallbacks,
): Promise<void> {
  const signal = combineSignals(callbacks.signal)
  const start = performance.now()
  let lastEmit = 0

  const emit = (force = false) => {
    if (!force) {
      const now = performance.now()
      if (now - lastEmit < PROGRESS_INTERVAL_MS) return
      lastEmit = now
    }
    callbacks.onProgress?.({ ...sample })
  }

  try {
    const payload = buildPayload({
      model: endpoint.model,
      prompt: config.prompt,
      instructions: config.instructions,
      stream: config.stream,
    })

    const response = await proxyFetch(endpoint, payload, signal)

    if (!response.ok) {
      const detail = extractErrorMessage(await response.text())
      throw new Error(
        detail ? `HTTP ${response.status}: ${detail}` : `HTTP ${response.status}`,
      )
    }

    if (config.stream) {
      await readStream(response, sample, start, emit)
    } else {
      await readBody(response, sample)
    }

    sample.status = 'ok'
  } catch (error) {
    sample.status = 'error'
    sample.error = describeError(error, callbacks.signal)
  } finally {
    sample.totalMs = performance.now() - start
    if (sample.status === 'ok') finalizeRates(sample)
    emit(true)
  }
}

async function readStream(
  response: Response,
  sample: Measurement,
  start: number,
  emit: () => void,
): Promise<void> {
  if (!response.body) throw new Error('Response has no body')

  for await (const event of parseSse(response.body)) {
    if (event.data === '[DONE]') break

    const chunk = parseStreamChunk(event.data)

    if (chunk.error) throw new Error(chunk.error)

    if (chunk.usage) {
      sample.inputTokens = chunk.usage.inputTokens ?? sample.inputTokens
      sample.outputTokens = chunk.usage.outputTokens ?? sample.outputTokens
    }

    if (chunk.text) {
      sample.ttftMs ??= performance.now() - start
      emit()
    }

    if (chunk.done) break
  }
}

async function readBody(response: Response, sample: Measurement): Promise<void> {
  const body: unknown = await response.json()
  const usage = parseUsage(body)

  sample.inputTokens = usage?.inputTokens ?? null
  sample.outputTokens = usage?.outputTokens ?? null
}

function finalizeRates(sample: Measurement): void {
  const windowMs =
    sample.ttftMs != null ? sample.totalMs - sample.ttftMs : sample.totalMs
  const seconds = Math.max(windowMs, 1) / 1000

  if (sample.outputTokens != null && sample.outputTokens > 0) {
    sample.tokensPerSec = sample.outputTokens / seconds
  }
}

function combineSignals(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

function describeError(error: unknown, signal?: AbortSignal): string {
  if (signal?.aborted) return 'Cancelled'

  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return 'Request timed out'
    if (error.name === 'AbortError') return 'Request aborted'
    return error.message
  }

  return String(error)
}

function createMeasurement(): Measurement {
  return {
    status: 'running',
    ttftMs: null,
    totalMs: 0,
    inputTokens: null,
    outputTokens: null,
    tokensPerSec: null,
    error: null,
  }
}
