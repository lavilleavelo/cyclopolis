import type { LaneType } from '~/types';
import { dedupe, distance, roundCoord, sampleLine } from './geometry';
import type { OsmNetwork } from './osm-network';
import type { Coord } from './types';

const VALHALLA_URL = 'https://valhalla1.openstreetmap.de';
const OSRM_URL = 'https://routing.openstreetmap.de/routed-bike';

export type RoutingMode = 'cycleways' | 'streets' | 'straight';

export const ROUTING_MODES: { id: RoutingMode; label: string; description: string }[] = [
  {
    id: 'cycleways',
    label: 'Aménagements',
    description:
      'Le tracé suit les pistes et bandes cyclables d’OpenStreetMap. S’il n’y en a pas entre les deux points, il passe par les rues.',
  },
  {
    id: 'streets',
    label: 'Rues',
    description: 'Le tracé prend le chemin le plus court par les rues, sans tenir compte des sens uniques.',
  },
  {
    id: 'straight',
    label: 'Ligne droite',
    description: 'Les points sont reliés en ligne droite. Utile pour un pont ou une rue qui n’existe pas encore.',
  },
];

export type OsmEdge = {
  length: number;
  use: string;
  cycleLane: string;
  traversability: string;
  roadClass: string;
  names: string[];
  wayId?: number;
};

export type OsmMatch = { coordinates: Coord[]; edges: OsmEdge[] };

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

export function decodePolyline(encoded: string, precision = 6): Coord[] {
  const factor = 10 ** precision;
  const coordinates: Coord[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let result = 0;
    let multiplier = 1;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result += (byte & 0x1f) * multiplier;
      multiplier *= 32;
    } while (byte >= 0x20);
    return result % 2 === 1 ? -(result + 1) / 2 : result / 2;
  };
  while (index < encoded.length) {
    lat += next();
    lng += next();
    coordinates.push([lng / factor, lat / factor]);
  }
  return coordinates;
}

export function encodePolyline(coordinates: Coord[], precision = 6): string {
  const factor = 10 ** precision;
  let output = '';
  let previousLat = 0;
  let previousLng = 0;
  const write = (value: number) => {
    let zigzag = value < 0 ? -value * 2 - 1 : value * 2;
    while (zigzag >= 0x20) {
      output += String.fromCharCode((0x20 | (zigzag % 32)) + 63);
      zigzag = Math.floor(zigzag / 32);
    }
    output += String.fromCharCode(zigzag + 63);
  };
  for (const [lng, lat] of coordinates) {
    const roundedLat = Math.round(lat * factor);
    const roundedLng = Math.round(lng * factor);
    write(roundedLat - previousLat);
    write(roundedLng - previousLng);
    previousLat = roundedLat;
    previousLng = roundedLng;
  }
  return output;
}

function costingOptions(mode: RoutingMode) {
  if (mode === 'streets') {
    return {
      bicycle: { bicycle_type: 'Hybrid', use_roads: 1, use_living_streets: 1, ignore_oneways: true, shortest: true },
    };
  }
  return { bicycle: { bicycle_type: 'Hybrid', use_roads: 0.25, use_living_streets: 0.6, ignore_oneways: true } };
}

