import type { MaybeRefOrGetter } from 'vue';

export type CounterFlow = {
  id: number;
  practice: 'bike' | 'scooter';
  name: string | null;
  direction: string | null;
  firstDay: string | null;
  lastDay: string | null;
  monthly: { month: string; total: number; days: number }[];
};

export type CounterFlows = {
  idPdc: number;
  lastDay: string | null;
  flows: CounterFlow[];
};

export function useCounterFlows(idPdc: number) {
  const { counterStatsApiUrl } = useRuntimeConfig().public;
  return useFetch<CounterFlows>(`${counterStatsApiUrl}/api/counters/${idPdc}/flows`, {
    key: `counter-flows-${idPdc}`,
    server: false,
    lazy: true,
  });
}

export type CounterFlowDays = {
  idPdc: number;
  start: string | null;
  flows: { id: number; values: (number | null)[] }[];
};

export function useCounterFlowDays(idPdc: number, from: MaybeRefOrGetter<string | undefined>) {
  const { counterStatsApiUrl } = useRuntimeConfig().public;
  return useFetch<CounterFlowDays>(`${counterStatsApiUrl}/api/counters/${idPdc}/flows/daily`, {
    key: `counter-flow-days-${idPdc}`,
    query: { from },
    server: false,
    lazy: true,
    immediate: false,
    watch: false,
  });
}
