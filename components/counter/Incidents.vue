<template>
  <template v-if="rows.length > 0">
    <ProseH3 id="pannes">Pannes et données partielles</ProseH3>
    <p>
      Sur les périodes ci-dessous, le compteur n'a pas tout compté et ses chiffres sont trop bas. Les mois concernés
      sont hachurés en orange dans les graphiques. Comme ils fausseraient les comparaisons, le site ne calcule pas
      d'évolution d'une année sur l'autre à partir de ces mois.
    </p>

    <div
      v-for="row in ongoing"
      :key="row.key"
      class="not-prose mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3"
    >
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Icon name="mdi:wrench" class="text-amber-600" />
        <span class="font-semibold text-amber-900">{{ row.title }}</span>
        <span class="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900">en cours</span>
      </div>
      <p class="mt-1 text-sm text-amber-900">{{ row.period }} ({{ row.duration }} mois). {{ row.details }}</p>
    </div>
    <p v-if="ongoing.length === 0" class="text-sm">Aucune panne en cours.</p>

    <details v-if="past.length > 0" class="not-prose group mt-4">
      <summary class="flex cursor-pointer items-center gap-1 text-sm font-medium text-gray-900 select-none">
        <Icon name="mdi:chevron-right" class="-ml-1 text-xl text-gray-500 transition-transform group-open:rotate-90" />
        {{ pastLabel }}
      </summary>
      <div class="mt-2 overflow-x-auto">
        <table class="min-w-full text-sm">
          <thead>
            <tr class="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
              <th class="py-2 pr-3 font-medium">Période</th>
              <th class="py-2 pr-3 font-medium text-right">Durée</th>
              <th class="py-2 font-medium">Problème</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in past" :key="row.key" class="border-b border-gray-100 align-top">
              <td class="py-2 pr-3 whitespace-nowrap">{{ row.period }}</td>
              <td class="py-2 pr-3 text-right whitespace-nowrap">{{ row.duration }} mois</td>
              <td class="py-2 min-w-[12rem]">
                <div class="font-medium text-gray-900">{{ row.title }}</div>
                <div class="text-xs text-gray-500">{{ row.details }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </template>
</template>

<script setup lang="ts">
import { capitalize } from '~/composables/useCounterDetailedStats';
import { formatIncidentMonth, listIncidents, type CounterIncident } from '~/composables/useCounterIncidents';
import type { Count } from '~/types';

const props = defineProps<{ incidents?: CounterIncident[] | null; counts: Count[] }>();

function describeOutage(months: Count[]) {
  const silent = months.filter((count) => count.count === 0).length;
  const incomplete = months.length - silent;
  if (incomplete === 0) {
    return { title: "Compteur à l'arrêt", details: 'Aucun passage transmis.' };
  }

  if (silent === 0) {
    return { title: 'Jours sans donnée', details: 'Au moins 3 jours sans aucun passage dans le mois.' };
  }

  return {
    title: "Compteur à l'arrêt et jours sans donnée",
    details: `${silent} mois sans aucun passage et ${incomplete} mois avec au moins 3 jours manquants.`,
  };
}

function describeLostSensors(incident: CounterIncident) {
  const sensors = incident.channels?.length ?? 0;
  const share = incident.share
    ? `, soit environ ${Math.round(incident.share * 100)}\u00A0% des passages habituels`
    : '';
  return {
    title: 'Capteurs sans donnée',
    details: sensors > 1 ? `${sensors} capteurs à l'arrêt${share}.` : `Un capteur à l'arrêt${share}.`,
  };
}

const rows = computed(() => {
  const lastMonth = props.counts.at(-1)?.month ?? '';

  return listIncidents(props.incidents, props.counts)
    .sort((a, b) => b.from.localeCompare(a.from))
    .map((incident) => {
      const to = incident.to ?? lastMonth;
      const months = props.counts.filter((count) => incident.from <= count.month && count.month <= to);
      const description = incident.type === 'partial' ? describeLostSensors(incident) : describeOutage(months);
      const period = incident.to
        ? incident.from === incident.to
          ? formatIncidentMonth(incident.from)
          : `${formatIncidentMonth(incident.from)} → ${formatIncidentMonth(incident.to)}`
        : `depuis ${formatIncidentMonth(incident.from)}`;

      return {
        key: `${incident.type}-${incident.from}`,
        period: capitalize(period),
        ongoing: !incident.to,
        duration: months.length,
        title: description.title,
        details: incident.message ?? description.details,
      };
    });
});

const ongoing = computed(() => rows.value.filter((row) => row.ongoing));
const past = computed(() => rows.value.filter((row) => !row.ongoing));
const pastLabel = computed(() =>
  past.value.length > 1 ? `${past.value.length} périodes passées` : '1 période passée',
);
</script>
