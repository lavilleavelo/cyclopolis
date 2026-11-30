<template>
  <div class="not-prose flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-gray-500">
    <div class="flex items-center gap-3">
      <img src="https://cyclopolis.lavilleavelo.org/logo-cyclopolis-header.png" alt="Cyclopolis" class="h-6 w-auto" />
      <span>{{ pageAddress }}</span>
    </div>
    <div v-if="source">Source des données : {{ source }}</div>
  </div>
</template>

<script setup lang="ts">
import { CHART_SOURCE_KEY } from '~/composables/useChartCredits';

const route = useRoute();
const source = computed(() => toValue(inject(CHART_SOURCE_KEY, undefined)));
const pageAddress = computed(() => `${window.location.host}${route.path}`);
</script>