async function valhalla<T>(endpoint: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return enqueue(async () => {
    const response = await fetch(`${VALHALLA_URL}/${endpoint}?json=${encodeURIComponent(JSON.stringify(body))}`, {
      signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      throw new Error(data?.error ?? `Valhalla ${response.status}`);
    }
    return data as T;
  });
}

async function osrmRoute(from: Coord, to: Coord, signal?: AbortSignal): Promise<Coord[]> {
  const response = await fetch(
    `${OSRM_URL}/route/v1/bike/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`,
    { signal },
  );
  const data = await response.json();
  const coordinates = data?.routes?.[0]?.geometry?.coordinates;
  if (!response.ok || !coordinates?.length) {
    throw new Error(data?.message ?? `OSRM ${response.status}`);
  }
  return coordinates;
}

function attachEnds(path: Coord[], from: { coord: Coord; exact: boolean }, to: { coord: Coord; exact: boolean }) {
  const coordinates = path.map(roundCoord);
  if (from.exact) {
    if (distance(coordinates[0]!, from.coord) < 1) {
      coordinates[0] = from.coord;
    } else {
      coordinates.unshift(from.coord);
    }
  }
  if (to.exact) {
    if (distance(coordinates.at(-1)!, to.coord) < 1) {
      coordinates[coordinates.length - 1] = to.coord;
    } else {
      coordinates.push(to.coord);
    }
  }
  return dedupe(coordinates);
}

export type RoutePoint = { coord: Coord; exact: boolean };

export async function routeBetween(
  from: RoutePoint,
  to: RoutePoint,
  mode: RoutingMode,
  signal?: AbortSignal,
  network?: OsmNetwork | null,
): Promise<{ coordinates: Coord[]; source: 'osm' | 'valhalla' | 'osrm' | 'straight' }> {
  if (mode === 'straight') {
    return { coordinates: dedupe([from.coord, to.coord]), source: 'straight' };
  }
  if (mode === 'cycleways' && network) {
    const straight = distance(from.coord, to.coord);
    const local = network.route(from.coord, to.coord);
    if (local && local.length <= Math.max(straight * 1.6, straight + 300)) {
      return { coordinates: attachEnds(local.coordinates, from, to), source: 'osm' };
    }
  }
  try {
    const data = await valhalla<{ trip: { legs: { shape: string }[] } }>(
      'route',
      {
        locations: [
          { lon: from.coord[0], lat: from.coord[1] },
          { lon: to.coord[0], lat: to.coord[1] },
        ],
        costing: 'bicycle',
        costing_options: costingOptions(mode),
        directions_type: 'none',
      },
      signal,
    );
    const path = data.trip.legs.flatMap((leg) => decodePolyline(leg.shape));
    return { coordinates: attachEnds(path, from, to), source: 'valhalla' };
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
    const path = await osrmRoute(from.coord, to.coord, signal);
    return { coordinates: attachEnds(path, from, to), source: 'osrm' };
  }
}

type TraceEdge = {
  length?: number;
  use?: string;
  cycle_lane?: string;
  traversability?: string;
  road_class?: string;
  names?: string[];
  way_id?: number;
};

export async function matchToOsm(coordinates: Coord[], signal?: AbortSignal): Promise<OsmMatch> {
  const data = await valhalla<{ shape: string; edges: TraceEdge[] }>(
    'trace_attributes',
    {
      encoded_polyline: encodePolyline(coordinates),
      costing: 'bicycle',
      shape_match: 'map_snap',
      filters: {
        attributes: [
          'shape',
          'edge.length',
          'edge.use',
          'edge.cycle_lane',
          'edge.traversability',
          'edge.road_class',
          'edge.names',
          'edge.way_id',
        ],
        action: 'include',
      },
    },
    signal,
  );
  return {
    coordinates: dedupe(decodePolyline(data.shape).map(roundCoord)),
    edges: (data.edges ?? []).map((edge) => ({
      length: (edge.length ?? 0) * 1000,
      use: edge.use ?? 'road',
      cycleLane: edge.cycle_lane ?? 'none',
      traversability: edge.traversability ?? 'both',
      roadClass: edge.road_class ?? '',
      names: edge.names ?? [],
      wayId: edge.way_id,
    })),
  };
}

export async function snapToOsm(coordinates: Coord[], mode: RoutingMode, signal?: AbortSignal): Promise<Coord[]> {
  const first: RoutePoint = { coord: coordinates[0]!, exact: true };
  const last: RoutePoint = { coord: coordinates.at(-1)!, exact: true };
  try {
    const match = await matchToOsm(coordinates, signal);
    if (match.coordinates.length >= 2) {
      return attachEnds(match.coordinates, first, last);
    }
  } catch (error) {
    if (signal?.aborted) {
      throw error;
    }
  }
  const samples = sampleLine(coordinates, 150);
  const parts: Coord[] = [];
  for (let i = 1; i < samples.length; i++) {
    const leg = await routeBetween(
      { coord: samples[i - 1]!, exact: i === 1 },
      { coord: samples[i]!, exact: i === samples.length - 1 },
      mode === 'straight' ? 'streets' : mode,
      signal,
    );
    parts.push(...leg.coordinates);
  }
  return dedupe(parts);
}

const BUS_ROAD_CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'];

export function classifyEdge(edge: Pick<OsmEdge, 'use' | 'cycleLane' | 'traversability' | 'roadClass'>): LaneType {
  const { use, cycleLane, traversability, roadClass } = edge;
  if (use === 'living_street') {
    return 'zone-de-rencontre';
  }
  if (use === 'cycleway') {
    if (cycleLane === 'shared') {
      return 'voie-verte';
    }
    return traversability === 'both' ? 'bidirectionnelle' : 'bilaterale';
  }
  if (['path', 'track', 'bridleway', 'mountain_bike'].includes(use)) {
    return 'voie-verte';
  }
  if (use === 'footway' || use === 'pedestrian' || use === 'sidewalk' || use === 'steps') {
    return cycleLane === 'none' ? 'aucun' : 'voie-verte';
  }
  if (use === 'bus') {
    return 'voie-bus';
  }
  if (cycleLane === 'separated') {
    return 'bilaterale';
  }
  if (cycleLane === 'dedicated') {
    return 'bandes-cyclables';
  }
  if (cycleLane === 'shared') {
    return BUS_ROAD_CLASSES.includes(roadClass) ? 'voie-bus' : 'aucun';
  }
  return 'aucun';
}

export type OsmSummary = {
  length: number;
  types: { type: LaneType; length: number }[];
  names: { name: string; length: number }[];
  wayIds: number[];
};

export function summarizeEdges(edges: OsmEdge[]): OsmSummary {
  const types = new Map<LaneType, number>();
  const names = new Map<string, number>();
  const wayIds: number[] = [];
  let length = 0;
  for (const edge of edges) {
    length += edge.length;
    const type = classifyEdge(edge);
    types.set(type, (types.get(type) ?? 0) + edge.length);
    const name = edge.names[0];
    if (name) {
      names.set(name, (names.get(name) ?? 0) + edge.length);
    }
    if (edge.wayId && wayIds.at(-1) !== edge.wayId && !wayIds.includes(edge.wayId)) {
      wayIds.push(edge.wayId);
    }
  }
  const sortByLength = <K>(map: Map<K, number>) => [...map.entries()].sort((a, b) => b[1] - a[1]);
  return {
    length,
    types: sortByLength(types).map(([type, typeLength]) => ({ type, length: typeLength })),
    names: sortByLength(names).map(([name, nameLength]) => ({ name, length: nameLength })),
    wayIds,
  };
}
