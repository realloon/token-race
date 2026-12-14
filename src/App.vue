<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useBench } from '@/composables/useBench'
import { loadMode, saveMode } from '@/core/storage'
import type { EndpointResult, TestMode } from '@/core/types'
import CapabilityCard from '@/components/CapabilityCard.vue'
import EndpointBar from '@/components/EndpointBar.vue'
import EndpointDialog from '@/components/EndpointDialog.vue'
import RequestDialog from '@/components/RequestDialog.vue'
import ResultCard from '@/components/ResultCard.vue'
import IconEditor from '@/components/icons/IconEditor.vue'
import IconLogo from '@/components/icons/IconLogo.vue'
import IconSliders from '@/components/icons/IconSliders.vue'

const {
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
} = useBench()

const endpointDialog = ref<InstanceType<typeof EndpointDialog> | null>(null)
const requestDialog = ref<InstanceType<typeof RequestDialog> | null>(null)

const mode = ref<TestMode>(loadMode())

watch(mode, value => saveMode(value))

const busyLabel = computed(() => {
  if (running.value) return 'Testing model…'
  if (probing.value) return 'Probing…'
  return ''
})

const actionLabel = computed(() =>
  mode.value === 'model' ? 'Run' : 'Probe',
)

const actionTitle = computed(() =>
  mode.value === 'model'
    ? 'Benchmark model responses'
    : 'Check model list and balance endpoints',
)

const canAction = computed(() =>
  mode.value === 'model' ? canRun.value : canProbe.value,
)

const hasActiveResults = computed(() =>
  mode.value === 'model'
    ? results.value.length > 0
    : capabilityResults.value.length > 0,
)

const sortedResults = computed(() =>
  results.value
    .map((result, index) => ({ result, index }))
    .sort((a, b) => {
      const aMetric = sortMetric(a.result)
      const bMetric = sortMetric(b.result)

      if (aMetric == null && bMetric == null) return a.index - b.index
      if (aMetric == null) return 1
      if (bMetric == null) return -1
      return aMetric - bMetric || a.index - b.index
    })
    .map(({ result }) => result),
)

function sortMetric(result: EndpointResult): number | null {
  const sample = result.sample
  if (!sample) return null

  if (result.stream) {
    const ttft = sample.ttftMs
    return ttft != null && Number.isFinite(ttft) ? ttft : null
  }

  if (sample.status !== 'ok') return null
  return Number.isFinite(sample.totalMs) ? sample.totalMs : null
}

function runAction(): void {
  if (mode.value === 'model') run()
  else probe()
}

function clearActive(): void {
  if (mode.value === 'model') clearResults()
  else clearCapabilities()
}
</script>

<template>
  <div>
    <header class="head">
      <h1>
        Token Race
        <IconLogo />
      </h1>
      <div class="head-tools">
        <button
          type="button"
          class="icon-button"
          title="Request settings"
          aria-label="Request settings"
          @click="requestDialog?.open()"
        >
          <IconSliders />
        </button>
        <button
          type="button"
          class="icon-button"
          title="Endpoints"
          aria-label="Endpoints"
          @click="endpointDialog?.open()"
        >
          <IconEditor />
        </button>
      </div>
    </header>

    <div class="workspace-head">
      <nav class="tabs" aria-label="Test type">
        <button
          type="button"
          class="tab"
          :class="{ active: mode === 'model' }"
          @click="mode = 'model'"
        >
          Model
        </button>
        <button
          type="button"
          class="tab"
          :class="{ active: mode === 'capabilities' }"
          @click="mode = 'capabilities'"
        >
          Capabilities
        </button>
      </nav>

      <button
        v-if="hasActiveResults"
        type="button"
        class="btn btn-ghost clear"
        :disabled="busy"
        @click="clearActive"
      >
        Clear
      </button>
    </div>

    <EndpointBar
      :endpoints="endpoints"
      :selected-ids="selectedIds"
      :busy="busy"
      :busy-label="busyLabel"
      :action-label="actionLabel"
      :action-title="actionTitle"
      :can-action="canAction"
      @toggle="toggle"
      @action="runAction"
      @cancel="cancel"
    />

    <template v-if="hasActiveResults">
      <TransitionGroup
        v-if="mode === 'model'"
        name="cards"
        tag="div"
        class="cards"
      >
        <ResultCard
          v-for="result in sortedResults"
          :key="result.endpoint.id"
          :result="result"
        />
      </TransitionGroup>
      <div v-else class="cards">
        <CapabilityCard
          v-for="result in capabilityResults"
          :key="result.endpoint.id"
          :result="result"
        />
      </div>
    </template>

    <div v-else class="empty">
      <p v-if="mode === 'model'">No model results yet.</p>
      <p v-else>No capability checks yet.</p>
    </div>

    <EndpointDialog
      ref="endpointDialog"
      :endpoints="endpoints"
      @save="replaceEndpoints"
    />
    <RequestDialog ref="requestDialog" :config="config" />
  </div>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}

.head h1 {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--mono);
  font-size: 1.5rem;
  letter-spacing: -0.02em;
}

.head h1 svg {
  width: 24px;
  height: 24px;
}

.head-tools {
  display: flex;
  gap: 8px;
}

.icon-button {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background-color: transparent;
  color: var(--color-text);
  transition: 0.2s;
}

.icon-button svg {
  width: 17px;
  height: 17px;
}

.icon-button:hover {
  border-color: var(--color-text-secondary);
  background-color: var(--color-panel);
}

.workspace-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.tabs {
  display: flex;
  gap: 16px;
}

.tab {
  padding: 6px 0;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background-color: transparent;
  color: var(--color-text-muted);
  font-size: 0.875rem;
  font-weight: 600;
  transition: 0.2s;
}

.tab:hover {
  color: var(--color-text-secondary);
}

.tab.active {
  border-bottom-color: var(--color-text);
  color: var(--color-text);
}

.clear {
  height: 26px;
  padding: 0 10px;
  font-size: 0.75rem;
}

.cards {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cards-move {
  transition: transform 0.25s ease;
}

.empty {
  padding: 44px 20px;
  border: 1px dashed var(--color-border);
  border-radius: 10px;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  line-height: 1.5;
  text-align: center;
}

</style>
