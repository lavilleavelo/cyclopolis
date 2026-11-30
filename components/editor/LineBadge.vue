<template>
  <span
    class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
    :style="{ backgroundColor: descriptor.color }"
    aria-hidden="true"
  >
    {{ descriptor.shortLabel }}
  </span>
</template>

<script setup lang="ts">
import type { FileDescriptor } from '~/helpers/editor/files';

defineProps<{ descriptor: FileDescriptor }>();
</script>
