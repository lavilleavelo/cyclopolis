import { sameFeature } from './geojson-file';
import type { FileItem, GeoFeature } from './types';

export type RebaseResult = { items: FileItem[]; conflicts: string[] };

function featureName(feature: GeoFeature): string {
  return String(feature.properties.name ?? '');
}

function nameKey(feature: GeoFeature): string {
  return `${feature.geometry.type}:${featureName(feature)}`;
}

export function rebaseItems(base: GeoFeature[], ours: FileItem[], theirs: GeoFeature[]): RebaseResult {
  const conflicts: string[] = [];
  const theirsByContent = new Map<string, number[]>();
  theirs.forEach((feature, index) => {
    const key = JSON.stringify(feature);
    theirsByContent.set(key, [...(theirsByContent.get(key) ?? []), index]);
  });

  const theirsToBase = new Map<number, number>();
  const baseMatched = new Set<number>();
  base.forEach((feature, index) => {
    const candidates = theirsByContent.get(JSON.stringify(feature));
    const match = candidates?.shift();
    if (match !== undefined) {
      theirsToBase.set(match, index);
      baseMatched.add(index);
    }
  });

  const changedByThem = new Map<number, number>();
  const unmatchedTheirsByName = new Map<string, number>();
  theirs.forEach((feature, index) => {
    if (!theirsToBase.has(index) && !unmatchedTheirsByName.has(nameKey(feature))) {
      unmatchedTheirsByName.set(nameKey(feature), index);
    }
  });
  base.forEach((feature, index) => {
    if (baseMatched.has(index)) {
      return;
    }
    const match = unmatchedTheirsByName.get(nameKey(feature));
    if (match !== undefined) {
      changedByThem.set(match, index);
      unmatchedTheirsByName.delete(nameKey(feature));
      baseMatched.add(index);
    }
  });

  const oursByBase = new Map<number, FileItem>();
  for (const item of ours) {
    if (item.originalIndex !== null) {
      oursByBase.set(item.originalIndex, item);
    }
  }
  const ourVersion = (index: number): GeoFeature | null | undefined => {
    const item = oursByBase.get(index);
    if (!item) {
      return null;
    }
    return sameFeature(item.feature, base[index]) ? undefined : item.feature;
  };

  const entries: { item: FileItem | null; baseIndex: number | null }[] = [];
  theirs.forEach((feature, index) => {
    const exact = theirsToBase.get(index);
    const changed = changedByThem.get(index);
    const baseIndex = exact ?? changed ?? null;
    if (baseIndex === null) {
      entries.push({ item: { originalIndex: index, feature }, baseIndex: null });
      return;
    }
    const mine = ourVersion(baseIndex);
    if (mine === undefined) {
      entries.push({ item: { originalIndex: index, feature }, baseIndex });
      return;
    }
    if (changed !== undefined) {
      conflicts.push(featureName(base[baseIndex]!));
    }
    entries.push({ item: mine === null ? null : { originalIndex: index, feature: mine }, baseIndex });
  });

  base.forEach((feature, index) => {
    if (baseMatched.has(index)) {
      return;
    }
    const mine = ourVersion(index);
    if (mine) {
      conflicts.push(featureName(feature));
      entries.push({ item: { originalIndex: null, feature: mine }, baseIndex: index });
    }
  });

  const additions = new Map<number, FileItem[]>();
  let anchor = -1;
  for (const item of ours) {
    if (item.originalIndex !== null) {
      anchor = item.originalIndex;
      continue;
    }
    additions.set(anchor, [...(additions.get(anchor) ?? []), { originalIndex: null, feature: item.feature }]);
  }

  const items: FileItem[] = [...(additions.get(-1) ?? [])];
  additions.delete(-1);
  for (const entry of entries) {
    if (entry.item) {
      items.push(entry.item);
    }
    if (entry.baseIndex !== null && additions.has(entry.baseIndex)) {
      items.push(...additions.get(entry.baseIndex)!);
      additions.delete(entry.baseIndex);
    }
  }
  for (const remaining of additions.values()) {
    items.push(...remaining);
  }

  return { items, conflicts };
}
