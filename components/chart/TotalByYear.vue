<template>
  <div v-if="rollingYears.length === 0" class="rounded-lg bg-gray-50 px-4 py-8 text-center text-sm text-gray-600">
    <Icon name="mdi:calendar-clock-outline" class="text-2xl text-gray-400" />
    <p class="mt-2">
      Le compteur mesure les passages depuis {{ firstMonthLabel }}. Il faut douze mois de données pour calculer un total
      annuel, qui s'affichera ici à partir de {{ firstFullYearLabel }}.
    </p>
  </div>
  <div v-else>
    <div class="flex flex-wrap justify-between items-start gap-2 mb-4">
      <div class="flex flex-wrap gap-2">
        <button
          :class="[
            'px-3 py-1.5 text-sm rounded-md font-medium transition-colors',
            mode === 'rolling' ? 'bg-lvv-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
          ]"
          @click="mode = 'rolling'"
        >
          12 mois glissants
        </button>
        <button
          :class="[
            'px-3 py-1.5 text-sm rounded-md font-medium transition-colors',
            mode === 'ytd' ? 'bg-lvv-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
          ]"
          @click="mode = 'ytd'"
        >
          À date ({{ latestMonthLabel }})
        </button>
      </div>
      <ChartDisplayModeToggle />
    </div>
    <ClientOnly>
      <highcharts :options="chartOptions">
        <ChartPartialDataLegend
          v-if="modeData.hasPartialData || modeData.hasEstimate || modeData.hasHiddenEstimate"
          :partial="modeData.hasPartialData"
          :estimated="modeData.hasEstimate || modeData.hasHiddenEstimate"
        />
      </highcharts>
    </ClientOnly>
    <p v-if="mode === 'ytd'" class="mt-2 text-sm text-gray-500 italic">
      Comparaison à date : seuls les mois de janvier à {{ latestMonthLabel }} sont comptabilisés pour chaque année.
    </p>
    <p v-if="mode === 'rolling'" class="mt-2 text-sm text-gray-500 italic">
      Chaque barre représente le total des passages de {{ rollingStartMonthLabel }} à {{ latestMonthLabel }} (12 mois
      glissants).
    </p>
  </div>
</template>

<script setup lang="ts">
import { useChartDisplayMode } from '~/composables/useChartDisplayMode';
import {
  dailyBar,
  estimateTooltipFormatter,
  stackEstimateColumns,
  summarizeCounts,
  type CountBar,
} from '~/composables/useCounterIncidents';
import { useEstimateDisplay } from '~/composables/useEstimateDisplay';
import { useQueryParam, valuesQueryParam } from '~/composables/useQueryParam';
import type { Count } from '~/types';

const props = defineProps({
  title: { type: String, required: true },
  data: { type: Object, required: true },
  syncUrl: { type: Boolean, default: false },
});

const mode = ref<'ytd' | 'rolling'>('rolling');
if (props.syncUrl) {
  useQueryParam('annuel', mode, valuesQueryParam({ glissant: 'rolling', adate: 'ytd' }));
}
const displayMode = useChartDisplayMode();
const showEstimates = useEstimateDisplay();

const counts: Count[] = props.data.counts;

const lastRecord = counts[counts.length - 1]!;
const latestDate = new Date(lastRecord.month);
const latestYear = latestDate.getFullYear();
const latestMonth = latestDate.getMonth();
const latestMonthLabel = latestDate.toLocaleString('fr-FR', { month: 'long' });
const rollingStartMonthLabel = new Date(latestYear, latestMonth + 1, 1).toLocaleString('fr-FR', { month: 'long' });

const allYears = [...new Set(counts.map((item: Count) => new Date(item.month).getFullYear()))].sort();

const firstDate = new Date(`${counts[0]!.month}T00:00`);
const firstMonthLabel = firstDate.toLocaleString('fr-FR', { month: 'long', year: 'numeric' });
const firstFullYearLabel = new Date(firstDate.getFullYear() + 1, firstDate.getMonth(), 1).toLocaleString('fr-FR', {
  month: 'long',
  year: 'numeric',
});
const rollingYears = allYears.filter((year) => new Date(year - 1, latestMonth + 1, 1) >= firstDate);

function daysInMonthOf(monthIso: string): number {
  const d = new Date(monthIso);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

function summarize(matching: Count[]): CountBar {
  const bar = summarizeCounts(props.data.incidents, matching, showEstimates.value);
  if (displayMode.value !== 'daily') {
    return bar;
  }

  return dailyBar(
    bar,
    matching.reduce((acc: number, item: Count) => acc + daysInMonthOf(item.month), 0),
  );
}

function toChartData(categories: (string | number)[], bars: CountBar[]) {
  return { categories, bars, ...stackEstimateColumns(bars, { color: '#152B68', maxColor: '#C84271', labels: true }) };
}

function getYtdData() {
  const series = allYears.map((year) => {
    const matching = counts.filter((item: Count) => {
      const d = new Date(item.month);
      return d.getFullYear() === year && d.getMonth() <= latestMonth;
    });

    return summarize(matching);
  });

  return toChartData(allYears, series);
}

function getRollingData() {
  const series = rollingYears.map((year) => {
    const endDate = new Date(year, latestMonth, 1);
    const startDate = new Date(year - 1, latestMonth + 1, 1);

    const matching = counts.filter((item: Count) => {
      const d = new Date(`${item.month}T00:00`);
      return d >= startDate && d <= endDate;
    });

    return summarize(matching);
  });

  return toChartData(
    rollingYears.map((y) => `${y - 1}/${y}`),
    series,
  );
}

const modeData = computed(() => (mode.value === 'ytd' ? getYtdData() : getRollingData()));

const chartOptions = computed(() => {
  const isDaily = displayMode.value === 'daily';
  const unit = isDaily ? 'passages/jour' : 'passages';
  const { categories, bars, hasEstimate, hasPartialData, stacking, measured, estimated } = modeData.value;
  const titleSuffix = mode.value === 'ytd' ? ` (à date - janv. à ${latestMonthLabel})` : ' (12 mois glissants)';

  return {
    chart: { type: 'column' },
    title: { text: `${props.title}${titleSuffix}` },
    credits: { enabled: false },
    legend: { enabled: false },
    xAxis: { categories },
    yAxis: { min: 0, title: { text: isDaily ? 'Passages / jour' : 'Passages' } },
    tooltip: {
      valueSuffix: ` ${unit}`,
      ...(hasEstimate || hasPartialData ? { formatter: estimateTooltipFormatter(bars, categories, unit) } : {}),
    },
    plotOptions: {
      column: { pointPadding: 0.2, borderWidth: 0, stacking },
      series: {
        dataLabels: {
          enabled: true,
        },
      },
    },
    series: [
      ...(hasEstimate ? [{ id: 'estimated', name: 'estimation', data: estimated }] : []),
      { id: 'measured', name: unit, data: measured },
    ],
    responsive: {
      rules: [
        {
          condition: { maxWidth: 500 },
          chartOptions: {
            legend: {
              layout: 'horizontal',
              align: 'center',
              verticalAlign: 'bottom',
            },
            yAxis: { title: { text: undefined } },
          },
        },
      ],
    },
  };
});
</script>
