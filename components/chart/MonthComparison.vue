<template>
  <div>
    <div class="flex flex-wrap justify-between items-start gap-2 mb-4">
      <div v-if="hasMonthComparison" class="flex flex-wrap gap-2">
        <button
          :class="[
            'px-3 py-1.5 text-sm rounded-md font-medium transition-colors',
            mode === 'single' ? 'bg-lvv-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
          ]"
          @click="mode = 'single'"
        >
          Par mois
        </button>
        <button
          :class="[
            'px-3 py-1.5 text-sm rounded-md font-medium transition-colors',
            mode === 'multi' ? 'bg-lvv-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200',
          ]"
          @click="mode = 'multi'"
        >
          Évolution annuelle
        </button>
      </div>
      <ChartDisplayModeToggle class="ml-auto" />
    </div>

    <!-- Single month mode: month dropdown + bar chart -->
    <template v-if="activeMode === 'single'">
      <div class="flex items-center gap-2">
        <label for="month-comparison-select" class="text-xs text-gray-500 whitespace-nowrap lg:text-sm">Mois</label>
        <select
          id="month-comparison-select"
          v-model.number="selectedMonth"
          class="text-xs border border-gray-300 rounded-md shadow-sm focus:ring-lvv-blue-600 focus:border-lvv-blue-600 py-1 pl-2 pr-6"
        >
          <option v-for="month in months" :key="month.value" :value="month.value">{{ month.name }}</option>
        </select>
      </div>

      <ClientOnly>
        <highcharts :options="singleMonthChartOptions" class="mt-8">
          <ChartPartialDataLegend
            v-if="legend.hasPartialData || legend.hasEstimate"
            :partial="legend.hasPartialData"
            :estimated="legend.hasEstimate"
          />
        </highcharts>
      </ClientOnly>
    </template>

    <!-- Multi-year overlay mode: line chart -->
    <template v-else>
      <div v-if="yearCountOptions.length > 1" class="flex items-center gap-2 mt-2">
        <label for="year-count-comparison-select" class="text-xs text-gray-500 whitespace-nowrap lg:text-sm">
          Nombre d'années
        </label>
        <select
          id="year-count-comparison-select"
          v-model.number="selectedYearCount"
          class="text-xs border border-gray-300 rounded-md shadow-sm focus:ring-lvv-blue-600 focus:border-lvv-blue-600 py-1 pl-2 pr-6"
        >
          <option v-for="n in yearCountOptions" :key="n" :value="n">
            {{ n === allYears.length ? `Toutes (${n})` : n }}
          </option>
        </select>
      </div>
      <ClientOnly>
        <highcharts :options="multiYearChartOptions" class="mt-4">
          <ChartPartialDataLegend
            v-if="legend.hasPartialData || legend.hasEstimate"
            variant="line"
            :partial="legend.hasPartialData"
            :estimated="legend.hasEstimate"
          />
        </highcharts>
      </ClientOnly>
    </template>
  </div>
</template>

<script setup lang="ts">
import { useChartDisplayMode } from '~/composables/useChartDisplayMode';
import {
  dailyBar,
  estimatedMarkerStyle,
  estimateTooltipFormatter,
  isUnestimatedMonth,
  partialLineZones,
  partialMarkerStyle,
  partialPointNote,
  stackEstimateColumns,
  summarizeCounts,
  type CountBar,
} from '~/composables/useCounterIncidents';
import { useEstimateDisplay } from '~/composables/useEstimateDisplay';
import { integerQueryParam, useQueryParam, valuesQueryParam } from '~/composables/useQueryParam';
import type { Count } from '~/types';

const props = defineProps({
  title: { type: String, required: true },
  data: { type: Object, required: true },
  syncUrl: { type: Boolean, default: false },
});

const displayMode = useChartDisplayMode();
const showEstimates = useEstimateDisplay();

