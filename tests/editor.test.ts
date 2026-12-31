import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFeatureFile, serializeValue, writeFeatureFile, EMPTY_FEATURE_FILE } from '~/helpers/editor/geojson-file';
import { locateCut, cutParts, lineLength } from '~/helpers/editor/geometry';
import { getPageLinks } from '~/helpers/editor/links';
import {
  addSection,
  describeChanges,
  moveVertex,
  setCoordinates,
  setProperty,
  splitSection,
  updateProperties,
} from '~/helpers/editor/operations';
import { rebaseItems } from '~/helpers/editor/rebase';
import { classifyEdge, decodePolyline, encodePolyline, summarizeEdges } from '~/helpers/editor/routing';
import type { Coord, EditorFile, EditorFiles, GeoFeature, SectionFeature } from '~/helpers/editor/types';
import { validateFiles } from '~/helpers/editor/validation';

const DIRECTORIES = ['content/voies-cyclables', 'content/autres-reseaux'];

const contentFiles = DIRECTORIES.flatMap((directory) =>
  readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .map((file) => `${directory}/${file}`),
);

function section(name: string, coordinates: Coord[], extra: Record<string, unknown> = {}): SectionFeature {
  return {
    type: 'Feature',
    properties: {
      line: 1,
      name,
      status: 'planned',
      type: 'bidirectionnelle',
      quality: 'satisfactory',
      link: '/voie-lyonnaise-1',
      ...extra,
    },
    geometry: { type: 'LineString', coordinates },
  };
}

function makeFile(path: string, features: GeoFeature[], line = 1): EditorFile {
  const original = `${serializeValue({ type: 'FeatureCollection', features }, '\t')}\n`;
  const items = features.map((feature, index) => ({ uid: `${path}#${index}`, originalIndex: index, feature }));
  return {
    path,
    line,
    category: 'main',
    label: `VL ${line}`,
    pagePath: `/voie-lyonnaise-${line}`,
    original,
    originalItems: items,
    items,
  };
}

describe('writeFeatureFile', () => {
  it.each(contentFiles)('rewrites %s byte for byte when nothing changed', (path) => {
    const raw = readFileSync(path, 'utf8');
    const items = parseFeatureFile(raw).map((feature, index) => ({ originalIndex: index, feature }));
    expect(writeFeatureFile(raw, items)).toBe(raw);
  });

  it('only rewrites the edited feature', () => {
    const raw = readFileSync('content/voies-cyclables/ligne-a.json', 'utf8');
    const features = parseFeatureFile(raw);
    const items = features.map((feature, index) => ({ originalIndex: index, feature }));
    const edited = structuredClone(features[2]) as SectionFeature;
    edited.properties.name = 'Rue Montrochet renommée';
    items[2] = { originalIndex: 2, feature: edited };

    const output = writeFeatureFile(raw, items);
    const before = raw.split('\n');
    const after = output.split('\n');
    const changed = after.filter((line, index) => line !== before[index]);
    expect(changed).toEqual(['\t\t\t\t"name": "Rue Montrochet renommée",']);
    expect(JSON.parse(output).features[2].properties.name).toBe('Rue Montrochet renommée');
  });

  it('keeps the file valid when adding and removing features', () => {
    const raw = readFileSync('content/voies-cyclables/ligne-j.json', 'utf8');
    const features = parseFeatureFile(raw);
    const added = section('Nouveau', [
      [4.8, 45.7],
      [4.81, 45.71],
    ]);
    const output = writeFeatureFile(raw, [
      { originalIndex: 1, feature: features[1]! },
      { originalIndex: null, feature: added },
    ]);
    const parsed = JSON.parse(output);
    expect(parsed.features).toHaveLength(2);
    expect(parsed.features[0]).toEqual(features[1]);
    expect(parsed.features[1]).toEqual(added);
    expect(output.endsWith('}\n')).toBe(true);
  });

  it('fills an empty file', () => {
    const output = writeFeatureFile(EMPTY_FEATURE_FILE, [
      {
        originalIndex: null,
        feature: section('A', [
          [4.8, 45.7],
          [4.81, 45.71],
        ]),
      },
    ]);
    expect(output).toContain('\t\t{\n\t\t\t"type": "Feature"');
    expect(output).toContain('\t\t\t\t\t[4.8, 45.7],');
    expect(JSON.parse(output).features).toHaveLength(1);
    expect(writeFeatureFile(output, [])).toBe('{\n\t"type": "FeatureCollection",\n\t"features": []\n}\n');
  });
});

