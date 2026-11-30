<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-gray-900/50 p-4 sm:p-8"
    >
      <div
        role="dialog"
        aria-modal="true"
        :aria-label="title"
        class="relative w-full rounded-lg bg-white shadow-xl"
        :class="wide ? 'max-w-3xl' : 'max-w-xl'"
      >
        <div class="flex items-center justify-between border-b border-gray-200 px-5 py-3">
          <h2 class="text-lg font-semibold text-lvv-blue-600">{{ title }}</h2>
          <button
            v-if="closable"
            type="button"
            class="rounded p-1 text-gray-500 hover:bg-gray-100"
            aria-label="Fermer"
            @click="emit('close')"
          >
            <Icon name="mdi:close" class="h-5 w-5" />
          </button>
        </div>
        <div class="px-5 py-4">
          <slot />
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useEventListener } from '@vueuse/core';

const props = withDefaults(defineProps<{ open: boolean; title: string; wide?: boolean; closable?: boolean }>(), {
  wide: false,
  closable: true,
});
const emit = defineEmits<{ close: [] }>();

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (props.open && props.closable && event.key === 'Escape') {
    event.stopPropagation();
    emit('close');
  }
});
</script>
