<template>
  <div>
    <div class="flex flex-wrap items-center gap-2 mb-4">
      <button
        :class="[
          'px-3 py-1.5 text-sm rounded-md font-medium transition-colors',
          mode === 'monthly' ? 'bg-lvv-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
        ]"
        @click="mode = 'monthly'"
      >
        Par mois
      </button>
      <button
        :class="[
          'px-3 py-1.5 text-sm rounded-md font-medium transition-colors',
          mode === 'yearly' ? 'bg-lvv-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
        ]"
        @click="mode = 'yearly'"
      >
        Par année
      </button>
      <div v-if="mode === 'monthly'" class="flex items-center gap-2 ml-2">
        <label for="year-count-share" class="text-sm text-gray-600">Années :</label>
        <select
          id="year-count-share"
          v-model="selectedYearCount"
          class="rounded-md border-gray-300 shadow-sm text-sm py-1 pl-2 pr-8"
        >
          <option v-for="n in yearCountOptions" :key="n" :value="n">
            {{ n === allYears.length ? `Toutes (${n})` : n }}
          </option>
        </select>
      </div>
    </div>
    <ClientOnly>
      <highcharts :options="chartOptions">
        <ChartPartialDataLegend v-if="hasPartialData" variant="band" label="Données vélo partielles" />
      </highcharts>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { partialPlotBands } from '~/composables/useCounterIncidents';
import { VELO_PARTIAL_NOTE, partialTooltipFormatter } from '~/composables/usePartialTooltip';
import { integerQueryParam, useQueryParam, valuesQueryParam } from '~/composables/useQueryParam';
import { addShareChartIcons, destroyChartIcons } from '~/helpers/chartIcons';

const props = defineProps<{
  name: string;
  data: { month: string; veloCount: number; voitureCount: number; veloPartial?: boolean }[];
  syncUrl?: boolean;
}>();

const mode = ref<'yearly' | 'monthly'>('monthly');

const allYears = [...new Set(props.data.map((item) => new Date(item.month).getFullYear()))].sort();
const selectedYearCount = ref(Math.min(3, allYears.length));
const yearCountOptions = computed(() => {
  const options: number[] = [];
  for (let i = 2; i <= allYears.length; i++) {
    options.push(i);
  }
  return options;
});

if (props.syncUrl) {
  useQueryParam('repartition', mode, valuesQueryParam({ mois: 'monthly', annee: 'yearly' }));
  useQueryParam('repartition-annees', selectedYearCount, integerQueryParam(2, allYears.length));
}

function toPct(velo: number, voiture: number) {
  const total = velo + voiture;
  return {
    veloPct: total > 0 ? Math.round((velo / total) * 1000) / 10 : 0,
    voiturePct: total > 0 ? Math.round((voiture / total) * 1000) / 10 : 0,
  };
}

const recentMonths = computed(() =>
  props.data
    .slice()
    .sort((a, b) => new Date(a.month).getTime() - new Date(b.month).getTime())
    .slice(-selectedYearCount.value * 12),
);
const hasPartialData = computed(() =>
  (mode.value === 'monthly' ? recentMonths.value : props.data).some((item) => item.veloPartial),
);

const chartOptions = computed(() => {
  if (mode.value === 'monthly') {
    const recent = recentMonths.value;

    const categories = recent.map((item) =>
      new Date(item.month).toLocaleString('fr-FR', { month: 'short', year: '2-digit' }),
    );
    const pctData = recent.map((item) => toPct(item.veloCount, item.voitureCount));

    return buildChart(
      categories,
      pctData.map((d) => d.veloPct),
      pctData.map((d) => d.voiturePct),
      `Répartition mensuelle - ${props.name}`,
      'monthly',
      recent.map((item) => !!item.veloPartial),
    );
  }

  const yearlyData = props.data.reduce(
    (acc, item) => {
      const year = new Date(item.month).getFullYear();
      if (!acc[year]) acc[year] = { velo: 0, voiture: 0, partial: false };
      acc[year].velo += item.veloCount;
      acc[year].voiture += item.voitureCount;
      acc[year].partial ||= !!item.veloPartial;
      return acc;
    },
    {} as Record<number, { velo: number; voiture: number; partial: boolean }>,
  );

  const sorted = Object.entries(yearlyData)
    .map(([year, { velo, voiture, partial }]) => ({ year: parseInt(year), partial, ...toPct(velo, voiture) }))
    .sort((a, b) => a.year - b.year);

  return buildChart(
    sorted.map((d) => d.year),
    sorted.map((d) => d.veloPct),
    sorted.map((d) => d.voiturePct),
    `Répartition annuelle - ${props.name}`,
    'yearly',
    sorted.map((d) => d.partial),
  );
});

function buildChart(
  categories: (string | number)[],
  veloPct: number[],
  voiturePct: number[],
  title: string,
  chartMode: 'monthly' | 'yearly',
  partial: boolean[],
) {
  return {
    chart: {
      type: 'area',
      height: 400,
      events: {
        render(this) {
          destroyChartIcons(this);
          addShareChartIcons(this, chartMode);
        },
      },
    },
    title: { text: title },
    credits: { enabled: false },
    xAxis: {
      categories,
      labels: { autoRotation: [-45], style: { fontSize: '10px' } },
      plotBands: partialPlotBands(partial),
    },
    yAxis: {
      min: 0,
      max: 100,
      title: { text: 'Part (%)' },
      labels: { format: '{value}%' },
    },
    tooltip: {
      pointFormat: '<span style="color:{series.color}">{series.name}</span>: <b>{point.y}%</b><br/>',
      shared: true,
      formatter: partialTooltipFormatter(partial, VELO_PARTIAL_NOTE),
    },
    plotOptions: {
      area: {
        stacking: 'normal',
        lineColor: '#ffffff',
        lineWidth: 1,
        fillOpacity: 1,
        marker: { enabled: false },
      },
    },
    series: [
      { name: 'Voitures', color: '#152B68', data: voiturePct },
      { name: 'Vélos', color: '#C84271', data: veloPct },
    ],
    responsive: {
      rules: [
        {
          condition: { maxWidth: 500 },
          chartOptions: { yAxis: { title: { text: undefined } } },
        },
      ],
    },
  };
}
</script>