function daysInMonthOf(monthIso: string): number {
  const d = new Date(monthIso);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

function barFor(c: Count): CountBar {
  const bar = summarizeCounts(props.data.incidents, [c], showEstimates.value);
  return displayMode.value === 'daily' ? dailyBar(bar, daysInMonthOf(c.month)) : bar;
}

const months = [
  { name: 'Janvier', value: 0 },
  { name: 'Février', value: 1 },
  { name: 'Mars', value: 2 },
  { name: 'Avril', value: 3 },
  { name: 'Mai', value: 4 },
  { name: 'Juin', value: 5 },
  { name: 'Juillet', value: 6 },
  { name: 'Août', value: 7 },
  { name: 'Septembre', value: 8 },
  { name: 'Octobre', value: 9 },
  { name: 'Novembre', value: 10 },
  { name: 'Décembre', value: 11 },
];

const monthLabels = months.map((m) => m.name);

const counts: Count[] = props.data.counts;
const isPartial = (count: Count) => isUnestimatedMonth(props.data.incidents, count, showEstimates.value);
const carriesEstimate = (count: Count) => (count.estimated ?? 0) > 0;
const allYears = [...new Set(counts.map((item: Count) => new Date(item.month).getFullYear()))].sort();
const hasMonthComparison = new Set(counts.map((item: Count) => new Date(item.month).getMonth())).size < counts.length;

const mode = ref<'single' | 'multi'>(hasMonthComparison ? 'single' : 'multi');
const activeMode = computed(() => (hasMonthComparison ? mode.value : 'multi'));

const lastRecord = counts[counts.length - 1]!;
const lastRecordMonth = new Date(lastRecord.month).getMonth();
const selectedMonth = ref<number>(lastRecordMonth);
const selectedMonthName = computed(() => months[selectedMonth.value]?.name ?? '');

const defaultYearCount = Math.min(4, allYears.length);
const selectedYearCount = ref(defaultYearCount);
const yearCountOptions = computed(() => {
  const options: number[] = [];
  for (let i = 2; i <= allYears.length; i++) {
    options.push(i);
  }
  return options;
});

if (props.syncUrl) {
  useQueryParam('comparaison', mode, valuesQueryParam({ mois: 'single', evolution: 'multi' }));
  useQueryParam('comparaison-mois', selectedMonth, integerQueryParam(0, 11, 1));
  useQueryParam('comparaison-annees', selectedYearCount, integerQueryParam(2, allYears.length));
}

const singleMonthCounts = computed(() => {
  return counts
    .filter((count: Count) => new Date(count.month).getMonth() === selectedMonth.value)
    .sort((a: Count, b: Count) => new Date(a.month).getTime() - new Date(b.month).getTime());
});

const singleMonthYears = computed(() => {
  return singleMonthCounts.value.map((count: Count) =>
    new Date(count.month).toLocaleString('fr-FR', { month: 'short', year: 'numeric' }).replace('.', ''),
  );
});

const legend = computed(() => {
  const displayYears = allYears.slice(-selectedYearCount.value);
  const displayed =
    activeMode.value === 'single'
      ? singleMonthCounts.value
      : counts.filter((count: Count) => displayYears.includes(new Date(count.month).getFullYear()));

  return { hasPartialData: displayed.some(isPartial), hasEstimate: displayed.some(carriesEstimate) };
});

const singleMonthChartOptions = computed(() => {
  const isDaily = displayMode.value === 'daily';
  const unit = isDaily ? 'passages/jour' : 'passages';
  const bars = singleMonthCounts.value.map(barFor);
  const { hasEstimate, hasPartialData, stacking, measured, estimated } = stackEstimateColumns(bars, {
    color: '#152B68',
    maxColor: '#C84271',
    labels: true,
  });

  return {
    chart: { type: 'column' },
    title: { text: `${props.title} - ${selectedMonthName.value}` },
    credits: { enabled: false },
    legend: { enabled: false },
    xAxis: { categories: singleMonthYears.value },
    yAxis: { min: 0, title: { text: isDaily ? 'Passages / jour' : 'Fréquentation' } },
    tooltip: {
      valueSuffix: ` ${unit}`,
      ...(hasEstimate || hasPartialData
        ? { formatter: estimateTooltipFormatter(bars, singleMonthYears.value, unit) }
        : {}),
    },
    plotOptions: {
      column: { pointPadding: 0.2, borderWidth: 0, stacking },
      series: {
        dataLabels: { enabled: true },
      },
    },
    series: [
      ...(hasEstimate ? [{ id: 'estimated', name: 'estimation', data: estimated }] : []),
      { id: 'measured', name: isDaily ? 'passages/jour' : 'fréquentation', data: measured },
    ],
  };
});

const yearColors = [
  '#C84271',
  '#152B68',
  '#6B9BD2',
  '#D97706',
  '#059669',
  '#7C3AED',
  '#DC2626',
  '#2563EB',
  '#84CC16',
  '#F59E0B',
  '#EC4899',
  '#9CA3AF',
];

const ESTIMATE_POINT_FORMAT =
  '<span style="color:{point.color}">\u25CF</span> {series.name}: <b>{point.y}</b>{point.custom.note}<br/>';

const multiYearChartOptions = computed(() => {
  const displayYears = allYears.slice(-selectedYearCount.value);

  const series = displayYears
    .slice()
    .reverse()
    .map((year, index) => {
      const color = yearColors[index % yearColors.length]!;
      const yearCounts = counts.filter((item: Count) => new Date(item.month).getFullYear() === year);
      const monthCounts = monthLabels.map((_, monthIndex) =>
        yearCounts.find((item: Count) => new Date(item.month).getMonth() === monthIndex),
      );

      const data = monthCounts.map((found) => {
        if (!found) {
          return null;
        }

        const bar = barFor(found);
        if (bar.estimated > 0) {
          const note = ` (dont ${bar.estimated.toLocaleString('fr-FR')} estimés)`;
          return { y: bar.measured + bar.estimated, custom: { note }, ...estimatedMarkerStyle(color) };
        }

        return bar.partial
          ? { y: bar.measured, custom: { note: partialPointNote() }, ...partialMarkerStyle() }
          : bar.measured;
      });

      return {
        name: String(year),
        data,
        color,
        ...partialLineZones(monthCounts.map((found) => found !== undefined && isPartial(found))),
        lineWidth: index === 0 ? 3 : 2,
        marker: { radius: index === 0 ? 4 : 3 },
        opacity: index > 3 ? 0.5 : 1,
      };
    });

  const isDaily = displayMode.value === 'daily';
  const titleSuffix =
    allYears.length === 1
      ? ` - ${allYears[0]}`
      : selectedYearCount.value === allYears.length
        ? ' - toutes les années'
        : ` - ${selectedYearCount.value} dernières années`;

  return {
    chart: { type: 'line' },
    title: { text: `${props.title}${titleSuffix}` },
    credits: { enabled: false },
    xAxis: {
      categories: monthLabels.map((m) => m.slice(0, 4) + '.'),
    },
    yAxis: { min: 0, title: { text: isDaily ? 'Passages / jour' : 'Passages' } },
    tooltip: {
      shared: true,
      crosshairs: true,
      valueSuffix: isDaily ? ' passages/jour' : ' passages',
      ...(legend.value.hasPartialData || (legend.value.hasEstimate && showEstimates.value)
        ? { pointFormat: ESTIMATE_POINT_FORMAT }
        : {}),
    },
    plotOptions: {
      line: { connectNulls: false },
      series: { dataLabels: { enabled: false } },
    },
    series,
    responsive: {
      rules: [
        {
          condition: { maxWidth: 500 },
          chartOptions: {
            yAxis: { title: { text: undefined } },
          },
        },
      ],
    },
  };
});
</script>
