import { dedupe, sameCoord } from './geometry';
import {
  type Coord,
  type EditorFile,
  type EditorFiles,
  type EditorItem,
  isSection,
  type SectionFeature,
  type SectionProperties,
} from './types';

export const PROPERTY_ORDER = [
  'id',
  'line',
  'name',
  'status',
  'doneAt',
  'type',
  'quality',
  'link',
  'text',
  'variante',
  'excludeFromStats',
];

let uidCounter = 0;

export function newUid(): string {
  uidCounter += 1;
  return `new-${Date.now().toString(36)}-${uidCounter}`;
}

export function findItem(files: EditorFiles, uid: string | null | undefined) {
  if (!uid) {
    return null;
  }
  for (const file of Object.values(files)) {
    const index = file.items.findIndex((item) => item.uid === uid);
    if (index !== -1) {
      return { file, item: file.items[index]!, index };
    }
  }
  return null;
}

export function findSection(files: EditorFiles, uid: string | null | undefined) {
  const found = findItem(files, uid);
  if (!found || !isSection(found.item.feature)) {
    return null;
  }
  return { ...found, feature: found.item.feature };
}

function withItems(files: EditorFiles, path: string, items: EditorItem[]): EditorFiles {
  return { ...files, [path]: { ...files[path]!, items } };
}

function withSectionGeometry(item: EditorItem, coordinates: Coord[]): EditorItem {
  const feature = item.feature as SectionFeature;
  return { ...item, feature: { ...feature, geometry: { ...feature.geometry, coordinates } } };
}

const REQUIRED_PROPERTIES = ['name', 'status', 'type', 'quality'];

export function setProperty(properties: SectionProperties, key: string, value: unknown): SectionProperties {
  const removes = value === undefined || ((value === '' || value === false) && !REQUIRED_PROPERTIES.includes(key));
  if (removes) {
    if (!(key in properties)) {
      return properties;
    }
    return Object.fromEntries(Object.entries(properties).filter(([existing]) => existing !== key)) as SectionProperties;
  }
  if (properties[key] === value) {
    return properties;
  }
  if (key in properties) {
    return { ...properties, [key]: value };
  }
  const rank = PROPERTY_ORDER.indexOf(key);
  const entries = Object.entries(properties);
  let insertAt = entries.length;
  if (rank !== -1) {
    const nextIndex = entries.findIndex(([existing]) => {
      const existingRank = PROPERTY_ORDER.indexOf(existing);
      return existingRank > rank;
    });
    if (nextIndex !== -1) {
      insertAt = nextIndex;
    }
  }
  entries.splice(insertAt, 0, [key, value]);
  return Object.fromEntries(entries) as SectionProperties;
}

export function updateProperties(files: EditorFiles, uid: string, patch: Record<string, unknown>): EditorFiles {
  const found = findSection(files, uid);
  if (!found) {
    return files;
  }
  let properties = found.feature.properties;
  for (const [key, value] of Object.entries(patch)) {
    properties = setProperty(properties, key, value);
  }
  if (properties === found.feature.properties) {
    return files;
  }
  const items = [...found.file.items];
  items[found.index] = { ...found.item, feature: { ...found.feature, properties } };
  return withItems(files, found.file.path, items);
}

function sameLine(a: Coord[], b: Coord[]): boolean {
  return a.length === b.length && a.every((coord, index) => sameCoord(coord, b[index]));
}

export function findTwins(files: EditorFiles, uid: string): { path: string; uid: string; reversed: boolean }[] {
  const found = findSection(files, uid);
  if (!found) {
    return [];
  }
  const coordinates = found.feature.geometry.coordinates;
  const reversed = [...coordinates].reverse();
  const twins: { path: string; uid: string; reversed: boolean }[] = [];
  for (const file of Object.values(files)) {
    for (const item of file.items) {
      if (item.uid === uid || !isSection(item.feature)) {
        continue;
      }
      const other = item.feature.geometry.coordinates;
      if (sameLine(other, coordinates)) {
        twins.push({ path: file.path, uid: item.uid, reversed: false });
      } else if (sameLine(other, reversed)) {
        twins.push({ path: file.path, uid: item.uid, reversed: true });
      }
    }
  }
  return twins;
}

export function setCoordinates(
  files: EditorFiles,
  uid: string,
  coordinates: Coord[],
  { syncTwins = true }: { syncTwins?: boolean } = {},
): { files: EditorFiles; synced: string[] } {
  const clean = dedupe(coordinates);
  const twins = syncTwins ? findTwins(files, uid) : [];
  const targets = [{ uid, reversed: false }, ...twins];
  let next = files;
  const synced = new Set<string>();
  for (const target of targets) {
    const found = findSection(next, target.uid);
    if (!found) {
      continue;
    }
    const items = [...found.file.items];
    items[found.index] = withSectionGeometry(found.item, target.reversed ? [...clean].reverse() : clean);
    next = withItems(next, found.file.path, items);
    if (target.uid !== uid) {
      synced.add(found.file.path);
    }
  }
  return { files: next, synced: [...synced] };
}

