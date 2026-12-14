<script setup lang="ts">
import { computed } from 'vue'
import type { EndpointResult } from '@/core/types'
import { formatMs, formatRate, truncate } from '@/core/format'

const props = defineProps<{ result: EndpointResult }>()

const sample = computed(() => props.result.sample)

const state = computed(() => {
  if (props.result.status === 'cancelled') return 'cancelled'
  if (props.result.error) return 'bad'
  const current = sample.value
  if (!current || current.status === 'running') {
    return current?.ttftMs == null ? 'waiting' : 'running'
  }
  return current.status === 'ok' ? 'ok' : 'bad'
})

const totalMs = computed(() =>
  sample.value && sample.value.status !== 'running'
    ? sample.value.totalMs
    : null,
)

const errorMessage = computed(
  () => props.result.error ?? sample.value?.error ?? null,
)

const stateTitle = computed(() => {
  if (errorMessage.value) return errorMessage.value
  switch (state.value) {
    case 'waiting':
      return 'waiting for first token'
    case 'running':
      return 'streaming'
    case 'bad':
      return 'error'
    default:
      return state.value
  }
})
</script>

<template>
  <article class="card">
    <header class="top">
      <div class="identity">
        <span class="state" :class="state" :title="stateTitle" />
        <h3>{{ result.endpoint.name }}</h3>
        <span
          v-if="result.endpoint.model"
          class="model"
          :title="result.endpoint.model"
        >
          {{ result.endpoint.model }}
        </span>
      </div>
    </header>

    <div class="metrics" :class="{ 'without-ttft': !result.stream }">
      <span v-if="result.stream" class="metric">
        <span class="metric-label">TTFT</span>
        <strong>{{ formatMs(sample?.ttftMs) }}</strong>
      </span>
      <span class="metric">
        <span class="metric-label">Total</span>
        <strong>{{ formatMs(totalMs) }}</strong>
      </span>
      <span class="metric">
        <span class="metric-label">tok/s</span>
        <strong>{{ formatRate(sample?.tokensPerSec) }}</strong>
      </span>
      <span class="metric">
        <span class="metric-label">in</span>
        <strong>{{ sample?.inputTokens ?? '—' }}</strong>
      </span>
      <span class="metric">
        <span class="metric-label">out</span>
        <strong>{{ sample?.outputTokens ?? '—' }}</strong>
      </span>
    </div>

    <p v-if="errorMessage" class="result-error">
      {{ truncate(errorMessage, 300) }}
    </p>
  </article>
</template>

<style scoped>
.card {
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: 8px;
  background-color: var(--color-panel);
  line-height: 1.5;
}

.top {
  display: flex;
  align-items: center;
  min-width: 0;
}

.identity {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.identity h3 {
  font-size: 0.875rem;
  white-space: nowrap;
}

.state {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--color-text-muted);
}

.state.ok {
  background-color: var(--color-success);
}

.state.bad {
  background-color: var(--color-danger);
}

.state.running {
  background-color: var(--color-output);
}

.state.waiting {
  background-color: var(--color-output);
  animation: pulse 1.2s ease-in-out infinite;
}

.state.cancelled {
  background-color: var(--color-text-muted);
}

.model {
  max-width: 260px;
  overflow: hidden;
  color: var(--color-text-muted);
  font-family: var(--mono);
  font-size: 0.75rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.metrics {
  display: grid;
  grid-template-columns: 12ch 13ch 12ch 8ch 9ch;
  gap: 4px 12px;
  margin-top: 6px;
  justify-content: start;
  font-family: var(--mono);
  font-size: 0.75rem;
}

.metrics.without-ttft {
  grid-template-columns: 13ch 12ch 8ch 9ch;
}

.metric {
  display: flex;
  align-items: baseline;
  gap: 4px;
  min-width: 0;
  white-space: nowrap;
}

.metric-label {
  color: var(--color-text-muted);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.metric strong {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.result-error {
  margin-top: 6px;
  color: var(--color-danger);
  font-family: var(--mono);
  font-size: 0.75rem;
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .metrics,
  .metrics.without-ttft {
    grid-template-columns: repeat(2, 13ch);
  }

  .model {
    max-width: 150px;
  }
}
</style>
