<template>
  <div>
    <ClientOnly>
      <highcharts :options="chartOptions">
        <ChartPartialDataLegend v-if="hasPartialData" label="Données vélo partielles" />
      </highcharts>
    </ClientOnly>
    <p class="mt-2 text-sm text-gray-500 italic">
      Chaque barre représente le total des passages de {{ rollingStartMonthLabel }} à {{ latestMonthLabel }} (12 mois
      glissants).
    </p>
  </div>
</template>

<script setup lang="ts">
import { VELO_COLOR } from '~/composables/useCounterDetailedStats';
import { partialColumnStyle } from '~/composables/useCounterIncidents';
import { VELO_PARTIAL_NOTE, partialTooltipFormatter } from '~/composables/usePartialTooltip';

const props = defineProps<{
  name: string;
  data: { month: string; veloCount: number; voitureCount: number; veloPartial?: boolean }[];
}>();

const lastRecord = props.data[props.data.length - 1]!;
const latestDate = new Date(lastRecord.month);
const latestMonth = latestDate.getMonth();
const latestMonthLabel = latestDate.toLocaleString('fr-FR', { month: 'long' });
const rollingStartMonthLabel = new Date(latestDate.getFullYear(), latestMonth + 1, 1).toLocaleString('fr-FR', {
  month: 'long',
});

const allYears = [...new Set(props.data.map((item) => new Date(item.month).getFullYear()))].sort();

function getRollingData() {
  const firstDataDate = new Date(`${props.data[0]!.month}T00:00`);

  const eligibleYears = allYears.filter((year) => {
    const startDate = new Date(year - 1, latestMonth + 1, 1);
    return startDate >= firstDataDate;
  });

  const results = eligibleYears.map((year) => {
    const endDate = new Date(year, latestMonth, 1);
    const startDate = new Date(year - 1, latestMonth + 1, 1);

    const filtered = props.data.filter((item) => {
      const d = new Date(`${item.month}T00:00`);
      return d >= startDate && d <= endDate;
    });

    return {
      label: `${year - 1}/${year}`,
      velo: filtered.reduce((sum, item) => sum + item.veloCount, 0),
      voiture: filtered.reduce((sum, item) => sum + item.voitureCount, 0),
      veloPartial: filtered.some((item) => item.veloPartial),
    };
  });

  return {
    categories: results.map((d) => d.label),
    velo: results.map((d) => (d.veloPartial ? { y: d.velo, ...partialColumnStyle(VELO_COLOR) } : d.velo)),
    voiture: results.map((d) => d.voiture),
    partial: results.map((d) => d.veloPartial),
    hasPartialData: results.some((d) => d.veloPartial),
  };
}

const rollingData = computed(getRollingData);
const hasPartialData = computed(() => rollingData.value.hasPartialData);

const chartOptions = computed(() => {
  const d = rollingData.value;

  return {
    chart: { type: 'column', height: 400 },
    title: { text: `Fréquentation annuelle - ${props.name} (12 mois glissants)` },
    credits: { enabled: false },
    xAxis: { categories: d.categories, labels: { autoRotation: [-45], style: { fontSize: '10px' } } },
    yAxis: { min: 0, title: { text: 'Passages' } },
    tooltip: {
      shared: true,
      valueSuffix: ' passages',
      formatter: partialTooltipFormatter(d.partial, VELO_PARTIAL_NOTE),
    },
    plotOptions: {
      column: { pointPadding: 0.1, borderWidth: 0, groupPadding: 0.15 },
      series: { dataLabels: { enabled: true } },
    },
    series: [
      { name: 'Vélos', color: VELO_COLOR, data: d.velo },
      { name: 'Voitures', color: '#152B68', data: d.voiture },
    ],
    responsive: {
      rules: [
        {
          condition: { maxWidth: 500 },
          chartOptions: {
            yAxis: { title: { text: undefined } },
            plotOptions: { series: { dataLabels: { enabled: false } } },
          },
        },
      ],
    },
  };
});
</script>
