import { asNumber, asRecord, asString } from './json'
import { proxyGet } from './proxy'
import { extractErrorMessage } from './responses'
import type { CapabilityCheck, CapabilityStatus, Endpoint } from './types'
import { joinUrl, originOf } from './url'

const PROBE_TIMEOUT_MS = 20_000
const DETAIL_LIMIT = 2_000

interface FetchResult {
  ok: boolean
  status: number
  body: unknown
  text: string
  message: string
  url: string
  headers: Headers
}

interface ProbeContext {
  endpoint: Endpoint
  signal?: AbortSignal
  get(url: string, authenticated?: boolean): Promise<FetchResult>
}

interface ProbeOutcome {
  status: Exclude<CapabilityStatus, 'running'>
  summary: string | null
  detail?: string | null
  url?: string | null
}

interface ProbeCallbacks {
  signal?: AbortSignal
  onProgress?: (checks: CapabilityCheck[]) => void
}

interface CapabilityDefinition {
  id: string
  label: string
  probe(context: ProbeContext): Promise<ProbeOutcome>
}

interface TokenUsage {
  name: string | null
  granted: number | null
  used: number | null
  available: number | null
  unlimited: boolean
  expiresAt: number | null
  modelLimitsEnabled: boolean
}

interface DisplaySettings {
  quotaPerUnit: number | null
  displayInCurrency: boolean | null
  quotaDisplayType: string | null
  usdExchangeRate: number | null
}

interface Sub2ApiSettings {
  siteName: string | null
  siteSubtitle: string | null
  version: string | null
}

type AttemptResult =
  | { kind: 'missing' }
  | { kind: 'denied'; message: string }
  | { kind: 'unknown'; message: string }
  | { kind: 'error'; message: string }

interface AttemptFailure {
  url: string
  result: AttemptResult
}

const DEFINITIONS: CapabilityDefinition[] = [
  { id: 'panel', label: 'Panel', probe: probePanel },
  { id: 'models', label: 'Models', probe: probeModels },
  { id: 'quota', label: 'Quota', probe: probeQuota },
]

export function pendingCapabilities(): CapabilityCheck[] {
  return DEFINITIONS.map(definition => ({
    id: definition.id,
    label: definition.label,
    status: 'running',
    summary: null,
    detail: null,
    url: null,
  }))
}

export async function runCapabilities(
  endpoint: Endpoint,
  callbacks: ProbeCallbacks = {},
): Promise<CapabilityCheck[]> {
  const cache = new Map<string, Promise<FetchResult>>()
  const context: ProbeContext = {
    endpoint,
    signal: callbacks.signal,
    get: (url, authenticated = true) => {
      const key = `${authenticated ? 'auth' : 'anon'} ${url}`
      let pending = cache.get(key)
      if (!pending) {
        pending = getJson(endpoint, url, callbacks.signal, authenticated)
        cache.set(key, pending)
      }
      return pending
    },
  }

  const checks = pendingCapabilities()
  callbacks.onProgress?.(cloneChecks(checks))

  await Promise.all(
    DEFINITIONS.map(async (definition, index) => {
      let outcome = await safeProbe(definition, context)

      if (callbacks.signal?.aborted && outcome.status !== 'supported') {
        outcome = { status: 'cancelled', summary: 'Cancelled', url: outcome.url }
      }

      checks[index] = {
        id: definition.id,
        label: definition.label,
        status: outcome.status,
        summary: outcome.summary,
        detail: outcome.detail ? truncateText(outcome.detail, DETAIL_LIMIT) : null,
        url: outcome.url ?? null,
      }
      callbacks.onProgress?.(cloneChecks(checks))
    }),
  )

  return cloneChecks(checks)
}

async function safeProbe(
  definition: CapabilityDefinition,
  context: ProbeContext,
): Promise<ProbeOutcome> {
  try {
    return await definition.probe(context)
  } catch (error) {
    return {
      status: 'error',
      summary: 'Probe failed',
      detail: describeError(error, context.signal),
    }
  }
}

