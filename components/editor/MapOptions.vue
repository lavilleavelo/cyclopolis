<template>
  <div class="absolute bottom-8 left-3 z-10 w-72 space-y-1 rounded-md bg-white/95 px-3 py-2 text-xs shadow">
    <label class="flex items-center gap-2">
      <input v-model="store.showOtherLines.value" type="checkbox" />
      Afficher les autres voies
    </label>
    <label class="flex items-center gap-2">
      <input v-model="store.showOsm.value" type="checkbox" />
      <span>
        Aménagements cyclables d’OpenStreetMap
        <span v-if="osmStatus === 'loading'" class="text-gray-500">(chargement…)</span>
        <span v-else-if="osmStatus === 'error'" class="text-red-700">(indisponibles)</span>
      </span>
    </label>
    <div
      v-if="store.showOsm.value && osmStatus === 'ready'"
      class="flex flex-wrap gap-x-3 gap-y-0.5 pb-1 pl-5 text-gray-600"
    >
      <span v-for="entry in OSM_LEGEND" :key="entry.label" class="flex items-center gap-1">
        <span
          class="inline-block w-4"
          :style="{ borderTop: `3px ${entry.dashed ? 'dashed' : 'solid'} ${entry.color}` }"
        />
        {{ entry.label }}
      </span>
    </div>
    <label v-if="routeLabel" class="flex items-center gap-2">
      <input v-model="store.showOsmRoute.value" type="checkbox" />
      Tracé de la {{ routeLabel }} dans OpenStreetMap
    </label>
    <label class="flex items-center gap-2" title="Les tronçons qui partagent un point bougent ensemble">
      <input v-model="store.glue.value" type="checkbox" />
      Déplacer ensemble les points partagés
    </label>
  </div>
</template>

<script setup lang="ts">
import config from '~/config.json';
import { OSM_LEGEND } from '~/helpers/editor/osm-style';

const store = useEditorStore();

const osmStatus = computed(() => store.osm.value.status);

const routeLabel = computed(() => {
  const file = store.currentFile.value;
  if (!file || file.category !== 'main' || !store.osm.value.routes[file.line]?.length) {
    return null;
  }
  return `${config.revName.abbreviated} ${file.line}`;
});
</script>
