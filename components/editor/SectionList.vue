<template>
  <div v-if="file" class="flex h-full flex-col">
    <div class="space-y-3 border-b border-gray-200 p-4">
      <div>
        <h2 class="text-lg font-semibold text-lvv-blue-600">{{ file.label }}</h2>
        <p class="text-sm text-gray-500">
          {{ sections.length }} tronçon{{ sections.length > 1 ? 's' : '' }} · {{ formatLength(totalLength) }}
        </p>
        <button
          type="button"
          class="mt-1 flex items-center gap-1 text-xs text-lvv-blue-600 hover:underline"
          @click="geojsonOpen = true"
        >
          <Icon name="mdi:code-json" class="h-4 w-4" />
          Voir le GeoJSON de la voie
        </button>
      </div>
      <button
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-md bg-lvv-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-lvv-blue-500"
        @click="store.startDraw({ kind: 'new', afterUid: null })"
      >
        <Icon name="mdi:vector-polyline-plus" class="h-5 w-5" />
        Dessiner un nouveau tronçon
      </button>
      <input
        v-if="sections.length > 6"
        v-model="query"
        type="search"
        placeholder="Chercher un tronçon"
        class="w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
      />
    </div>

    <p v-if="sections.length === 0" class="p-4 text-sm text-gray-600">
      Cette voie n’a pas encore de tronçon. Cliquez sur « Dessiner un nouveau tronçon » pour tracer le premier.
    </p>

    <ul class="min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto">
      <li v-for="section in filtered" :key="section.uid">
        <button
          type="button"
          class="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-gray-50"
          @click="open(section.uid)"
        >
          <EditorStatusBadge :status="section.status" />
          <span class="min-w-0 flex-1 truncate" :title="section.name">{{ section.name }}</span>
          <Icon
            v-if="section.errors > 0"
            name="mdi:alert-circle"
            class="h-4 w-4 shrink-0"
            :class="section.changed ? 'text-red-600' : 'text-gray-400'"
            :title="section.changed ? 'Erreur à corriger' : 'Erreur déjà présente avant vos modifications'"
          />
          <span v-if="section.isNew" class="shrink-0 rounded bg-green-100 px-1.5 text-xs text-green-800">nouveau</span>
          <span v-else-if="section.changed" class="shrink-0 rounded bg-amber-100 px-1.5 text-xs text-amber-800">
            modifié
          </span>
          <span class="shrink-0 text-xs tabular-nums text-gray-500">{{ formatLength(section.length) }}</span>
        </button>
      </li>
    </ul>
    <EditorGeoJsonDialog :open="geojsonOpen" initial-tab="line" @close="geojsonOpen = false" />
  </div>
</template>

<script setup lang="ts">
import { formatLength, lineLength } from '~/helpers/editor/geometry';
import { isSection } from '~/helpers/editor/types';
import { isItemChanged } from '~/helpers/editor/validation';

const store = useEditorStore();
const query = ref('');
const geojsonOpen = ref(false);

const file = computed(() => store.currentFile.value);

const sections = computed(() => {
  const current = file.value;
  if (!current) {
    return [];
  }
  const errorsByUid = new Map<string, number>();
  for (const issue of store.issues.value) {
    if (issue.path === current.path && issue.level === 'error') {
      errorsByUid.set(issue.uid, (errorsByUid.get(issue.uid) ?? 0) + 1);
    }
  }
  return current.items.flatMap((item) => {
    if (!isSection(item.feature)) {
      return [];
    }
    return [
      {
        uid: item.uid,
        name: item.feature.properties.name,
        status: item.feature.properties.status,
        length: lineLength(item.feature.geometry.coordinates),
        changed: isItemChanged(current, item),
        isNew: item.originalIndex === null,
        errors: errorsByUid.get(item.uid) ?? 0,
      },
    ];
  });
});

const totalLength = computed(() => sections.value.reduce((sum, section) => sum + section.length, 0));

const filtered = computed(() => {
  const search = query.value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  if (!search) {
    return sections.value;
  }
  return sections.value.filter((section) =>
    section.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .includes(search),
  );
});

function open(uid: string) {
  store.selectSection(uid);
  store.focusOn({ uid });
}

watch(
  () => store.currentPath.value,
  () => {
    query.value = '';
  },
);
</script>
