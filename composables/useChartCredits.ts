import type { InjectionKey, MaybeRefOrGetter } from 'vue';

export const CHART_SOURCE_KEY: InjectionKey<MaybeRefOrGetter<string | undefined>> = Symbol('chart-source');

export function provideChartSource(source: MaybeRefOrGetter<string | undefined>) {
  provide(CHART_SOURCE_KEY, source);
}
