import type {
  CapabilityResult,
  Endpoint,
  EndpointResult,
  RunConfig,
  TestMode,
} from './types'

const ENDPOINTS_KEY = 'token-race:endpoints'
const CONFIG_KEY = 'token-race:config'
const MODE_KEY = 'token-race:mode'
const RESULTS_KEY = 'token-race:results'
const CAPABILITY_RESULTS_KEY = 'token-race:capability-results'

const DEFAULT_CONFIG: RunConfig = {
  prompt: 'Count from 1 to 40, separated by single spaces. Output only the numbers.',
  instructions: '',
  stream: true,
}

export function loadEndpoints(): Endpoint[] {
  const raw = localStorage.getItem(ENDPOINTS_KEY)
  return raw ? (JSON.parse(raw) as Endpoint[]) : []
}

export function saveEndpoints(endpoints: Endpoint[]): void {
  localStorage.setItem(ENDPOINTS_KEY, JSON.stringify(endpoints))
}

export function loadConfig(): RunConfig {
  const raw = localStorage.getItem(CONFIG_KEY)
  return raw ? (JSON.parse(raw) as RunConfig) : { ...DEFAULT_CONFIG }
}

export function saveConfig(config: RunConfig): void {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config))
}

export function loadMode(): TestMode {
  return localStorage.getItem(MODE_KEY) === 'capabilities'
    ? 'capabilities'
    : 'model'
}

export function saveMode(mode: TestMode): void {
  localStorage.setItem(MODE_KEY, mode)
}

export function loadModelResults(): EndpointResult[] {
  return loadResultArray<EndpointResult>(RESULTS_KEY)
}

export function saveModelResults(results: EndpointResult[]): void {
  saveResultArray(RESULTS_KEY, results)
}

export function loadCapabilityResults(): CapabilityResult[] {
  return loadResultArray<CapabilityResult>(CAPABILITY_RESULTS_KEY)
}

export function saveCapabilityResults(results: CapabilityResult[]): void {
  saveResultArray(CAPABILITY_RESULTS_KEY, results)
}

function loadResultArray<T>(key: string): T[] {
  const raw = localStorage.getItem(key)
  if (!raw) return []

  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function saveResultArray(key: string, results: unknown[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(results))
  } catch {
    // Results are best-effort saved; the in-memory state is still valid.
  }
}

export function createEndpoint(): Endpoint {
  return {
    id: crypto.randomUUID(),
    name: '',
    baseUrl: '',
    apiKey: '',
    model: '',
  }
}
