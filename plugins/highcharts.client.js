import { defineAsyncComponent, defineComponent, h, inject, toValue } from 'vue';
import ChartExpandable from '~/components/chart/Expandable.vue';
import CounterTestBanner from '~/components/counter/TestBanner.vue';
import { TEST_COUNTER_KEY } from '~/composables/useTestCounter';

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.component(
    'highcharts',
    defineAsyncComponent(async () => {
      const [{ default: Highcharts }, HighchartsVue] = await Promise.all([
        import('highcharts'),
        import('highcharts-vue'),
      ]);
      await import('highcharts/modules/pattern-fill');
      await import('highcharts/modules/exporting');
      Highcharts.setOptions({ palette: { colorScheme: 'light' }, exporting: { enabled: false } });
      const Chart = HighchartsVue.Chart ?? HighchartsVue.default.Chart;

      return defineComponent({
        inheritAttrs: false,
        setup(_, { attrs, slots }) {
          const isTest = inject(TEST_COUNTER_KEY, false);
          return () => {
            const { class: className, style, ...chartAttrs } = attrs;
            return h(ChartExpandable, { class: className, style, chart: Chart, chartAttrs }, () => [
              toValue(isTest) ? h(CounterTestBanner) : null,
              slots.default?.(),
            ]);
          };
        },
      });
    }),
  );
});
