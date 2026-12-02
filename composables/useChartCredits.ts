import type { InjectionKey, MaybeRefOrGetter } from 'vue';
import type { ChartImageCredits, ChartSource } from '~/helpers/chartImage';

const AVATAR_LOGO_URL = '/logo-avatar-cerema.png';

export const AVATAR_SOURCE: ChartSource = { name: 'Avatar - Cerema', logo: AVATAR_LOGO_URL };
export const COMPARISON_SOURCE: ChartSource = {
  name: 'Eco-Counter (vélos) et Avatar - Cerema (voitures)',
  logo: AVATAR_LOGO_URL,
};

export function veloChartSource(source?: string): ChartSource {
  return { name: source === 'grand-lyon' ? 'Métropole de Lyon' : 'Eco-Counter' };
}

export const CHART_SOURCE_KEY: InjectionKey<MaybeRefOrGetter<ChartSource | undefined>> = Symbol('chart-source');

export function provideChartSource(source: MaybeRefOrGetter<ChartSource | undefined>) {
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
