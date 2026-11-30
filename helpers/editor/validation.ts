import { distance, sameCoord } from './geometry';
import { sameFeature } from './geojson-file';
import { type Coord, type EditorFile, type EditorFiles, type EditorItem, isSection } from './types';

export const STATUSES = ['done', 'wip', 'planned', 'priority-2030', 'tested', 'postponed', 'unknown'] as const;
export const QUALITIES = ['satisfactory', 'unsatisfactory'] as const;
export const LANE_TYPES = [
  'bidirectionnelle',
  'bilaterale',
  'voie-bus',
  'voie-bus-elargie',
  'velorue',
  'voie-verte',
  'bandes-cyclables',
  'zone-de-rencontre',
  'aucun',
  'inconnu',
] as const;

const GAP_DISTANCE = 25;

export type Issue = {
  path: string;
  uid: string;
  level: 'error' | 'warning';
  message: string;
  changed: boolean;
};

export function isItemChanged(file: EditorFile, item: EditorItem): boolean {
  if (item.originalIndex === null) {
    return true;
  }
  const original = file.originalItems[item.originalIndex];
  return !original || !sameFeature(original.feature, item.feature);
}

function checkSection(file: EditorFile, item: EditorItem, links: Set<string>): string[] {
  if (!isSection(item.feature)) {
    return [];
  }
  const { properties, geometry } = item.feature;
  const messages: string[] = [];
  if (!properties.name?.trim()) {
    messages.push('Le tronçon n’a pas de nom.');
  }
  if (file.category === 'main' && properties.line !== file.line) {
    messages.push(`Le numéro de voie doit être ${file.line}.`);
  }
  if (!STATUSES.includes(properties.status)) {
    messages.push(`Le statut « ${properties.status ?? ''} » n’existe pas.`);
  }
  if (!QUALITIES.includes(properties.quality)) {
    messages.push('Indiquez si la qualité est satisfaisante ou non.');
  }
  if (!LANE_TYPES.includes(properties.type)) {
    messages.push('Choisissez un type d’aménagement.');
  }
  if (properties.status === 'done') {
    if (!properties.doneAt) {
      messages.push('Un tronçon réalisé doit avoir une date de mise en service.');
    } else if (!/^\d{2}\/\d{2}\/\d{4}$/.test(properties.doneAt)) {
      messages.push(`La date « ${properties.doneAt} » doit s’écrire JJ/MM/AAAA.`);
    }
  }
  if (file.category !== 'other') {
    if (!properties.link) {
      messages.push('Choisissez le paragraphe de la page qui décrit ce tronçon.');
    } else if (links.size > 0 && !links.has(properties.link)) {
      messages.push(`Le lien « ${properties.link} » ne mène à aucun titre de la page.`);
    }
  }
  if (geometry.coordinates.length < 2) {
    messages.push('Le tracé doit avoir au moins deux points.');
  }
  return messages;
}

function collectVertices(files: EditorFiles): { coord: Coord; uid: string }[] {
  const vertices: { coord: Coord; uid: string }[] = [];
  for (const file of Object.values(files)) {
    for (const item of file.items) {
      if (isSection(item.feature)) {
        for (const coord of item.feature.geometry.coordinates) {
          vertices.push({ coord, uid: item.uid });
        }
      }
    }
  }
  return vertices;
}

export function findGap(coord: Coord, uid: string, vertices: { coord: Coord; uid: string }[]): number | null {
  let nearest: number | null = null;
  for (const vertex of vertices) {
    if (vertex.uid === uid) {
      continue;
    }
    if (sameCoord(vertex.coord, coord)) {
      return null;
    }
    if (Math.abs(vertex.coord[1] - coord[1]) > 0.0005 || Math.abs(vertex.coord[0] - coord[0]) > 0.0007) {
      continue;
    }
    const gap = distance(vertex.coord, coord);
    if (gap <= GAP_DISTANCE && (nearest === null || gap < nearest)) {
      nearest = gap;
    }
  }
  return nearest;
}

export function validateFiles(files: EditorFiles, links: Set<string>): Issue[] {
  const issues: Issue[] = [];
  const idUsage = new Map<string, { path: string; item: EditorItem; changed: boolean }[]>();
  let vertices: { coord: Coord; uid: string }[] | null = null;

  for (const file of Object.values(files)) {
    const names = new Map<string, number>();
    for (const item of file.items) {
      if (isSection(item.feature)) {
        const name = item.feature.properties.name;
        names.set(name, (names.get(name) ?? 0) + 1);
      }
    }

    for (const item of file.items) {
      if (!isSection(item.feature)) {
        continue;
      }
      const changed = isItemChanged(file, item);
      const push = (message: string, level: Issue['level'] = 'error') =>
        issues.push({ path: file.path, uid: item.uid, level, message, changed });

      checkSection(file, item, links).forEach((message) => push(message));

      if ((names.get(item.feature.properties.name) ?? 0) > 1) {
        push(`Deux tronçons de cette voie s’appellent « ${item.feature.properties.name} ».`);
      }

      const id = item.feature.properties.id;
      if (id && file.category !== 'other') {
        idUsage.set(id, [...(idUsage.get(id) ?? []), { path: file.path, item, changed }]);
      }

      if (changed && item.feature.geometry.coordinates.length >= 2) {
        vertices ??= collectVertices(files);
        const coordinates = item.feature.geometry.coordinates;
        for (const [label, coord] of [
          ['Le début', coordinates[0]!],
          ['La fin', coordinates.at(-1)!],
        ] as const) {
          const gap = findGap(coord, item.uid, vertices);
          if (gap !== null) {
            push(
              `${label} du tracé est à ${Math.max(1, Math.round(gap))} m d’un autre tronçon sans le toucher.`,
              'warning',
            );
          }
        }
      }
    }
  }

  for (const [id, usages] of idUsage) {
    if (usages.length < 2) {
      for (const usage of usages) {
        issues.push({
          path: usage.path,
          uid: usage.item.uid,
          level: 'error',
          message: `L’identifiant commun « ${id} » n’est utilisé que par ce tronçon.`,
          changed: usage.changed,
        });
      }
    }
  }

  return issues;
}
