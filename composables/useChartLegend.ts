import type { InjectionKey } from 'vue';
import type { ChartLegendEntry } from '~/helpers/chartImage';

type LegendRegistry = Map<symbol, () => ChartLegendEntry[]>;

const CHART_LEGEND_KEY: InjectionKey<LegendRegistry> = Symbol('chart-legend');

export function provideChartLegend(): () => ChartLegendEntry[] {
  const registry: LegendRegistry = new Map();
  provide(CHART_LEGEND_KEY, registry);
  return () => [...registry.values()][0]?.() ?? [];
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
