<template>
  <div class="relative">
    <component :is="chart" ref="inlineChartComponent" v-bind="chartAttrs" :options="inlineOptions" />
    <slot />
    <div class="absolute top-1 right-1 flex items-center gap-1">
      <Menu as="div" class="relative">
        <MenuButton
          class="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          title="Copier ou télécharger l'image"
          aria-label="Copier ou télécharger l'image"
        >
          <Icon
            :name="working ? 'mdi:loading' : 'mdi:tray-arrow-down'"
            class="h-4 w-4"
            :class="{ 'animate-spin': working }"
          />
        </MenuButton>
        <MenuItems
          class="absolute right-0 z-20 mt-1 w-48 origin-top-right rounded-md bg-white py-1 text-sm shadow-lg ring-1 ring-black/5 focus:outline-none"
        >
          <MenuItem v-if="canCopy" v-slot="{ active }">
            <button
              type="button"
              class="flex w-full items-center gap-2 px-3 py-2 text-left"
              :class="active ? 'bg-gray-100 text-gray-900' : 'text-gray-700'"
              @click="copy(inlineChart?.chart)"
            >
              <Icon name="mdi:content-copy" class="h-4 w-4 text-gray-500" />
              Copier l'image
            </button>
          </MenuItem>
          <MenuItem v-slot="{ active }">
            <button
              type="button"
              class="flex w-full items-center gap-2 px-3 py-2 text-left"
              :class="active ? 'bg-gray-100 text-gray-900' : 'text-gray-700'"
              @click="download(inlineChart?.chart)"
            >
              <Icon name="mdi:tray-arrow-down" class="h-4 w-4 text-gray-500" />
              Télécharger l'image
            </button>
          </MenuItem>
        </MenuItems>
      </Menu>
      <button
        type="button"
        class="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
        title="Agrandir le graphique"
        aria-label="Agrandir le graphique"
        @click="open = true"
      >
        <Icon name="mdi:arrow-expand" class="h-4 w-4" />
      </button>
      <span
        role="status"
        class="absolute top-full right-0 mt-1 whitespace-nowrap rounded bg-gray-800 px-2 py-1 text-xs text-white"
        :class="{ 'sr-only': !feedback }"
        >{{ feedback }}</span
      >
    </div>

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
          <component :is="chart" ref="enlargedChartComponent" v-bind="chartAttrs" :options="enlargedOptions" />
          <slot />
          <ChartCredits class="mt-4 border-t border-gray-200 pt-3" />
          <div class="mt-3 flex flex-wrap items-center justify-end gap-2">
            <span role="status" class="text-xs text-gray-600">{{ feedback }}</span>
            <button
              v-if="canCopy"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              :disabled="working"
              @click="copy(enlargedChart?.chart)"
            >
              <Icon name="mdi:content-copy" class="h-4 w-4 text-gray-500" />
              Copier l'image
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              :disabled="working"
              @click="download(enlargedChart?.chart)"
            >
              <Icon name="mdi:tray-arrow-down" class="h-4 w-4 text-gray-500" />
              Télécharger l'image
            </button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { Dialog, DialogPanel, Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/vue';
import type { Component } from 'vue';
import { useChartImage } from '~/composables/useChartImage';
import type { ExportableChart } from '~/helpers/chartImage';

const BUTTONS_SPACE = 60;
const ENLARGED_HEIGHT_RATIO = 0.7;
const MIN_ENLARGED_HEIGHT = 320;

const props = defineProps<{
  chart: Component;
  chartAttrs: {
    options?: { chart?: { events?: Record<string, unknown> } & Record<string, unknown> } & Record<string, unknown>;
  } & Record<string, unknown>;
}>();

const open = ref(false);
const inlineChart = useTemplateRef<{ chart?: ExportableChart }>('inlineChartComponent');
const enlargedChart = useTemplateRef<{ chart?: ExportableChart }>('enlargedChartComponent');
const { canCopy, working, feedback, copy, download } = useChartImage();

function reserveButtonSpace(event: { alignTo: { x: number; width: number }; key: string; textPxLength: number }) {
  if (event.key !== 'title') {
    return;
  }

  const space = event.alignTo.width - event.textPxLength;
  if (space < BUTTONS_SPACE) {
    event.alignTo.width -= BUTTONS_SPACE;
  } else if (space < 2 * BUTTONS_SPACE) {
    event.alignTo.x -= BUTTONS_SPACE - space / 2;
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
