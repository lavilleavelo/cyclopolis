<template>
  <div class="relative z-10 flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-white px-3 py-2 text-sm">
    <div
      v-if="store.selected.value && tool !== 'draw' && !store.cutPreview.value"
      role="group"
      aria-label="Outils du tracé"
      class="flex flex-wrap gap-1"
    >
      <button
        v-for="item in tools"
        :key="item.id"
        type="button"
        :aria-pressed="tool === item.id"
        :class="[buttonClass, tool === item.id ? 'bg-lvv-blue-600 text-white' : 'hover:bg-gray-100']"
        @click="store.chooseTool(item.id)"
      >
        <Icon :name="item.icon" class="h-4 w-4" />{{ item.label }}
      </button>
      <Menu as="div" class="relative">
        <MenuButton :class="[buttonClass, 'hover:bg-gray-100']">
          <Icon name="mdi:vector-polyline-plus" class="h-4 w-4" />Prolonger<Icon
            name="mdi:chevron-down"
            class="h-4 w-4"
          />
        </MenuButton>
        <MenuItems class="absolute right-0 mt-1 w-52 rounded-lg border bg-white p-1 shadow-lg">
          <MenuItem v-for="end in ends" :key="end.id" v-slot="{ active }">
            <button
              type="button"
              :class="['block w-full rounded-md p-2 text-left', active && 'bg-gray-100']"
              @click="store.startDraw({ kind: 'extend', uid: store.selected.value!.item.uid, end: end.id })"
            >
              {{ end.label }}
            </button>
          </MenuItem>
        </MenuItems>
      </Menu>
    </div>
    <div class="flex flex-1 flex-wrap items-center gap-2 text-gray-600" aria-live="polite">
      <span class="min-w-[12rem] flex-1">{{ hint }}</span>
      <button
        v-if="tool === 'edit' && store.mapZoom.value < 15 && store.selected.value"
        type="button"
        class="font-medium text-lvv-blue-600 underline"
        @click="store.focusOn({ uid: store.selected.value.item.uid, detail: true })"
      >
        Zoomer pour modifier
      </button>
    </div>
    <button
      v-if="tool !== 'select' && !store.cutPreview.value"
      type="button"
      class="flex items-center gap-1 rounded border px-2 py-1 hover:bg-gray-50"
      @click="store.cancelTool()"
    >
      {{ tool === 'edit' ? 'Terminer' : 'Annuler' }} <kbd class="text-xs text-gray-500">Échap</kbd>
    </button>
  </div>
</template>

<script setup lang="ts">
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/vue';

const store = useEditorStore();
const tool = store.tool;
const buttonClass = 'flex items-center gap-1.5 rounded-md px-2.5 py-2 font-medium';
const tools = [
  { id: 'select', label: 'Sélection', icon: 'mdi:cursor-default-outline' },
  { id: 'edit', label: 'Modifier', icon: 'mdi:pencil-outline' },
  { id: 'split', label: 'Couper', icon: 'mdi:content-cut' },
] as const;
const ends = [
  { id: 'start', label: 'Prolonger le début' },
  { id: 'end', label: 'Prolonger la fin' },
] as const;
const hint = computed(() => {
  switch (tool.value) {
    case 'edit':
      return store.mapZoom.value < 15
        ? 'Zoomez pour ajouter des points.'
        : 'Glissez un point ou glissez un rond gris pour en ajouter un.';
    case 'split':
      return store.cutPreview.value
        ? 'Vérifiez les deux parties et donnez-leur un nom à gauche.'
        : 'Cliquez sur le tracé à l’endroit où vous voulez le couper.';
    case 'draw':
      return store.draft.value?.waypoints.length
        ? 'Cliquez pour continuer, double-cliquez pour terminer.'
        : 'Cliquez pour placer le départ.';
    case 'reroute':
      return store.rerouteStart.value === null
        ? 'Cliquez sur le premier point à retracer.'
        : 'Cliquez sur le dernier point à retracer.';
    default:
      return store.selected.value
        ? 'Choisissez un outil ou sélectionnez un autre tronçon.'
        : 'Sélectionnez un tronçon sur la carte ou dans la liste pour le modifier.';
  }
});
</script>
