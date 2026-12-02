<template>
  <p ref="note" class="mt-2 text-sm text-gray-500 italic"><slot /></p>
</template>

<script setup lang="ts">
import { registerChartLegend } from '~/composables/useChartLegend';

const note = useTemplateRef<HTMLElement>('note');

registerChartLegend(() => {
  const text = note.value?.textContent?.replace(/\s+/g, ' ').trim();
  return text ? [{ kind: 'note', text }] : [];
});
</script>
