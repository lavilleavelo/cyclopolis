<template>
  <p class="not-prose mt-3 flex items-center gap-2 text-xs text-gray-600">
    <span
      v-if="variant === 'line'"
      class="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full border-2 border-amber-600 bg-white"
    />
    <span v-else-if="variant === 'band'" class="inline-block h-3 w-4 flex-shrink-0 rounded-sm bg-amber-600/25" />
    <span
      v-else
      class="inline-block h-3 w-3 flex-shrink-0 rounded-sm border border-amber-600"
      :style="{ backgroundImage: HATCH }"
    />
    <span>
      <span class="font-medium text-amber-700">{{ label }}</span>
      (capteurs en panne ou jours sans donnée)
    </span>
  </p>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ variant?: 'column' | 'line' | 'band'; label?: string }>(), {
  variant: 'column',
  label: 'Données partielles',
});

const HATCH = 'repeating-linear-gradient(135deg, #D97706 0 1.5px, rgba(21, 43, 104, 0.3) 1.5px 5px)';
</script>