async function probeModels(context: ProbeContext): Promise<ProbeOutcome> {
  const url = joinUrl(context.endpoint.baseUrl, 'models')
  const response = await context.get(url)

  if (!response.ok) {
    const outcome = requestFailure(response)
    return outcome.status === 'absent'
      ? { ...outcome, summary: 'not supported' }
      : outcome
  }

  const models = parseOpenAIModels(response.body)
  if (!models) {
    if (looksLikeHtml(response)) {
      return {
        status: 'absent',
        summary: 'not supported',
        detail: 'Response was HTML, not JSON',
        url,
      }
    }
    return {
      status: 'unknown',
      summary: 'HTTP 200 (unrecognized response)',
      detail: response.text,
      url,
    }
  }

  return {
    status: 'supported',
    summary: 'supported',
    detail: null,
    url,
  }
}

async function probeQuota(context: ProbeContext): Promise<ProbeOutcome> {
  const origin = originOf(context.endpoint.baseUrl)
  if (!origin) {
    return { status: 'error', summary: 'Invalid base URL' }
  }

  const failures: AttemptFailure[] = []
  const recordFailure = (url: string, result: AttemptResult): void => {
    failures.push({ url, result })
  }

  const settings = await readDisplaySettings(context, origin)

  // New API adds a token-scoped usage endpoint on top of the One API billing
  // compatibility routes. It is the most accurate quota source.
  {
    const url = joinUrl(origin, 'api/usage/token')
    const response = await context.get(url)
    const usage = response.ok ? parseTokenUsage(response.body) : null

    if (usage) {
      return {
        status: 'supported',
        summary: formatTokenUsageSummary(usage, settings),
        detail: formatTokenUsageDetail(usage, settings),
        url,
      }
    }

    recordFailure(url, toAttemptResult(response))
  }

  // Sub2API exposes per-key quota, subscription windows, and today/total
  // usage at /v1/usage.
  {
    const url = joinUrl(context.endpoint.baseUrl, 'usage')
    const response = await context.get(url)
    const usage = response.ok ? parseSub2ApiUsage(response.body) : null

    if (usage) {
      return {
        status: 'supported',
        summary: usage,
        detail: response.text,
        url,
      }
    }

    recordFailure(url, toAttemptResult(response))
  }

  // One API and New API expose the OpenAI billing compatibility routes.
  {
    const url = joinUrl(context.endpoint.baseUrl, 'dashboard/billing/subscription')
    const response = await context.get(url)
    const limit = response.ok ? parseSubscriptionLimit(response.body) : null

    if (limit != null) {
      const usageUrl = billingUsageUrl(context.endpoint.baseUrl)
      const usage = await context.get(usageUrl)
      const used = usage.ok ? parseUsageUsd(usage.body) : null

      if (used != null) {
        return {
          status: 'supported',
          summary: `${money(limit - used)} remaining`,
          detail: `limit ${money(limit)} · used ${money(used)}`,
          url,
        }
      }

      return {
        status: 'supported',
        summary: `${money(limit)} limit`,
        detail: usage.ok
          ? 'Usage endpoint responded with an unrecognized shape.'
          : `Usage endpoint: ${requestFailure(usage).summary}`,
        url,
      }
    }

    recordFailure(url, toAttemptResult(response))
  }

  return summarizeFailures(
    failures,
    'No relay usage or billing endpoint responded',
    origin,
  )
}