export function moveVertex(
  files: EditorFiles,
  uid: string,
  index: number,
  coord: Coord,
  { glue = true }: { glue?: boolean } = {},
): { files: EditorFiles; synced: string[] } {
  const found = findSection(files, uid);
  const previous = found?.feature.geometry.coordinates[index];
  if (!found || !previous) {
    return { files, synced: [] };
  }
  if (!glue) {
    const coordinates = [...found.feature.geometry.coordinates];
    coordinates[index] = coord;
    return setCoordinates(files, uid, coordinates, { syncTwins: false });
  }
  let next = files;
  const synced = new Set<string>();
  for (const file of Object.values(files)) {
    let items: EditorItem[] | null = null;
    file.items.forEach((item, itemIndex) => {
      if (!isSection(item.feature) || !item.feature.geometry.coordinates.some((c) => sameCoord(c, previous))) {
        return;
      }
      const coordinates = item.feature.geometry.coordinates.map((c) => (sameCoord(c, previous) ? coord : c));
      items ??= [...file.items];
      items[itemIndex] = withSectionGeometry(item, dedupe(coordinates));
      if (item.uid !== uid) {
        synced.add(file.path);
      }
    });
    if (items) {
      next = withItems(next, file.path, items);
    }
  }
  return { files: next, synced: [...synced] };
}

export function insertVertex(files: EditorFiles, uid: string, afterIndex: number, coord: Coord) {
  const found = findSection(files, uid);
  if (!found) {
    return { files, synced: [] };
  }
  const coordinates = [...found.feature.geometry.coordinates];
  coordinates.splice(afterIndex + 1, 0, coord);
  return setCoordinates(files, uid, coordinates);
}

export function deleteVertex(files: EditorFiles, uid: string, index: number) {
  const found = findSection(files, uid);
  if (!found || found.feature.geometry.coordinates.length <= 2) {
    return null;
  }
  const coordinates = found.feature.geometry.coordinates.filter((_, i) => i !== index);
  return setCoordinates(files, uid, coordinates);
}

export function replaceBetween(files: EditorFiles, uid: string, from: number, to: number, path: Coord[]) {
  const found = findSection(files, uid);
  if (!found) {
    return { files, synced: [] };
  }
  const coordinates = found.feature.geometry.coordinates;
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const middle = from <= to ? path : [...path].reverse();
  return setCoordinates(files, uid, [...coordinates.slice(0, start), ...middle, ...coordinates.slice(end + 1)]);
}

export function uniqueName(file: EditorFile, wanted: string, ignoreUid?: string): string {
  const names = new Set(
    file.items
      .filter((item) => item.uid !== ignoreUid && isSection(item.feature))
      .map((item) => (item.feature as SectionFeature).properties.name),
  );
  if (!names.has(wanted)) {
    return wanted;
  }
  let counter = 2;
  while (names.has(`${wanted} ${counter}`)) {
    counter++;
  }
  return `${wanted} ${counter}`;
}

export function splitSection(
  files: EditorFiles,
  uid: string,
  index: number,
): { files: EditorFiles; uid: string } | null {
  const found = findSection(files, uid);
  const coordinates = found?.feature.geometry.coordinates;
  if (!found || !coordinates || index <= 0 || index >= coordinates.length - 1) {
    return null;
  }
  const items = [...found.file.items];
  items[found.index] = withSectionGeometry(found.item, coordinates.slice(0, index + 1));
  const second: EditorItem = {
    uid: newUid(),
    originalIndex: null,
    feature: {
      ...found.feature,
      properties: setProperty(
        { ...found.feature.properties, name: uniqueName(found.file, `${found.feature.properties.name} (suite)`) },
        'id',
        undefined,
      ),
      geometry: { ...found.feature.geometry, coordinates: coordinates.slice(index) },
    },
  };
  items.splice(found.index + 1, 0, second);
  return { files: withItems(files, found.file.path, items), uid: second.uid };
}

export function deleteSection(files: EditorFiles, uid: string): EditorFiles {
  const found = findItem(files, uid);
  if (!found) {
    return files;
  }
  return withItems(
    files,
    found.file.path,
    found.file.items.filter((item) => item.uid !== uid),
  );
}

export function addSection(
  files: EditorFiles,
  path: string,
  feature: SectionFeature,
  afterUid?: string | null,
): { files: EditorFiles; uid: string } {
  const file = files[path]!;
  const item: EditorItem = { uid: newUid(), originalIndex: null, feature };
  const items = [...file.items];
  const afterIndex = afterUid ? items.findIndex((existing) => existing.uid === afterUid) : -1;
  if (afterIndex === -1) {
    const lastSection = items.findLastIndex((existing) => isSection(existing.feature));
    items.splice(lastSection === -1 ? items.length : lastSection + 1, 0, item);
  } else {
    items.splice(afterIndex + 1, 0, item);
  }
  return { files: withItems(files, path, items), uid: item.uid };
}

export function isFileDirty(file: EditorFile): boolean {
  return file.items !== file.originalItems;
}

export type FileChanges = { added: string[]; modified: string[]; removed: string[] };

export function describeChanges(file: EditorFile): FileChanges {
  const changes: FileChanges = { added: [], modified: [], removed: [] };
  const remaining = new Set(file.originalItems.map((item) => item.uid));
  for (const item of file.items) {
    if (!isSection(item.feature)) {
      remaining.delete(item.uid);
      continue;
    }
    const name = item.feature.properties.name;
    if (item.originalIndex === null) {
      changes.added.push(name);
      continue;
    }
    remaining.delete(item.uid);
    const original = file.originalItems[item.originalIndex];
    if (original && JSON.stringify(original.feature) !== JSON.stringify(item.feature)) {
      changes.modified.push(name);
    }
  }
  for (const item of file.originalItems) {
    if (remaining.has(item.uid) && isSection(item.feature)) {
      changes.removed.push(item.feature.properties.name);
    }
  }
  return changes;
}
