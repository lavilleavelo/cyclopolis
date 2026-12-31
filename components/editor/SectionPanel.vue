<template>
  <div v-if="section && file" class="flex h-full flex-col">
    <div class="border-b border-gray-200 px-4 py-3">
      <button
        type="button"
        class="mb-2 flex items-center gap-1 text-sm text-lvv-blue-600 hover:underline"
        @click="store.selectSection(null)"
      >
        <Icon name="mdi:arrow-left" class="h-4 w-4" />
        Tous les tronçons de {{ file.label }}
      </button>
      <h2 class="text-lg font-semibold leading-tight text-gray-900">{{ properties.name || 'Sans nom' }}</h2>
      <p class="mt-1 text-sm text-gray-500">
        {{ formatLength(length) }} · {{ coordinates.length }} points
        <span v-if="isNew" class="ml-1 rounded bg-green-100 px-1.5 text-xs text-green-800">nouveau</span>
        <span v-else-if="changed" class="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-800">modifié</span>
      </p>
      <button
        type="button"
        class="mt-1 flex items-center gap-1 text-xs text-lvv-blue-600 hover:underline"
        @click="geojsonOpen = true"
      >
        <Icon name="mdi:code-json" class="h-4 w-4" />
        Voir le GeoJSON du tronçon et de la voie
      </button>
    </div>

    <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
      <ul v-if="sectionIssues.length > 0" class="space-y-1">
        <li
          v-for="(issue, index) in sectionIssues"
          :key="index"
          class="flex gap-2 rounded-md px-2 py-1.5 text-sm"
          :class="issue.level === 'error' && issue.changed ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-900'"
        >
          <Icon :name="issue.level === 'error' ? 'mdi:alert-circle' : 'mdi:alert'" class="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {{ issue.message }}
            <span v-if="!issue.changed" class="block text-xs opacity-75"
              >Ce problème existait avant vos modifications.</span
            >
          </span>
        </li>
      </ul>

      <section class="space-y-3">
        <label class="block">
          <span class="text-sm font-medium text-gray-700">Nom du tronçon</span>
          <input
            :value="properties.name"
            type="text"
            class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            @change="update({ name: inputValue($event).trim() })"
          />
        </label>

        <div class="grid grid-cols-2 gap-3">
          <label class="block">
            <span class="text-sm font-medium text-gray-700">Statut</span>
            <select
              :value="properties.status"
              class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
              @change="update({ status: inputValue($event) })"
            >
              <option v-for="option in STATUS_OPTIONS" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
          </label>
          <label v-if="properties.status === 'done' || properties.doneAt" class="block">
            <span class="text-sm font-medium text-gray-700">Mis en service le</span>
            <input
              :value="toInputDate(properties.doneAt)"
              type="date"
              class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
              @change="update({ doneAt: fromInputDate(inputValue($event)) })"
            />
          </label>
        </div>

        <label class="block">
          <span class="text-sm font-medium text-gray-700">Type d’aménagement</span>
          <select
            :value="properties.type"
            class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            @change="update({ type: inputValue($event) })"
          >
            <option v-for="option in TYPE_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>

        <fieldset>
          <legend class="text-sm font-medium text-gray-700">Qualité</legend>
          <div class="mt-1 flex gap-4">
            <label v-for="option in QUALITY_OPTIONS" :key="option.value" class="flex items-center gap-1.5 text-sm">
              <input
                type="radio"
                :name="`quality-${section.item.uid}`"
                :value="option.value"
                :checked="properties.quality === option.value"
                @change="update({ quality: option.value })"
              />
              {{ option.label }}
            </label>
          </div>
        </fieldset>

        <label v-if="file.category !== 'other'" class="block">
          <span class="text-sm font-medium text-gray-700">Paragraphe de la page qui décrit ce tronçon</span>
          <select
            :value="properties.link ?? ''"
            class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm"
            @change="update({ link: inputValue($event) })"
          >
            <option value="" disabled>Choisir un paragraphe</option>
            <optgroup v-for="group in linkGroups" :key="group.label" :label="group.label">
              <option v-for="link in group.links" :key="link.value" :value="link.value">{{ link.label }}</option>
            </optgroup>
            <option v-if="properties.link && !knownLink" :value="properties.link">{{ properties.link }}</option>
          </select>
        </label>

        <details class="rounded-md border border-gray-200 px-3 py-2 text-sm">
          <summary class="cursor-pointer font-medium text-gray-700">Options avancées</summary>
          <div class="mt-3 space-y-3">
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="mt-1"
                :checked="!!properties.variante"
                @change="update({ variante: checked($event) })"
              />
              <span
                >Variante<span class="block text-xs text-gray-500">Le tronçon est affiché en transparence.</span></span
              >
            </label>
            <label class="flex items-start gap-2">
              <input
                type="checkbox"
                class="mt-1"
                :checked="!!properties.excludeFromStats"
                @change="update({ excludeFromStats: checked($event) })"
              />
              <span>
                Ne pas compter dans les statistiques
                <span class="block text-xs text-gray-500"
                  >Utile quand le même tracé est déjà compté sur une autre voie.</span
                >
              </span>
            </label>
            <label class="block">
              <span>Texte affiché le long du tracé</span>
              <input
                :value="properties.text ?? ''"
                type="text"
                class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1"
                @change="update({ text: inputValue($event).trim() })"
              />
            </label>
            <label class="block">
              <span>Identifiant de tronçon commun</span>
              <span class="block text-xs text-gray-500">
                Le même identifiant sur deux voies indique qu’elles partagent ce tronçon.
              </span>
              <input
                :value="properties.id ?? ''"
                type="text"
                class="mt-1 w-full rounded-md border border-gray-300 px-2 py-1"
                @change="update({ id: inputValue($event).trim() })"
              />
            </label>
          </div>
        </details>
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-semibold text-gray-900">Tracé</h3>
        <p class="text-sm text-gray-600">
          Glissez un point pour le déplacer. Glissez un petit rond gris pour ajouter un point. Cliquez sur un point pour
          le sélectionner.
        </p>
        <p v-if="twins.length > 0" class="rounded-md bg-blue-50 px-2 py-1.5 text-sm text-blue-900">
          Ce tracé est identique sur {{ twins.join(', ') }}. Vos changements de tracé s’appliquent aussi là-bas.
        </p>
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            :class="toolButton"
            @click="store.startDraw({ kind: 'extend', uid: section.item.uid, end: 'start' })"
          >
            <Icon name="mdi:ray-start-arrow" class="h-4 w-4" /> Prolonger le début
          </button>
          <button
            type="button"
            :class="toolButton"
            @click="store.startDraw({ kind: 'extend', uid: section.item.uid, end: 'end' })"
          >
            <Icon name="mdi:ray-end-arrow" class="h-4 w-4" /> Prolonger la fin
          </button>
          <button type="button" :class="toolButton" @click="store.startReroute()">
            <Icon name="mdi:map-marker-path" class="h-4 w-4" /> Retracer une partie
          </button>
          <button type="button" :class="toolButton" @click="store.snapSelected()">
            <Icon name="mdi:magnet" class="h-4 w-4" /> Caler sur les rues
          </button>
          <button
            type="button"
            :class="toolButton"
            :disabled="!canSplit"
            :title="canSplit ? '' : 'Sélectionnez d’abord un point au milieu du tracé'"
            @click="store.previewSplit({ index: store.selectedVertex.value!, point: coordinates[store.selectedVertex.value!]! })"
          >
            <Icon name="mdi:content-cut" class="h-4 w-4" /> Couper au point
          </button>
          <button
            type="button"
            :class="toolButton"
            :disabled="store.selectedVertex.value === null"
            @click="store.deleteSelectedVertex()"
          >
            <Icon name="mdi:close-circle-outline" class="h-4 w-4" /> Supprimer le point
          </button>
        </div>
        <EditorRoutingModePicker />
      </section>

      <section class="space-y-2">
        <h3 class="text-sm font-semibold text-gray-900">Comparaison avec OpenStreetMap</h3>
        <p v-if="!analysis" class="text-sm text-gray-600">
          Comparez ce tracé avec les rues d’OpenStreetMap pour connaître leur nom et les aménagements cyclables déjà
          présents.
        </p>
        <p v-else-if="analysis.status === 'loading'" class="flex items-center gap-2 text-sm text-gray-600">
          <Icon name="mdi:loading" class="h-4 w-4 animate-spin" /> Comparaison en cours…
        </p>
        <p v-else-if="analysis.status === 'error'" class="text-sm text-red-700">
          OpenStreetMap n’a pas trouvé de rue qui suit ce tracé.
        </p>
        <div v-else-if="analysis.summary" class="space-y-2 text-sm">
          <p v-if="analysis.stale" class="text-xs text-amber-800">Le tracé a changé depuis cette comparaison.</p>
          <ul class="space-y-1.5">
            <li v-for="entry in analysis.summary.types" :key="entry.type">
              <div class="flex items-center gap-2">
                <span class="flex-1">{{ typeLabel(entry.type) }}</span>
                <span class="tabular-nums text-gray-500">{{ percent(entry.length) }} %</span>
                <button
                  type="button"
                  class="whitespace-nowrap text-right text-xs text-lvv-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
                  :disabled="entry.type === properties.type"
                  @click="update({ type: entry.type })"
                >
                  {{ entry.type === properties.type ? 'Type actuel' : 'Utiliser ce type' }}
                </button>
              </div>
              <div class="mt-0.5 h-1 rounded-full bg-gray-100">
                <div class="h-1 rounded-full bg-lvv-blue-600" :style="{ width: `${percent(entry.length)}%` }" />
              </div>
            </li>
          </ul>
          <div v-if="analysis.summary.names.length > 0">
            <p class="text-gray-600">Rues traversées</p>
            <ul class="mt-1 space-y-1">
              <li v-for="entry in analysis.summary.names.slice(0, 6)" :key="entry.name" class="flex items-center gap-2">
                <span class="min-w-0 flex-1">{{ entry.name }}</span>
                <span class="tabular-nums text-gray-500">{{ formatLength(entry.length) }}</span>
                <button
                  type="button"
                  class="whitespace-nowrap text-xs text-lvv-blue-600 hover:underline disabled:text-gray-400 disabled:no-underline"
                  :disabled="properties.name === entry.name"
                  @click="update({ name: uniqueSectionName(entry.name) })"
                >
                  {{ properties.name === entry.name ? 'Nom actuel' : 'Utiliser ce nom' }}
                </button>
              </li>
            </ul>
          </div>
          <a
            v-if="analysis.summary.wayIds.length > 0"
            :href="`https://www.openstreetmap.org/way/${analysis.summary.wayIds[0]}`"
            target="_blank"
            rel="noopener"
            class="inline-flex items-center gap-1 text-xs text-lvv-blue-600 hover:underline"
          >
            Ouvrir sur openstreetmap.org <Icon name="mdi:open-in-new" class="h-3 w-3" />
          </a>
        </div>
        <button
          type="button"
          :class="toolButton"
          :disabled="analysis?.status === 'loading'"
          @click="store.analyse(section.item.uid)"
        >
          <Icon name="mdi:compare-horizontal" class="h-4 w-4" />
          {{ analysis ? 'Comparer à nouveau' : 'Comparer avec OpenStreetMap' }}
        </button>
      </section>

      <section class="border-t border-gray-200 pt-4">
        <button
          type="button"
          class="flex items-center gap-1 text-sm text-red-700 hover:underline"
          @click="store.deleteSelected()"
        >
          <Icon name="mdi:trash-can-outline" class="h-4 w-4" />
          Supprimer ce tronçon
        </button>
      </section>
    </div>
    <EditorGeoJsonDialog :open="geojsonOpen" initial-tab="section" @close="geojsonOpen = false" />
  </div>
