const MIN_LOST_SHARE = 0.1;
const DROP_FACTOR = 0.4;
const EVALUATION_MONTHS = 6;
const RECOVERY_MONTHS = 3;
const REPLACEMENT_MONTHS_BEFORE = 1;
const REPLACEMENT_MONTHS_AFTER = 2;
const PARTIAL_STOP_RATIO = 0.5;
const MAX_MISSING_DAYS = 2;
const REVISION_THRESHOLD = 0.05;
const REFERENCE_MONTHS = 12;
const MIN_REFERENCE_MONTHS = 6;
const TAKEOVER_MONTHS = 3;
const TAKEOVER_SHARE_FACTOR = 1.32;

const sum = (values) => values.reduce((total, value) => total + value, 0);

function shiftMonth(month, delta) {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

function monthRange(first, last) {
  const months = [];
  for (let month = first; month <= last; month = shiftMonth(month, 1)) {
    months.push(month);
  }
  return months;
}

function daysInMonth(month) {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}

function analyzeCounter({ channels, activeDays }) {
  const allMonths = channels.flatMap((channel) => [...channel.counts.keys()]).sort();
  if (allMonths.length === 0) {
    return { counts: [], incidents: [] };
  }

  const months = monthRange(allMonths[0], allMonths.at(-1));
  const totals = new Map(
    months.map((month) => [month, sum(channels.map((channel) => channel.counts.get(month) ?? 0))]),
  );
  const outages = detectOutages({ months, totals, activeDays });
  const outageMonths = new Set(outages.flatMap((outage) => monthRange(outage.from, outage.to ?? months.at(-1))));
  const lostChannels = detectLostChannels({ months, totals, channels, outageMonths });

  return {
    counts: months.map((month) => ({ month, count: totals.get(month) })),
    incidents: [...outages, ...lostChannels].sort((a, b) => a.from.localeCompare(b.from)),
  };
}

function detectOutages({ months, totals, activeDays }) {
  const firstLive = months.findIndex((month) => totals.get(month) > 0);
  if (firstLive === -1) {
    return [];
  }

  const isOutage = (month) =>
    totals.get(month) === 0 ||
    (activeDays?.has(month) && daysInMonth(month) - activeDays.get(month) > MAX_MISSING_DAYS);

  const outages = [];
  let current = null;
  for (const month of months.slice(firstLive)) {
    if (!isOutage(month)) {
      current = null;
    } else if (current) {
      current.to = month;
    } else {
      current = { type: 'outage', from: month, to: month };
      outages.push(current);
    }
  }

  if (current) {
    delete current.to;
  }

  return outages;
}

function detectLostChannels({ months, totals, channels, outageMonths }) {
  const liveMonths = months.filter((month) => totals.get(month) > 0);
  const firstActiveMonth = (channel) => liveMonths.find((month) => (channel.counts.get(month) ?? 0) > 0);
  const groups = new Map();

  for (const channel of channels) {
    const count = (index) => channel.counts.get(liveMonths[index]) ?? 0;
    const first = liveMonths.findIndex((_, index) => count(index) > 0);
    if (first === -1) {
      continue;
    }

    const addRun = (start, end) => {
      const previous = [];
      for (let index = Math.max(first, start - 4); index < start - 1; index++) {
        previous.push(count(index));
      }
      const stoppedMidMonth =
        previous.length > 0 && count(start - 1) < (PARTIAL_STOP_RATIO * sum(previous)) / previous.length;
      const adjustedStart = stoppedMidMonth ? start - 1 : start;
      const group = groups.get(adjustedStart) ?? [];
      group.push({ channel, end });
      groups.set(adjustedStart, group);
    };

    let start = null;
    for (let index = first + 1; index < liveMonths.length; index++) {
      if (count(index) === 0) {
        start ??= index;
      } else if (start !== null) {
        addRun(start, index - 1);
        start = null;
      }
    }
    if (start !== null) {
      addRun(start, liveMonths.length - 1);
    }
  }

  const incidents = [];
  for (const [start, runs] of [...groups].sort(([a], [b]) => a - b)) {
    const startMonth = liveMonths[start];
    const reference = monthRange(shiftMonth(startMonth, -12), shiftMonth(startMonth, -1));
    const referenceTotal = sum(reference.map((month) => totals.get(month) ?? 0));
    if (referenceTotal === 0) {
      continue;
    }

    for (const run of runs) {
      run.share = sum(reference.map((month) => run.channel.counts.get(month) ?? 0)) / referenceTotal;
    }
    const share = sum(runs.map((run) => run.share));
    if (share < MIN_LOST_SHARE) {
      continue;
    }

    const lostIds = new Set(runs.map((run) => run.channel.id));
    const lostTypes = new Set(runs.map((run) => run.channel.type));
    const replacementMonths = channels
      .filter((channel) => !lostIds.has(channel.id) && lostTypes.has(channel.type))
      .map(firstActiveMonth)
      .filter((month) => month && month >= shiftMonth(startMonth, -REPLACEMENT_MONTHS_BEFORE))
      .sort();
    if (replacementMonths.some((month) => month <= shiftMonth(startMonth, REPLACEMENT_MONTHS_AFTER))) {
      continue;
    }

    let end = start;
    for (let index = start; index < liveMonths.length; index++) {
      if (sum(runs.filter((run) => run.end >= index).map((run) => run.share)) < MIN_LOST_SHARE) {
        break;
      }
      if (replacementMonths[0] && liveMonths[index] >= replacementMonths[0]) {
        break;
      }
      end = index;
    }

    const expectedTotal = (month) => {
      const previousYear = shiftMonth(month, -12);
      return previousYear < startMonth ? totals.get(previousYear) : totals.get(previousYear) / (1 - share);
    };
    const isUndercounted = (window) =>
      sum(window.map((month) => totals.get(month))) <= (1 - DROP_FACTOR * share) * sum(window.map(expectedTotal));

    const comparable = liveMonths
      .slice(start, end + 1)
      .filter((month) => !outageMonths.has(month) && !outageMonths.has(shiftMonth(month, -12)))
      .filter((month) => totals.get(shiftMonth(month, -12)) > 0);
    const evaluationEnd = liveMonths[Math.min(start + EVALUATION_MONTHS, liveMonths.length) - 1];
    const evaluated = comparable.filter((month) => month <= evaluationEnd);
    if (evaluated.length === 0 || !isUndercounted(evaluated)) {
      continue;
    }

    for (let index = evaluated.length; index < comparable.length; index++) {
      const window = comparable.slice(Math.max(0, index - RECOVERY_MONTHS + 1), index + 1);
      if (!isUndercounted(window)) {
        end = liveMonths.indexOf(window.find((month) => !isUndercounted([month]))) - 1;
        break;
      }
    }

    incidents.push({
      type: 'partial',
      from: startMonth,
      ...(end < liveMonths.length - 1 ? { to: liveMonths[Math.max(start, end)] } : {}),
      channels: [...lostIds],
      share: Math.round(share * 100) / 100,
    });
  }

  return incidents;
}

function estimateMissingCounts({ channels, counts, incidents }) {
  const firstMonth = counts[0]?.month;
  const lastMonth = counts.at(-1)?.month;
  const annotated = incidents.map(({ estimate, ...incident }) =>
    estimate === 'off' ? { ...incident, estimate } : incident,
  );
  const activeIncidents = annotated.filter((incident) => !incident.ignored);
  const monthsOf = (incident) => monthRange(incident.from, incident.to ?? lastMonth);
  const countOf = (channel, month) => channel.counts.get(month) ?? 0;
  const totalOf = (group, months) => sum(group.flatMap((channel) => months.map((month) => countOf(channel, month))));
  const firstCountedMonth = (channel) =>
    [...channel.counts.keys()].filter((month) => countOf(channel, month) > 0).sort()[0];
  const estimates = new Map();

  for (const incident of activeIncidents) {
    if (incident.type !== 'partial' || incident.estimate === 'off' || !incident.channels?.length) {
      continue;
    }

    const others = activeIncidents.filter((other) => other !== incident);
    const otherMonths = new Set(others.flatMap(monthsOf));
    const outageMonths = new Set(others.filter((other) => other.type === 'outage').flatMap(monthsOf));
    const reference = monthRange(shiftMonth(incident.from, -REFERENCE_MONTHS), shiftMonth(incident.from, -1)).filter(
      (month) => month >= firstMonth && !otherMonths.has(month),
    );
    if (reference.length < MIN_REFERENCE_MONTHS) {
      continue;
    }

    const lostIds = new Set(incident.channels);
    const lost = channels.filter((channel) => lostIds.has(channel.id));
    const remaining = channels.filter((channel) => !lostIds.has(channel.id));
    const candidates = remaining.filter((channel) => reference.every((month) => countOf(channel, month) > 0));
    const created = remaining.filter(
      (channel) => firstCountedMonth(channel) >= shiftMonth(incident.from, -REPLACEMENT_MONTHS_BEFORE),
    );
    const predictorsOf = (month) => {
      const lostElsewhere = new Set(
        others
          .filter((other) => other.from <= month && month <= (other.to ?? lastMonth))
          .flatMap((other) => other.channels ?? []),
      );
      return candidates.filter((channel) => !lostElsewhere.has(channel.id) && countOf(channel, month) > 0);
    };
    const estimable = monthsOf(incident).filter((month) => !outageMonths.has(month) && predictorsOf(month).length > 0);
    if (estimable.length === 0) {
      continue;
    }

    const probe = estimable.slice(0, TAKEOVER_MONTHS);
    const steady = candidates.filter((channel) => probe.every((month) => predictorsOf(month).includes(channel)));
    const shareOf = (channel, months) => totalOf([channel], months) / totalOf(steady, months);
    const hasTakeover = steady.some((channel) => {
      const change = shareOf(channel, probe) / shareOf(channel, reference);
      return change > TAKEOVER_SHARE_FACTOR || change < 1 / TAKEOVER_SHARE_FACTOR;
    });
    if (hasTakeover) {
      incident.estimate = 'takeover';
      continue;
    }

    if (estimable.some((month) => predictorsOf(month).length === 1)) {
      incident.estimate = 'single-sensor';
    }

    for (const month of estimable) {
      const predictors = predictorsOf(month);
      const ratio = totalOf(lost, reference) / totalOf(predictors, reference);
      const counted = totalOf(lost, [month]) + totalOf(created, [month]);
      const missing = Math.round(totalOf(predictors, [month]) * ratio - counted);
      if (missing > 0) {
        estimates.set(month, (estimates.get(month) ?? 0) + missing);
      }
    }
  }

  return {
    counts: counts.map((count) =>
      estimates.has(count.month) ? { ...count, estimated: estimates.get(count.month) } : count,
    ),
    incidents: annotated,
  };
}

function mergeIncidents(existing = [], detected) {
  const manual = existing.filter((incident) => incident.manual);
  const overlapsManual = (incident) =>
    manual.some(
      (other) =>
        other.type === incident.type && other.from <= (incident.to ?? '9999') && incident.from <= (other.to ?? '9999'),
    );

  const merged = detected
    .filter((incident) => !overlapsManual(incident))
    .map((incident) => {
      const previous = existing.find((other) => other.type === incident.type && other.from === incident.from);
      return {
        ...incident,
        ...(previous?.message ? { message: previous.message } : {}),
        ...(previous?.ignored ? { ignored: true } : {}),
        ...(previous?.estimate === 'off' ? { estimate: 'off' } : {}),
      };
    });

  return [...manual, ...merged].sort((a, b) => a.from.localeCompare(b.from));
}

function findRevisedMonths(previousCounts = [], counts) {
  const previous = new Map(previousCounts.map(({ month, count }) => [month, count]));
  return counts
    .filter(({ month, count }) => {
      const before = previous.get(month);
      return before > 0 && Math.abs(count - before) / before > REVISION_THRESHOLD;
    })
    .map(({ month, count }) => ({ month, before: previous.get(month), after: count }));
}

module.exports = { analyzeCounter, estimateMissingCounts, mergeIncidents, findRevisedMonths };
