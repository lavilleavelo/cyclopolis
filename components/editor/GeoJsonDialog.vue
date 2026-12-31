<template>
  <EditorModal :open="open" title="GeoJSON généré" wide @close="emit('close')">
    <div class="space-y-3 text-sm">
      <div class="flex gap-1 border-b border-gray-200">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          class="-mb-px border-b-2 px-3 py-2 font-medium"
          :class="
            activeTab === tab.id
              ? 'border-lvv-blue-600 text-lvv-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          "
          @click="activeTab = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>

      <p class="text-gray-600">{{ description }}</p>

      <div class="flex flex-wrap items-center gap-2">
        <button type="button" :class="button" @click="copy">
          <Icon :name="copied ? 'mdi:check' : 'mdi:content-copy'" class="h-4 w-4" />
          {{ copied ? 'Copié' : 'Copier' }}
        </button>
        <button type="button" :class="button" @click="download">
          <Icon name="mdi:download" class="h-4 w-4" />
          Télécharger {{ fileName }}
        </button>
        <span class="text-xs text-gray-500">{{ lineCount }} lignes</span>
      </div>

      <pre
        class="max-h-[60vh] overflow-auto rounded-md bg-gray-900 p-3 font-mono text-xs leading-relaxed text-gray-100"
      ><EditorJsonCode :source="content" dark /></pre>
    </div>
  </EditorModal>
</template>

<script setup lang="ts">
import { fileOutput } from '~/composables/useEditorStore';
import { detectIndent, serializeValue } from '~/helpers/editor/geojson-file';
import { isFileDirty } from '~/helpers/editor/operations';

const props = defineProps<{ open: boolean; initialTab: 'section' | 'line' }>();
const emit = defineEmits<{ close: [] }>();

const store = useEditorStore();

const button =
  'inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50';

const activeTab = ref<'section' | 'line'>(props.initialTab);
const copied = ref(false);

const file = computed(() => store.selected.value?.file ?? store.currentFile.value);

const tabs = computed(() => [
  ...(store.selected.value ? [{ id: 'section' as const, label: 'Le tronçon' }] : []),
  { id: 'line' as const, label: `Toute la ${file.value?.label ?? 'voie'}` },
]);

const content = computed(() => {
  const current = file.value;
  if (!current) {
    return '';
  }
  if (activeTab.value === 'section' && store.selected.value) {
    return serializeValue(store.selected.value.feature, detectIndent(current.original));
  }
  return fileOutput(current).content;
});

const fileName = computed(() => {
  const name = file.value?.path.split('/').at(-1) ?? 'voie.json';
  if (activeTab.value === 'line' || !store.selected.value) {
    return name;
  }
  const slug = store.selected.value.feature.properties.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${name.replace('.json', '')}-${slug || 'troncon'}.geojson`;
});

const lineCount = computed(() => content.value.split('\n').length);

const description = computed(() => {
  if (activeTab.value === 'section') {
    return 'Le tronçon tel qu’il sera écrit dans le fichier de la voie.';
  }
  const path = file.value?.path ?? '';
  return file.value && isFileDirty(file.value)
    ? `Le fichier ${path} avec vos modifications, tel qu’il partira sur GitHub.`
    : `Le fichier ${path}, sans modification pour l’instant.`;
});

watch(
  () => props.open,
  (open) => {
    if (open) {
      activeTab.value = props.initialTab === 'section' && store.selected.value ? 'section' : 'line';
      copied.value = false;
    }
  },
);

watch(activeTab, () => {
  copied.value = false;
});

async function copy() {
  await navigator.clipboard.writeText(content.value);
  copied.value = true;
}

function download() {
  const blob = new Blob([content.value], { type: 'application/geo+json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName.value;
  link.click();
  URL.revokeObjectURL(url);
}
</script>
