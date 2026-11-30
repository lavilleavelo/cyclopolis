import { assert, describe, it } from 'vitest';

import {
  buildFlowHistory,
  findRevisedFlowMonths,
  formatFlowRevisions,
  serializeFlowHistory,
} from '../.github/scripts/counter-flows.js';

function channel(id: string, type: string, counts: Record<string, number>) {
  return { id, type, counts: new Map(Object.entries(counts)) };
}

const labels = new Map([
  ['101', { direction: 'IN', name: 'Tunnel Est vers Ouest' }],
  ['102', { direction: 'OUT', name: '' }],
]);

describe('counter flows', () => {
  describe('buildFlowHistory', () => {
    it('should keep one count per flow for each month returned upstream', () => {
      const history = buildFlowHistory({
        idPdc: 100,
        channels: [
          channel('102', 'BIKE', { '2025-01-01': 20, '2025-02-01': 21 }),
          channel('101', 'BIKE', { '2025-02-01': 11 }),
        ],
        labels,
      });

      assert.deepEqual(history.months, {
        '2025-01-01': { '102': 20 },
        '2025-02-01': { '101': 11, '102': 21 },
      });
      assert.equal(history.idPdc, 100);
    });

    it('should sort flows by id whatever the order upstream', () => {
      const history = buildFlowHistory({
        idPdc: 100,
        channels: [channel('353243418', 'BIKE', {}), channel('9', 'E-SCOOTER', {}), channel('101030143', 'BIKE', {})],
        labels: new Map(),
      });

      assert.deepEqual(
        history.flows.map((flow: { id: string }) => flow.id),
        ['9', '101030143', '353243418'],
      );
    });

    it('should attach the label and direction of each flow and leave empty ones out', () => {
      const { flows } = buildFlowHistory({
        idPdc: 100,
        channels: [channel('101', 'BIKE', {}), channel('102', 'BIKE', {}), channel('103', 'E-SCOOTER', {})],
        labels,
      });

      assert.deepEqual(flows, [
        { id: '101', type: 'BIKE', direction: 'IN', name: 'Tunnel Est vers Ouest' },
        { id: '102', type: 'BIKE', direction: 'OUT' },
        { id: '103', type: 'E-SCOOTER' },
      ]);
    });

    it('should keep the stored labels when the labels could not be fetched', () => {
      const previous = buildFlowHistory({ idPdc: 100, channels: [channel('101', 'BIKE', {})], labels });
      const { flows } = buildFlowHistory({
        idPdc: 100,
        channels: [channel('101', 'BIKE', {}), channel('102', 'BIKE', {})],
        labels: null,
        previous,
      });

      assert.deepEqual(flows, [
        { id: '101', type: 'BIKE', direction: 'IN', name: 'Tunnel Est vers Ouest' },
        { id: '102', type: 'BIKE' },
      ]);
    });

    it('should drop the months that upstream no longer returns', () => {
      const previous = buildFlowHistory({
        idPdc: 100,
        channels: [channel('101', 'BIKE', { '2025-01-01': 10, '2025-02-01': 11 })],
        labels,
      });
      const history = buildFlowHistory({
        idPdc: 100,
        channels: [channel('101', 'BIKE', { '2025-01-01': 10 })],
        labels,
        previous,
      });

      assert.deepEqual(history.months, { '2025-01-01': { '101': 10 } });
    });
  });

  describe('serializeFlowHistory', () => {
    const history = buildFlowHistory({
      idPdc: 100,
      channels: [
        channel('101', 'BIKE', { '2025-01-01': 10, '2025-02-01': 11 }),
        channel('102', 'BIKE', { '2025-01-01': 20, '2025-02-01': 21 }),
      ],
      labels,
    });

    it('should write one line per flow and one line per month', () => {
      assert.equal(
        serializeFlowHistory(history),
        [
          '{',
          '  "idPdc": 100,',
          '  "flows": [',
          '    { "id": "101", "type": "BIKE", "direction": "IN", "name": "Tunnel Est vers Ouest" },',
          '    { "id": "102", "type": "BIKE", "direction": "OUT" }',
          '  ],',
          '  "months": {',
          '    "2025-01-01": { "101": 10, "102": 20 },',
          '    "2025-02-01": { "101": 11, "102": 21 }',
          '  }',
          '}',
          '',
        ].join('\n'),
      );
    });

    it('should produce JSON that reads back as the same history', () => {
      assert.deepEqual(JSON.parse(serializeFlowHistory(history)), history);
    });

    it('should write a counter without any flow', () => {
      const empty = serializeFlowHistory(buildFlowHistory({ idPdc: 100, channels: [], labels }));

      assert.deepEqual(JSON.parse(empty), { idPdc: 100, flows: [], months: {} });
    });

    it('should only touch the lines of the months deleted upstream', () => {
      const after = buildFlowHistory({
        idPdc: 100,
        channels: [
          channel('101', 'BIKE', { '2025-01-01': 10 }),
          channel('102', 'BIKE', { '2025-01-01': 20, '2025-02-01': 21 }),
        ],
        labels,
      });
      const before = serializeFlowHistory(history).split('\n');
      const changed = serializeFlowHistory(after)
        .split('\n')
        .filter((line: string) => !before.includes(line));

      assert.deepEqual(changed, ['    "2025-02-01": { "102": 21 }']);
    });
  });

  describe('findRevisedFlowMonths', () => {
    const previous = buildFlowHistory({
      idPdc: 100,
      channels: [
        channel('101', 'BIKE', { '2025-01-01': 1000, '2025-02-01': 1000, '2025-03-01': 1000 }),
        channel('102', 'BIKE', { '2025-01-01': 2000, '2025-02-01': 2000, '2025-03-01': 0 }),
      ],
      labels,
    });
    const current = (first: Record<string, number>, second: Record<string, number>) =>
      buildFlowHistory({
        idPdc: 100,
        channels: [channel('101', 'BIKE', first), channel('102', 'BIKE', second)],
        labels,
      });

    it('should report nothing on the first run', () => {
      assert.deepEqual(findRevisedFlowMonths(null, previous), []);
    });

    it('should report nothing when the stored months are unchanged', () => {
      const next = current(
        { '2025-01-01': 1000, '2025-02-01': 1000, '2025-03-01': 1000, '2025-04-01': 900 },
        { '2025-01-01': 2000, '2025-02-01': 2000, '2025-03-01': 0, '2025-04-01': 1900 },
      );

      assert.deepEqual(findRevisedFlowMonths(previous, next), []);
    });

    it('should report the months of a flow deleted upstream', () => {
      const next = current({ '2025-01-01': 1000 }, { '2025-01-01': 2000, '2025-02-01': 2000, '2025-03-01': 0 });

      assert.deepEqual(findRevisedFlowMonths(previous, next), [
        {
          flow: { id: '101', type: 'BIKE', direction: 'IN', name: 'Tunnel Est vers Ouest' },
          months: [
            { month: '2025-02-01', before: 1000, after: null },
            { month: '2025-03-01', before: 1000, after: null },
          ],
        },
      ]);
    });

    it('should report a month changed by more than 5 % and leave smaller changes out', () => {
      const next = current(
        { '2025-01-01': 1040, '2025-02-01': 1100, '2025-03-01': 960 },
        { '2025-01-01': 2000, '2025-02-01': 1000, '2025-03-01': 0 },
      );

      assert.deepEqual(
        findRevisedFlowMonths(previous, next).map(({ flow, months }: { flow: { id: string }; months: unknown[] }) => ({
          id: flow.id,
          months,
        })),
        [
          { id: '101', months: [{ month: '2025-02-01', before: 1000, after: 1100 }] },
          { id: '102', months: [{ month: '2025-02-01', before: 2000, after: 1000 }] },
        ],
      );
    });

    it('should not report a month that was empty and now has data', () => {
      const next = current(
        { '2025-01-01': 1000, '2025-02-01': 1000, '2025-03-01': 1000 },
        { '2025-01-01': 2000, '2025-02-01': 2000, '2025-03-01': 1500 },
      );

      assert.deepEqual(findRevisedFlowMonths(previous, next), []);
    });

    it('should report a flow that disappeared upstream with its stored label', () => {
      const next = buildFlowHistory({
        idPdc: 100,
        channels: [channel('102', 'BIKE', { '2025-01-01': 2000, '2025-02-01': 2000, '2025-03-01': 0 })],
        labels,
      });
      const [revision] = findRevisedFlowMonths(previous, next);

      assert.equal(revision.flow.name, 'Tunnel Est vers Ouest');
      assert.equal(revision.months.length, 3);
    });
  });

  describe('formatFlowRevisions', () => {
    it('should group the revised flows under their counter', () => {
      const lines = formatFlowRevisions([
        {
          name: 'Tunnel de la Croix-Rousse',
          flowRevisions: [
            {
              flow: { id: '101', type: 'BIKE', direction: 'IN', name: 'Tunnel Est vers Ouest' },
              months: [
                { month: '2025-02-01', before: 60000, after: null },
                { month: '2025-03-01', before: 70500, after: null },
                { month: '2025-04-01', before: 1000, after: 800 },
              ],
            },
            {
              flow: { id: '102', type: 'BIKE', direction: 'OUT' },
              months: [
                { month: '2025-02-01', before: 1000, after: 1100 },
                { month: '2025-05-01', before: 1000, after: 1500 },
              ],
            },
          ],
        },
        { name: 'Quai Claude Bernard', flowRevisions: [] },
        {
          name: 'Pont Morand',
          flowRevisions: [{ flow: { id: '103' }, months: [{ month: '2025-06-01', before: 500, after: 0 }] }],
        },
      ]);

      assert.deepEqual(lines, [
        '- Tunnel de la Croix-Rousse',
        "  - flux 101 (Tunnel Est vers Ouest), 2 mois supprimés de 02/2025 à 03/2025 (130\u00a0500 passages en moins), 04/2025 modifié (jusqu'à -20 %)",
        "  - flux 102 (OUT), 2 mois modifiés de 02/2025 à 05/2025 (jusqu'à +50 %)",
        '- Pont Morand',
        '  - flux 103, 06/2025 supprimé (500 passages en moins)',
      ]);
    });

    it('should return no line when no flow was revised', () => {
      assert.deepEqual(formatFlowRevisions([{ name: 'Pont Morand', flowRevisions: [] }, { name: 'Sans flux' }]), []);
    });
  });
});
