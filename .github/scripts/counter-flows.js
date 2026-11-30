const fs = require('fs');
const path = require('path');

const FLOWS_DIRECTORY = 'content/compteurs-flux/velo';
const REVISION_THRESHOLD = 0.05;

const compareIds = (a, b) => a.localeCompare(b, 'en', { numeric: true });

function buildFlowHistory({ idPdc, channels, labels, previous }) {
  const previousFlows = new Map((previous?.flows ?? []).map((flow) => [flow.id, flow]));
  const sortedChannels = [...channels].sort((a, b) => compareIds(String(a.id), String(b.id)));

  const flows = sortedChannels.map((channel) => {
    const id = String(channel.id);
    const { direction, name } = (labels ? labels.get(id) : previousFlows.get(id)) ?? {};
    return {
      id,
      ...(channel.type ? { type: channel.type } : {}),
      ...(direction ? { direction } : {}),
      ...(name ? { name } : {}),
    };
  });

  const months = {};
  const allMonths = [...new Set(sortedChannels.flatMap((channel) => [...channel.counts.keys()]))].sort();
  for (const month of allMonths) {
    months[month] = {};
    for (const channel of sortedChannels) {
      if (channel.counts.has(month)) {
        months[month][String(channel.id)] = channel.counts.get(month);
      }
    }
  }

  return { idPdc, flows, months };
}

function serializeFlowHistory({ idPdc, flows, months }) {
  const inline = (entries) =>
    `{ ${entries.map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(', ')} }`;
  const block = (lines, open, close) => (lines.length > 0 ? `${open}\n${lines.join(',\n')}\n  ${close}` : open + close);

  const flowLines = flows.map((flow) => `    ${inline(Object.entries(flow))}`);
  const monthLines = Object.keys(months)
    .sort()
    .map((month) => {
      const counts = Object.entries(months[month]).sort(([a], [b]) => compareIds(a, b));
      return `    ${JSON.stringify(month)}: ${inline(counts)}`;
    });

  return [
    '{',
    `  "idPdc": ${JSON.stringify(idPdc)},`,
    `  "flows": ${block(flowLines, '[', ']')},`,
    `  "months": ${block(monthLines, '{', '}')}`,
    '}',
    '',
  ].join('\n');
}

function findRevisedFlowMonths(previous, current) {
  if (!previous) {
    return [];
  }

  const labels = new Map([...(previous.flows ?? []), ...current.flows].map((flow) => [flow.id, flow]));
  const revisions = new Map();
  for (const month of Object.keys(previous.months ?? {}).sort()) {
    for (const [id, before] of Object.entries(previous.months[month])) {
      const after = current.months[month]?.[id] ?? null;
      if (before > 0 && (after === null || Math.abs(after - before) / before > REVISION_THRESHOLD)) {
        const revision = revisions.get(id) ?? { flow: labels.get(id) ?? { id }, months: [] };
        revision.months.push({ month, before, after });
        revisions.set(id, revision);
      }
    }
  }

  return [...revisions.values()].sort((a, b) => compareIds(a.flow.id, b.flow.id));
}

function updateFlowHistory({ file, idPdc, channels, labels }) {
  const filePath = path.join(FLOWS_DIRECTORY, file);
  const previous = fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf8')) : null;
  const history = buildFlowHistory({ idPdc, channels, labels, previous });
  fs.mkdirSync(FLOWS_DIRECTORY, { recursive: true });
  fs.writeFileSync(filePath, serializeFlowHistory(history));
  return findRevisedFlowMonths(previous, history);
}

module.exports = {
  buildFlowHistory,
  serializeFlowHistory,
  findRevisedFlowMonths,
  updateFlowHistory,
};
