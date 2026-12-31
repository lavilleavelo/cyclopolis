<template>
  <div class="relative h-full w-full">
    <div ref="container" class="h-full w-full" />

    <div class="absolute bottom-8 right-3 z-10 flex overflow-hidden rounded-md bg-white text-sm shadow">
      <button
        v-for="option in BASEMAPS"
        :key="option.id"
        type="button"
        class="px-3 py-1.5"
        :class="basemap === option.id ? 'bg-lvv-blue-600 text-white' : 'text-gray-700 hover:bg-gray-100'"
        @click="basemap = option.id"
      >
        {{ option.label }}
      </button>
    </div>

    <div
      v-if="pointMenu && store.selectedVertex.value !== null"
      role="group"
      aria-label="Actions sur le point"
      class="absolute z-20 flex items-center gap-1 rounded-lg border bg-white p-1 text-sm font-medium shadow-lg"
      :style="{ left: pointMenu.x + 'px', top: pointMenu.y + 'px' }"
    >
      <button
        v-if="store.selectedVertex.value > 0 && store.selectedVertex.value < selectedCoordinates().length - 1"
        type="button"
        class="flex items-center gap-1 rounded px-2 py-1.5 hover:bg-gray-100"
        @click="cutHere"
      >
        <Icon name="mdi:content-cut" class="h-4 w-4" /> Couper ici
      </button>
      <button
        type="button"
        class="rounded px-2 py-1.5 text-red-700 hover:bg-red-50 disabled:opacity-40"
        :disabled="selectedCoordinates().length <= 2"
        @click="store.deleteSelectedVertex()"
      >
        Supprimer le point
      </button>
      <button type="button" aria-label="Fermer" class="p-1" @click="store.selectVertex(null)">✕</button>
    </div>

    <span
      v-if="marker"
      class="pointer-events-none absolute z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-lvv-pink bg-white/40 shadow"
      :style="{ left: marker.x + 'px', top: marker.y + 'px' }"
    />
    <div
      v-if="hover"
      class="pointer-events-none absolute z-10 max-w-xs rounded bg-gray-900/90 px-2 py-1 text-xs text-white shadow"
      :style="{ left: `${hover.x + 14}px`, top: `${hover.y + 14}px` }"
    >
      {{ hover.label }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { useLocalStorage, useResizeObserver } from '@vueuse/core';
import MaplibreGeocoder from '@maplibre/maplibre-gl-geocoder';
import '~/assets/geocoder-style.css';
import * as maplibregl from 'maplibre-gl';
import {
  AttributionControl,
  type GeoJSONSource,
  type LngLatBoundsLike,
  Map as MaplibreMap,
  type MapLayerMouseEvent,
  type MapMouseEvent,
  NavigationControl,
  type PointLike,
  ScaleControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import config from '~/config.json';
import { boundsOf, CUT_COLORS, locateCut, roundCoord, sameCoord } from '~/helpers/editor/geometry';
import { SnapIndex } from '~/helpers/editor/snap-index';
import { type Coord, isSection, type MapFeature, type MapFeatureCollection } from '~/helpers/editor/types';
import { OSM_DASHED_TYPES, osmColorExpression } from '~/helpers/editor/osm-style';
import { getMapStyle, type MapStyleKey } from '~/helpers/mapStyles';

setWorkerUrl(workerUrl);

const BASEMAPS: { id: MapStyleKey; label: string }[] = [
  { id: 'default', label: 'Plan' },
  { id: 'cyclosm', label: 'Vélo' },
  { id: 'hybrid', label: 'Satellite' },
];

const SNAP_PIXELS = 12;
const DRAG_THRESHOLD = 3;
const PINK = '#C84271';

const store = useEditorStore();
const container = ref<HTMLElement | null>(null);
const basemap = useLocalStorage<MapStyleKey>('cyclopolis-editor-map-style', 'default');
type SectionTarget = { source: string; id: string };
const hover = shallowRef<{ x: number; y: number; label: string; section?: SectionTarget } | null>(null);

type Pixel = { x: number; y: number };
const marker = shallowRef<Pixel | null>(null);
const pointMenu = shallowRef<Pixel | null>(null);
function positionMenu() {
  const index = store.selectedVertex.value;
  const coord = index === null ? null : selectedCoordinates()[index];
  pointMenu.value = null;
  if (!map || !coord || store.tool.value !== 'edit' || drag) return;
  const { x, y } = map.project(coord);
  const { clientWidth, clientHeight } = map.getContainer();
  if (x < 0 || x > clientWidth || y < 0 || y > clientHeight) return;
  pointMenu.value = { x: Math.max(4, Math.min(x - 130, clientWidth - 288)), y: y < 65 ? y + 20 : y - 62 };
}
function cutHere() {
  const index = store.selectedVertex.value;
  if (index !== null) store.previewSplit({ index, point: selectedCoordinates()[index]! });
}

let map: MaplibreMap | null = null;
let snapIndex: SnapIndex | null = null;
let cursorCoord: Coord | null = null;
let snapTarget: Coord | null = null;
let suppressClick = false;

type Drag =
  | {
      kind: 'vertex';
      index: number;
      origin: Coord;
      startX: number;
      startY: number;
      moved: boolean;
      coord: Coord;
      detach: boolean;
    }
  | { kind: 'mid'; index: number; startX: number; startY: number; moved: boolean; coord: Coord }
  | { kind: 'waypoint'; id: number; startX: number; startY: number; moved: boolean; coord: Coord; exact: boolean };

let drag: Drag | null = null;

const colorByPath = Object.fromEntries(store.descriptors.map((descriptor) => [descriptor.path, descriptor.color]));

function featureCollection(features: MapFeature[]): MapFeatureCollection {
  return { type: 'FeatureCollection', features };
}

function lineFeature(coordinates: Coord[], properties: Record<string, unknown> = {}): MapFeature {
  return { type: 'Feature', properties, geometry: { type: 'LineString', coordinates } };
}

function pointFeature(coordinates: Coord, properties: Record<string, unknown> = {}): MapFeature {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates } };
}

