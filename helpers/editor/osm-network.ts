import type { LaneType } from '~/types';
import { distance, projectOnSegment, roundCoord } from './geometry';
import type { Coord, MapFeatureCollection } from './types';

export type OsmInfrastructure = { type: LaneType; label: string };

export type OsmWay = {
  id: number;
  nodes: number[];
  coordinates: Coord[];
  tags: Record<string, string>;
  infrastructure: OsmInfrastructure;
};

type OverpassElement = {
  type: string;
  id: number;
  nodes?: number[];
  geometry?: ({ lat: number; lon: number } | null)[];
  tags?: Record<string, string>;
  members?: { type: string; geometry?: ({ lat: number; lon: number } | null)[] }[];
};

const SIDE_RANK: Record<string, number> = { track: 4, lane: 3, busway: 2, opposite: 1 };

function sideValue(value: string | undefined): keyof typeof SIDE_RANK | null {
  if (value === 'track' || value === 'opposite_track') {
    return 'track';
  }
  if (value === 'lane' || value === 'opposite_lane') {
    return 'lane';
  }
  if (value === 'share_busway' || value === 'shared_busway') {
    return 'busway';
  }
  if (value === 'opposite') {
    return 'opposite';
  }
  return null;
}

export function classifyOsmTags(tags: Record<string, string>): OsmInfrastructure {
  const designated = tags.bicycle === 'designated';
  const allowed = designated || tags.bicycle === 'yes' || tags.bicycle === 'permissive';
  const trafficSign = tags.traffic_sign ?? '';

  if (/C115/i.test(trafficSign) && allowed) {
    return { type: 'voie-verte', label: 'Voie verte' };
  }
  if (tags.highway === 'cycleway') {
    if (tags.foot === 'designated' && tags.segregated === 'no') {
      return { type: 'voie-verte', label: 'Voie verte' };
    }
    const oneway = tags['oneway:bicycle'] === 'yes' || (tags.oneway === 'yes' && tags['oneway:bicycle'] !== 'no');
    return oneway
      ? { type: 'bilaterale', label: 'Piste cyclable à sens unique' }
      : { type: 'bidirectionnelle', label: 'Piste cyclable à double sens' };
  }
  if (tags.bicycle_road === 'yes' || tags.cyclestreet === 'yes') {
    return { type: 'velorue', label: 'Vélorue' };
  }
  if ((tags.highway === 'path' || tags.highway === 'pedestrian') && allowed) {
    return { type: 'voie-verte', label: 'Voie verte' };
  }
  if (['service', 'track', 'unclassified'].includes(tags.highway ?? '') && designated) {
    return { type: 'voie-verte', label: 'Voie verte' };
  }
  if (tags.highway === 'footway' && allowed) {
    return { type: 'aucun', label: 'Voie piétonne, vélos autorisés' };
  }

  const sides: { side: string; value: keyof typeof SIDE_RANK; bidirectional: boolean }[] = [];
  const addSide = (side: string, key: string) => {
    const value = sideValue(tags[key]);
    if (value) {
      sides.push({ side, value, bidirectional: tags[`${key}:oneway`] === 'no' });
    }
  };
  if (tags['cycleway:both']) {
    addSide('left', 'cycleway:both');
    addSide('right', 'cycleway:both');
  } else {
    addSide('left', 'cycleway:left');
    addSide('right', 'cycleway:right');
  }
  if (sides.length === 0 && tags.cycleway) {
    addSide('left', 'cycleway');
    if (tags.oneway !== 'yes') {
      addSide('right', 'cycleway');
    }
  }
  const best = sides.sort((a, b) => SIDE_RANK[b.value]! - SIDE_RANK[a.value]!)[0];
  if (best?.value === 'track') {
    const bothSides = sides.filter((side) => side.value === 'track').length > 1;
    return !bothSides && best.bidirectional
      ? { type: 'bidirectionnelle', label: 'Piste cyclable à double sens le long de la rue' }
      : { type: 'bilaterale', label: 'Piste cyclable le long de la rue' };
  }
  if (best?.value === 'lane') {
    return { type: 'bandes-cyclables', label: 'Bande cyclable' };
  }
  if (best?.value === 'busway') {
    return { type: 'voie-bus', label: 'Couloir bus ouvert aux vélos' };
  }
  if (tags.highway === 'living_street') {
    return { type: 'zone-de-rencontre', label: 'Zone de rencontre' };
  }
  return { type: 'aucun', label: 'Double sens cyclable' };
}

