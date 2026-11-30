import { afterEach, assert, beforeEach, describe, it, vi } from 'vitest';

import { useMetropoleIndex } from '../composables/useMetropoleIndex';

type Counter = Parameters<ReturnType<typeof useMetropoleIndex>['computeIndex']>[0][number];

function yearOf(year: number, count: number) {
  return Array.from({ length: 12 }, (_, month) => ({
    month: `${year}-${String(month + 1).padStart(2, '0')}-01`,
    count,
  }));
}

function counter(name: string, counts: { month: string; count: number }[], incidents?: object[]): Counter {
  return { name, counts, incidents } as unknown as Counter;
}

describe('useMetropoleIndex', () => {
  const { computeIndex, computeCounterDetails } = useMetropoleIndex();
  const healthy = counter('healthy', [...yearOf(2019, 1000), ...yearOf(2025, 1200)]);
  const broken = counter(
    'broken',
    [...yearOf(2019, 1000), ...yearOf(2025, 700)],
    [{ type: 'partial', from: '2025-02-01' }],
  );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should leave months with partial data out of the index', () => {
    const { years, indices, counterCount } = computeIndex([healthy, broken]);

    assert.deepEqual(years, [2019, 2020, 2021, 2022, 2023, 2024, 2025]);
    assert.equal(indices.at(-1), 120);
    assert.equal(counterCount, 2);
  });

  it('should count partial months when the incident is ignored', () => {
    const ignored = counter('ignored', broken.counts, [{ type: 'partial', from: '2025-02-01', ignored: true }]);

    assert.equal(computeIndex([healthy, ignored]).indices.at(-1), 95);
  });

  it('should keep the measured totals in the counter details', () => {
    const row = computeCounterDetails([broken]).rows[0]!;
    const lastYear = row.perYear.at(-1)!;

    assert.equal(lastYear.matchedMonths, 1);
    assert.equal(lastYear.yearMonthsAvailable, 12);
    assert.equal(lastYear.yearTotal, 8400);
    assert.isNull(lastYear.vsBaselineDelta);
  });

  it('should leave years without enough comparable months out of the trend', () => {
    const [healthyRow, brokenRow] = computeCounterDetails([healthy, broken]).rows;

    assert.deepEqual(healthyRow!.trend, [100, null, null, null, null, null, 120]);
    assert.deepEqual(brokenRow!.trend, [100, null, null, null, null, null, null]);
  });

  it('should start the trend at the first usable year when 2019 is missing', () => {
    const late = counter('late', [...yearOf(2022, 500), ...yearOf(2023, 600), ...yearOf(2025, 750)]);
    const row = computeCounterDetails([healthy, late]).rows.find((candidate) => candidate.name === 'late')!;

    assert.deepEqual(row.trend, [null, null, null, 100, 120, null, 150]);
  });
});
