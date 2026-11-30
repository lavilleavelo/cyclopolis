<template>
  <template v-if="rows.some((row) => row.state !== 'empty')">
    <ProseH3 id="passages-par-capteur">Passages par capteur</ProseH3>
    <p>
      Ce compteur additionne les passages de {{ rows.length }} capteurs. Chacun suit un sens de circulation et un type
      de véhicule, parfois une seule voie.
    </p>

    <div class="not-prose mt-6 flex flex-wrap items-center gap-2">
      <button
        v-for="option in MODES"
        :key="option.value"
        :class="[BUTTON_CLASS, mode === option.value ? ACTIVE_BUTTON_CLASS : INACTIVE_BUTTON_CLASS]"
        @click="selectMode(option.value)"
      >
        {{ option.label }}
      </button>
      <template v-if="mode === 'daily'">
        <span class="mx-1 h-5 w-px bg-gray-200" />
        <button
          v-for="range in RANGES"
          :key="range.label"
          :class="[BUTTON_CLASS, selectedDays === range.days ? ACTIVE_BUTTON_CLASS : INACTIVE_BUTTON_CLASS]"
          @click="selectRange(range.days)"
        >
          {{ range.label }}
        </button>
      </template>
    </div>

    <ClientOnly>
      <highcharts
        v-if="mode === 'monthly' || dailyChartOptions"
        :key="mode"
        :options="mode === 'daily' ? dailyChartOptions : chartOptions"
        class="mt-4 lg:p-4 lg:rounded-lg lg:shadow-md"
      />
      <p v-else-if="isDailyUnavailable" class="mt-4 text-sm italic">
        Les passages par jour sont momentanément indisponibles.
      </p>
      <div v-else class="mt-4 h-[380px] animate-pulse rounded-lg bg-gray-100" />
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
import { dayToTimestamp, formatCount, formatDay, useCounterDetailedStats } from '~/composables/useCounterDetailedStats';
import { useCounterFlowDays, useCounterFlows, type CounterFlow } from '~/composables/useCounterFlows';
import { useDayZoom } from '~/composables/useDayZoom';
import { useQueryParam, valuesQueryParam } from '~/composables/useQueryParam';

const ACTIVE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;
const COLORS = {
  bike: ['#152B68', '#6B9BD2', '#C84271', '#059669', '#7C3AED', '#0891B2', '#84CC16', '#9CA3AF'],
  scooter: ['#EA580C', '#F59E0B', '#FDBA74', '#B45309'],
};
const MODES = [
  { value: 'monthly', label: 'Par mois' },
  { value: 'daily', label: 'Par jour' },
] as const;
const RANGES = [
  { label: '3 mois', days: 91 },
  { label: '1 an', days: 365 },
  { label: '3 ans', days: 3 * 365 },
];
const BUTTON_CLASS = 'px-3 py-1.5 text-sm rounded-md font-medium transition-colors';
const ACTIVE_BUTTON_CLASS = 'bg-lvv-blue-600 text-white';
const INACTIVE_BUTTON_CLASS = 'bg-gray-100 text-gray-700 hover:bg-gray-200';
const SCHOOL_HOLIDAY_BAND_COLOR = 'rgba(79, 143, 214, 0.15)';
const MIN_LABELLED_HOLIDAY_DAYS = 7;
const MAX_LABELLED_RANGE_DAYS = 365;
const STATES = {
  active: { label: 'Actif', plural: 'actifs', class: 'bg-emerald-100 text-emerald-800' },
  stopped: { label: "À l'arrêt", plural: "à l'arrêt", class: 'bg-amber-100 text-amber-800' },
  empty: { label: 'Aucune donnée', plural: 'sans donnée', class: 'bg-gray-100 text-gray-600' },
};

type State = keyof typeof STATES;

const props = withDefaults(defineProps<{ idPdc: number; name: string; syncUrl?: boolean }>(), { syncUrl: true });

const { data } = useCounterFlows(props.idPdc);
const { data: stats } = useCounterDetailedStats({ type: 'velo', idPdc: props.idPdc });

type Mode = (typeof MODES)[number]['value'];

const mode = ref<Mode>('monthly');
const selectedDays = ref(365);
const showSchoolHolidays = ref(true);
if (props.syncUrl) {
  useQueryParam('capteurs', mode, valuesQueryParam<Mode>({ mois: 'monthly', jour: 'daily' }));
  useQueryParam('capteurs-plage', selectedDays, valuesQueryParam({ '3m': 91, '1a': 365, '3a': 3 * 365 }));
  useQueryParam('capteurs-vacances', showSchoolHolidays, valuesQueryParam({ 1: true, 0: false }));
}
const {
  zoom,
  zoomLabel,
  chartEvents: zoomChartEvents,
  axisEvents: zoomAxisEvents,
} = useDayZoom(props.syncUrl ? 'capteurs-zoom' : undefined);
const firstLoadedDay = computed(() =>
  data.value?.lastDay
    ? new Date(dayToTimestamp(data.value.lastDay) - RANGES.at(-1)!.days * DAY_MS).toISOString().slice(0, 10)
    : undefined,
);
const {
  data: flowDays,
  execute: loadFlowDays,
  status: flowDaysStatus,
} = useCounterFlowDays(props.idPdc, firstLoadedDay);
const isDailyUnavailable = computed(
  () => flowDaysStatus.value === 'error' || (flowDaysStatus.value === 'success' && !flowDays.value?.start),
);