async function probePanel(context: ProbeContext): Promise<ProbeOutcome> {
  const origin = originOf(context.endpoint.baseUrl)
  if (!origin) {
    return { status: 'error', summary: 'Invalid base URL' }
  }

  const statusUrl = joinUrl(origin, 'api/status')
  const statusResponse = await context.get(statusUrl, false)
  let statusOutcome: ProbeOutcome | null = null

  if (statusResponse.ok) {
    const data = readStatusData(statusResponse.body)
    if (data) {
      const platform = detectPlatform(data, statusResponse.headers)
      const systemName = asString(data.system_name)
      const version = asString(data.version)
      const name = platform ?? systemName ?? 'One API / New API'

      return {
        status: 'supported',
        summary: version ? `${name} ${version}` : name,
        detail: formatPanelDetail(data),
        url: statusUrl,
      }
    }

    statusOutcome = looksLikeHtml(statusResponse)
      ? {
          status: 'absent',
          summary: 'not found',
          detail: 'Response was HTML, not JSON',
          url: statusUrl,
        }
      : {
          status: 'unknown',
          summary: 'HTTP 200 (unrecognized response)',
          detail: statusResponse.text,
          url: statusUrl,
        }
  } else {
    statusOutcome = requestFailure(statusResponse)
  }

  // Sub2API does not expose the One API / New API status route. It publishes
  // its deployment name and version through the public settings endpoint.
  const settingsUrl = joinUrl(origin, 'api/v1/settings/public')
  const settingsResponse = await context.get(settingsUrl, false)

  if (settingsResponse.ok) {
    const settings = parseSub2ApiSettings(settingsResponse.body)
    if (settings) {
      return {
        status: 'supported',
        summary: settings.version ? `Sub2API ${settings.version}` : 'Sub2API',
        detail: formatSub2ApiSettingsDetail(settings),
        url: settingsUrl,
      }
    }

    if (looksLikeHtml(settingsResponse)) {
      return (
        statusOutcome ?? { status: 'absent', summary: 'not found', url: settingsUrl }
      )
    }

    if (statusOutcome?.status === 'unknown') return statusOutcome

    return {
      status: 'unknown',
      summary: 'HTTP 200 (unrecognized response)',
      detail: settingsResponse.text,
      url: settingsUrl,
    }
  }

  const settingsOutcome = requestFailure(settingsResponse)
  if (statusOutcome?.status === 'unknown') return statusOutcome
  if (
    statusOutcome &&
    statusOutcome.status !== 'absent' &&
    settingsOutcome.status === 'absent'
  ) {
    return statusOutcome
  }
  return settingsOutcome
}

function parseOpenAIModels(body: unknown): string[] | null {
  const record = asRecord(body)
  if (!record) return null

  const raw = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : null
  if (!raw) return null

  const ids = raw
    .map(item => {
      if (typeof item === 'string') return item
      const model = asRecord(item)
      return asString(model?.id) ?? asString(model?.name) ?? ''
    })
    .filter(Boolean)

  if (raw.length && !ids.length) return null
  return ids
}

function parseSub2ApiUsage(body: unknown): string | null {
  const record = asRecord(body)
  if (!record) return null

  const mode = asString(record.mode) ?? asString(record.Mode)
  const quota = asRecord(record.quota)
  const subscription = asRecord(record.subscription)
  const usage = asRecord(record.usage)
  const unit = asString(record.unit) ?? asString(record.Unit)
  const planName =
    asString(record.planName) ??
    asString(record.plan_name) ??
    asString(record.name)
  const remaining =
    toNumber(record.remaining) ??
    toNumber(record.Remaining) ??
    toNumber(record.balance) ??
    toNumber(record.Balance)

  if (
    !mode &&
    !quota &&
    !subscription &&
    !usage &&
    remaining == null &&
    !planName
  ) {
    return null
  }

  if (remaining != null) {
    return `${formatUnitAmount(remaining, unit)} remaining`
  }

  if (quota) {
    const quotaRemaining =
      toNumber(quota.remaining) ?? toNumber(quota.available)
    if (quotaRemaining != null) {
      return `${formatUnitAmount(quotaRemaining, unit)} remaining`
    }

    const limit = toNumber(quota.limit) ?? toNumber(quota.total)
    const used = toNumber(quota.used)
    if (limit != null && used != null) {
      return `${formatUnitAmount(limit - used, unit)} remaining`
    }
  }

  const window = subscription ? pickSubscriptionWindow(subscription) : null
  if (window) {
    return `${window.label} ${formatUnitAmount(window.used, unit)} / ${formatUnitAmount(window.limit, unit)}`
  }

  if (planName) return `${planName}${mode ? ` · ${mode}` : ''}`
  if (mode) return mode
  if (usage) return 'usage available'
  return null
}

interface SubscriptionWindow {
  label: string
  used: number
  limit: number
}

