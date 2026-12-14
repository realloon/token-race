<script setup lang="ts">
import type { Endpoint } from '@/core/types'

defineProps<{
  endpoints: Endpoint[]
  selectedIds: string[]
  busy: boolean
  busyLabel: string
  actionLabel: string
  actionTitle: string
  canAction: boolean
}>()

const emit = defineEmits<{
  toggle: [id: string]
  action: []
  cancel: []
}>()
</script>

<template>
  <section class="bar">
    <div v-if="endpoints.length" class="chips">
      <label
        v-for="endpoint in endpoints"
        :key="endpoint.id"
        class="chip"
        :class="{ selected: selectedIds.includes(endpoint.id) }"
        :title="endpoint.baseUrl"
      >
        <input
          type="checkbox"
          :checked="selectedIds.includes(endpoint.id)"
          :disabled="busy"
          @change="emit('toggle', endpoint.id)"
        />
        <span class="name">{{ endpoint.name || 'untitled' }}</span>
      </label>
    </div>

    <p v-else class="empty">No endpoints configured.</p>

    <div class="actions">
      <template v-if="busy">
        <span class="busy">{{ busyLabel }}</span>
        <button
          type="button"
          class="btn btn-ghost action"
          @click="emit('cancel')"
        >
          Cancel
        </button>
      </template>
      <template v-else>
        <button
          type="button"
          class="btn btn-primary action"
          :disabled="!canAction"
          :title="actionTitle"
          @click="emit('action')"
        >
          {{ actionLabel }}
        </button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  margin-bottom: 12px;
  border: 1px solid var(--color-border);
  border-radius: 10px;
  background-color: var(--color-panel);
}

.chips {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
  transition: 0.2s;
}

.chip:hover {
  border-color: var(--color-text-muted);
  color: var(--color-text);
}

.chip.selected {
  border-color: var(--color-text-muted);
  background-color: var(--color-primary-subtle);
  color: var(--color-text);
}

.chip input {
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: var(--color-text);
  cursor: pointer;
}

.chip input:disabled {
  cursor: not-allowed;
}

.name {
  user-select: none;
  -webkit-user-select: none;
}

.empty {
  flex: 1;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  line-height: 1.5;
}

.actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.action {
  min-width: 96px;
}

.busy {
  color: var(--color-text-muted);
  font-size: 0.75rem;
}
</style>