function otherLinesData() {
  if (!store.showOtherLines.value) {
    return featureCollection([]);
  }
  const features: MapFeature[] = [];
  for (const file of Object.values(store.files.value)) {
    if (file.path === store.currentPath.value) {
      continue;
    }
    for (const item of file.items) {
      if (isSection(item.feature)) {
        features.push(
          lineFeature(item.feature.geometry.coordinates, {
            uid: item.uid,
            color: colorByPath[file.path] ?? '#4A4A4A',
            label: `${file.label} · ${item.feature.properties.name}`,
          }),
        );
      }
    }
  }
  return featureCollection(features);
}

function currentLineData(preview?: { uid: string; coordinates: Coord[] }) {
  const file = store.currentFile.value;
  if (!file) {
    return featureCollection([]);
  }
  const color = colorByPath[file.path] ?? '#4A4A4A';
  const features: MapFeature[] = [];
  for (const item of file.items) {
    if (!isSection(item.feature)) {
      continue;
    }
    const { properties, geometry } = item.feature;
    features.push(
      lineFeature(preview?.uid === item.uid ? preview.coordinates : geometry.coordinates, {
        uid: item.uid,
        color,
        done: properties.status === 'done',
        selected: item.uid === store.selectedUid.value,
        label: properties.name,
      }),
    );
  }
  features.sort((a, b) => Number(a.properties!.selected) - Number(b.properties!.selected));
  return featureCollection(features);
}

function selectedCoordinates(): Coord[] {
  return store.selected.value?.feature.geometry.coordinates ?? [];
}