function pickSubscriptionWindow(
  subscription: Record<string, unknown>,
): SubscriptionWindow | null {
  const windows = [
    ['Daily', 'daily'],
    ['Weekly', 'weekly'],
    ['Monthly', 'monthly'],
  ] as const

  for (const [label, key] of windows) {
    const nested = asRecord(subscription[key])
    const limit =
      toNumber(subscription[`${key}_limit_usd`]) ??
      toNumber(nested?.limit_usd) ??
      toNumber(nested?.limit)
    const used =
      toNumber(subscription[`${key}_usage_usd`]) ??
      toNumber(nested?.usage_usd) ??
      toNumber(nested?.usage)

    if (limit != null && used != null) return { label, used, limit }
  }

  return null
}

function parseSub2ApiSettings(body: unknown): Sub2ApiSettings | null {
  const root = asRecord(body)
  if (!root || root.success === false) return null

  const data = asRecord(root.data) ?? root
  const siteName = asString(data.site_name) ?? asString(data.siteName)
  const siteSubtitle =
    asString(data.site_subtitle) ?? asString(data.siteSubtitle)
  if (!siteName && !siteSubtitle) return null

  return {
    siteName,
    siteSubtitle,
    version:
      asString(data.version) ??
      asString(data.server_version) ??
      asString(data.serverVersion),
  }
}

function formatSub2ApiSettingsDetail(settings: Sub2ApiSettings): string | null {
  const selected: Record<string, unknown> = {}
  if (settings.siteName) selected.site_name = settings.siteName
  if (settings.siteSubtitle) selected.site_subtitle = settings.siteSubtitle
  if (settings.version) selected.version = settings.version

  return Object.keys(selected).length
    ? JSON.stringify(selected, null, 2)
    : null
}

function parseTokenUsage(body: unknown): TokenUsage | null {
  const root = asRecord(body)
  if (!root || root.success === false) return null

  const data = asRecord(root.data)
  if (!data || asString(data.object) !== 'token_usage') return null

  const granted = toNumber(data.total_granted)
  const used = toNumber(data.total_used)
  const available = toNumber(data.total_available)
  if (granted == null && used == null && available == null) return null

  return {
    name: asString(data.name),
    granted,
    used,
    available,
    unlimited: asBoolean(data.unlimited_quota) === true,
    expiresAt: toNumber(data.expires_at),
    modelLimitsEnabled: asBoolean(data.model_limits_enabled) === true,
  }
}

function formatTokenUsageSummary(
  usage: TokenUsage,
  settings: DisplaySettings | null,
): string {
  if (usage.unlimited) return 'unlimited'

  const amount =
    usage.available != null
      ? formatQuotaAmount(usage.available, settings)
      : 'quota'

  return `${amount} available`
}

function formatTokenUsageDetail(
  usage: TokenUsage,
  settings: DisplaySettings | null,
): string | null {
  const lines: string[] = []

  if (usage.name) lines.push(`token ${usage.name}`)
  if (usage.unlimited) lines.push('unlimited quota')
  if (usage.granted != null) {
    lines.push(`granted ${formatQuotaAmount(usage.granted, settings)}`)
  }
  if (usage.used != null) {
    lines.push(`used ${formatQuotaAmount(usage.used, settings)}`)
  }
  if (usage.available != null) {
    lines.push(`available ${formatQuotaAmount(usage.available, settings)}`)
  }
  if (usage.expiresAt != null && usage.expiresAt > 0) {
    lines.push(`expires ${new Date(usage.expiresAt * 1000).toISOString()}`)
  }
  if (usage.modelLimitsEnabled) lines.push('model limits enabled')

  return lines.length ? lines.join('\n') : null
}

function formatQuotaAmount(
  quota: number,
  settings: DisplaySettings | null,
): string {
  if (!settings) return `${formatNumber(quota)} quota`
  if (settings.displayInCurrency === false) {
    return `${formatNumber(quota)} quota`
  }

  const perUnit = settings.quotaPerUnit
  if (perUnit == null || perUnit <= 0) {
    return `${formatNumber(quota)} quota`
  }

  const type = (settings.quotaDisplayType ?? '').toUpperCase()
  if (type === 'TOKENS' || type === 'CUSTOM') {
    return `${formatNumber(quota)} quota`
  }

  if (type === 'CNY') {
    const rate = settings.usdExchangeRate ?? 1
    return `CNY ${((quota / perUnit) * rate).toFixed(2)}`
  }

  return money(quota / perUnit)
}