function toCoordinates(geometry: OverpassElement['geometry']): (Coord | null)[] {
  return (geometry ?? []).map((point) => (point ? ([point.lon, point.lat] as Coord) : null));
}

export function parseOverpassWays(data: { elements?: OverpassElement[] } | null | undefined): OsmWay[] {
  const ways: OsmWay[] = [];
  for (const element of data?.elements ?? []) {
    if (element.type !== 'way' || !element.nodes || !element.geometry || element.tags?.area === 'yes') {
      continue;
    }
    const coordinates = toCoordinates(element.geometry);
    if (coordinates.length < 2 || coordinates.some((coord) => coord === null)) {
      continue;
    }
    const tags = element.tags ?? {};
    ways.push({
      id: element.id,
      nodes: element.nodes,
      coordinates: coordinates as Coord[],
      tags,
      infrastructure: classifyOsmTags(tags),
    });
  }
  return ways;
}

export function parseOverpassRoutes(
  data: { elements?: OverpassElement[] } | null | undefined,
): Record<number, Coord[][]> {
  const routes: Record<number, Coord[][]> = {};
  for (const element of data?.elements ?? []) {
    const line = Number(element.tags?.ref?.match(/\d+/)?.[0]);
    if (element.type !== 'relation' || !line) {
      continue;
    }
    const parts = (element.members ?? [])
      .filter((member) => member.type === 'way')
      .map((member) => toCoordinates(member.geometry).filter((coord): coord is Coord => coord !== null))
      .filter((part) => part.length >= 2);
    routes[line] = [...(routes[line] ?? []), ...parts];
  }
  return routes;
}

const CELL = 0.002;

type SegmentRef = { way: OsmWay; index: number };

export type SegmentHit = { way: OsmWay; index: number; point: Coord; distance: number; t: number };

function bearing(a: Coord, b: Coord): number {
  const cos = Math.cos((a[1] * Math.PI) / 180);
  return Math.atan2(b[1] - a[1], (b[0] - a[0]) * cos);
}

function sameDirection(a: number, b: number, maxDegrees: number): boolean {
  let difference = Math.abs(a - b) % Math.PI;
  if (difference > Math.PI / 2) {
    difference = Math.PI - difference;
  }
  return difference <= (maxDegrees * Math.PI) / 180;
}

class MinHeap {
  private items: [number, number][] = [];

  get size() {
    return this.items.length;
  }

  push(priority: number, value: number) {
    const items = this.items;
    items.push([priority, value]);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent]![0] <= items[index]![0]) {
        break;
      }
      [items[parent], items[index]] = [items[index]!, items[parent]!];
      index = parent;
    }
  }

  pop(): [number, number] | undefined {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length > 0 && last) {
      items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1;
        const right = left + 1;
        let smallest = index;
        if (left < items.length && items[left]![0] < items[smallest]![0]) {
          smallest = left;
        }
        if (right < items.length && items[right]![0] < items[smallest]![0]) {
          smallest = right;
        }
        if (smallest === index) {
          break;
        }
        [items[smallest], items[index]] = [items[index]!, items[smallest]!];
        index = smallest;
      }
    }
    return top;
  }
}

const START = -1;
const GOAL = -2;

export type OsmRoute = { coordinates: Coord[]; length: number; wayIds: number[] };

export type OsmCoverage = {
  length: number;
  types: { type: LaneType; length: number }[];
  names: { name: string; length: number }[];
  wayIds: number[];
};

export class OsmNetwork {
  readonly ways: OsmWay[];
  private nodeCoords = new Map<number, Coord>();
  private edges = new Map<number, { to: number; length: number; way: number }[]>();
  private cells = new Map<string, SegmentRef[]>();

