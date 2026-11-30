<template>
  <ContentFrame
    v-if="counter"
    header="compteur vélo"
    :title="counter.name"
    :sub-title="counter.arrondissement"
    :description="counter.description"
    :image-url="counter.imageUrl"
  >
    <ClientOnly fallback-tag="div">
      <template #fallback>
        <MapPlaceholder style="height: 40vh" additional-class="mt-6" />
      </template>
      <Map
        :features="features"
        :fit-bounds-features="counterFeatures"
        :options="{ roundedCorners: true, legend: false, filter: false, cooperativeGestures: true }"
        class="mt-6"
        style="height: 40vh"
      />
    </ClientOnly>

    <CounterTestBanner v-if="counter.test" />
    <CounterMaintenanceBanner
      :counts="counter.counts"
      :counter="{ type: 'velo', idPdc: counter.idPdc }"
      :incidents="counter.incidents"
      details-href="#pannes"
    />

    <CounterStatsSummary v-if="counterStats" :stats="counterStats" />

    <div v-if="(counter?.lines?.length || 0) > 0" class="mt-2 text-center justify-center">
      Ce compteur est installé sur
      <span>la </span>
      <span v-for="(line, index) in counter.lines" :key="line">
        <LineLink :line="String(line)" anchor="overview" />
        <span v-if="index < counter.lines.length - 2">, la </span>
        <span v-else-if="index === counter.lines.length - 2"> et la </span>
      </span>
    </div>

    <CounterLinks :voiture="matchingVoitureCounter?.path" :comparison="comparisonPath" class="mt-4" />

    <ProseH2 id="total-des-passages-par-annee">Total des passages par année</ProseH2>
    <p>Ce premier diagramme représente le nombre total de passages détecté par le compteur vélo chaque année.</p>
    <ChartTotalByYear
      :title="graphTitles.totalByYear"
      :data="counter"
      sync-url
      class="mt-8 lg:p-4 lg:rounded-lg lg:shadow-md"
    />

    <ProseH2 id="historique-mensuel">Historique mensuel</ProseH2>
    <p>Nombre de passages détecté chaque mois depuis la mise en service du compteur.</p>
    <ChartMonthlyHistogram
      :title="graphTitles.monthlyHistogram"
      :data="counter"
      class="mt-8 lg:p-4 lg:rounded-lg lg:shadow-md"
    />

    <ProseH2 id="comparaison-des-passages">Comparaison des passages</ProseH2>
    <p>
      Comparez la fréquentation cyclable pour un mois donné à travers les années, ou visualisez l'évolution mois par
      mois sur plusieurs années.
    </p>
    <ChartMonthComparison
      sync-url
      :title="graphTitles.monthComparison"
      :data="counter"
      class="mt-8 lg:p-4 lg:rounded-lg lg:shadow-md"
    />

    <CounterDetailedStats :counter="{ type: 'velo', idPdc: counter.idPdc }" :name="counter.name" />

    <template v-if="counter.limitation">
      <ProseH2 id="limitation">Limitation</ProseH2>
      <p>{{ counter.limitation }}</p>
    </template>

    <ProseH2 id="source-des-donnees">Source des données</ProseH2>
    <CounterDataSource :source="counter.source" />

    <CounterPhotos :id-pdc="counter.idPdc" :name="counter.name" />

    <CounterSensor :id-pdc="counter.idPdc" :name="counter.name" :source="counter.source" />

    <CounterIncidents :incidents="counter.incidents" :counts="counter.counts" />

    <CounterSensorFlows :id-pdc="counter.idPdc" :name="counter.name" />

    <CounterLinks :voiture="matchingVoitureCounter?.path" :comparison="comparisonPath" class="mt-10" />
  </ContentFrame>
</template>

