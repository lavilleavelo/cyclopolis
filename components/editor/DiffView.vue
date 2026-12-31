<template>
  <div class="overflow-hidden rounded-md border border-gray-200">
    <p class="flex items-center gap-3 border-b border-gray-200 bg-gray-50 px-3 py-1.5 font-mono text-xs text-gray-600">
      <span>{{ path }}</span>
      <span class="text-green-700">+{{ diff.added }}</span>
      <span class="text-red-700">−{{ diff.removed }}</span>
    </p>
    <div class="max-h-[50vh] overflow-auto font-mono text-xs leading-5">
      <template v-for="(hunk, hunkIndex) in diff.hunks" :key="hunkIndex">
        <div class="sticky top-0 bg-blue-50 px-3 text-blue-800">À partir de la ligne {{ hunk.newStart }}</div>
        <div
          v-for="(line, lineIndex) in hunk.lines"
          :key="lineIndex"
          class="flex whitespace-pre"
          :class="line.kind === 'add' ? 'bg-green-50' : line.kind === 'remove' ? 'bg-red-50' : ''"
        >
          <span class="w-10 shrink-0 select-none pr-2 text-right text-gray-400">{{ line.oldNumber ?? '' }}</span>
          <span class="w-10 shrink-0 select-none pr-2 text-right text-gray-400">{{ line.newNumber ?? '' }}</span>
          <span
            class="w-4 shrink-0 select-none"
            :class="line.kind === 'add' ? 'text-green-700' : line.kind === 'remove' ? 'text-red-700' : 'text-gray-300'"
          >
            {{ line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : '' }}
          </span>
          <span
            class="pr-3"
            :class="line.kind === 'add' ? 'text-green-900' : line.kind === 'remove' ? 'text-red-900' : 'text-gray-700'"
            ><EditorJsonCode :source="line.text"
          /></span>
        </div>
      </template>
      <p v-if="diff.hunks.length === 0" class="px-3 py-2 text-gray-500">Aucune ligne modifiée.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { diffLines } from '~/helpers/editor/diff';

const props = defineProps<{ path: string; before: string; after: string }>();

const diff = computed(() => diffLines(props.before, props.after));
</script>