describe('rebaseItems', () => {
  const a = section('A', [
    [0, 0],
    [1, 1],
  ]);
  const b = section('B', [
    [1, 1],
    [2, 2],
  ]);
  const c = section('C', [
    [2, 2],
    [3, 3],
  ]);

  it('applies our changes on top of theirs', () => {
    const theirsB = section('B', [
      [1, 1],
      [1.5, 1.5],
      [2, 2],
    ]);
    const oursA = section('A', [
      [0, 0],
      [0.5, 0.4],
      [1, 1],
    ]);
    const added = section('D', [
      [3, 3],
      [4, 4],
    ]);
    const result = rebaseItems(
      [a, b, c],
      [
        { originalIndex: 0, feature: oursA },
        { originalIndex: 1, feature: b },
        { originalIndex: null, feature: added },
      ],
      [a, theirsB, c],
    );
    expect(result.conflicts).toEqual([]);
    expect(result.items.map((item) => item.feature)).toEqual([oursA, theirsB, added]);
    expect(result.items.map((item) => item.originalIndex)).toEqual([0, 1, null]);
  });

  it('reports sections changed on both sides and keeps ours', () => {
    const theirsB = { ...b, properties: { ...b.properties, status: 'done' as const, doneAt: '01/01/2026' } };
    const oursB = { ...b, properties: { ...b.properties, type: 'velorue' as const } };
    const result = rebaseItems(
      [a, b],
      [
        { originalIndex: 0, feature: a },
        { originalIndex: 1, feature: oursB },
      ],
      [a, theirsB],
    );
    expect(result.conflicts).toEqual(['B']);
    expect(result.items.map((item) => item.feature)).toEqual([a, oursB]);
  });
});

describe('polyline', () => {
  it('encodes and decodes at precision 6', () => {
    const coordinates: Coord[] = [
      [4.835799, 45.759147],
      [4.8358, 45.760015],
      [-122.4194, 37.7749],
    ];
    expect(decodePolyline(encodePolyline(coordinates))).toEqual(coordinates);
  });
});

describe('classifyEdge', () => {
  it('maps OSM edges to lane types', () => {
    expect(classifyEdge({ use: 'cycleway', cycleLane: 'separated', traversability: 'both', roadClass: '' })).toBe(
      'bidirectionnelle',
    );
    expect(classifyEdge({ use: 'cycleway', cycleLane: 'separated', traversability: 'forward', roadClass: '' })).toBe(
      'bilaterale',
    );
    expect(classifyEdge({ use: 'path', cycleLane: 'shared', traversability: 'both', roadClass: '' })).toBe(
      'voie-verte',
    );
    expect(classifyEdge({ use: 'road', cycleLane: 'dedicated', traversability: 'both', roadClass: 'primary' })).toBe(
      'bandes-cyclables',
    );
    expect(classifyEdge({ use: 'road', cycleLane: 'shared', traversability: 'both', roadClass: 'primary' })).toBe(
      'voie-bus',
    );
    expect(classifyEdge({ use: 'living_street', cycleLane: 'none', traversability: 'both', roadClass: '' })).toBe(
      'zone-de-rencontre',
    );
    expect(classifyEdge({ use: 'road', cycleLane: 'none', traversability: 'both', roadClass: 'residential' })).toBe(
      'aucun',
    );
  });

  it('sums lengths by type and street name', () => {
    const summary = summarizeEdges([
      {
        length: 100,
        use: 'cycleway',
        cycleLane: 'separated',
        traversability: 'both',
        roadClass: '',
        names: ['Rue A'],
        wayId: 1,
      },
      {
        length: 300,
        use: 'road',
        cycleLane: 'none',
        traversability: 'both',
        roadClass: 'residential',
        names: ['Rue B'],
        wayId: 2,
      },
      {
        length: 50,
        use: 'cycleway',
        cycleLane: 'separated',
        traversability: 'both',
        roadClass: '',
        names: [],
        wayId: 1,
      },
    ]);
    expect(summary.length).toBe(450);
    expect(summary.types).toEqual([
      { type: 'aucun', length: 300 },
      { type: 'bidirectionnelle', length: 150 },
    ]);
    expect(summary.names[0]).toEqual({ name: 'Rue B', length: 300 });
    expect(summary.wayIds).toEqual([1, 2]);
  });
});

