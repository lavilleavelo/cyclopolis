import { describe, expect, it } from 'vitest';
import { classifyOsmTags, OsmNetwork, parseOverpassRoutes, parseOverpassWays } from '~/helpers/editor/osm-network';
import { routeBetween } from '~/helpers/editor/routing';

function way(id: number, nodes: number[], points: [number, number][], tags: Record<string, string>) {
  return { type: 'way', id, nodes, geometry: points.map(([lon, lat]) => ({ lat, lon })), tags };
}

const overpass = {
  elements: [
    way(
      1,
      [10, 11, 12],
      [
        [4.85, 45.75],
        [4.851, 45.75],
        [4.852, 45.75],
      ],
      { highway: 'cycleway', name: 'Piste A' },
    ),
    way(
      2,
      [12, 13],
      [
        [4.852, 45.75],
        [4.852, 45.751],
      ],
      { highway: 'tertiary', 'cycleway:right': 'lane', name: 'Rue B' },
    ),
    way(
      3,
      [10, 14],
      [
        [4.85, 45.75],
        [4.85, 45.76],
      ],
      { highway: 'living_street', name: 'Rue C' },
    ),
    { type: 'way', id: 4, tags: { highway: 'cycleway', area: 'yes' }, nodes: [1, 2], geometry: [] },
  ],
};

describe('classifyOsmTags', () => {
  it('maps OSM tags to lane types', () => {
    expect(classifyOsmTags({ highway: 'cycleway' }).type).toBe('bidirectionnelle');
    expect(classifyOsmTags({ highway: 'cycleway', oneway: 'yes' }).type).toBe('bilaterale');
    expect(classifyOsmTags({ highway: 'cycleway', foot: 'designated', segregated: 'no' }).type).toBe('voie-verte');
    expect(classifyOsmTags({ highway: 'path', bicycle: 'designated' }).type).toBe('voie-verte');
    expect(classifyOsmTags({ highway: 'residential', cyclestreet: 'yes' }).type).toBe('velorue');
    expect(classifyOsmTags({ highway: 'primary', 'cycleway:both': 'lane' }).type).toBe('bandes-cyclables');
    expect(classifyOsmTags({ highway: 'primary', 'cycleway:right': 'track', 'cycleway:left': 'lane' }).type).toBe(
      'bilaterale',
    );
    expect(classifyOsmTags({ highway: 'primary', 'cycleway:left': 'track', 'cycleway:left:oneway': 'no' }).type).toBe(
      'bidirectionnelle',
    );
    expect(classifyOsmTags({ highway: 'primary', cycleway: 'share_busway' }).type).toBe('voie-bus');
    expect(classifyOsmTags({ highway: 'living_street' }).type).toBe('zone-de-rencontre');
    expect(classifyOsmTags({ highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no' })).toEqual({
      type: 'aucun',
      label: 'Double sens cyclable',
    });
  });
});

describe('OsmNetwork', () => {
  const network = new OsmNetwork(parseOverpassWays(overpass));

  it('skips areas and incomplete ways', () => {
    expect(network.ways.map((item) => item.id)).toEqual([1, 2, 3]);
  });

  it('routes along connected ways and starts on the clicked segment', () => {
    const route = network.route([4.8505, 45.75002], [4.85201, 45.7508])!;
    expect(route.coordinates).toEqual([
      [4.8505, 45.75],
      [4.851, 45.75],
      [4.852, 45.75],
      [4.852, 45.7508],
    ]);
    expect(route.wayIds).toEqual([1, 2]);
  });

  it('returns nothing when a click is far from any cycle way', () => {
    expect(network.route([4.8505, 45.75], [4.9, 45.8])).toBeNull();
  });

  it('snaps to the nearest node or onto the way', () => {
    expect(network.snap([4.85101, 45.75001], 10)).toEqual([4.851, 45.75]);
    expect(network.snap([4.8515, 45.75003], 10)).toEqual([4.8515, 45.75]);
    expect(network.snap([4.8515, 45.7505], 10)).toBeNull();
  });

  it('measures which part of a line follows each kind of OSM way', () => {
    const coverage = network.coverage([
      [4.85, 45.75],
      [4.852, 45.75],
      [4.852, 45.751],
      [4.853, 45.751],
    ]);
    expect(coverage.types.map((entry) => entry.type)).toEqual(['bidirectionnelle', 'bandes-cyclables', 'aucun']);
    expect(coverage.names.map((entry) => entry.name)).toEqual(['Piste A', 'Rue B']);
    expect(coverage.wayIds).toEqual([1, 2]);
  });

  it('is used first when drawing along cycle ways', async () => {
    const result = await routeBetween(
      { coord: [4.85, 45.75], exact: true },
      { coord: [4.852, 45.751], exact: true },
      'cycleways',
      undefined,
      network,
    );
    expect(result.source).toBe('osm');
    expect(result.coordinates).toEqual([
      [4.85, 45.75],
      [4.851, 45.75],
      [4.852, 45.75],
      [4.852, 45.751],
    ]);
  });
});

describe('parseOverpassRoutes', () => {
  it('groups the ways of each Voie Lyonnaise relation by line number', () => {
    const routes = parseOverpassRoutes({
      elements: [
        {
          type: 'relation',
          id: 1,
          tags: { ref: 'VL5' },
          members: [
            {
              type: 'way',
              geometry: [
                { lat: 45.7, lon: 4.8 },
                { lat: 45.71, lon: 4.81 },
              ],
            },
            { type: 'node', geometry: [{ lat: 45.7, lon: 4.8 }] },
          ],
        },
      ],
    });
    expect(routes).toEqual({
      5: [
        [
          [4.8, 45.7],
          [4.81, 45.71],
        ],
      ],
    });
  });
});