</template>

<script setup lang="ts">
import { formatLength, lineLength } from '~/helpers/editor/geometry';
import {
  fromInputDate,
  QUALITY_OPTIONS,
  STATUS_OPTIONS,
  toInputDate,
  TYPE_OPTIONS,
  typeLabel,
} from '~/helpers/editor/labels';
import { findTwins, uniqueName } from '~/helpers/editor/operations';
import { isItemChanged } from '~/helpers/editor/validation';

const store = useEditorStore();
const geojsonOpen = ref(false);

const toolButton =
  'flex items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800 hover:border-lvv-blue-600 hover:text-lvv-blue-600 disabled:cursor-not-allowed disabled:opacity-40';

const section = computed(() => store.selected.value);
const file = computed(() => section.value?.file ?? null);
const properties = computed(() => section.value!.feature.properties);
const coordinates = computed(() => section.value?.feature.geometry.coordinates ?? []);
const length = computed(() => lineLength(coordinates.value));
const isNew = computed(() => section.value?.item.originalIndex === null);
const changed = computed(() => !!section.value && isItemChanged(section.value.file, section.value.item));
const analysis = computed(() => store.selectedAnalysis.value);

const sectionIssues = computed(() => store.issues.value.filter((issue) => issue.uid === section.value?.item.uid));

