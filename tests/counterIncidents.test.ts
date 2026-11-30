import { assert, describe, it } from 'vitest';

import {
  analyzeCounter,
  estimateMissingCounts,
  findRevisedMonths,
  mergeIncidents,
} from '../.github/scripts/counter-incidents.js';

function monthsFrom(first: string, length: number): string[] {
  const start = Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7)) - 1;
  return Array.from({ length }, (_, offset) => {
    const index = start + offset;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
  });
}

function channel(id: string, type: string, first: string, values: number[]) {
  return { id, type, counts: new Map(monthsFrom(first, values.length).map((month, index) => [month, values[index]!])) };
}

const repeat = (value: number, times: number) => Array.from({ length: times }, () => value);

describe('counter incidents', () => {
  describe('analyzeCounter', () => {
    it('should flag the months after a direction stops being counted', () => {
      const { counts, incidents } = analyzeCounter({
        channels: [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(0, 8)]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 21)),
        ],
      });

      assert.deepEqual(incidents, [{ type: 'partial', from: '2025-02-01', channels: ['in'], share: 0.5 }]);
      assert.deepEqual(counts.at(-1), { month: '2025-09-01', count: 1000 });
    });

    it('should flag a direction that stopped last month', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1000, 13), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
        ],
      });

      assert.deepEqual(incidents, [{ type: 'partial', from: '2025-02-01', channels: ['in'], share: 0.5 }]);
    });

    it('should include the month where a channel stopped half way', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1000, 13), 200, ...repeat(0, 7)]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 21)),
        ],
      });

      assert.equal(incidents[0]?.from, '2025-02-01');
    });

    it('should close the incident when the channel comes back', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(0, 3), ...repeat(1000, 5)]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 21)),
        ],
      });

      assert.deepEqual(incidents, [
        { type: 'partial', from: '2025-02-01', to: '2025-04-01', channels: ['in'], share: 0.5 },
      ]);
    });

    it('should close the incident when the other channels take over later', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('side', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(0, 20)]),
          channel('main', 'BIKE', '2024-01-01', [...repeat(1000, 27), ...repeat(2000, 6)]),
        ],
      });

      assert.deepEqual(incidents, [
        { type: 'partial', from: '2025-02-01', to: '2026-03-01', channels: ['side'], share: 0.5 },
      ]);
    });

    it('should keep the incident open while the remaining channels only grow slowly', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('side', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(0, 20)]),
          channel('main', 'BIKE', '2024-01-01', [...repeat(1000, 25), ...repeat(1200, 8)]),
        ],
      });

      assert.deepEqual(incidents, [{ type: 'partial', from: '2025-02-01', channels: ['side'], share: 0.5 }]);
    });

    it('should ignore a channel replaced by a new one of the same type', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('old', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(0, 8)]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 21)),
          channel('new', 'BIKE', '2025-02-01', repeat(600, 8)),
        ],
      });

      assert.deepEqual(incidents, []);
    });

    it('should ignore a stopped channel when the others took over its traffic', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('side', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(0, 8)]),
          channel('main', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(1900, 8)]),
          channel('scooter', 'E-SCOOTER', '2025-02-01', repeat(200, 8)),
        ],
      });

      assert.deepEqual(incidents, []);
    });

    it('should ignore a stopped channel that carried little traffic', () => {
      const { incidents } = analyzeCounter({
        channels: [
          channel('side', 'BIKE', '2024-01-01', [...repeat(50, 13), ...repeat(0, 8)]),
          channel('main', 'BIKE', '2024-01-01', [...repeat(1000, 13), ...repeat(500, 8)]),
        ],
      });

      assert.deepEqual(incidents, []);
    });

    it('should fill missing months and report outages', () => {
      const counts = new Map([
        ['2025-01-01', 3100],
        ['2025-02-01', 2800],
        ['2025-04-01', 800],
        ['2025-05-01', 3100],
      ]);
      const activeDays = new Map([
        ['2025-01-01', 31],
        ['2025-02-01', 27],
        ['2025-04-01', 8],
        ['2025-05-01', 31],
      ]);
      const result = analyzeCounter({ channels: [{ id: 'in', type: 'BIKE', counts }], activeDays });

      assert.deepEqual(result.counts[2], { month: '2025-03-01', count: 0 });
      assert.deepEqual(result.incidents, [{ type: 'outage', from: '2025-03-01', to: '2025-04-01' }]);
    });

    it('should leave an outage open when the counter is still silent', () => {
      const { incidents } = analyzeCounter({
        channels: [channel('in', 'BIKE', '2025-01-01', [1000, 1000, 0, 0])],
      });

      assert.deepEqual(incidents, [{ type: 'outage', from: '2025-03-01' }]);
    });
  });

  describe('estimateMissingCounts', () => {
    type Channel = ReturnType<typeof channel>;
    type Incident = {
      type: string;
      from: string;
      to?: string;
      channels?: string[];
      ignored?: boolean;
      estimate?: string;
    };

    const lostIn = { type: 'partial', from: '2025-02-01', channels: ['in'], share: 0.55 };

    function estimateAll(channels: Channel[], incidents: Incident[]) {
      const { counts } = analyzeCounter({ channels });
      return estimateMissingCounts({ channels, counts, incidents });
    }

    function estimate(channels: Channel[], incidents: Incident[]) {
      return estimateAll(channels, incidents).counts;
    }

    it('should estimate the stopped channel from the one still counting', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0, 0]),
          channel('out', 'BIKE', '2024-01-01', [...repeat(1000, 13), 1100, 900]),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.slice(-3), [
        { month: '2025-01-01', count: 2200 },
        { month: '2025-02-01', count: 1100, estimated: 1320 },
        { month: '2025-03-01', count: 900, estimated: 1080 },
      ]);
    });

    it('should stop estimating after the end of the incident', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0, 1200]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 15)),
        ],
        [{ ...lostIn, to: '2025-02-01' }],
      );

      assert.deepEqual(counts.slice(-2), [
        { month: '2025-02-01', count: 1000, estimated: 1200 },
        { month: '2025-03-01', count: 2200 },
      ]);
    });

    it('should only estimate what the stopped channel did not count', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 300]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1300, estimated: 900 });
    });

    it('should neither use nor deduct a channel that started earlier in the reference year', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
          channel('scooter', 'E-SCOOTER', '2024-09-01', repeat(300, 6)),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1300, estimated: 1200 });
    });

    it('should deduct what a channel created at the breakdown counts', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
          channel('scooter', 'E-SCOOTER', '2025-01-01', [50, 400]),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1400, estimated: 800 });
    });

    it('should not estimate when a remaining channel takes over the traffic', () => {
      const { counts, incidents } = estimateAll(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0, 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 15)),
          channel('side', 'BIKE', '2024-01-01', [...repeat(500, 13), 1000, 1000]),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-03-01', count: 2000 });
      assert.deepEqual(incidents, [{ ...lostIn, estimate: 'takeover' }]);
    });

    it('should flag an estimate that relies on a single channel', () => {
      const single = estimateAll(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
        ],
        [{ ...lostIn, estimate: 'takeover' }],
      );
      const several = estimateAll(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
          channel('side', 'BIKE', '2024-01-01', repeat(500, 14)),
        ],
        [{ ...lostIn, estimate: 'single-sensor' }],
      );

      assert.deepEqual(single.incidents, [{ ...lostIn, estimate: 'single-sensor' }]);
      assert.deepEqual(several.incidents, [lostIn]);
    });

    it('should not estimate when no channel counted during the whole reference year', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
          channel('out', 'BIKE', '2024-09-01', repeat(1000, 6)),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1000 });
    });

    it('should not estimate the months of an outage', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0, 0]),
          channel('out', 'BIKE', '2024-01-01', [...repeat(1000, 13), 200, 1000]),
        ],
        [lostIn, { type: 'outage', from: '2025-02-01', to: '2025-02-01' }],
      );

      assert.deepEqual(counts.slice(-2), [
        { month: '2025-02-01', count: 200 },
        { month: '2025-03-01', count: 1000, estimated: 1200 },
      ]);
    });

    it('should leave the months of an earlier incident out of the reference year', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 6), ...repeat(0, 4), ...repeat(1200, 3), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
        ],
        [{ type: 'partial', from: '2024-07-01', to: '2024-10-01', channels: ['in'] }, lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1000, estimated: 1200 });
    });

    it('should not estimate with less than six months of reference', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-09-01', [...repeat(1200, 5), 0]),
          channel('out', 'BIKE', '2024-09-01', repeat(1000, 6)),
        ],
        [lostIn],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1000 });
    });

    it('should not rely on a channel stopped by another incident', () => {
      const counts = estimate(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0, 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 15)),
          channel('side', 'BIKE', '2024-01-01', [...repeat(500, 14), 100]),
        ],
        [lostIn, { type: 'partial', from: '2025-03-01', channels: ['side'] }],
      );

      assert.deepEqual(counts.slice(-2), [
        { month: '2025-02-01', count: 1500, estimated: 1200 },
        { month: '2025-03-01', count: 1100, estimated: 1600 },
      ]);
    });

    it('should not estimate an incident switched off by hand', () => {
      const off = { ...lostIn, estimate: 'off' };
      const { counts, incidents } = estimateAll(
        [
          channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
          channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
        ],
        [off],
      );

      assert.deepEqual(counts.at(-1), { month: '2025-02-01', count: 1000 });
      assert.deepEqual(incidents, [off]);
    });

    it('should skip ignored incidents and incidents without channels', () => {
      const channels = [
        channel('in', 'BIKE', '2024-01-01', [...repeat(1200, 13), 0]),
        channel('out', 'BIKE', '2024-01-01', repeat(1000, 14)),
      ];

      assert.deepEqual(estimate(channels, [{ ...lostIn, ignored: true }]).at(-1), { month: '2025-02-01', count: 1000 });
      assert.deepEqual(estimate(channels, [{ type: 'partial', from: '2025-02-01', manual: true } as Incident]).at(-1), {
        month: '2025-02-01',
        count: 1000,
      });
    });
  });

  describe('mergeIncidents', () => {
    const detected = [{ type: 'partial', from: '2025-02-01', channels: ['in'], share: 0.5 }];

    it('should keep the message and the ignored flag set by hand', () => {
      const existing = [{ type: 'partial', from: '2025-02-01', message: 'Sens Est→Ouest non compté', ignored: true }];

      assert.deepEqual(mergeIncidents(existing, detected), [
        { ...detected[0], message: 'Sens Est→Ouest non compté', ignored: true },
      ]);
    });

    it('should keep an estimate switched off by hand and drop the automatic notes', () => {
      assert.deepEqual(mergeIncidents([{ type: 'partial', from: '2025-02-01', estimate: 'off' }], detected), [
        { ...detected[0], estimate: 'off' },
      ]);
      assert.deepEqual(
        mergeIncidents([{ type: 'partial', from: '2025-02-01', estimate: 'takeover' }], detected),
        detected,
      );
    });

    it('should keep manual incidents and drop detected ones that overlap them', () => {
      const existing = [{ type: 'partial', from: '2025-01-01', to: '2025-06-01', manual: true }];

      assert.deepEqual(mergeIncidents(existing, detected), existing);
    });

    it('should drop automatic incidents that are no longer detected', () => {
      assert.deepEqual(mergeIncidents([{ type: 'outage', from: '2024-03-01', to: '2024-03-01' }], detected), detected);
    });
  });

  describe('findRevisedMonths', () => {
    it('should list months whose count changed by more than 5 %', () => {
      const previous = [
        { month: '2025-01-01', count: 1000 },
        { month: '2025-02-01', count: 1000 },
        { month: '2025-03-01', count: 0 },
      ];
      const current = [
        { month: '2025-01-01', count: 1040 },
        { month: '2025-02-01', count: 570 },
        { month: '2025-03-01', count: 300 },
        { month: '2025-04-01', count: 900 },
      ];

      assert.deepEqual(findRevisedMonths(previous, current), [{ month: '2025-02-01', before: 1000, after: 570 }]);
    });
  });
});
