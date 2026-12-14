<script setup lang="ts">
import { ref } from 'vue'
import type { RunConfig } from '@/core/types'
import Drawer from './Drawer.vue'

defineProps<{ config: RunConfig }>()

const drawer = ref<InstanceType<typeof Drawer> | null>(null)

function open(): void {
  drawer.value?.open()
}

function close(): void {
  drawer.value?.close()
}

defineExpose({ open })
</script>

<template>
  <Drawer ref="drawer" title="Request">
    <div class="fields">
      <div class="field">
        <span>Mode</span>
        <div class="switch" :class="{ stream: config.stream }">
          <button
            type="button"
            :class="{ active: config.stream }"
            @click="config.stream = true"
          >
            Stream
          </button>
          <button
            type="button"
            :class="{ active: !config.stream }"
            @click="config.stream = false"
          >
            Complete
          </button>
        </div>
      </div>

      <label class="field prompt">
        <span>Prompt</span>
        <textarea
          v-model="config.prompt"
          class="control"
          rows="10"
          spellcheck="false"
        />
      </label>

      <label class="field instructions">
        <span>System prompt</span>
        <textarea
          v-model="config.instructions"
          class="control"
          rows="4"
          placeholder="Optional"
          spellcheck="false"
        />
      </label>

      <p class="hint">Changes are saved automatically.</p>
    </div>
    <template #footer>
      <span class="spacer" />
      <button type="button" class="btn btn-primary" @click="close">
        Done
      </button>
    </template>
  </Drawer>
</template>

<style scoped>
.fields {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field > span {
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
}

.switch {
  position: relative;
  display: inline-flex;
  width: 146px;
  box-sizing: border-box;
  padding: 2px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background-color: var(--color-page);
}

.switch::before {
  content: '';
  position: absolute;
  z-index: 0;
  top: 2px;
  bottom: 2px;
  left: 2px;
  width: calc(50% - 2px);
  border-radius: 13px;
  background-color: var(--color-panel);
  box-shadow: 0 1px 4px #00000016;
  pointer-events: none;
  transition: 0.2s;
  transform: translateX(100%);
}

.switch.stream::before {
  transform: translateX(0);
}

.switch button {
  position: relative;
  z-index: 1;
  flex: 1;
  padding: 5px 9px;
  border: 0;
  background-color: transparent;
  color: var(--color-text);
  transition: 0.2s;
  opacity: 0.5;
}

.switch button.active {
  opacity: 1;
}

.prompt textarea {
  min-height: 220px;
}

.instructions textarea {
  min-height: 120px;
}

.hint {
  color: var(--color-text-muted);
  font-size: 0.75rem;
  line-height: 1.5;
}

.spacer {
  flex: 1;
}
</style>