function verticesData(coordinates: Coord[] = selectedCoordinates()) {
  if (!['edit', 'reroute'].includes(store.tool.value) || coordinates.length === 0) {
    return featureCollection([]);
  }
  const highlighted = store.tool.value === 'reroute' ? store.rerouteStart.value : store.selectedVertex.value;
  const features: MapFeature[] = [];
  if (store.tool.value === 'edit') {
    for (let i = 1; i < coordinates.length; i++) {
      const [a, b] = [coordinates[i - 1]!, coordinates[i]!];
      features.push(pointFeature([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { kind: 'mid', index: i - 1 }));
    }
  }
  coordinates.forEach((coord, index) => {
    features.push(
      pointFeature(coord, {
        kind: 'vertex',
        index,
        end: index === 0 || index === coordinates.length - 1,
        highlighted: index === highlighted,
      }),
    );
  });
  return featureCollection(features);
}

function endpointsData() {
  const features: MapFeature[] = [];
  for (const file of Object.values(store.files.value)) {
    if (!store.showOtherLines.value && file.path !== store.currentPath.value) {
      continue;
    }
    for (const item of file.items) {
      if (isSection(item.feature)) {
        const coordinates = item.feature.geometry.coordinates;
        features.push(pointFeature(coordinates[0]!), pointFeature(coordinates.at(-1)!));
      }
    }
  }
  return featureCollection(features);
}

function draftData() {
  const features: MapFeature[] = store.draftLegs.value.map((leg) =>
    lineFeature(leg.coordinates, { pending: leg.status === 'pending' }),
  );
  const last = store.draft.value?.waypoints.at(-1);
  if (store.tool.value === 'draw' && last && cursorCoord && !drag) {
    features.push(lineFeature([last.coord, snapTarget ?? cursorCoord], { rubber: true }));
  }
  return featureCollection(features);
}

function waypointsData(moving?: { id: number; coord: Coord }) {
  const waypoints = store.draft.value?.waypoints ?? [];
  return featureCollection(
    waypoints.map((waypoint, index) =>
      pointFeature(moving?.id === waypoint.id ? moving.coord : waypoint.coord, {
        id: waypoint.id,
        first: index === 0,
      }),
    ),
  );
}

function splitData() {
  const parts = store.cutPreview.value;
  return featureCollection(parts ? parts.map((part, index) => lineFeature(part, { color: CUT_COLORS[index] })) : []);
}

function snapData() {
  return featureCollection(snapTarget ? [pointFeature(snapTarget)] : []);
}

function setSource(name: string, data: MapFeatureCollection) {
  const source = map?.getSource(name) as GeoJSONSource | undefined;
  source?.setData(data);
}

function osmWaysData() {
  return store.osm.value.features ?? featureCollection([]);
}

function osmRouteData() {
  const file = store.currentFile.value;
  if (!store.showOsmRoute.value || !file || file.category !== 'main') {
    return featureCollection([]);
  }
  return featureCollection(
    (store.osm.value.routes[file.line] ?? []).map((coordinates) =>
      lineFeature(coordinates, { color: colorByPath[file.path] ?? '#4A4A4A' }),
    ),
  );
}

function setOsmVisibility() {
  const visibility = store.showOsm.value ? 'visible' : 'none';
  for (const layer of ['editor-osm-solid', 'editor-osm-dashed']) {
    if (map?.getLayer(layer)) {
      map.setLayoutProperty(layer, 'visibility', visibility);
    }
  }
}

function refreshAll() {
  setSource('editor-osm-ways', osmWaysData());
  setSource('editor-osm-route', osmRouteData());
  setOsmVisibility();
  setSource('editor-other', otherLinesData());
  setSource('editor-split', splitData());
  setSource('editor-current', currentLineData());
  setSource('editor-endpoints', endpointsData());
  setSource('editor-vertices', verticesData());
  setSource('editor-draft', draftData());
  setSource('editor-waypoints', waypointsData());
  setSource('editor-snap', snapData());
}

function addLayers() {
  if (!map || map.getSource('editor-current')) {
    return;
  }
  const empty = featureCollection([]);
  for (const name of [
    'editor-osm-ways',
    'editor-osm-route',
    'editor-other',
    'editor-current',
    'editor-endpoints',
    'editor-vertices',
    'editor-split',
    'editor-draft',
    'editor-waypoints',
    'editor-snap',
  ]) {
    const sections = name === 'editor-current' || name === 'editor-other';
    map.addSource(name, { type: 'geojson', data: empty, ...(sections ? { promoteId: 'uid' } : {}) });
  }

  const dashed = ['in', ['get', 'type'], ['literal', OSM_DASHED_TYPES]];
  const osmWidth = ['interpolate', ['linear'], ['zoom'], 12, 1, 15, 2, 18, 3.5];
  map.addLayer({
    id: 'editor-osm-solid',
    type: 'line',
    source: 'editor-osm-ways',
    minzoom: 12,
    filter: ['!', dashed],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': osmColorExpression(), 'line-width': osmWidth, 'line-opacity': 0.75 },
  } as maplibregl.LayerSpecification);
  map.addLayer({
    id: 'editor-osm-dashed',
    type: 'line',
    source: 'editor-osm-ways',
    minzoom: 12,
    filter: dashed,
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': osmColorExpression(),
      'line-width': osmWidth,
      'line-opacity': 0.75,
      'line-dasharray': [2, 1.5],
    },
  } as maplibregl.LayerSpecification);
  map.addLayer({
    id: 'editor-osm-route',
    type: 'line',
    source: 'editor-osm-route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 14, 'line-opacity': 0.22, 'line-blur': 2 },
  });
  // Keep the halo out of hit testing so hovering never changes which section will be selected.
  const hovered: maplibregl.ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];
  for (const source of ['editor-other', 'editor-current']) {
    map.addLayer({
      id: source + '-hover',
      type: 'line',
      source,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#433E61',
        'line-width': 15,
        'line-blur': 2,
        'line-opacity': ['case', hovered, 0.45, 0],
      },
    });
  }
  map.addLayer({
    id: 'editor-other-line',
    type: 'line',
    source: 'editor-other',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-opacity': ['case', hovered, 1, 0.45] },
  });
  map.addLayer({
    id: 'editor-current-casing',
    type: 'line',
    source: 'editor-current',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['case', ['get', 'selected'], '#111827', '#ffffff'],
      'line-width': ['case', ['get', 'selected'], 11, 7],
    },
  });
  map.addLayer({
    id: 'editor-current-done',
    type: 'line',
    source: 'editor-current',
    filter: ['==', ['get', 'done'], true],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 7, 4] },
  });
  map.addLayer({
    id: 'editor-current-planned',
    type: 'line',
    source: 'editor-current',
    filter: ['!=', ['get', 'done'], true],
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': ['get', 'color'],
      'line-width': ['case', ['get', 'selected'], 7, 4],
      'line-dasharray': [1.5, 1],
    },
  });
  map.addLayer({
    id: 'editor-endpoints',
    type: 'circle',
    source: 'editor-endpoints',
    minzoom: 13,
    paint: {
      'circle-radius': 3,
      'circle-color': '#ffffff',
      'circle-stroke-color': '#374151',
      'circle-stroke-width': 1.5,
    },
  });
  map.addLayer({
    id: 'editor-draft-line',
    type: 'line',
    source: 'editor-draft',
    filter: ['all', ['!=', ['get', 'pending'], true], ['!=', ['get', 'rubber'], true]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': PINK, 'line-width': 5 },
  });
  map.addLayer({
    id: 'editor-draft-pending',
    type: 'line',
    source: 'editor-draft',
    filter: ['any', ['==', ['get', 'pending'], true], ['==', ['get', 'rubber'], true]],
    paint: { 'line-color': PINK, 'line-width': 2.5, 'line-dasharray': [2, 2], 'line-opacity': 0.8 },
  });
  map.addLayer({
    id: 'editor-split',
    type: 'line',
    source: 'editor-split',
    layout: { 'line-join': 'round' },
    paint: { 'line-color': ['get', 'color'], 'line-width': 9 },
  });
  // Draw the insertion handle once, independently of the basemap's glyphs.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.strokeStyle = '#172d68';
  ctx.lineWidth = 3;
  ctx.arc(16, 16, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(8, 16);
  ctx.lineTo(24, 16);
  ctx.moveTo(16, 8);
  ctx.lineTo(16, 24);
  ctx.stroke();
  map.addImage('editor-add', ctx.getImageData(0, 0, 32, 32), { pixelRatio: 2 });
  map.addLayer({
    id: 'editor-midpoints',
    type: 'symbol',
    source: 'editor-vertices',
    filter: ['==', ['get', 'kind'], 'mid'],
    minzoom: 15,
    layout: { 'icon-image': 'editor-add', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });
  map.addLayer({
    id: 'editor-vertices',
    type: 'circle',
    source: 'editor-vertices',
    filter: ['==', ['get', 'kind'], 'vertex'],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 3, 16, ['case', ['get', 'highlighted'], 9, 6], 18, 8],
      'circle-color': ['case', ['get', 'highlighted'], PINK, ['get', 'end'], '#ffffff', '#203a79'],
      'circle-stroke-color': ['case', ['get', 'end'], '#111827', '#ffffff'],
      'circle-stroke-width': ['case', ['any', ['get', 'highlighted'], ['get', 'end']], 2, 1.5],
    },
  });
  map.addLayer({
    id: 'editor-waypoints',
    type: 'circle',
    source: 'editor-waypoints',
    paint: {
      'circle-radius': 7,
      'circle-color': ['case', ['get', 'first'], '#ffffff', PINK],
      'circle-stroke-color': ['case', ['get', 'first'], PINK, '#ffffff'],
      'circle-stroke-width': 3,
    },
  });
  map.addLayer({
    id: 'editor-snap',
    type: 'circle',
    source: 'editor-snap',
    paint: {
      'circle-radius': 10,
      'circle-color': 'rgba(0,0,0,0)',
      'circle-stroke-color': PINK,
      'circle-stroke-width': 3,
    },
  });
  refreshAll();
}