function formatUnitAmount(value: number, unit: string | null): string {
  const normalized = (unit ?? 'USD').toUpperCase()
  if (normalized === 'USD') return money(value)
  if (normalized === 'CNY' || normalized === 'RMB') {
    return `CNY ${value.toFixed(2)}`
  }
  if (normalized === 'TOKENS') return `${formatNumber(value)} tokens`
  return `${formatNumber(value)} ${unit ?? 'units'}`
}

async function readDisplaySettings(
  context: ProbeContext,
  origin: string,
): Promise<DisplaySettings | null> {
  const response = await context.get(joinUrl(origin, 'api/status'), false)
  if (!response.ok) return null

  const data = readStatusData(response.body)
  if (!data) return null

  return {
    quotaPerUnit: toNumber(data.quota_per_unit),
    displayInCurrency: asBoolean(data.display_in_currency),
    quotaDisplayType: asString(data.quota_display_type),
    usdExchangeRate: toNumber(data.usd_exchange_rate),
  }
}

function readStatusData(body: unknown): Record<string, unknown> | null {
  const root = asRecord(body)
  if (!root || root.success === false) return null
  return asRecord(root.data)
}

function detectPlatform(
  data: Record<string, unknown>,
  headers: Headers,
): 'One API' | 'New API' | null {
  const systemName = (asString(data.system_name) ?? '').toLowerCase()

  if (
    headers.get('x-new-api-version') ||
    asString(data.quota_display_type) ||
    toNumber(data.usd_exchange_rate) != null ||
    asString(data.custom_currency_symbol)
  ) {
    return 'New API'
  }

  if (systemName.includes('new api') || systemName.includes('newapi')) {
    return 'New API'
  }

  if (systemName.includes('one api') || systemName.includes('oneapi')) {
    return 'One API'
  }

  return null
}

function formatPanelDetail(data: Record<string, unknown>): string | null {
  const keys = [
    'version',
    'system_name',
    'quota_per_unit',
    'display_in_currency',
    'quota_display_type',
    'usd_exchange_rate',
    'custom_currency_symbol',
  ]
  const selected: Record<string, unknown> = {}

  for (const key of keys) {
    if (data[key] !== undefined) selected[key] = data[key]
  }

  return Object.keys(selected).length
    ? JSON.stringify(selected, null, 2)
    : null
}

function parseSubscriptionLimit(body: unknown): number | null {
  const record = asRecord(body)
  if (!record) return null
  return toNumber(record.hard_limit_usd) ?? toNumber(record.hard_limit)
}

function parseUsageUsd(body: unknown): number | null {
  const total = toNumber(asRecord(body)?.total_usage)
  return total == null ? null : total / 100
}

function billingUsageUrl(base: string): string {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  const start = `${year}-${month}-01`
  const end = `${year}-${month}-${day}`
  return joinUrl(
    base,
    `dashboard/billing/usage?start_date=${start}&end_date=${end}`,
  )
}

async function getJson(
  endpoint: Endpoint,
  url: string,
  signal?: AbortSignal,
  authenticated = true,
): Promise<FetchResult> {
  const requestSignal = combineSignals(signal)

  try {
    const response = await proxyGet(endpoint, url, requestSignal, authenticated)
    const text = await response.text()

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        body: null,
        text,
        message: extractErrorMessage(text),
        url,
        headers: response.headers,
      }
    }

    let body: unknown = null
    if (text.trim()) {
      try {
        body = JSON.parse(text)
      } catch {
        body = null
      }
    }

    return {
      ok: true,
      status: response.status,
      body,
      text,
      message: '',
      url,
      headers: response.headers,
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: null,
      text: '',
      message: describeError(error, signal),
      url,
      headers: new Headers(),
    }
  }
}