<script setup>
import MapPlaceholder from '~/components/MapPlaceholder.vue';
import { provideChartSource } from '~/composables/useChartCredits';
import { useChartDisplayMode } from '~/composables/useChartDisplayMode';
import { buildCounterStats } from '~/composables/useCounterStats';
import { useEstimateDisplay } from '~/composables/useEstimateDisplay';
import { useQueryParam, valuesQueryParam } from '~/composables/useQueryParam';
import { provideTestCounter } from '~/composables/useTestCounter';
import { getLine, useVoiesCyclablesGeojson } from '~/composables/useVoiesCyclables';

const { path } = useRoute();
useQueryParam('vue', useChartDisplayMode(), valuesQueryParam({ total: 'total', jour: 'daily' }));
const { withoutTrailingSlash } = useUrl();
const { getCompteursFeatures } = useMap();
const { geojsons: vlGeojsons } = await useVoiesCyclablesGeojson();

const { data: counter } = await useAsyncData(path, () => {
  return queryCollection('compteurs').path(withoutTrailingSlash(path)).first();
});

if (!counter.value) {
  const router = useRouter();
  router.push({ path: '/404' });
}

provideTestCounter(() => counter.value?.test === true);
provideChartSource(() => (counter.value?.source === 'grand-lyon' ? 'Métropole de Lyon' : 'Eco-Counter'));

const { data: matchingVoitureCounter } = await useAsyncData(`voiture-match-${path}`, () => {
  if (!counter.value?.cyclopolisId) return Promise.resolve(null);
  return queryCollection('compteurs')
    .where('path', 'LIKE', '/compteurs/voiture%')
    .where('cyclopolisId', '=', counter.value.cyclopolisId)
    .first();
});

const comparisonPath = computed(() =>
  matchingVoitureCounter.value ? `/compteurs/comparaison/${counter.value.cyclopolisId}` : undefined,
);

const graphTitles = {
  totalByYear: `Fréquentation cycliste annuelle - ${counter.value.name}`,
  monthlyHistogram: `Fréquentation cycliste mensuelle - ${counter.value.name}`,
  monthComparison: `Fréquentation cycliste - ${counter.value.name}`,
};

const counterFeatures = getCompteursFeatures({ counters: [counter.value], type: 'compteur-velo' });
const features = computed(() => {
  const counterLines = counter.value?.lines ?? [];
  if (!counterLines.length || !vlGeojsons.value) {
    return counterFeatures;
  }

  const vlFeatures = vlGeojsons.value
    .filter((geojson) => counterLines.includes(getLine(geojson)))
    .flatMap((geojson) => geojson.features);

  return [...vlFeatures, ...counterFeatures];
});

const showEstimates = useEstimateDisplay();
const counterStats = computed(() =>
  buildCounterStats(counter.value?.counts ?? [], 'vélos', counter.value?.incidents, showEstimates.value),
);

const PAGE_TITLE = `Compteur vélo ${counter.value.name}${counter.value.arrondissement ? ` (${counter.value.arrondissement})` : ''} | Cyclopolis`;
const DESCRIPTION = `Compteur vélo ${counter.value.name}${counter.value.arrondissement ? ` à ${counter.value.arrondissement}` : ''}. ${counterStats.value.summarySentence} Suivez l'évolution de la fréquentation cycliste mois par mois et année par année.`;
const IMAGE_URL = counter.value.imageUrl;
useHead({
  title: PAGE_TITLE,
  meta: [
    { hid: 'description', name: 'description', content: DESCRIPTION },
    { hid: 'og:title', property: 'og:title', content: PAGE_TITLE },
    { hid: 'og:description', property: 'og:description', content: DESCRIPTION },
    { hid: 'og:type', property: 'og:type', content: 'article' },
    { hid: 'og:image', property: 'og:image', content: IMAGE_URL },
    { hid: 'twitter:card', name: 'twitter:card', content: 'summary_large_image' },
    { hid: 'twitter:title', name: 'twitter:title', content: PAGE_TITLE },
    { hid: 'twitter:description', name: 'twitter:description', content: DESCRIPTION },
    { hid: 'twitter:image', name: 'twitter:image', content: IMAGE_URL },
  ],
});
</script>
