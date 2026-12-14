import { computed, reactive, ref, watch } from 'vue'
import { pendingCapabilities, runCapabilities } from '@/core/capabilities'
import type {
  CapabilityResult,
  Endpoint,
  EndpointResult,
  ResultEndpoint,
  RunConfig,
} from '@/core/types'
import { runEndpoint } from '@/core/runner'
import {
  loadCapabilityResults,
  loadConfig,
  loadEndpoints,
  loadModelResults,
  saveCapabilityResults,
  saveConfig,
  saveEndpoints,
  saveModelResults,
} from '@/core/storage'

export function useBench() {
  const endpoints = ref<Endpoint[]>(loadEndpoints())
  const config = reactive<RunConfig>(loadConfig())
  const selectedIds = ref<string[]>(endpoints.value.map(endpoint => endpoint.id))
  const results = ref<EndpointResult[]>(loadModelResults())
  const capabilityResults = ref<CapabilityResult[]>(
    loadCapabilityResults(),
  )
  const running = ref(false)
  const probing = ref(false)

  let controller: AbortController | null = null

  // Deleting an endpoint must not leave a dangling selection behind.
  watch(
    endpoints,
    list => {
      const live = new Set(list.map(endpoint => endpoint.id))
      selectedIds.value = selectedIds.value.filter(id => live.has(id))
      saveEndpoints(list)
    },
    { deep: true },
  )

  watch(config, value => saveConfig({ ...value }), { deep: true })

  const busy = computed(() => running.value || probing.value)
  const canStart = computed(
    () => !busy.value && selectedIds.value.length > 0,
  )
  const canRun = canStart
  const canProbe = canStart

  function toggle(id: string): void {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter(value => value !== id)
      : [...selectedIds.value, id]
  }

  function replaceEndpoints(list: Endpoint[]): void {
    const known = new Set(endpoints.value.map(endpoint => endpoint.id))
    const added = list
      .filter(endpoint => !known.has(endpoint.id))
      .map(endpoint => endpoint.id)

    endpoints.value = list
    selectedIds.value = [
      ...selectedIds.value.filter(id => list.some(endpoint => endpoint.id === id)),
      ...added,
    ]
  }

  function clearResults(): void {
    if (busy.value) return
    results.value = []
    saveModelResults(results.value)
  }

  function clearCapabilities(): void {
    if (busy.value) return
    capabilityResults.value = []
    saveCapabilityResults(capabilityResults.value)
  }

  function cancel(): void {
    controller?.abort()
  }

  function selectedEndpoints(): Endpoint[] {
    return endpoints.value.filter(endpoint =>
      selectedIds.value.includes(endpoint.id),
    )
  }

  function snapshotEndpoint(endpoint: Endpoint): ResultEndpoint {
    return {
      id: endpoint.id,
      name: endpoint.name,
      baseUrl: endpoint.baseUrl,
      model: endpoint.model,
    }
  }

  async function run(): Promise<void> {
    if (busy.value) return

    const targets = selectedEndpoints()
    if (!targets.length) return

    running.value = true
    controller = new AbortController()
    const signal = controller.signal
    const snapshot: RunConfig = { ...config }

    results.value = targets.map(
      (endpoint): EndpointResult => ({
        endpoint: snapshotEndpoint(endpoint),
        stream: snapshot.stream,
        status: 'running',
        sample: null,
        error: null,
      }),
    )

    await Promise.allSettled(
      targets.map(async (target, index) => {
        const result = results.value[index]
        if (!result) return

        try {
          result.sample = await runEndpoint(target, snapshot, {
            signal,
            onProgress: value => {
              result.sample = value
            },
          })
        } catch (error) {
          result.error = error instanceof Error ? error.message : String(error)
        } finally {
          result.status = signal.aborted ? 'cancelled' : 'done'
        }
      }),
    )

    running.value = false
    controller = null
    saveModelResults(results.value)
  }

  async function probe(): Promise<void> {
    if (busy.value) return

    const targets = selectedEndpoints()
    if (!targets.length) return

    probing.value = true
    controller = new AbortController()
    const signal = controller.signal

    capabilityResults.value = targets.map(
      (endpoint): CapabilityResult => ({
        endpoint: snapshotEndpoint(endpoint),
        status: 'running',
        checks: pendingCapabilities(),
        error: null,
      }),
    )

    await Promise.allSettled(
      targets.map(async (target, index) => {
        const result = capabilityResults.value[index]
        if (!result) return

        try {
          result.checks = await runCapabilities(target, {
            signal,
            onProgress: checks => {
              result.checks = checks
            },
          })
        } catch (error) {
          result.error = error instanceof Error ? error.message : String(error)
        } finally {
          result.status = signal.aborted ? 'cancelled' : 'done'
        }
      }),
    )

    probing.value = false
    controller = null
    saveCapabilityResults(capabilityResults.value)
  }

  return {
    endpoints,
    config,
    selectedIds,
    results,
    capabilityResults,
    running,
    probing,
    busy,
    canRun,
    canProbe,
    toggle,
    replaceEndpoints,
    clearResults,
    clearCapabilities,
    cancel,
    run,
    probe,
  }
}
