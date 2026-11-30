<template>
  <div class="relative">
    <component :is="chart" v-bind="chartAttrs" :options="inlineOptions" />
    <slot />
    <button
      type="button"
      class="absolute top-1 right-1 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
      title="Agrandir le graphique"
      aria-label="Agrandir le graphique"
      @click="open = true"
    >
      <Icon name="mdi:arrow-expand" class="h-4 w-4" />
    </button>

    <Dialog :open="open" class="relative z-50" @close="open = false">
      <div class="fixed inset-0 bg-black/40" aria-hidden="true" />
      <div class="fixed inset-0 flex items-center justify-center p-2 sm:p-6">
        <DialogPanel class="relative w-full max-w-7xl rounded-lg bg-white p-4 sm:p-6">
          <button
            type="button"
            class="absolute top-2 right-2 z-10 rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
            aria-label="Fermer"
            @click="open = false"
          >
            <Icon name="mdi:close" class="h-5 w-5" />
          </button>
          <component :is="chart" v-bind="chartAttrs" :options="enlargedOptions" />
          <slot />
          <ChartCredits class="mt-4 border-t border-gray-200 pt-3" />
        </DialogPanel>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { Dialog, DialogPanel } from '@headlessui/vue';
import type { Component } from 'vue';

const BUTTON_SPACE = 32;
const ENLARGED_HEIGHT_RATIO = 0.7;
const MIN_ENLARGED_HEIGHT = 320;

const props = defineProps<{
  chart: Component;
  chartAttrs: {
    options?: { chart?: { events?: Record<string, unknown> } & Record<string, unknown> } & Record<string, unknown>;
  } & Record<string, unknown>;
}>();

const open = ref(false);

function reserveButtonSpace(event: { alignTo: { x: number; width: number }; key: string; textPxLength: number }) {
  if (event.key !== 'title') {
    return;
  }

  const space = event.alignTo.width - event.textPxLength;
  if (space < BUTTON_SPACE) {
    event.alignTo.width -= BUTTON_SPACE;
  } else if (space < 2 * BUTTON_SPACE) {
    event.alignTo.x -= BUTTON_SPACE - space / 2;
  }
}

const inlineOptions = computed(() => ({
  ...props.chartAttrs.options,
  chart: {
    ...props.chartAttrs.options?.chart,
    events: { ...props.chartAttrs.options?.chart?.events, layOutTitle: reserveButtonSpace },
  },
}));

const enlargedOptions = computed(() => ({
  ...props.chartAttrs.options,
  chart: {
    ...props.chartAttrs.options?.chart,
    events: { ...props.chartAttrs.options?.chart?.events, load: undefined },
    height: Math.max(MIN_ENLARGED_HEIGHT, Math.round(window.innerHeight * ENLARGED_HEIGHT_RATIO)),
  },
}));
</script>