function hitBox(point: { x: number; y: number }, size: number): [PointLike, PointLike] {
  return [
    [point.x - size, point.y - size],
    [point.x + size, point.y + size],
  ];
}

function hit(point: { x: number; y: number }, layers: string[], size = 6) {
  if (!map) {
    return null;
  }
  const existing = layers.filter((layer) => map!.getLayer(layer));
  return map.queryRenderedFeatures(hitBox(point, size), { layers: existing })[0] ?? null;
}

function sectionAt(point: Pixel) {
  return hit(point, ['editor-current-done', 'editor-current-planned', 'editor-other-line'], 5);
}

function cutAt(event: MapMouseEvent) {
  return locateCut(selectedCoordinates(), [event.lngLat.lng, event.lngLat.lat], snapDistance(event.point));
}

function handleAt(point: Pixel) {
  if (!map || store.tool.value !== 'edit' || !map.getLayer('editor-vertices')) return null;
  const coords = selectedCoordinates();
  const handles = map.queryRenderedFeatures(hitBox(point, 4), { layers: ['editor-vertices', 'editor-midpoints'] });
  let best = null;
  let min = 13;
  for (const handle of handles) {
    const index = Number(handle.properties.index);
    const a = coords[index];
    if (!a) continue;
    const b = handle.properties.kind === 'mid' ? coords[index + 1] : a;
    if (!b) continue;
    const coord: Coord = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const pixel = map.project(coord);
    const delta = Math.hypot(point.x - pixel.x, point.y - pixel.y);
    if (delta < min) {
      min = delta;
      best = { index, coord, pixel, kind: handle.properties.kind };
    }
  }
  return best;
}

