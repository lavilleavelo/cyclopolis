<template>
  <form v-if="store.cutPreview.value" class="h-full space-y-5 overflow-y-auto p-4 text-sm" @submit.prevent="confirm">
    <div>
      <h2 class="text-lg font-semibold text-lvv-blue-600">Couper le tronçon</h2>
      <p class="mt-1 text-gray-600">Les deux parties conservent le statut et les caractéristiques du tronçon.</p>
    </div>
    <label v-for="(part, i) in store.cutPreview.value" :key="i" class="block">
      <span class="mb-1.5 flex items-center gap-2 font-medium">
        <span class="h-1.5 w-6 rounded-full" :style="{ backgroundColor: CUT_COLORS[i] }" />
        {{ i === 0 ? 'Première partie' : 'Deuxième partie' }}
        <span class="ml-auto text-gray-600">{{ formatLength(lineLength(part)) }}</span>
      </span>
      <input v-model="names[i]" required class="w-full rounded-md border border-gray-300 px-3 py-2" />
    </label>
    <label v-if="twins.length" class="flex items-start gap-2 rounded-md bg-blue-50 p-3 text-blue-950">
      <input v-model="sync" class="mt-1" type="checkbox" />
      <span>Couper et nommer aussi le tracé identique sur {{ twins.map((t) => t.file.label).join(', ') }}.</span>
    </label>
    <p v-if="twins.length && !sync" class="rounded-md bg-amber-50 p-3 text-amber-900">
      Seule cette voie sera coupée. La seconde partie ne sera plus liée aux autres voies.
    </p>
    <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
    <div class="flex flex-wrap gap-2">
      <button type="button" class="rounded-md border px-3 py-2" @click="store.cancelTool()">Annuler</button>
      <button type="button" class="rounded-md border px-3 py-2" @click="store.chooseTool('split')">
        Replacer la coupe
      </button>
      <button
        type="submit"
        class="flex flex-1 items-center justify-center gap-1 rounded-md bg-lvv-blue-600 px-3 py-2 font-medium text-white disabled:opacity-40"
        :disabled="!!error"
      >
        <Icon name="mdi:content-cut" class="h-4 w-4" /> Couper
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
import { CUT_COLORS, formatLength, lineLength } from '~/helpers/editor/geometry';
import { findSection, findSplitTwins, uniqueName } from '~/helpers/editor/operations';

const store = useEditorStore();
const selected = store.selected.value!;
const original = selected.feature.properties.name;
const names = ref<[string, string]>([original, uniqueName(selected.file, original + ' (suite)')]);
const sync = ref(true);
const twins = findSplitTwins(store.files.value, selected.item.uid).map((t) => findSection(store.files.value, t.uid)!);
const error = computed(() => {
  const clean = names.value.map((n) => n.trim());
  if (clean.some((n) => !n)) return 'Nommez chaque partie.';
  if (clean[0] === clean[1]) return 'Donnez deux noms différents.';
  for (const { file, item } of sync.value ? [selected, ...twins] : [selected]) {
    if (clean.some((n) => uniqueName(file, n, item.uid) !== n)) return 'Ce nom existe déjà sur ' + file.label + '.';
  }
  return '';
});
function confirm() {
  if (!error.value) store.splitSelected([names.value[0].trim(), names.value[1].trim()], sync.value);
}
</script>