  constructor(ways: OsmWay[]) {
    this.ways = ways;
    for (const way of ways) {
      way.nodes.forEach((node, index) => this.nodeCoords.set(node, way.coordinates[index]!));
      for (let i = 1; i < way.nodes.length; i++) {
        const a = way.nodes[i - 1]!;
        const b = way.nodes[i]!;
        const length = distance(way.coordinates[i - 1]!, way.coordinates[i]!);
        this.link(a, b, length, way.id);
        this.link(b, a, length, way.id);
        this.indexSegment({ way, index: i - 1 });
      }
    }
  }

  private link(from: number, to: number, length: number, way: number) {
    const list = this.edges.get(from);
    if (list) {
      list.push({ to, length, way });
    } else {
      this.edges.set(from, [{ to, length, way }]);
    }
  }

  private indexSegment(segment: SegmentRef) {
    const a = segment.way.coordinates[segment.index]!;
    const b = segment.way.coordinates[segment.index + 1]!;
    const minX = Math.floor(Math.min(a[0], b[0]) / CELL);
    const maxX = Math.floor(Math.max(a[0], b[0]) / CELL);
    const minY = Math.floor(Math.min(a[1], b[1]) / CELL);
    const maxY = Math.floor(Math.max(a[1], b[1]) / CELL);
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const key = `${x}:${y}`;
        const cell = this.cells.get(key);
        if (cell) {
          cell.push(segment);
        } else {
          this.cells.set(key, [segment]);
        }
      }
    }
  }

  nearestSegment(point: Coord, maxDistance: number, direction?: number): SegmentHit | null {
    const reach = Math.max(1, Math.ceil(maxDistance / 75000 / CELL));
    const cx = Math.floor(point[0] / CELL);
    const cy = Math.floor(point[1] / CELL);
    const seen = new Set<SegmentRef>();
    let best: SegmentHit | null = null;
    for (let x = cx - reach; x <= cx + reach; x++) {
      for (let y = cy - reach; y <= cy + reach; y++) {
        for (const segment of this.cells.get(`${x}:${y}`) ?? []) {
          if (seen.has(segment)) {
            continue;
          }
          seen.add(segment);
          const a = segment.way.coordinates[segment.index]!;
          const b = segment.way.coordinates[segment.index + 1]!;
          if (direction !== undefined && !sameDirection(direction, bearing(a, b), 40)) {
            continue;
          }
          const projection = projectOnSegment(point, a, b);
          if (projection.distance <= maxDistance && (!best || projection.distance < best.distance)) {
            best = { way: segment.way, index: segment.index, ...projection };
          }
        }
      }
    }
    return best;
  }

  snap(point: Coord, maxDistance: number): Coord | null {
    const hit = this.nearestSegment(point, maxDistance);
    if (!hit) {
      return null;
    }
    const a = hit.way.coordinates[hit.index]!;
    const b = hit.way.coordinates[hit.index + 1]!;
    const nodeDistance = Math.min(distance(point, a), distance(point, b));
    if (nodeDistance <= maxDistance * 0.6) {
      return distance(point, a) <= distance(point, b) ? a : b;
    }
    return roundCoord(hit.point);
  }

  route(from: Coord, to: Coord, maxSnap = 30): OsmRoute | null {
    const start = this.nearestSegment(from, maxSnap);
    const goal = this.nearestSegment(to, maxSnap);
    if (!start || !goal) {
      return null;
    }
    const startPoint = roundCoord(start.point);
    const goalPoint = roundCoord(goal.point);
    if (start.way === goal.way && start.index === goal.index) {
      return { coordinates: [startPoint, goalPoint], length: distance(startPoint, goalPoint), wayIds: [start.way.id] };
    }

    const goalNodes = new Map<number, number>([
      [goal.way.nodes[goal.index]!, distance(goal.way.coordinates[goal.index]!, goalPoint)],
      [goal.way.nodes[goal.index + 1]!, distance(goal.way.coordinates[goal.index + 1]!, goalPoint)],
    ]);
    const neighbours = (node: number): { to: number; length: number; way: number }[] => {
      const list =
        node === START
          ? [
              {
                to: start.way.nodes[start.index]!,
                length: distance(startPoint, start.way.coordinates[start.index]!),
                way: start.way.id,
              },
              {
                to: start.way.nodes[start.index + 1]!,
                length: distance(startPoint, start.way.coordinates[start.index + 1]!),
                way: start.way.id,
              },
            ]
          : (this.edges.get(node) ?? []);
      const toGoal = goalNodes.get(node);
      return toGoal === undefined ? list : [...list, { to: GOAL, length: toGoal, way: goal.way.id }];
    };
    const coordOf = (node: number): Coord =>
      node === START ? startPoint : node === GOAL ? goalPoint : this.nodeCoords.get(node)!;

    const best = new Map<number, number>([[START, 0]]);
    const previous = new Map<number, { node: number; way: number }>();
    const heap = new MinHeap();
    heap.push(distance(startPoint, goalPoint), START);
    let expanded = 0;
    while (heap.size > 0 && expanded < 300000) {
      const [, node] = heap.pop()!;
      if (node === GOAL) {
        break;
      }
      expanded++;
      const cost = best.get(node)!;
      for (const edge of neighbours(node)) {
        const next = cost + edge.length;
        if (next < (best.get(edge.to) ?? Infinity)) {
          best.set(edge.to, next);
          previous.set(edge.to, { node, way: edge.way });
          heap.push(next + distance(coordOf(edge.to), goalPoint), edge.to);
        }
      }
    }
    if (!previous.has(GOAL)) {
      return null;
    }

    const nodes: number[] = [GOAL];
    const wayIds: number[] = [];
    let cursor = GOAL;
    while (cursor !== START) {
      const step = previous.get(cursor)!;
      if (wayIds.at(-1) !== step.way) {
        wayIds.push(step.way);
      }
      cursor = step.node;
      nodes.push(cursor);
    }
    nodes.reverse();
    wayIds.reverse();
    const coordinates = nodes.map(coordOf);
    if (coordinates.length > 2 && distance(coordinates[0]!, coordinates[1]!) < 0.5) {
      coordinates.shift();
    }
    if (coordinates.length > 2 && distance(coordinates.at(-1)!, coordinates.at(-2)!) < 0.5) {
      coordinates.pop();
    }
    return { coordinates, length: best.get(GOAL)!, wayIds: [...new Set(wayIds)] };
  }

  coverage(coordinates: Coord[], tolerance = 12): OsmCoverage {
    const types = new Map<LaneType, number>();
    const names = new Map<string, number>();
    const wayIds: number[] = [];
    let total = 0;
    for (let i = 1; i < coordinates.length; i++) {
      const a = coordinates[i - 1]!;
      const b = coordinates[i]!;
      const length = distance(a, b);
      if (length === 0) {
        continue;
      }
      const direction = bearing(a, b);
      const steps = Math.max(1, Math.ceil(length / 5));
      const piece = length / steps;
      for (let step = 0; step < steps; step++) {
        const t = (step + 0.5) / steps;
        const hit = this.nearestSegment([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], tolerance, direction);
        const type = hit ? hit.way.infrastructure.type : 'aucun';
        types.set(type, (types.get(type) ?? 0) + piece);
        if (hit) {
          const name = hit.way.tags.name;
          if (name) {
            names.set(name, (names.get(name) ?? 0) + piece);
          }
          if (!wayIds.includes(hit.way.id)) {
            wayIds.push(hit.way.id);
          }
        }
      }
      total += length;
    }
    const sorted = <K>(map: Map<K, number>) => [...map.entries()].sort((x, y) => y[1] - x[1]);
    return {
      length: total,
      types: sorted(types).map(([type, length]) => ({ type, length })),
      names: sorted(names).map(([name, length]) => ({ name, length })),
      wayIds,
    };
  }

  toFeatureCollection(): MapFeatureCollection {
    return {
      type: 'FeatureCollection',
      features: this.ways.map((way) => ({
        type: 'Feature',
        properties: {
          id: way.id,
          type: way.infrastructure.type,
          label: [way.infrastructure.label, way.tags.name].filter(Boolean).join(' · '),
        },
        geometry: { type: 'LineString', coordinates: way.coordinates },
      })),
    };
  }
}
