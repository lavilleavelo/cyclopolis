import {
  type FiltersState,
  type FilterActions,
  isCompteurFeature,
  isLineStringFeature,
  isPerspectiveFeature,
  isPointFeature,
  type LaneQuality,
  type LaneStatus,
  type LineFilterItem,
  type UseBikeLaneFiltersOptions,
} from '~/types';
import type { Collections } from '@nuxt/content';
import { LANE_TYPE_STYLES, MAP_DISPLAY_MODES, matchesLaneTypeStyle } from '~/helpers/map-display';
import { useRoute, useRouter } from 'vue-router';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
dayjs.locale('fr');

export function useBikeLaneFilters({
  allFeatures,
  allGeojsons,
  allLines,
  otherNetworks,
  defaultDisplayMode,
}: UseBikeLaneFiltersOptions) {
  const { getAllUniqLineStrings, getDistance } = useStats();
  const { getLineColor } = useColors();
  const { getLineShortName, getLineLabel, getLineCategory } = useConfig();
  const route = useRoute();
  const router = useRouter();
  const currentPage = route.name;
  const { mapDisplayMode } = useSettings();

  const statusFilters = ref([
    {
      label: 'Terminé',
      isEnabled: true,
      statuses: ['done'],
    },
    {
      label: 'En travaux',
      isEnabled: true,
      statuses: ['wip', 'tested'],
      customStyle: {
        backgroundColor: '#152B68',
        borderColor: '#FFFFFF',
        borderStyle: 'dashed' as const,
        borderWidth: '2px',
        textColor: '#FFFFFF',
      },
    },
    {
      label: 'Prévu',
      isEnabled: true,
      statuses: ['planned'],
      customStyle: {
        backgroundColor: '#8B7FA0',
        borderColor: '#8B7FA0',
        textColor: '#FFFFFF',
      },
    },
    {
      label: 'Priorité 2030',
      isEnabled: true,
      statuses: ['priority-2030'],
      customStyle: {
        backgroundColor: '#C84271',
        borderColor: '#C84271',
        textColor: '#FFFFFF',
      },
    },
    {
      label: 'Souhaité',
      isEnabled: true,
      statuses: ['postponed'],
      customStyle: {
        backgroundColor: '#C84271',
        borderColor: '#C84271',
        textColor: '#FFFFFF',
      },
    },
    // { label: 'Inconnu', isEnabled: true, statuses: ['unknown'] },
  ]);

  const typeFilters = ref(
    LANE_TYPE_STYLES.map((style) => ({
      id: style.id,
      label: style.label,
      isEnabled: true,
      types: style.types,
      quality: style.quality,
    })),
  );

  const qualityFilters = ref([
    {
      label: 'Satisfaisant',
      isEnabled: true,
      qualities: ['satisfactory'],
    },
    {
      label: 'Non satisfaisant',
      isEnabled: true,
      qualities: ['unsatisfactory'],
      customStyle: {
        backgroundColor: '#C84271',
        borderColor: '#fff',
        borderStyle: 'dashed' as const,
        borderWidth: '2px',
        textColor: '#FFFFFF',
      },
    },
  ]);

  const lineFilters = ref<LineFilterItem[]>([]);

  const showCounters = ref(false);
  const showPerspectives = ref(false);

  const dateRange = ref<[number, number]>([0, 0]);
  const minDate = ref(0);
  const maxDate = ref(0);
  const dateSteps = ref<number[]>([]);

  function applyFiltersFromQuery() {
    const query = route.query;

    if (Object.hasOwn(query, 'statuses')) {
      const statusesQuery = query.statuses;
      const enabled = statusesQuery && (statusesQuery as string).length > 0 ? (statusesQuery as string).split(',') : [];
      statusFilters.value.forEach((f) => (f.isEnabled = f.statuses.every((s) => enabled.includes(s))));
    }

    if (Object.hasOwn(query, 'types')) {
      const typesQuery = query.types;
      const enabled = typesQuery && (typesQuery as string).length > 0 ? (typesQuery as string).split(',') : [];
      typeFilters.value.forEach((f) => (f.isEnabled = enabled.includes(f.id)));
    }

    if (Object.hasOwn(query, 'qualities')) {
      const qualitiesQuery = query.qualities;
      const enabled =
        qualitiesQuery && (qualitiesQuery as string).length > 0 ? (qualitiesQuery as string).split(',') : [];
      qualityFilters.value.forEach((f) => (f.isEnabled = f.qualities.every((q) => enabled.includes(q))));
    }

    if (defaultDisplayMode && import.meta.client) {
      mapDisplayMode.value = MAP_DISPLAY_MODES.find((mode) => mode.id === query.display)?.id ?? defaultDisplayMode;
    }

    if (Object.hasOwn(query, 'counters') || query.modal === 'counter') {
      showCounters.value = query.counters === '1' || query.modal === 'counter';
    }

    showPerspectives.value = query.photos === '1';

    if (lineFilters.value.length > 0 && Object.hasOwn(query, 'lines')) {
      const linesQuery = query.lines;
      const enabled =
        linesQuery && (linesQuery as string).length > 0 ? (linesQuery as string).split(',').map((l) => +l) : [];
      lineFilters.value.forEach((f) => (f.isEnabled = enabled.includes(f.line)));
    }

    if (dateSteps.value.length > 0 && query.start && query.end) {
      const parseYearMonth = (str: string): number => {
        const parts = str.split('-');
        if (parts.length !== 2) {
          return 999999;
        }

        const year = parseInt(parts[0]!);
        const month = parseInt(parts[1]!) - 1;
        return year * 12 + month;
      };

      const startMonth = parseYearMonth(query.start as string);
      const endMonth = parseYearMonth(query.end as string);
      const startIdx = dateSteps.value.findIndex((m) => m >= startMonth);
      const endIdx = dateSteps.value.findIndex((m) => m >= endMonth);
      dateRange.value = [startIdx >= 0 ? startIdx : 0, endIdx >= 0 ? endIdx : maxDate.value];
    }
  }

  watch(() => route.query, applyFiltersFromQuery, { immediate: true });

  const isReady = ref(false);
  onMounted(() => {
    void nextTick(() => {
      isReady.value = true;
    });
  });

  if (defaultDisplayMode) {
    watch([mapDisplayMode, isReady], ([displayMode, ready]) => {
      if (!ready || currentPage !== route.name) {
        return;
      }
      const display = displayMode === defaultDisplayMode ? undefined : displayMode;
      if (route.query.display === display) {
        return;
      }
      const newQuery = { ...route.query };
      if (display) {
        newQuery.display = display;
      } else {
        delete newQuery.display;
      }
      void router.replace({ query: newQuery });
    });
  }

  function processDateData(geojsonData: Pick<Collections['voiesCyclablesGeojson'], 'features'>[] | undefined | null) {
    if (!geojsonData) return;

    const uniqueDates = new Set<number>();

    geojsonData.forEach((geojson) => {
      geojson.features.forEach((feature) => {
        if ('doneAt' in feature.properties && feature.properties.doneAt) {
          const parts = feature.properties.doneAt.split('/');
          if (parts.length === 3) {
            const month = parseInt(parts[1]!) - 1; // 0 indexed, 11 = December!
            const year = parseInt(parts[2]!);
            const monthIndex = year * 12 + month;
            uniqueDates.add(monthIndex);
          }
        }
      });
    });

    if (uniqueDates.size > 0) {
      dateSteps.value = Array.from(uniqueDates).sort((a, b) => a - b);
      dateSteps.value.push(999999);

      minDate.value = 0;
      maxDate.value = dateSteps.value.length - 1;

      dateRange.value = [0, maxDate.value];
    }
  }

  if (allGeojsons) {
    watchEffect(() => {
      if (allGeojsons.value && allGeojsons.value.length > 0) {
        processDateData(allGeojsons.value);
        applyFiltersFromQuery();
      }
    });
  }

  const { palette, customColors } = useSettings();

  if (allLines) {
    watch(
      [allLines, palette, customColors, () => otherNetworks?.value],
      ([newLines]) => {
        if (newLines) {
          const linesSet = new Set<number>();
          newLines.forEach((voie) => {
            if (voie.line) linesSet.add(voie.line);
          });

          (otherNetworks?.value ?? [])
            .filter((network) => network.features.length > 0)
            .forEach((network) => linesSet.add(network.line));

          lineFilters.value = Array.from(linesSet)
            .sort((a, b) => a - b)
            .map((line) => {
              const color = getLineColor(line);
              const category = getLineCategory(line);
              return {
                label: category === 'secondary' ? getLineLabel(line) : getLineShortName(line),
                isEnabled: true,
                line,
                category,
                color,
                customStyle: {
                  backgroundColor: color,
                  borderColor: color,
                  textColor: '#FFFFFF',
                },
              };
            });

          applyFiltersFromQuery();
        }
      },
      { immediate: true },
    );
  }

  const visibleStatuses = computed(() =>
    statusFilters.value.filter((item) => item.isEnabled).flatMap((item) => item.statuses as LaneStatus[]),
  );
  const visibleTypeFilters = computed(() => typeFilters.value.filter((item) => item.isEnabled));
  const visibleQualities = computed(() =>
    qualityFilters.value.filter((item) => item.isEnabled).flatMap((item) => item.qualities as LaneQuality[]),
  );
  const visibleLines = computed(() => lineFilters.value.filter((item) => item.isEnabled).map((item) => item.line));
  const visibleDateRange = computed(() => {
    if (dateSteps.value.length > 0) {
      const startMonth = dateSteps.value[dateRange.value[0]] || 0;
      const endMonth = dateSteps.value[dateRange.value[1]] || 999999;
      return [startMonth, endMonth] as [number, number];
    }
    return undefined;
  });

  watch(
    [statusFilters, typeFilters, qualityFilters, lineFilters, dateRange, showCounters, showPerspectives],
    () => {
      if (!isReady.value) {
        return;
      }

      const newQuery = { ...route.query };

      const allStatuses = statusFilters.value.flatMap((f) => f.statuses);
      if (visibleStatuses.value.length < allStatuses.length) {
        newQuery.statuses = visibleStatuses.value.join(',');
      } else {
        delete newQuery.statuses;
      }

      if (visibleTypeFilters.value.length < typeFilters.value.length) {
        newQuery.types = visibleTypeFilters.value.map((f) => f.id).join(',');
      } else {
        delete newQuery.types;
      }

      const allQualities = qualityFilters.value.flatMap((f) => f.qualities);
      if (visibleQualities.value.length < allQualities.length) {
        newQuery.qualities = visibleQualities.value.join(',');
      } else {
        delete newQuery.qualities;
      }

      if (showCounters.value) {
        newQuery.counters = '1';
      } else {
        delete newQuery.counters;
      }

      if (showPerspectives.value) {
        newQuery.photos = '1';
      } else {
        delete newQuery.photos;
      }

      if (lineFilters.value.length > 0) {
        const allLines = lineFilters.value.map((f) => f.line);
        if (visibleLines.value.length < allLines.length) {
          newQuery.lines = visibleLines.value.join(',');
        } else {
          delete newQuery.lines;
        }
      }

      if (visibleDateRange.value && (dateRange.value[0] !== minDate.value || dateRange.value[1] !== maxDate.value)) {
        const formatMonthIndex = (monthIndex: number): string => {
          if (monthIndex >= 999999) {
            return '2026+';
          }

          const year = Math.floor(monthIndex / 12);
          const month = (monthIndex % 12) + 1;
          return `${year}-${month.toString().padStart(2, '0')}`;
        };

        newQuery.start = formatMonthIndex(visibleDateRange.value[0]);
        newQuery.end = formatMonthIndex(visibleDateRange.value[1]);
      } else {
        delete newQuery.start;
        delete newQuery.end;
      }

      if (currentPage !== route.name) {
        return;
      }
      void router.replace({ query: newQuery });
    },
    { deep: true },
  );

  const filteredFeatures = computed(() => {
    return (allFeatures.value ?? []).filter((feature) => {
      if (isCompteurFeature(feature)) {
        return showCounters.value;
      }

      if (isPerspectiveFeature(feature) && !showPerspectives.value) {
        return false;
      }

      if (isLineStringFeature(feature) || isPointFeature(feature)) {
        if (
          lineFilters.value.length > 0 &&
          feature.properties.line &&
          !visibleLines.value.includes(feature.properties.line)
        ) {
          return false;
        }
      }

      if (isLineStringFeature(feature)) {
        if (visibleDateRange.value) {
          let featureMonth = 999999;
          if (feature.properties.doneAt) {
            const parts = feature.properties.doneAt.split('/');
            if (parts.length === 3) {
              const month = parseInt(parts[1]!) - 1;
              const year = parseInt(parts[2]!);
              featureMonth = year * 12 + month;
            }
          }

          if (featureMonth < visibleDateRange.value[0] || featureMonth > visibleDateRange.value[1]) {
            return false;
          }
        }

        return (
          visibleStatuses.value.includes(feature.properties.status) &&
          visibleTypeFilters.value.some((item) => matchesLaneTypeStyle(item, feature.properties)) &&
          visibleQualities.value.includes(feature.properties.quality)
        );
      }

      return true;
    });
  });

  function computeDistance(selectedFeatures: Collections['voiesCyclablesGeojson']['features']) {
    if (!selectedFeatures || selectedFeatures.length === 0) {
      return 0;
    }

    const allUniqFeatures = getAllUniqLineStrings([{ features: selectedFeatures }]);
    return getDistance({ features: allUniqFeatures });
  }

  const totalDistance = computed(() => computeDistance(allFeatures.value));
  const filteredDistance = computed(() => computeDistance(filteredFeatures.value));

  const filters: FiltersState = {
    statusFilters,
    typeFilters,
    qualityFilters,
    lineFilters,
    dateRange,
    minDate,
    maxDate,
    dateSteps,
    showCounters,
    showPerspectives,
  };

  const actions: FilterActions = {
    toggleStatusFilter(index: number) {
      statusFilters.value[index].isEnabled = !statusFilters.value[index].isEnabled;
    },
    toggleTypeFilter(index: number) {
      typeFilters.value[index].isEnabled = !typeFilters.value[index].isEnabled;
    },
    toggleQualityFilter(index: number) {
      qualityFilters.value[index].isEnabled = !qualityFilters.value[index].isEnabled;
    },
    toggleLineFilter(index: number) {
      lineFilters.value[index].isEnabled = !lineFilters.value[index].isEnabled;
    },
    setDateRange(newDateRange: [number, number]) {
      dateRange.value = newDateRange;
    },
    toggleShowCounters() {
      showCounters.value = !showCounters.value;
    },
    toggleShowPerspectives() {
      showPerspectives.value = !showPerspectives.value;
    },
  };

  return {
    filters,
    actions,
    filteredFeatures,
    totalDistance,
    filteredDistance,
  };
}
