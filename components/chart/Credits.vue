<template>
  <div class="not-prose flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs text-gray-500">
    <div class="flex items-center gap-3">
      <div class="flex items-center gap-2">
        <img src="/logo-la-ville-a-velo.png" :alt="`logo ${credits.assoName}`" class="h-5 w-auto" />
        <img src="/logo-cyclopolis-header.png" alt="Cyclopolis" class="h-6 w-auto" />
      </div>
      <span>{{ credits.address }}</span>
    </div>
    <div v-if="credits.source" class="flex items-center gap-3">
      <span>Source des données : {{ credits.source.name }}</span>
      <img v-if="credits.source.logo" :src="credits.source.logo" alt="" class="h-8 w-auto" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useChartCredits } from '~/composables/useChartCredits';

const credits = useChartCredits();
</script>
