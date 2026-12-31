<template>
  <code class="font-mono"
    ><span v-for="(token, i) in tokens" :key="i" :class="palette[token.kind]">{{ token.text }}</span></code
  >
</template>

<script setup lang="ts">
import { jsonTokens } from '~/helpers/editor/json-tokens';

const props = defineProps<{ source: string; dark?: boolean }>();
const tokens = computed(() => jsonTokens(props.source));
const palette = computed(() =>
  props.dark
    ? {
        key: 'text-sky-300',
        string: 'text-emerald-300',
        number: 'text-amber-200',
        literal: 'text-fuchsia-300',
        plain: 'text-slate-300',
      }
    : {
        key: 'text-sky-900',
        string: 'text-emerald-900',
        number: 'text-amber-900',
        literal: 'text-purple-800',
        plain: '',
      },
);
</script>