watch(
  [mode, firstLoadedDay],
  () => {
    if (mode.value === 'daily' && firstLoadedDay.value && flowDaysStatus.value === 'idle') {
      loadFlowDays();
    }
  },
  { immediate: true },
);

function selectMode(value: Mode) {
  mode.value = value;
  zoom.value = null;
}

function selectRange(days: number) {
  selectedDays.value = days;
  zoom.value = null;
}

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

type TooltipContext = {
  x: number;
  points?: { y: number | null; series: { name: string; color: string } }[];
};

const dailyChartOptions = computed(() => {
  const start = flowDays.value?.start;
  if (!flowDays.value || !start) {
    return null;
  }

  const startTimestamp = dayToTimestamp(start);
  const valuesByFlow = new Map(flowDays.value.flows.map((flow) => [flow.id, flow.values]));
  const flows = rows.value.filter((row) => valuesByFlow.get(row.id)?.some((value) => value !== null));
  const length = Math.max(0, ...flowDays.value.flows.map((flow) => flow.values.length));
  const lastTimestamp = startTimestamp + (length - 1) * DAY_MS;
  const schoolHolidays = stats.value?.daily.schoolHolidays ?? [];
  const dense = selectedDays.value > RANGES[0]!.days;
  const showHolidayLabels = selectedDays.value <= MAX_LABELLED_RANGE_DAYS;

  return {
    chart: {
      type: 'column',
      height: 340 + flows.length * 20,
      zooming: { type: 'x', mouseWheel: { enabled: false } },
      events: zoomChartEvents,
    },
    lang: { locale: 'fr-FR', resetZoom: 'Réinitialiser le zoom' },
    title: { text: `Passages par capteur et par jour - ${props.name}` },
    subtitle: { text: zoomLabel.value },
    credits: { enabled: false },
    xAxis: {
      type: 'datetime',
      min: lastTimestamp - selectedDays.value * DAY_MS,
      max: lastTimestamp + DAY_MS / 2,
      crosshair: true,
      events: zoomAxisEvents,
      plotBands: (showSchoolHolidays.value ? schoolHolidays : []).map((holiday) => {
        const from = dayToTimestamp(holiday.start) - DAY_MS / 2;
        const to = dayToTimestamp(holiday.end) - DAY_MS / 2;
        const labelled = showHolidayLabels && to - from >= MIN_LABELLED_HOLIDAY_DAYS * DAY_MS;
        return {
          from,
          to,
          color: SCHOOL_HOLIDAY_BAND_COLOR,
          label: labelled
            ? {
                text: holiday.name.replace(/^Vacances (de la |de |d')/, ''),
                y: 12,
                style: { color: '#6B7280', fontSize: '10px', textOverflow: 'none', whiteSpace: 'nowrap' },
              }
            : undefined,
        };
      }),
    },
    yAxis: { min: 0, title: { text: 'Passages / jour' }, reversedStacks: false },
    tooltip: {
      shared: true,
      formatter(this: TooltipContext) {
        const day = new Date(this.x).toISOString().slice(0, 10);
        const date = formatDay(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        const schoolHoliday = schoolHolidays.find((holiday) => day >= holiday.start && day < holiday.end);
        const points = (this.points ?? []).filter((point) => point.y !== null);
        const total = points.reduce((sum, point) => sum + (point.y ?? 0), 0);
        return [
          `<b>${date.charAt(0).toUpperCase()}${date.slice(1)}</b>`,
          ...(schoolHoliday ? [schoolHoliday.name] : []),
          ...points.map(
            (point) =>
              `<span style="color:${point.series.color}">●</span> ${point.series.name} : <b>${formatCount(point.y ?? 0)}</b>`,
          ),
          `Total : <b>${formatCount(total)}</b>`,
        ].join('<br/>');
      },
    },
    plotOptions: {
      series: { turboThreshold: 0 },
      column: {
        stacking: 'normal',
        pointRange: DAY_MS,
        pointPadding: dense ? 0 : 0.15,
        groupPadding: 0,
        borderWidth: 0,
        crisp: !dense,
      },
    },
    series: [
      ...flows.map((flow) => ({
        type: 'column',
        name: flow.state === 'stopped' ? `${flow.label} (à l'arrêt)` : flow.label,
        color: flow.color,
        data: valuesByFlow.get(flow.id)!.map((value, index) => [startTimestamp + index * DAY_MS, value]),
      })),
      {
        type: 'column',
        name: 'Vacances scolaires',
        showInLegend: schoolHolidays.length > 0,
        visible: showSchoolHolidays.value,
        color: SCHOOL_HOLIDAY_BAND_COLOR,
        enableMouseTracking: false,
        events: {
          legendItemClick: () => {
            showSchoolHolidays.value = !showSchoolHolidays.value;
            return false;
          },
        },
        data: [],
      },
    ],
    responsive: {
      rules: [{ condition: { maxWidth: 500 }, chartOptions: { yAxis: { title: { text: undefined } } } }],
    },
  };
});
</script>
