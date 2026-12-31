import type { Coord } from './types';

const EARTH_RADIUS = 6371008.8;
const PRECISION = 1e7;

export function roundCoord([lng, lat]: Coord): Coord {
  return [Math.round(lng * PRECISION) / PRECISION, Math.round(lat * PRECISION) / PRECISION];
}

export function sameCoord(a: Coord | undefined, b: Coord | undefined): boolean {
  return !!a && !!b && a[0] === b[0] && a[1] === b[1];
}

export function distance(a: Coord, b: Coord): number {
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLng = (b[0] - a[0]) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function lineLength(coordinates: Coord[]): number {
  let length = 0;
  for (let i = 1; i < coordinates.length; i++) {
    length += distance(coordinates[i - 1]!, coordinates[i]!);
  }
  return length;
}

export function dedupe(coordinates: Coord[]): Coord[] {
  return coordinates.filter((coord, index) => index === 0 || !sameCoord(coord, coordinates[index - 1]));
}

export function projectOnSegment(point: Coord, a: Coord, b: Coord): { point: Coord; t: number; distance: number } {
  const cos = Math.cos((point[1] * Math.PI) / 180);
  const ax = a[0] * cos;
  const bx = b[0] * cos;
  const px = point[0] * cos;
  const dx = bx - ax;
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (point[1] - a[1]) * dy) / lengthSquared));
  const projected: Coord = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return { point: projected, t, distance: distance(point, projected) };
}

export function nearestOnLine(
  coordinates: Coord[],
  point: Coord,
): { segment: number; point: Coord; distance: number } | null {
  let best: { segment: number; point: Coord; distance: number } | null = null;
  for (let i = 1; i < coordinates.length; i++) {
    const projection = projectOnSegment(point, coordinates[i - 1]!, coordinates[i]!);
    if (!best || projection.distance < best.distance) {
      best = { segment: i - 1, point: projection.point, distance: projection.distance };
    }
  }
  return best;
}

export const CUT_COLORS = ['#1555c0', '#ce2860'] as const;
export type Cut = { index: number; point: Coord };

export function locateCut(coordinates: Coord[], point: Coord, tolerance: number): Cut | null {
  const nearest = nearestOnLine(coordinates, point);
  if (!nearest || nearest.distance > tolerance) return null;
  const { segment } = nearest;
  // Snap to an existing vertex without making short segments impossible to split.
  const a = coordinates[segment]!;
  const b = coordinates[segment + 1]!;
  const radius = Math.min(tolerance / 2, distance(a, b) / 4);
  if (distance(a, nearest.point) <= radius) return segment === 0 ? null : { index: segment, point: a };
  if (distance(b, nearest.point) <= radius)
    return segment + 2 === coordinates.length ? null : { index: segment + 1, point: b };
  return { index: segment + 1, point: nearest.point };
}

export function cutParts(coordinates: Coord[], cut: Cut): [Coord[], Coord[]] | null {
  const { index, point } = cut;
  if (index < 1 || index >= coordinates.length) return null;
  const left = dedupe([...coordinates.slice(0, index), point]);
  const right = dedupe([point, ...coordinates.slice(index)]);
  return left.length > 1 && right.length > 1 ? [left, right] : null;
}

export function sampleLine(coordinates: Coord[], step: number): Coord[] {
  if (coordinates.length < 2) {
    return [...coordinates];
  }
  const samples: Coord[] = [coordinates[0]!];
  let sinceLast = 0;
  for (let i = 1; i < coordinates.length; i++) {
    const segment = distance(coordinates[i - 1]!, coordinates[i]!);
    sinceLast += segment;
    if (sinceLast >= step && i < coordinates.length - 1) {
      samples.push(coordinates[i]!);
      sinceLast = 0;
    }
  }
  samples.push(coordinates.at(-1)!);
  return samples;
}

export function boundsOf(coordinates: Coord[]): [Coord, Coord] | null {
  if (coordinates.length === 0) {
    return null;
  }
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of coordinates) {
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}

export function formatLength(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} km`;
}
