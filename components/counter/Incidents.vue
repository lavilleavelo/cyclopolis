<template>
  <template v-if="rows.length > 0">
    <ProseH3 id="pannes">Pannes et données partielles</ProseH3>
    <p>Voici les périodes où le compteur n'a pas tout compté.</p>

    <div
      v-for="row in ongoing"
      :key="row.key"
      class="not-prose mt-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3"
    >
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Icon name="mdi:wrench" class="text-amber-600" />
        <span class="font-semibold text-amber-900">{{ row.period }}</span>
        <span class="rounded-full bg-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900">en cours</span>
        <span class="text-sm text-amber-900">{{ row.duration }} mois</span>
      </div>
      <p class="mt-1 text-sm text-amber-900">
        <span class="font-medium">{{ row.title }}.</span>
        {{ row.details }} {{ row.estimate }}
      </p>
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
                <div class="text-xs text-gray-500">{{ row.details }} {{ row.estimate }}</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>

    <template v-if="hasEstimate">
      <ProseH4 id="estimation-des-passages">Comment nous estimons les passages manquants</ProseH4>
      <p>
        Quand certains capteurs s'arrêtent et que d'autres comptent encore, nous estimons les passages manquants à
        partir de l'année qui précède la panne. Si les capteurs aujourd'hui arrêtés y comptaient 120 vélos quand les
        autres en comptaient 100, nous ajoutons 120 vélos estimés chaque fois que les autres en comptent 100. Dans les
        graphiques, ces passages estimés sont en clair au-dessus des passages mesurés.
      </p>
      <p>
        Sur des périodes sans panne, où l'on peut vérifier, l'estimation s'écarte en général de 2 à 3&nbsp;% du vrai
        total. Après un an de panne, elle devient approximative.
      </p>
      <p>
        Si tout le compteur est à l'arrêt, ou si des jours manquent, nous n'estimons rien. Le mois est hachuré en orange
        et ne sert pas aux comparaisons d'une année sur l'autre.
      </p>
    </template>
    <p v-else>
      Sur ces périodes, les chiffres du compteur sont trop bas. Les mois concernés sont hachurés en orange dans les
      graphiques et ne servent pas aux comparaisons d'une année sur l'autre.
    </p>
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

function describeEstimate(incident: CounterIncident, months: Count[]) {
  if (incident.estimate === 'takeover') {
    return "Nous n'estimons rien pour cette panne. Les capteurs restants se sont mis à compter bien plus au même moment, ce qui fausserait le calcul.";
  }

  const estimatedMonths = months.filter((count) => (count.estimated ?? 0) > 0);
  const first = estimatedMonths[0]?.month;
  const last = estimatedMonths.at(-1)?.month;
  if (!first || !last) {
    return '';
  }

  const estimated = estimatedMonths.reduce((total, count) => total + (count.estimated ?? 0), 0);
  const period =
    first === last
      ? `en ${formatIncidentMonth(first)}`
      : `entre ${formatIncidentMonth(first)} et ${formatIncidentMonth(last)}`;
  const skipped = months.filter((count) => first <= count.month && count.month <= last).length - estimatedMonths.length;
  const exclusion = skipped > 0 ? `, hors ${skipped} mois sans estimation` : '';

  return [
    `Nous estimons qu'il manque ${estimated.toLocaleString('fr-FR')} passages ${period}${exclusion}.`,
    ...(incident.estimate === 'single-sensor'
      ? ["Ce calcul s'appuie sur un seul capteur, il est donc moins sûr."]
      : []),
    ...(months.length > 12 ? ["Après plus d'un an de panne, ce chiffre est approximatif."] : []),
  ].join(' ');
}

const hasEstimate = computed(() => props.counts.some((count) => (count.estimated ?? 0) > 0));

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
        estimate: incident.type === 'partial' ? describeEstimate(incident, months) : '',
      };
    });
});

const ongoing = computed(() => rows.value.filter((row) => row.ongoing));
const past = computed(() => rows.value.filter((row) => !row.ongoing));
const pastLabel = computed(() =>
  past.value.length > 1 ? `${past.value.length} périodes passées` : '1 période passée',
);
</script>
