import type { InjectionKey, MaybeRefOrGetter } from 'vue';
import type { ChartImageCredits } from '~/helpers/chartImage';

export const CHART_SOURCE_KEY: InjectionKey<MaybeRefOrGetter<string | undefined>> = Symbol('chart-source');

export function provideChartSource(source: MaybeRefOrGetter<string | undefined>) {
  provide(CHART_SOURCE_KEY, source);
}

export function useChartCredits() {
  const route = useRoute();
  const { getAssoName } = useConfig();
  const source = inject(CHART_SOURCE_KEY, undefined);
  return computed<ChartImageCredits>(() => ({
    assoName: getAssoName(),
    address: `${window.location.host}${route.path}`,
    source: toValue(source),
  }));
}
