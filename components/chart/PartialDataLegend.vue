<template>
  <p v-if="estimated" class="not-prose mt-3 flex items-start gap-2 text-xs text-gray-600">
    <span
      v-if="variant === 'line'"
      class="mt-1 inline-block h-2.5 w-2.5 flex-shrink-0 rotate-45 border-2 border-lvv-blue-600 bg-white"
    />
    <span
      v-else
      class="mt-0.5 inline-block h-3 w-3 flex-shrink-0 rounded-sm"
      :class="{ 'border border-lvv-blue-600': !dense }"
      :style="{ backgroundImage: dense ? ESTIMATE_TINT : ESTIMATE_HATCH }"
    />
    <span v-if="showEstimates">
      <span class="font-medium text-lvv-blue-600">{{ ESTIMATE_LABEL }}</span>
      {{ estimateDetail }}
      Nous estimons ce que les capteurs en panne auraient compté, à partir des capteurs qui fonctionnent encore. Cette
      estimation est moins fiable quand la panne dure plus d'un an.
      <button type="button" class="font-medium text-lvv-blue-600 underline" @click="showEstimates = false">
        Masquer
      </button>
    </span>
    <span v-else>
      <span class="font-medium text-lvv-blue-600">{{ ESTIMATE_LABEL }}</span>
      {{ HIDDEN_ESTIMATE_DETAIL }}
      <button type="button" class="font-medium text-lvv-blue-600 underline" @click="showEstimates = true">
        Afficher
      </button>
    </span>
  </p>
  <p
    v-if="partial"
    class="not-prose flex items-center gap-2 text-xs text-gray-600"
    :class="estimated ? 'mt-1.5' : 'mt-3'"
  >
    <span
      v-if="variant === 'line'"
      class="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-full border-2 border-amber-600 bg-white"
    />
    <span v-else-if="variant === 'band'" class="inline-block h-3 w-4 flex-shrink-0 rounded-sm bg-amber-600/25" />
    <span
      v-else
      class="inline-block h-3 w-3 flex-shrink-0 rounded-sm border border-amber-600"
      :style="{ backgroundImage: HATCH }"
    />
    <span>
      <span class="font-medium text-amber-700">{{ label }}</span>
      {{ PARTIAL_DETAIL }}
    </span>
  </p>
</template>

<script setup lang="ts">
import { registerChartLegend } from '~/composables/useChartLegend';
import { useEstimateDisplay } from '~/composables/useEstimateDisplay';
import type { ChartLegendEntry } from '~/helpers/chartImage';

const props = withDefaults(
  defineProps<{
    variant?: 'column' | 'line' | 'band';
    label?: string;
    partial?: boolean;
    estimated?: boolean;
    dense?: boolean;
  }>(),
  {
    variant: 'column',
    label: 'Données partielles',
    partial: true,
    estimated: false,
    dense: false,
  },
);

const showEstimates = useEstimateDisplay();

const HATCH = 'repeating-linear-gradient(135deg, #D97706 0 1.5px, rgba(21, 43, 104, 0.3) 1.5px 5px)';
const ESTIMATE_HATCH = 'repeating-linear-gradient(135deg, #152B68 0 1px, rgba(21, 43, 104, 0.12) 1px 4px)';
const ESTIMATE_TINT = 'linear-gradient(to top, #152B68 0 45%, rgba(21, 43, 104, 0.35) 45% 100%)';
const ESTIMATE_LABEL = 'Passages estimés';
const HIDDEN_ESTIMATE_DETAIL = 'masqués. Le graphique ne montre que les passages mesurés.';
const PARTIAL_DETAIL = '(capteurs en panne ou jours sans donnée)';

const estimateDetail = computed(() =>
  props.variant === 'line' ? '(points en losange).' : '(partie claire en haut des barres).',
);

function estimateVariant(): ChartLegendEntry['variant'] {
  if (props.variant === 'line') {
    return 'line';
  }

  return props.dense ? 'dense' : 'column';
}

registerChartLegend(() => [
  ...(props.estimated
    ? [
        {
          kind: 'estimated' as const,
          variant: estimateVariant(),
          label: ESTIMATE_LABEL,
          detail: showEstimates.value ? '' : HIDDEN_ESTIMATE_DETAIL,
        },
      ]
    : []),
  ...(props.partial
    ? [{ kind: 'partial' as const, variant: props.variant, label: props.label, detail: PARTIAL_DETAIL }]
    : []),
]);
</script>
