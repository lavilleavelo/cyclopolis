<template>
  <template v-if="rows.some((row) => row.state !== 'empty')">
    <ProseH3 id="passages-par-capteur">Passages par capteur</ProseH3>
    <p>
      Ce compteur additionne les passages de {{ rows.length }} capteurs. Chacun suit un sens de circulation et un type
      de véhicule, parfois une seule voie.
    </p>

    <ClientOnly>
      <highcharts :options="chartOptions" class="mt-6 lg:p-4 lg:rounded-lg lg:shadow-md" />
    </ClientOnly>

    <details class="not-prose group mt-4">
      <summary
        class="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-gray-900 select-none"
      >
        <span class="flex items-center gap-1">
          <Icon
            name="mdi:chevron-right"
            class="-ml-1 text-xl text-gray-500 transition-transform group-open:rotate-90"
          />
          Détail des {{ rows.length }} capteurs
        </span>
        <span
          v-for="summary in summaries"
          :key="summary.label"
          class="rounded-full px-2 py-0.5 text-xs"
          :class="summary.class"
        >
          {{ summary.label }}
        </span>
      </summary>
      <div class="mt-2 overflow-x-auto">
        <table class="min-w-full text-sm">
          <thead>
            <tr class="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
              <th class="py-2 pr-3 font-medium">Capteur</th>
              <th class="py-2 pr-3 font-medium">État</th>
              <th class="py-2 pr-3 font-medium">En service</th>
              <th class="py-2 font-medium text-right">Passages / jour</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id" class="border-b border-gray-100 align-top">
              <td class="py-2 pr-3 min-w-[12rem]">
                <div class="flex items-start gap-2">
                  <span class="mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full" :style="{ backgroundColor: row.color }" />
                  <div>
                    <div class="font-medium text-gray-900">{{ row.label }}</div>
                    <div class="text-xs text-gray-500">{{ row.type }} · flux {{ row.id }}</div>
                  </div>
                </div>
              </td>
              <td class="py-2 pr-3">
                <span
                  class="rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap"
                  :class="STATES[row.state].class"
                >
                  {{ STATES[row.state].label }}
                </span>
                <div v-if="row.stoppedSince" class="mt-1 text-xs text-gray-500">depuis le {{ row.stoppedSince }}</div>
              </td>
              <td class="py-2 pr-3 whitespace-nowrap">{{ row.since }}</td>
              <td class="py-2 text-right whitespace-nowrap">{{ row.average }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-2 text-xs text-gray-500">
        Passages par jour calculés sur les douze derniers mois d'activité de chaque capteur, hors jours sans donnée.
      </p>
    </details>
  </template>
</template>

<script setup lang="ts">
import { dayToTimestamp, formatCount, formatDay } from '~/composables/useCounterDetailedStats';
import { useCounterFlows, type CounterFlow } from '~/composables/useCounterFlows';

const ACTIVE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const COLORS = {
  bike: ['#152B68', '#6B9BD2', '#C84271', '#059669', '#7C3AED', '#0891B2', '#84CC16', '#9CA3AF'],
  scooter: ['#EA580C', '#F59E0B', '#FDBA74', '#B45309'],
};
const STATES = {
  active: { label: 'Actif', plural: 'actifs', class: 'bg-emerald-100 text-emerald-800' },
  stopped: { label: "À l'arrêt", plural: "à l'arrêt", class: 'bg-amber-100 text-amber-800' },
  empty: { label: 'Aucune donnée', plural: 'sans donnée', class: 'bg-gray-100 text-gray-600' },
};

type State = keyof typeof STATES;

const props = defineProps<{ idPdc: number; name: string }>();

const { data } = useCounterFlows(props.idPdc);

function flowLabel(flow: CounterFlow): string {
  const parts = (flow.name ?? '').split('_').filter(Boolean);
  if (parts.length === 0) {
    return `Flux ${flow.id}`;
  }

  return (parts.length > 1 ? parts.slice(1) : parts).join(' · ');
}

function dailyAverage(flow: CounterFlow): string {
  const months = flow.monthly.filter((month) => month.days > 0).slice(-12);
  const days = months.reduce((sum, month) => sum + month.days, 0);
  return days > 0 ? formatCount(Math.round(months.reduce((sum, month) => sum + month.total, 0) / days)) : '–';
}

function flowState(flow: CounterFlow, counterLastDay: string | null | undefined): State {
  if (!flow.lastDay || !counterLastDay) {
    return 'empty';
  }

  const silentFor = dayToTimestamp(counterLastDay) - dayToTimestamp(flow.lastDay);
  return silentFor > ACTIVE_DAYS * DAY_MS ? 'stopped' : 'active';
}

const rows = computed(() => {
  const practiceIndex = { bike: 0, scooter: 0 };

  return (data.value?.flows ?? []).map((flow) => {
    const palette = COLORS[flow.practice];
    const state = flowState(flow, data.value?.lastDay);
    const stoppedDay =
      state === 'stopped' ? new Date(dayToTimestamp(flow.lastDay!) + DAY_MS).toISOString().slice(0, 10) : null;

    return {
      ...flow,
      state,
      color: palette[practiceIndex[flow.practice]++ % palette.length]!,
      label: flowLabel(flow),
      type: flow.practice === 'scooter' ? 'Trottinettes' : 'Vélos',
      stoppedSince: stoppedDay ? formatDay(stoppedDay) : null,
      since: flow.firstDay ? formatDay(flow.firstDay, { month: 'short', year: 'numeric' }) : '–',
      average: dailyAverage(flow),
    };
  });
});

const summaries = computed(() =>
  (Object.keys(STATES) as State[]).flatMap((state) => {
    const count = rows.value.filter((row) => row.state === state).length;
    return count > 0 ? [{ label: `${count} ${STATES[state].plural}`, class: STATES[state].class }] : [];
  }),
);

const chartOptions = computed(() => {
  const flows = rows.value.filter((row) => row.state !== 'empty');
  const months = [...new Set(flows.flatMap((flow) => flow.monthly.map((month) => month.month)))].sort();

  return {
    chart: { type: 'column', height: 340 + flows.length * 20 },
    title: { text: `Passages par capteur - ${props.name}` },
    credits: { enabled: false },
    xAxis: {
      categories: months.map((month) =>
        new Date(`${month}-01T00:00`).toLocaleString('fr-FR', { month: 'short', year: '2-digit' }),
      ),
      labels: { autoRotation: [-45], style: { fontSize: '10px' } },
      tickInterval: Math.max(1, Math.floor(months.length / 18)),
    },
    yAxis: { min: 0, title: { text: 'Passages' }, reversedStacks: false },
    tooltip: { shared: true, valueSuffix: ' passages' },
    plotOptions: { column: { stacking: 'normal', pointPadding: 0.05, groupPadding: 0, borderWidth: 0 } },
    series: flows.map((flow) => {
      const totals = new Map(flow.monthly.map((month) => [month.month, month.total]));
      return {
        name: flow.state === 'stopped' ? `${flow.label} (à l'arrêt)` : flow.label,
        color: flow.color,
        data: months.map((month) => totals.get(month) ?? 0),
      };
    }),
    responsive: {
      rules: [{ condition: { maxWidth: 500 }, chartOptions: { yAxis: { title: { text: undefined } } } }],
    },
  };
});
</script>