function snapDistance(point: { x: number; y: number }): number {
  if (!map) {
    return 0;
  }
  const a = map.unproject([point.x, point.y]);
  const b = map.unproject([point.x + SNAP_PIXELS, point.y]);
  return a.distanceTo(b);
}

function snapAt(
  event: MapMouseEvent,
  exclude?: (vertex: { uid: string; index: number; coord: Coord }) => boolean,
): { coord: Coord; exact: boolean } {
  const raw: Coord = [event.lngLat.lng, event.lngLat.lat];
  if (event.originalEvent.altKey || !snapIndex) {
    return { coord: roundCoord(raw), exact: false };
  }
  const tolerance = snapDistance(event.point);
  const vertex = snapIndex.nearest(raw, tolerance, exclude ? (v) => !exclude(v) : undefined);
  if (vertex) {
    return { coord: vertex.coord, exact: true };
  }
  const onOsm = store.showOsm.value ? store.osm.value.network?.snap(raw, tolerance) : null;
  return onOsm ? { coord: onOsm, exact: true } : { coord: roundCoord(raw), exact: false };
}

function setCursor(cursor: string) {
  if (map) {
    map.getCanvas().style.cursor = cursor;
  }
}

function onMouseDown(event: MapLayerMouseEvent | MapMouseEvent) {
  if (!map || event.originalEvent.button !== 0) {
    return;
  }
  const { x, y } = event.point;
  if (store.tool.value === 'edit' && store.selected.value) {
    const target = handleAt(event.point);
    if (!target) {
      return;
    }
    event.preventDefault();
    map.dragPan.disable();
    marker.value = null;
    hover.value = null;
    pointMenu.value = null;
    const index = target.index;
    if (target.kind === 'vertex') {
      const origin = selectedCoordinates()[index]!;
      drag = {
        kind: 'vertex',
        index,
        origin,
        startX: x,
        startY: y,
        moved: false,
        coord: origin,
        detach: event.originalEvent.altKey,
      };
    } else {
      const coord = target.coord;
      drag = { kind: 'mid', index, startX: x, startY: y, moved: false, coord };
    }
    return;
  }
  if (store.tool.value === 'draw') {
    const target = hit(event.point, ['editor-waypoints'], 8);
    if (!target || (target.properties.first && store.draft.value?.target.kind === 'extend')) {
      return;
    }
    event.preventDefault();
    map.dragPan.disable();
    const id = Number(target.properties.id);
    const waypoint = store.draft.value?.waypoints.find((candidate) => candidate.id === id);
    if (waypoint) {
      drag = { kind: 'waypoint', id, startX: x, startY: y, moved: false, coord: waypoint.coord, exact: waypoint.exact };
    }
  }
}

