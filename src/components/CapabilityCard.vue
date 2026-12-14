<script setup lang="ts">
import { computed } from 'vue'
import type {
  CapabilityCheck,
  CapabilityResult,
  CapabilityStatus,
} from '@/core/types'

const props = defineProps<{ result: CapabilityResult }>()

const checks = computed(() => props.result.checks)

const STATUS_FALLBACK: Record<CapabilityStatus, string> = {
  running: 'checking…',
  supported: 'detected',
  absent: 'not found',
  denied: 'auth denied',
  blocked: 'blocked',
  unknown: 'unrecognized response',
  error: 'probe failed',
  cancelled: 'cancelled',
}

function capabilityText(check: CapabilityCheck): string {
  return check.summary ?? STATUS_FALLBACK[check.status]
}

</script>

<template>
  <article class="card">
    <header>
      <div class="identity">
        <h3>{{ result.endpoint.name }}</h3>
      </div>
    </header>

    <p v-if="result.error" class="result-error">{{ result.error }}</p>

    <ul class="cap-list">
      <li
        v-for="check in checks"
        :key="check.id"
        class="cap"
        :class="'status-' + check.status"
      >
        <span class="cap-state" aria-hidden="true" />
        <span class="cap-label">{{ check.label }}</span>
        <span class="cap-value">{{ capabilityText(check) }}</span>
      </li>
    </ul>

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

.result-error {
  margin-top: 6px;
  color: var(--color-danger);
  font-family: var(--mono);
  font-size: 0.75rem;
  overflow-wrap: anywhere;
}

.cap-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}

.cap {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  font-size: 0.75rem;
}

.cap-state {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background-color: var(--color-text-muted);
}

.cap.status-supported .cap-state {
  background-color: var(--color-success);
}

.cap.status-denied .cap-state,
.cap.status-blocked .cap-state,
.cap.status-error .cap-state {
  background-color: var(--color-danger);
}

.cap.status-unknown .cap-state {
  background-color: var(--color-output);
}

.cap.status-running .cap-state {
  background-color: var(--color-output);
  animation: pulse 1.2s ease-in-out infinite;
}

.cap-label {
  flex: none;
  min-width: 64px;
  color: var(--color-text-secondary);
}

.cap-value {
  min-width: 0;
  font-family: var(--mono);
  overflow-wrap: anywhere;
}

.cap.status-absent .cap-value,
.cap.status-cancelled .cap-value {
  color: var(--color-text-muted);
}

</style>
