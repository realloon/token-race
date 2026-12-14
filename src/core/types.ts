/** Persisted only in localStorage. */
export interface Endpoint {
  id: string
  name: string
  baseUrl: string
  apiKey: string
  model: string
}

export interface RunConfig {
  prompt: string
  /** Sent to the Responses API as the `instructions` field. */
  instructions: string
  stream: boolean
}

export type TestMode = 'model' | 'capabilities'

export type CapabilityStatus =
  | 'running'
  | 'supported'
  | 'absent'
  | 'denied'
  | 'blocked'
  | 'unknown'
  | 'error'
  | 'cancelled'

export interface CapabilityCheck {
  id: string
  label: string
  status: CapabilityStatus
  summary: string | null
  detail: string | null
  url: string | null
}

type MeasurementStatus = 'running' | 'ok' | 'error'

export interface Measurement {
  status: MeasurementStatus
  /** Time until the first content token. Null when not streaming. */
  ttftMs: number | null
  totalMs: number
  inputTokens: number | null
  outputTokens: number | null
  tokensPerSec: number | null
  error: string | null
}

export type RunStatus = 'running' | 'done' | 'cancelled'

export type ResultEndpoint = Omit<Endpoint, 'apiKey'>

export interface EndpointResult {
  endpoint: ResultEndpoint
  stream: boolean
  status: RunStatus
  sample: Measurement | null
  error: string | null
}

export interface CapabilityResult {
  endpoint: ResultEndpoint
  status: RunStatus
  checks: CapabilityCheck[]
  error: string | null
}
