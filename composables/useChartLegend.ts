import type { InjectionKey } from 'vue';
import type { ChartLegendEntry } from '~/helpers/chartImage';

type LegendRegistry = Map<symbol, () => ChartLegendEntry[]>;

const CHART_LEGEND_KEY: InjectionKey<LegendRegistry> = Symbol('chart-legend');
const KIND_ORDER: Record<ChartLegendEntry['kind'], number> = { note: 0, estimated: 1, partial: 2 };

export function provideChartLegend(): () => ChartLegendEntry[] {
  const registry: LegendRegistry = new Map();
  provide(CHART_LEGEND_KEY, registry);
  return () => {
    const entries = [...registry.values()].flatMap((getEntries) => getEntries());
    const unique = new Map(entries.map((entry) => [JSON.stringify(entry), entry]));
    return [...unique.values()].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  };
}

export function registerChartLegend(entries: () => ChartLegendEntry[]) {
  const registry = inject(CHART_LEGEND_KEY, undefined);
  if (!registry) {
    return;
  }

  const id = Symbol('chart-legend-entry');
  registry.set(id, entries);
  onBeforeUnmount(() => registry.delete(id));
}
