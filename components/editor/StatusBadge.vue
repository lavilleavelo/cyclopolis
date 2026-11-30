<template>
  <span class="inline-block shrink-0 whitespace-nowrap rounded-full px-2 text-xs leading-5" :class="classes">
    {{ statusLabel(status) }}
  </span>
</template>

<script setup lang="ts">
import { statusLabel } from '~/helpers/editor/labels';

const props = defineProps<{ status: string }>();

const CLASSES: Record<string, string> = {
  done: 'bg-lvv-blue-600 text-white',
  wip: 'border border-dashed border-lvv-blue-600 text-lvv-blue-600',
  tested: 'border border-dashed border-lvv-blue-600 text-lvv-blue-600',
  planned: 'border border-lvv-blue-600 text-lvv-blue-600',
  'priority-2030': 'bg-lvv-pink font-semibold text-white',
  postponed: 'bg-lvv-pink text-white',
  unknown: 'bg-gray-200 text-gray-900',
};

const classes = computed(() => CLASSES[props.status] ?? 'bg-gray-200 text-gray-900');
</script>
