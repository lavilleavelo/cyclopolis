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

function formatFlowRevisions(results) {
  const formatMonth = (month) => `${month.slice(5, 7)}/${month.slice(0, 4)}`;
  const formatCount = (count) => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  const formatPeriod = (months, singular, plural) =>
    months.length === 1
      ? `${formatMonth(months[0].month)} ${singular}`
      : `${months.length} mois ${plural} de ${formatMonth(months[0].month)} à ${formatMonth(months.at(-1).month)}`;

  return results
    .filter(({ flowRevisions }) => flowRevisions?.length > 0)
    .flatMap(({ name, flowRevisions }) => [
      `- ${name}`,
      ...flowRevisions.map(({ flow, months }) => {
        const removed = months.filter(({ after }) => after === null || after === 0);
        const changed = months.filter(({ after }) => after !== null && after !== 0);
        const details = [];
        if (removed.length > 0) {
          const lost = removed.reduce((total, { before }) => total + before, 0);
          details.push(`${formatPeriod(removed, 'supprimé', 'supprimés')} (${formatCount(lost)} passages en moins)`);
        }
        if (changed.length > 0) {
          const largest = changed.reduce((a, b) =>
            Math.abs(b.after / b.before - 1) > Math.abs(a.after / a.before - 1) ? b : a,
          );
          const change = Math.round((largest.after / largest.before - 1) * 100);
          details.push(`${formatPeriod(changed, 'modifié', 'modifiés')} (jusqu'à ${change > 0 ? '+' : ''}${change} %)`);
        }
        const label = flow.name || flow.direction;
        return `  - flux ${flow.id}${label ? ` (${label})` : ''}, ${details.join(', ')}`;
      }),
    ]);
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
  FLOWS_DIRECTORY,
  buildFlowHistory,
  serializeFlowHistory,
  findRevisedFlowMonths,
  formatFlowRevisions,
  updateFlowHistory,
};
