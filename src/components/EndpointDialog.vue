<script setup lang="ts">
import { ref } from 'vue'
import type { Endpoint } from '@/core/types'
import { createEndpoint } from '@/core/storage'
import Drawer from './Drawer.vue'

const props = defineProps<{ endpoints: Endpoint[] }>()

const emit = defineEmits<{ save: [Endpoint[]] }>()

const drawer = ref<InstanceType<typeof Drawer> | null>(null)
const draft = ref<Endpoint[]>([])
const showKeys = ref(false)
const dragIndex = ref<number | null>(null)
const dragOverIndex = ref<number | null>(null)
const dropAfter = ref(false)

function open(): void {
  draft.value = props.endpoints.map(endpoint => ({ ...endpoint }))
  showKeys.value = false
  drawer.value?.open()
}

function close(): void {
  drawer.value?.close()
}

function addRow(): void {
  draft.value.push(createEndpoint())
}

function removeRow(index: number): void {
  draft.value.splice(index, 1)
}

function onDragStart(event: DragEvent, index: number): void {
  dragIndex.value = index
  const transfer = event.dataTransfer
  if (!transfer) return
  transfer.effectAllowed = 'move'
  transfer.setData('text/plain', String(index))
  const block = (event.currentTarget as HTMLElement).closest('.endpoint')
  if (block) transfer.setDragImage(block, 16, 16)
}

function onDragOver(event: DragEvent, index: number): void {
  if (dragIndex.value === null) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  dragOverIndex.value = index
  const block = event.currentTarget as HTMLElement
  dropAfter.value =
    event.clientY > block.getBoundingClientRect().top + block.offsetHeight / 2
}

function onDrop(event: DragEvent, index: number): void {
  event.preventDefault()
  const from = dragIndex.value
  if (from !== null && from !== index) {
    const list = [...draft.value]
    const [moved] = list.splice(from, 1)
    if (moved) {
      let at = index + (dropAfter.value ? 1 : 0)
      if (from < at) at -= 1
      list.splice(at, 0, moved)
      draft.value = list
    }
  }
  onDragEnd()
}

function onDragEnd(): void {
  dragIndex.value = null
  dragOverIndex.value = null
  dropAfter.value = false
}

function normalize(endpoint: Endpoint): Endpoint {
  return {
    ...endpoint,
    name: endpoint.name.trim(),
    baseUrl: endpoint.baseUrl.trim(),
    model: endpoint.model.trim(),
    apiKey: endpoint.apiKey.trim(),
  }
}

function save(): void {
  emit('save', draft.value.map(normalize))
  close()
}

defineExpose({ open })
</script>

<template>
  <Drawer ref="drawer" title="Endpoints">
    <form id="endpoints-form" @submit.prevent="save">
      <div class="rows">
        <div
          v-for="(endpoint, index) in draft"
          :key="endpoint.id"
          class="endpoint"
          :class="{
            dragging: dragIndex === index,
            'drop-before':
              dragOverIndex === index && dragIndex !== index && !dropAfter,
            'drop-after':
              dragOverIndex === index && dragIndex !== index && dropAfter,
          }"
          @dragover="onDragOver($event, index)"
          @drop="onDrop($event, index)"
        >
          <span
            class="grip"
            draggable="true"
            title="Drag to reorder"
            @dragstart="onDragStart($event, index)"
            @dragend="onDragEnd"
          >
            <svg viewBox="0 0 16 16" fill="currentColor">
              <circle cx="5" cy="3" r="1.3" />
              <circle cx="11" cy="3" r="1.3" />
              <circle cx="5" cy="8" r="1.3" />
              <circle cx="11" cy="8" r="1.3" />
              <circle cx="5" cy="13" r="1.3" />
              <circle cx="11" cy="13" r="1.3" />
            </svg>
          </span>

          <label class="field name">
            <span>Name</span>
            <input
              v-model="endpoint.name"
              class="control"
              placeholder="name"
              spellcheck="false"
              required
            />
          </label>

          <label class="field model">
            <span>Model</span>
            <input
              v-model="endpoint.model"
              class="control"
              placeholder="model id"
              spellcheck="false"
              required
            />
          </label>

          <button
            type="button"
            class="remove"
            aria-label="Remove endpoint"
            title="Remove endpoint"
            @click="removeRow(index)"
          >
            ×
          </button>

          <label class="field url">
            <span>Base URL</span>
            <input
              v-model="endpoint.baseUrl"
              class="control"
              type="url"
              placeholder="https://host/v1"
              spellcheck="false"
              required
            />
          </label>

          <label class="field key">
            <span>API key</span>
            <input
              v-model="endpoint.apiKey"
              class="control"
              :type="showKeys ? 'text' : 'password'"
              placeholder="API key"
              autocomplete="off"
              spellcheck="false"
            />
          </label>
        </div>
      </div>

      <p v-if="!draft.length" class="empty">
        No endpoints yet. Add one.
      </p>

    </form>
    <template #footer>
      <label class="show-keys">
        <input v-model="showKeys" type="checkbox" />
        Show keys
      </label>
      <span class="spacer" />
      <button type="button" class="btn btn-ghost" @click="addRow">
        Add endpoint
      </button>
      <button type="submit" form="endpoints-form" class="btn btn-primary">
        Save
      </button>
    </template>
  </Drawer>
</template>

<style scoped>
.rows {
  display: flex;
  flex-direction: column;
}

.endpoint {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr 28px;
  grid-template-areas:
    'name model remove'
    'url url url'
    'key key key';
  gap: 10px;
}

.endpoint + .endpoint {
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px dashed var(--color-border);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: var(--color-text-secondary);
  font-size: 0.75rem;
}

.grip {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -16px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  color: var(--color-text-muted);
  cursor: grab;
  opacity: 0;
  transition: 0.2s;
}

.grip svg {
  width: 14px;
  height: 14px;
}

.endpoint:hover .grip,
.endpoint.dragging .grip {
  opacity: 1;
}

.grip:active {
  cursor: grabbing;
}

.endpoint.dragging {
  opacity: 0.4;
}

.endpoint.drop-before::before,
.endpoint.drop-after::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  background-color: var(--color-primary);
}

.endpoint.drop-before::before {
  top: -6px;
}

.endpoint.drop-after::after {
  bottom: -6px;
}

.name {
  grid-area: name;
}

.model {
  grid-area: model;
}

.url {
  grid-area: url;
}

.key {
  grid-area: key;
}

.remove {
  display: grid;
  grid-area: remove;
  align-self: end;
  place-items: center;
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 50%;
  background-color: transparent;
  color: var(--color-text-muted);
  font-size: 1rem;
}

.remove:hover {
  background-color: var(--color-danger-bg);
  color: var(--color-danger);
}

.empty {
  padding: 18px 0;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  line-height: 1.5;
}

.show-keys {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  cursor: pointer;
}

.show-keys input {
  margin: 0;
  accent-color: var(--color-text);
}

.spacer {
  flex: 1;
}
</style>
