<template>
  <div>
    <div class="flex justify-end mb-3">
      <ChartDisplayModeToggle />
    </div>
    <ClientOnly>
      <highcharts :options="chartOptions">
        <ChartPartialDataLegend
          v-if="columns.hasPartialData || columns.hasEstimate || columns.hasHiddenEstimate"
          :partial="columns.hasPartialData"
          :estimated="columns.hasEstimate || columns.hasHiddenEstimate"
          :dense="columns.dense"
        />
      </highcharts>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { useChartDisplayMode } from '~/composables/useChartDisplayMode';
import {
  dailyBar,
  estimateTooltip,
  partialTooltipNote,
  stackEstimateColumns,
  summarizeCounts,
} from '~/composables/useCounterIncidents';
import { useEstimateDisplay } from '~/composables/useEstimateDisplay';
import type { Count } from '~/types';

const props = defineProps({
  title: { type: String, required: true },
  data: { type: Object, required: true },
  color: { type: String, default: '#152B68' },
  maxColor: { type: String, default: '#C84271' },
});

const mode = useChartDisplayMode();
const showEstimates = useEstimateDisplay();

const counts: Count[] = props.data.counts;
const sorted = counts.slice().sort((a, b) => new Date(a.month).getTime() - new Date(b.month).getTime());

function daysInMonthOf(monthIso: string): number {
  const d = new Date(monthIso);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

const bars = computed(() =>
  sorted.map((c) => {
    const bar = summarizeCounts(props.data.incidents, [c], showEstimates.value);
    return mode.value === 'daily' ? dailyBar(bar, daysInMonthOf(c.month)) : bar;
  }),
);
const columns = computed(() =>
  stackEstimateColumns(bars.value, { color: props.color, maxColor: props.maxColor, labels: false }),
);

const chartOptions = computed(() => {
  const isDaily = mode.value === 'daily';
  const { hasEstimate, stacking, measured, estimated } = columns.value;
  const yLabel = isDaily ? 'Passages / jour' : 'Passages';
  const tooltipSuffix = isDaily ? 'passages/jour' : 'passages';

  return {
    chart: { type: 'column', height: 320 },
    title: { text: props.title },
    credits: { enabled: false },
    legend: { enabled: false },
    xAxis: {
      categories: sorted.map((c) => new Date(c.month).toLocaleString('fr-FR', { month: 'short', year: '2-digit' })),
      labels: { autoRotation: [-45], style: { fontSize: '10px' } },
      tickInterval: Math.max(1, Math.floor(sorted.length / 18)),
    },
    yAxis: { min: 0, title: { text: yLabel } },
    tooltip: {
      formatter(this: { x: string; y: number; point: { index: number } }) {
        const iso = sorted[this.point.index]?.month;
        const fullLabel = iso ? new Date(iso).toLocaleString('fr-FR', { month: 'long', year: 'numeric' }) : this.x;
        const headerLabel = fullLabel.charAt(0).toUpperCase() + fullLabel.slice(1);
        const bar = bars.value[this.point.index];
        if (bar && bar.estimated > 0) {
          return estimateTooltip({ title: headerLabel, bar, unit: tooltipSuffix });
        }

        const note = bar?.partial ? `<br/>${partialTooltipNote()}` : '';
        return `<b>${headerLabel}</b><br/>${this.y.toLocaleString('fr-FR')} ${tooltipSuffix}${note}`;
      },
    },
    plotOptions: { column: { pointPadding: 0.05, borderWidth: 0, stacking } },
    series: [
      ...(hasEstimate ? [{ id: 'estimated', type: 'column', name: 'Estimation', data: estimated }] : []),
      { id: 'measured', type: 'column', name: yLabel, data: measured },
    ],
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