function onMouseMove(event: MapMouseEvent) {
  if (!map) {
    return;
  }
  cursorCoord = [event.lngLat.lng, event.lngLat.lat];

  if (drag) {
    if (!drag.moved && Math.hypot(event.point.x - drag.startX, event.point.y - drag.startY) < DRAG_THRESHOLD) {
      return;
    }
    drag.moved = true;
    hover.value = null;
    const uid = store.selectedUid.value;
    if (drag.kind === 'vertex') {
      const origin = drag.origin;
      const snapped = snapAt(event, (vertex) => sameCoord(vertex.coord, origin));
      drag.coord = snapped.coord;
      snapTarget = snapped.exact ? snapped.coord : null;
      const coordinates = [...selectedCoordinates()];
      coordinates[drag.index] = snapped.coord;
      if (uid) {
        setSource('editor-current', currentLineData({ uid, coordinates }));
        setSource('editor-vertices', verticesData(coordinates));
      }
    } else if (drag.kind === 'mid') {
      const snapped = snapAt(event, (vertex) => vertex.uid === uid);
      drag.coord = snapped.coord;
      snapTarget = snapped.exact ? snapped.coord : null;
      const coordinates = [...selectedCoordinates()];
      coordinates.splice(drag.index + 1, 0, snapped.coord);
      if (uid) {
        setSource('editor-current', currentLineData({ uid, coordinates }));
        setSource('editor-vertices', verticesData(coordinates));
      }
    } else {
      const snapped = snapAt(event);
      drag.coord = snapped.coord;
      drag.exact = snapped.exact;
      snapTarget = snapped.exact ? snapped.coord : null;
      setSource('editor-waypoints', waypointsData({ id: drag.id, coord: snapped.coord }));
    }
    setSource('editor-snap', snapData());
    setCursor('grabbing');
    return;
  }

  if (store.tool.value === 'draw') {
    const snapped = snapAt(event);
    snapTarget = snapped.exact ? snapped.coord : null;
    setSource('editor-snap', snapData());
    setSource('editor-draft', draftData());
    const onWaypoint = hit(event.point, ['editor-waypoints'], 8);
    setCursor(onWaypoint ? 'grab' : 'crosshair');
    hover.value = null;
    return;
  }

  if (store.tool.value === 'reroute') {
    const vertex = hit(event.point, ['editor-vertices'], 7);
    setCursor(vertex ? 'pointer' : 'crosshair');
    return;
  }

  if (store.tool.value === 'split') {
    const cut = store.cutPreview.value ? null : cutAt(event);
    marker.value = cut ? map.project(cut.point) : null;
    setCursor(cut ? 'crosshair' : '');
    hover.value = null;
    return;
  }
  const handle = handleAt(event.point);
  marker.value = handle?.pixel ?? null;
  if (handle) {
    const mid = handle.kind === 'mid';
    setCursor(mid ? 'copy' : 'grab');
    hover.value = {
      x: event.point.x,
      y: event.point.y,
      label: mid ? 'Ajouter un point' : 'Glisser pour déplacer · Cliquer pour les actions',
    };
    return;
  }
  const line = sectionAt(event.point);
  const selectable = store.tool.value === 'select' && !map.isMoving();
  setCursor(line && selectable ? 'pointer' : '');
  const osmWay = line || !store.showOsm.value ? null : hit(event.point, ['editor-osm-solid', 'editor-osm-dashed'], 4);
  hover.value = line
    ? {
        x: event.point.x,
        y: event.point.y,
        label: String(line.properties.label),
        section:
          selectable && !line.properties.selected
            ? { source: line.source, id: String(line.properties.uid) }
            : undefined,
      }
    : osmWay
      ? { x: event.point.x, y: event.point.y, label: `OpenStreetMap · ${osmWay.properties.label}` }
      : null;
}

