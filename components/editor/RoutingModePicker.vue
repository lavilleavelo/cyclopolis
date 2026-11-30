<template>
  <div class="space-y-1.5">
    <p class="text-sm font-medium text-gray-700">Entre deux points, le tracé suit</p>
    <div class="flex overflow-hidden rounded-md border border-gray-300 text-sm">
      <button
        v-for="mode in ROUTING_MODES"
        :key="mode.id"
        type="button"
        class="flex-1 px-2 py-1.5"
        :class="
          store.routingMode.value === mode.id ? 'bg-lvv-blue-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'
        "
        @click="store.routingMode.value = mode.id"
      >
        {{ mode.label }}
      </button>
    </div>
    <p class="text-xs text-gray-500">{{ current?.description }}</p>
  </div>
</template>

<script setup lang="ts">
import { ROUTING_MODES } from '~/helpers/editor/routing';

const store = useEditorStore();

const current = computed(() => ROUTING_MODES.find((mode) => mode.id === store.routingMode.value));
</script>