describe('operations', () => {
  const junction: Coord = [4.85, 45.75];
  const first = section('Premier', [[4.84, 45.74], junction]);
  const second = section('Second', [junction, [4.86, 45.76]]);
  const shared = section('Commun', [
    [4.8, 45.7],
    [4.81, 45.71],
  ]);
  const sharedReversed = section(
    'Commun',
    [
      [4.81, 45.71],
      [4.8, 45.7],
    ],
    { line: 2 },
  );
  const files: EditorFiles = {
    one: makeFile('one', [first, second, shared]),
    two: makeFile('two', [sharedReversed], 2),
  };

  it('moves every vertex glued to the dragged one', () => {
    const result = moveVertex(files, 'one#0', 1, [4.851, 45.751]);
    const items = result.files.one!.items;
    expect((items[0]!.feature as SectionFeature).geometry.coordinates[1]).toEqual([4.851, 45.751]);
    expect((items[1]!.feature as SectionFeature).geometry.coordinates[0]).toEqual([4.851, 45.751]);
    expect(result.files.two).toBe(files.two);
  });

  it('can move a single vertex', () => {
    const result = moveVertex(files, 'one#0', 1, [4.851, 45.751], { glue: false });
    expect((result.files.one!.items[1]!.feature as SectionFeature).geometry.coordinates[0]).toEqual(junction);
  });

  it('keeps shared sections in sync, even when reversed', () => {
    const result = setCoordinates(files, 'one#2', [
      [4.8, 45.7],
      [4.805, 45.706],
      [4.81, 45.71],
    ]);
    expect(result.synced).toEqual(['two']);
    expect((result.files.two!.items[0]!.feature as SectionFeature).geometry.coordinates).toEqual([
      [4.81, 45.71],
      [4.805, 45.706],
      [4.8, 45.7],
    ]);
  });

  it('splits a section into two connected sections', () => {
    const long = makeFile('long', [
      section('Long', [
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
    ]);
    const result = splitSection({ long }, 'long#0', { index: 1, point: [1, 1] }, ['Long', 'Long (suite)'], false)!;
    const [left, right] = result.files.long!.items.map((item) => item.feature as SectionFeature);
    expect(left!.geometry.coordinates).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(right!.geometry.coordinates).toEqual([
      [1, 1],
      [2, 2],
    ]);
    expect(right!.properties.name).toBe('Long (suite)');
    expect(describeChanges(result.files.long!)).toEqual({ added: ['Long (suite)'], modified: ['Long'], removed: [] });
  });

  it('projects a click onto the line and rejects clicks outside or at the endpoints', () => {
    const path: Coord[] = [
      [4.8, 45.7],
      [4.81, 45.7],
      [4.82, 45.7],
    ];
    const middle = locateCut(path, [4.805, 45.70001], 5)!;
    const [left, right] = cutParts(path, middle)!;
    expect(left).toHaveLength(2);
    expect(left.at(-1)).toEqual(right[0]);
    expect(right[0]![1]).toBe(45.7);
    expect(lineLength(left) + lineLength(right)).toBeCloseTo(lineLength(path), 4);
    expect(locateCut(path, [4.810001, 45.7], 5)).toEqual({ index: 1, point: path[1] });
    expect(locateCut(path, [4.81, 45.8], 5)).toBeNull();
    expect(locateCut(path, path[0]!, 5)).toBeNull();
    expect(locateCut(path, path.at(-1)!, 5)).toBeNull();
    expect(cutParts(path, { index: 2, point: path.at(-1)! })).toBeNull();
  });

  it('cuts identical and reversed paths together without changing variants or reusing an existing ID', () => {
    const a: Coord = [4.8, 45.7],
      b: Coord = [4.81, 45.7],
      point: Coord = [4.805, 45.7];
    const files = {
      first: makeFile('first', [section('Rue', [a, b], { id: 'common' })]),
      second: makeFile(
        'second',
        [
          section('Rue', [b, a], {
            id: 'common',
            line: 5,
            link: '/voie-lyonnaise-5',
            status: 'done',
            doneAt: '04/11/2026',
          }),
        ],
        5,
      ),
      variant: makeFile('variant', [
        section('Autre', [a, [4.82, 45.71]], { id: 'common' }),
        section('Test', [b, [4.84, 45.71]], { id: 'common-suite' }),
      ]),
    };
    const result = splitSection(files, 'first#0', { index: 1, point }, ['Ouest', 'Est'], true)!;
    const forward = result.files.first!.items.map((i) => i.feature);
    const reverse = result.files.second!.items.map((i) => i.feature);
    expect(forward.map((f) => f.properties.id)).toEqual(['common', 'common-suite-2']);
    expect(reverse.map((f) => f.properties.id)).toEqual(['common-suite-2', 'common']);
    expect(reverse.map((f) => f.properties.name)).toEqual(['Est', 'Ouest']);
    expect(reverse.map((f) => f.geometry.coordinates)).toEqual([
      [b, point],
      [point, a],
    ]);
    expect(reverse[0]!.properties).toMatchObject({
      line: 5,
      link: '/voie-lyonnaise-5',
      status: 'done',
      doneAt: '04/11/2026',
    });
    expect(result.files.variant).toBe(files.variant);
    expect(files.first.items).toHaveLength(1);
    const single = splitSection(files, 'first#0', { index: 1, point }, ['Ouest', 'Est'], false)!;
    expect(single.files.second).toBe(files.second);
    expect(single.files.first!.items[1]!.feature.properties.id).toBeUndefined();
  });

  it('does not cut a duplicate in the same file as a shared line', () => {
    const original = section('Rue', [
      [4.8, 45.7],
      [4.82, 45.7],
    ]);
    const file = makeFile('line', [original, original]);
    const split = splitSection({ line: file }, 'line#0', { index: 1, point: [4.81, 45.7] }, ['A', 'B'], true)!;
    expect(split.files.line!.items.map((i) => i.feature.properties.name)).toEqual(['A', 'B', 'Rue']);
  });

  it('inserts new properties in the usual order', () => {
    const properties = setProperty(first.properties, 'doneAt', '01/02/2026');
    expect(Object.keys(properties)).toEqual(['line', 'name', 'status', 'doneAt', 'type', 'quality', 'link']);
    expect(Object.keys(setProperty(properties, 'doneAt', undefined))).toEqual(Object.keys(first.properties));
  });

  it('adds a section after the one it continues', () => {
    const result = addSection(files, 'one', section('Nouveau', [junction, [4.9, 45.8]]), 'one#0');
    expect(result.files.one!.items.map((item) => item.feature.properties.name)).toEqual([
      'Premier',
      'Nouveau',
      'Second',
      'Commun',
    ]);
  });
});

describe('validateFiles', () => {
  it('blocks only on errors in edited sections', () => {
    const broken = section('Ancien', [
      [0, 0],
      [1, 1],
    ]);
    broken.properties.status = 'done';
    const files: EditorFiles = {
      one: makeFile('one', [
        broken,
        section('Autre', [
          [1, 1],
          [2, 2],
        ]),
      ]),
    };
    const before = validateFiles(files, new Set(['/voie-lyonnaise-1']));
    expect(before).toEqual([expect.objectContaining({ uid: 'one#0', changed: false, level: 'error' })]);

    const edited = updateProperties(files, 'one#1', { status: 'done', link: '/voie-lyonnaise-1#inconnu' });
    const after = validateFiles(edited, new Set(['/voie-lyonnaise-1']));
    expect(after.filter((issue) => issue.changed).map((issue) => issue.message)).toEqual([
      'Un tronçon réalisé doit avoir une date de mise en service.',
      'Le lien « /voie-lyonnaise-1#inconnu » ne mène à aucun titre de la page.',
    ]);
  });

  it('warns about a section end that almost touches another section', () => {
    const files: EditorFiles = {
      one: makeFile('one', [
        section('A', [
          [4.8, 45.7],
          [4.81, 45.71],
        ]),
      ]),
    };
    const { files: next } = addSection(
      files,
      'one',
      section('B', [
        [4.81005, 45.71005],
        [4.82, 45.72],
      ]),
    );
    const warnings = validateFiles(next, new Set(['/voie-lyonnaise-1'])).filter((issue) => issue.level === 'warning');
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.message).toBe('Le début du tracé est à 7 m d’un autre tronçon sans le toucher.');
  });
});

describe('getPageLinks', () => {
  it('builds the anchors the data health check accepts', () => {
    const markdown = readFileSync('content/voies-cyclables/ligne-11.md', 'utf8');
    const links = getPageLinks('/voie-lyonnaise-11', markdown).map((link) => link.value);
    expect(links).toContain('/voie-lyonnaise-11');
    expect(links).toContain('/voie-lyonnaise-11#pont-wilson');
    expect(links).not.toContain('/voie-lyonnaise-11#point-du-jour-favorite-lyon-5');
  });
});