function finishDrag(event?: MapMouseEvent) {
  if (!drag || !map) {
    return;
  }
  map.dragPan.enable();
  const current = drag;
  drag = null;
  snapTarget = null;
  setSource('editor-snap', snapData());
  suppressClick = true;
  setTimeout(() => {
    suppressClick = false;
  }, 0);

  if (!current.moved) {
    if (current.kind === 'vertex') {
      store.selectVertex(current.index);
      positionMenu();
    } else if (current.kind === 'mid' && event) {
      store.insertSelectedVertex(current.index, current.coord);
    }
    return;
  }
  if (current.kind === 'vertex') {
    store.moveSelectedVertex(current.index, current.coord, {
      detach: current.detach || !!event?.originalEvent.altKey,
    });
  } else if (current.kind === 'mid') {
    store.insertSelectedVertex(current.index, current.coord);
  } else {
    store.moveWaypoint(current.id, current.coord, current.exact);
  }
  setSource('editor-current', currentLineData());
  setSource('editor-vertices', verticesData());
  positionMenu();
}

function onClick(event: MapMouseEvent) {
  if (suppressClick || !map) {
    return;
  }
  if (store.tool.value === 'draw') {
    const last = store.draft.value?.waypoints.at(-1);
    if (last) {
      const lastPoint = map.project(last.coord);
      if (Math.hypot(lastPoint.x - event.point.x, lastPoint.y - event.point.y) < 6) {
        return;
      }
    }
    const snapped = snapAt(event);
    store.addWaypoint(snapped.coord, snapped.exact);
    return;
  }
  if (store.tool.value === 'reroute') {
    const vertex = hit(event.point, ['editor-vertices'], 7);
    if (vertex) {
      void store.pickRerouteVertex(Number(vertex.properties.index));
    } else {
      store.notify('Cliquez sur un des points du tronçon sélectionné.', 'error');
    }
    return;
  }
  if (store.tool.value === 'split') {
    if (store.cutPreview.value) return;
    const cut = cutAt(event);
    if (cut) store.previewSplit(cut);
    else store.notify('Cliquez sur le tracé sélectionné, entre ses extrémités.', 'error');
    return;
  }
  const handle = handleAt(event.point);
  if (handle) {
    if (handle.kind === 'mid') store.insertSelectedVertex(handle.index, handle.coord);
    else store.selectVertex(handle.index);
    return;
  }
  if (store.tool.value === 'edit') {
    store.selectVertex(null);
    return;
  }
  const line = sectionAt(event.point);
  if (line) {
    store.selectSection(String(line.properties.uid));
    return;
  }
  store.selectSection(null);
}

function onDoubleClick(event: MapMouseEvent) {
  if (store.tool.value === 'draw') {
    event.preventDefault();
    void store.finishDraw();
  }
}

function fitTo(coordinates: Coord[]) {
  const bounds = boundsOf(coordinates);
  if (!map || !bounds) {
    return;
  }
  const isPoint = sameCoord(bounds[0], bounds[1]);
  if (isPoint) {
    map.easeTo({ center: bounds[0], zoom: Math.max(map.getZoom(), 16) });
    return;
  }
  map.fitBounds(bounds as LngLatBoundsLike, { padding: 80, maxZoom: 17, duration: 600 });
}

function addGeocoder(instance: MaplibreMap) {
  const bounds = config.bounds as [[number, number], [number, number]];
  const geocoder = new MaplibreGeocoder(
    {
      forwardGeocode: async ({ query }) => {
        if (!query || query.length < 3) {
          return { type: 'FeatureCollection', features: [] };
        }
        try {
          const response = await fetch(
            `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=6&lang=fr&lat=${config.center[1]}&lon=${config.center[0]}`,
          );
          const data = await response.json();
          const features = (data.features ?? [])
            .filter((feature: { geometry: { coordinates: Coord } }) => {
              const [lng, lat] = feature.geometry.coordinates;
              return lng > bounds[0][0] && lng < bounds[1][0] && lat > bounds[0][1] && lat < bounds[1][1];
            })
            .map(
              (feature: {
                geometry: { type: 'Point'; coordinates: Coord };
                properties: { name?: string; city?: string };
              }) => ({
                type: 'Feature',
                center: feature.geometry.coordinates,
                geometry: feature.geometry,
                place_name: [feature.properties.name, feature.properties.city].filter(Boolean).join(', '),
                text: feature.properties.name ?? '',
                properties: feature.properties,
                place_type: ['place'],
              }),
            );
          return { type: 'FeatureCollection', features };
        } catch {
          return { type: 'FeatureCollection', features: [] };
        }
      },
    },
    {
      maplibregl,
      language: 'fr-FR',
      placeholder: 'Aller à une rue…',
      showResultsWhileTyping: true,
      showResultMarkers: false,
      collapsed: false,
      debounceSearch: 400,
      zoom: 17,
      flyTo: { duration: 800 },
    },
  );
  instance.addControl(geocoder, 'top-right');
}

