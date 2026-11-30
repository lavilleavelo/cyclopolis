<template>
  <svg
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    role="img"
    :aria-label="ariaLabel"
    class="overflow-visible"
  >
    <path
      v-if="segments.bridged"
      :d="segments.bridged"
      fill="none"
      :stroke="color"
      stroke-width="1"
      stroke-dasharray="2 2"
      opacity="0.7"
    />
    <path
      v-if="segments.solid"
      :d="segments.solid"
      fill="none"
      :stroke="color"
      stroke-width="1.5"
      stroke-linejoin="round"
      stroke-linecap="round"
    />
    <circle v-if="lastPoint" :cx="lastPoint.x" :cy="lastPoint.y" r="2" :fill="color" />
  </svg>
</template>

<script setup lang="ts">
const PADDING_Y = 2;

const props = withDefaults(
  defineProps<{
    values: (number | null)[];
    width?: number;
    height?: number;
    color?: string;
    ariaLabel?: string;
  }>(),
  { width: 80, height: 24, color: '#C84271', ariaLabel: 'Tendance' },
);

const points = computed(() => {
  const defined = props.values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (defined.length === 0) {
    return [];
  }

  const min = Math.min(...defined);
  const range = Math.max(...defined) - min || 1;
  const stepX = props.width / Math.max(props.values.length - 1, 1);
  const usableHeight = props.height - PADDING_Y * 2;

  return props.values.map((value, index) =>
    value === null || !Number.isFinite(value)
      ? null
      : { x: index * stepX, y: PADDING_Y + (1 - (value - min) / range) * usableHeight },
  );
});

const segments = computed(() => {
  const solid: string[] = [];
  const bridged: string[] = [];
  let previous: { x: number; y: number; index: number } | null = null;
  points.value.forEach((point, index) => {
    if (!point) {
      return;
    }

    if (previous) {
      const line = `M${previous.x.toFixed(1)},${previous.y.toFixed(1)} L${point.x.toFixed(1)},${point.y.toFixed(1)}`;
      (index - previous.index === 1 ? solid : bridged).push(line);
    }
    previous = { ...point, index };
  });
  return { solid: solid.join(' '), bridged: bridged.join(' ') };
});

const lastPoint = computed(() => points.value.findLast((point) => point !== null) ?? null);
</script>
