<script setup lang="ts">
import { ref } from 'vue'
import IconClose from './icons/IconClose.vue'

defineProps<{ title: string }>()

const dialog = ref<HTMLDialogElement | null>(null)

function open(): void {
  dialog.value?.showModal()
}

function close(): void {
  dialog.value?.close()
}

function onBackdrop(event: MouseEvent): void {
  if (event.target === dialog.value) close()
}

defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="drawer" @click="onBackdrop">
    <div class="panel">
      <header class="head">
        <h2>{{ title }}</h2>
        <button type="button" class="close" @click="close">
          <IconClose />
        </button>
      </header>
      <div class="body">
        <slot />
      </div>
      <footer v-if="$slots.footer" class="foot">
        <slot name="footer" />
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
.drawer {
  position: fixed;
  inset: 0 0 0 auto;
  max-height: none;
  margin: 0;
  padding: unset;
  border: unset;
  box-shadow: -16px 0 40px rgb(0 0 0 / 0.2);
  transition: 0.2s;

  &[open] {
    @starting-style {
      opacity: 0;
      transform: translateX(24px);
    }
  }

  &::backdrop {
    background-color: color-mix(in srgb, var(--color-page) 70%, transparent);
  }
}

.panel {
  display: flex;
  flex-direction: column;
  width: min(400px, 100dvw);
  height: 100dvh;
  border-left: 1px solid var(--color-border);
  background-color: var(--color-page);
}

.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
}

.head h2 {
  font-size: 1rem;
}

.close {
  padding: 4px;
  border: 0;
  border-radius: 50%;
  background-color: transparent;
  transition: 0.2s;
}

.close:hover {
  background-color: var(--color-border);
}

.close svg {
  width: 16px;
  height: 16px;
  vertical-align: top;
}

.body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px;
}

.foot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px;
}
</style>