useResizeObserver(container, () => map?.resize());

onMounted(() => {
  if (!container.value) {
    return;
  }
  map = new MaplibreMap({
    container: container.value,
    style: getMapStyle(basemap.value),
    center: config.center as [number, number],
    zoom: config.zoom,
    attributionControl: false,
    doubleClickZoom: false,
    pixelRatio: Math.min(window.devicePixelRatio, 2),
  });
  map.addControl(new NavigationControl({ showCompass: false }), 'top-left');
  map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left');
  map.addControl(new AttributionControl({ compact: true }), 'bottom-right');
  addGeocoder(map);

  store.mapZoom.value = map.getZoom();
  map.on('zoomend', () => {
    store.mapZoom.value = map!.getZoom();
  });
  map.on('move', positionMenu);
  map.on('movestart', () => {
    marker.value = null;
    hover.value = null;
  });
  map.on('style.load', addLayers);
  map.on('mousedown', onMouseDown);
  map.on('mousemove', onMouseMove);
  map.on('mouseup', finishDrag);
  map.on('click', onClick);
  map.on('dblclick', onDoubleClick);
  map.on('mouseout', () => {
    cursorCoord = null;
    marker.value = null;
    hover.value = null;
    setSource('editor-draft', draftData());
  });
  window.addEventListener('mouseup', onWindowMouseUp);
});

function onWindowMouseUp() {
  if (drag) {
    finishDrag();
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('mouseup', onWindowMouseUp);
  map?.remove();
  map = null;
});

watch(
  () => store.osm.value,
  () => {
    setSource('editor-osm-ways', osmWaysData());
    setSource('editor-osm-route', osmRouteData());
  },
);

watch(() => store.showOsm.value, setOsmVisibility);

watch([() => store.showOsmRoute.value, () => store.currentPath.value], () => {
  setSource('editor-osm-route', osmRouteData());
});

watch(
  () => hover.value?.section?.id,
  (_, __, onCleanup) => {
    const section = hover.value?.section;
    if (!section || !map?.getSource(section.source)) return;
    map.setFeatureState(section, { hover: true });
    onCleanup(() => {
      if (map?.getSource(section.source)) map.removeFeatureState(section, 'hover');
    });
  },
);

watch(basemap, (key) => {
  hover.value = null;
  map?.setStyle(getMapStyle(key), { diff: false });
});

watch(
  () => store.files.value,
  (files) => {
    snapIndex = new SnapIndex(files);
  },
  { immediate: true },
);

watch([() => store.files.value, () => store.currentPath.value, () => store.showOtherLines.value], () => {
  hover.value = null;
  setSource('editor-other', otherLinesData());
  setSource('editor-endpoints', endpointsData());
  setSource('editor-current', currentLineData());
  setSource('editor-vertices', verticesData());
});

watch(
  [
    () => store.selectedUid.value,
    () => store.selectedVertex.value,
    () => store.tool.value,
    () => store.rerouteStart.value,
    () => store.cutPreview.value,
  ],
  () => {
    hover.value = null;
    marker.value = null;
    positionMenu();
    setSource('editor-split', splitData());
    setSource('editor-current', currentLineData());
    setSource('editor-vertices', verticesData());
    setSource('editor-draft', draftData());
    setSource('editor-waypoints', waypointsData());
    if (store.tool.value === 'select') {
      setCursor('');
    }
  },
);

watch([() => store.draft.value, () => store.draftLegs.value], () => {
  setSource('editor-draft', draftData());
  setSource('editor-waypoints', waypointsData());
});

watch(
  () => store.focusRequest.value,
  (request) => {
    if (request?.detail && map) {
      const coords = request.coordinates;
      const middle = Math.floor(coords.length / 2);
      const a = coords[middle]!;
      const b = coords.length % 2 ? a : coords[middle - 1]!;
      map.easeTo({ center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], zoom: 17 });
    } else if (request) {
      fitTo(request.coordinates);
    }
  },
);
</script>
