<template>
  <div class="flex h-full flex-col">
    <div class="border-b border-gray-200 px-4 py-3">
      <h2 class="text-lg font-semibold text-lvv-blue-600">{{ title }}</h2>
      <p class="text-sm text-gray-500">{{ store.currentFile.value?.label }}</p>
    </div>

    <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 text-sm">
      <ol class="space-y-2">
        <li
          v-for="(step, index) in steps"
          :key="index"
          class="flex gap-2"
          :class="step.done ? 'text-gray-400' : 'text-gray-800'"
        >
          <span
            class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
            :class="step.done ? 'bg-gray-200 text-gray-500' : 'bg-lvv-pink text-white'"
          >
            {{ index + 1 }}
          </span>
          <span>{{ step.text }}</span>
        </li>
      </ol>

      <EditorRoutingModePicker />

      <div class="rounded-md bg-gray-50 px-3 py-2 text-gray-700">
        <p>
          {{ pointCount }} point{{ pointCount > 1 ? 's' : '' }} · {{ formatLength(store.draftLength.value) }}
          <span v-if="pending" class="ml-1 inline-flex items-center gap-1 text-gray-500">
            <Icon name="mdi:loading" class="h-4 w-4 animate-spin" /> calcul…
          </span>
        </p>
      </div>

      <div v-if="detour" class="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
        <p>{{ detour }}</p>
        <p class="mt-1">
          Retirez le dernier point et ajoutez-en un au milieu, ou choisissez « Ligne droite » avant de cliquer à
          nouveau.
        </p>
      </div>

      <div class="space-y-1 text-xs text-gray-500">
        <p>Un clic sur un rond blanc accroche le tracé à un autre tronçon.</p>
        <p>Un clic près d’une piste d’OpenStreetMap se cale dessus.</p>
        <p>Maintenez la touche Alt pendant le clic pour ne rien accrocher.</p>
        <p>Vous pouvez glisser un point rose pour changer le passage.</p>
      </div>
    </div>

    <div class="space-y-2 border-t border-gray-200 p-4">
      <button
        type="button"
        class="w-full rounded-md bg-lvv-pink px-3 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40"
        :disabled="pointCount < 2"
        @click="store.finishDraw()"
      >
        Terminer le tracé
      </button>
      <div class="flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50 disabled:opacity-40"
          :disabled="pointCount === 0"
          @click="store.removeLastWaypoint()"
        >
          Retirer le dernier point
        </button>
        <button
          type="button"
          class="flex-1 rounded-md border border-gray-300 px-3 py-1.5 text-sm hover:bg-gray-50"
          @click="store.cancelTool()"
        >
          Annuler
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { formatLength } from '~/helpers/editor/geometry';
import { findSection } from '~/helpers/editor/operations';

const store = useEditorStore();

const target = computed(() => store.draft.value?.target);
const pointCount = computed(() => store.draft.value?.waypoints.length ?? 0);
const pending = computed(() => store.draftLegs.value.some((leg) => leg.status === 'pending'));
const detour = computed(() => store.draftLegs.value.findLast((leg) => leg.detour)?.detour ?? null);

const title = computed(() => {
  const current = target.value;
  if (current?.kind === 'extend') {
    const name = findSection(store.files.value, current.uid)?.feature.properties.name;
    return current.end === 'end' ? `Prolonger la fin de « ${name} »` : `Prolonger le début de « ${name} »`;
  }
  return 'Nouveau tronçon';
});

const steps = computed(() => {
  const extend = target.value?.kind === 'extend';
  return [
    extend
      ? { text: 'Le tracé part de l’extrémité choisie, marquée d’un rond blanc.', done: true }
      : { text: 'Cliquez sur la carte pour placer le départ.', done: pointCount.value > 0 },
    {
      text: 'Cliquez ensuite à chaque changement de rue. Le tracé suit les rues entre deux clics.',
      done: pointCount.value > 2,
    },
    { text: 'Double-cliquez sur le dernier point, ou appuyez sur Entrée, pour terminer.', done: false },
  ];
});
</script>