function requestFailure(response: FetchResult): ProbeOutcome {
  if (response.message === 'Cancelled') {
    return { status: 'cancelled', summary: 'Cancelled', url: response.url }
  }

  const blocked = quotaBlockMessage(response)
  if (blocked) {
    return {
      status: 'blocked',
      summary: blocked,
      detail: httpMessage(response),
      url: response.url,
    }
  }

  if (response.status === 401 || response.status === 403) {
    return {
      status: 'denied',
      summary: 'Authentication failed',
      detail: httpMessage(response),
      url: response.url,
    }
  }

  if (isMissingStatus(response.status)) {
    return {
      status: 'absent',
      summary: 'not found',
      detail: httpMessage(response),
      url: response.url,
    }
  }

  return {
    status: 'error',
    summary: response.status ? `HTTP ${response.status}` : 'Request failed',
    detail: response.message || null,
    url: response.url,
  }
}

function quotaBlockMessage(response: FetchResult): string | null {
  const text = `${response.message}\n${response.text.slice(0, 2000)}`.toLowerCase()
  if (text.includes('insufficient_balance') || text.includes('insufficient balance')) {
    return 'Insufficient balance'
  }
  if (text.includes('insufficient_quota') || text.includes('insufficient quota')) {
    return 'Quota exhausted'
  }
  return null
}

function toAttemptResult(response: FetchResult): AttemptResult {
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      return { kind: 'denied', message: httpMessage(response) }
    }
    if (isMissingStatus(response.status)) return { kind: 'missing' }
    return {
      kind: 'error',
      message: response.status ? httpMessage(response) : response.message,
    }
  }

  if (response.body == null) {
    if (looksLikeHtml(response)) return { kind: 'missing' }
    return { kind: 'unknown', message: 'Response is not valid JSON' }
  }

  return {
    kind: 'unknown',
    message: 'HTTP 200 but response shape is not recognized',
  }
}

function summarizeFailures(
  failures: AttemptFailure[],
  absentSummary: string,
  fallbackUrl: string,
): ProbeOutcome {
  const detail = failures
    .map(({ url, result }) => `${describeAttempt(result)} ${url}`)
    .join('\n')

  const denied = failures.find(failure => failure.result.kind === 'denied')
  if (denied) {
    return {
      status: 'denied',
      summary: 'Authentication failed',
      detail,
      url: denied.url,
    }
  }

  const unknown = failures.find(failure => failure.result.kind === 'unknown')
  if (unknown) {
    return {
      status: 'unknown',
      summary: 'Endpoint responded, shape not recognized',
      detail,
      url: unknown.url,
    }
  }

  const failed = failures.find(failure => failure.result.kind === 'error')
  if (failed) {
    return {
      status: 'error',
      summary: 'Probe failed',
      detail,
      url: failed.url,
    }
  }

  return {
    status: 'absent',
    summary: absentSummary,
    detail,
    url: fallbackUrl,
  }
}

function isMissingStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 501
}

function looksLikeHtml(response: FetchResult): boolean {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
  if (contentType.includes('text/html')) return true

  const head = response.text.trimStart().slice(0, 32).toLowerCase()
  return head.startsWith('<!doctype html') || head.startsWith('<html')
}

function httpMessage(response: FetchResult): string {
  return response.message
    ? `HTTP ${response.status}: ${response.message}`
    : `HTTP ${response.status}`
}

function describeAttempt(result: AttemptResult): string {
  switch (result.kind) {
    case 'missing':
      return 'not found'
    case 'denied':
      return `denied: ${result.message}`
    case 'unknown':
      return `unrecognized: ${result.message}`
    case 'error':
      return `error: ${result.message}`
  }
}

function combineSignals(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(PROBE_TIMEOUT_MS)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

function describeError(error: unknown, signal?: AbortSignal): string {
  if (signal?.aborted) return 'Cancelled'
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return 'Request timed out'
    }
    return error.message
  }
  return String(error)
}

function toNumber(value: unknown): number | null {
  const direct = asNumber(value)
  if (direct != null) return direct
  const text = asString(value)
  if (!text || !text.trim()) return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null
}

function formatNumber(value: number): string {
  return value.toLocaleString('en-US')
}

function money(value: number): string {
  return `$${value.toFixed(2)}`
}

function truncateText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function cloneChecks(checks: CapabilityCheck[]): CapabilityCheck[] {
  return checks.map(check => ({ ...check }))
}