const canSplit = computed(
  () =>
    store.selectedVertex.value !== null &&
    store.selectedVertex.value > 0 &&
    store.selectedVertex.value < coordinates.value.length - 1,
);

const twins = computed(() => {
  if (!section.value) {
    return [];
  }
  const labels = findTwins(store.files.value, section.value.item.uid).map(
    (twin) => store.files.value[twin.path]?.label ?? twin.path,
  );
  return [...new Set(labels)];
});

const linkGroups = computed(() => {
  const current = file.value;
  if (!current) {
    return [];
  }
  const own = store.pageLinks.value[current.path] ?? [];
  const usedElsewhere = new Set(
    current.items
      .map((item) => item.feature.properties.link)
      .filter((link): link is string => typeof link === 'string'),
  );
  const others = Object.entries(store.pageLinks.value)
    .filter(([path]) => path !== current.path)
    .flatMap(([path, links]) =>
      links
        .filter((link) => usedElsewhere.has(link.value))
        .map((link) => ({ ...link, label: `${store.files.value[path]?.label} · ${link.label}` })),
    );
  return [
    { label: `Page de ${current.label}`, links: own },
    ...(others.length > 0 ? [{ label: 'Pages des autres voies', links: others }] : []),
  ];
});

const knownLink = computed(() =>
  linkGroups.value.some((group) => group.links.some((link) => link.value === properties.value.link)),
);

function inputValue(event: Event): string {
  return (event.target as HTMLInputElement | HTMLSelectElement).value;
}

function checked(event: Event): boolean {
  return (event.target as HTMLInputElement).checked;
}

function update(patch: Record<string, unknown>) {
  store.updateSelectedProperties(patch);
}

function percent(value: number): number {
  const total = analysis.value?.summary?.length ?? 0;
  return total > 0 ? Math.round((value / total) * 100) : 0;
}

function uniqueSectionName(name: string): string {
  return file.value && section.value ? uniqueName(file.value, name, section.value.item.uid) : name;
}
</script>
