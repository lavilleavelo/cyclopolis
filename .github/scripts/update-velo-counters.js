/**
 * Ce script permet de maj les données des compteurs vélo suivis
 * https://data.eco-counter.com/ParcPublic/?id=3902#
 *
 * required : NodeJS >= 18
 * run : node ./.github/scripts/update-velo-counters.js
 */
const fs = require('fs');
const path = require('path');
const dayjs = require('dayjs');
const { analyzeCounter, estimateMissingCounts, mergeIncidents, findRevisedMonths } = require('./counter-incidents');
const { FLOWS_DIRECTORY, updateFlowHistory, formatFlowRevisions } = require('./counter-flows');
dayjs().format();

const CONCURRENCY = 4;
const MAX_ATTEMPTS = 3;
const FETCH_TIMEOUT_MS = 60_000;
const GRAND_LYON_CHANNELS_URL =
  'https://data.grandlyon.com/fr/datapusher/ws/rdata/pvo_patrimoine_voirie.pvocomptagechannel/all.json';
const GRAND_LYON_MEASURES_URL =
  'https://data.grandlyon.com/fr/datapusher/ws/timeseries/pvo_patrimoine_voirie.pvocomptagemeasure/all.json';
const GRAND_LYON_MOBILITY_TYPES = ['BIKE', 'E-SCOOTER'];
const ECO_COUNTER_MOBILITY_TYPES = { 2: 'BIKE', 13: 'E-SCOOTER' };
const ECO_COUNTER_INTERVALS = { day: '4', month: '6' };

const sleep = (delay) => new Promise((resolve) => setTimeout(resolve, delay));

(async () => {
  const startedAt = Date.now();
  const allCounters = await getAllCounters();
  const trackedCounters = getTrackedCounters();
  const flowLabels = await getFlowLabels();
  const failures = [];
  const results = [];

  for (let i = 0; i < trackedCounters.length; i += CONCURRENCY) {
    const batch = trackedCounters.slice(i, i + CONCURRENCY);
    await Promise.all(batch.map((tracked) => updateCounter({ tracked, allCounters, flowLabels, failures, results })));
  }

  const untrackedCounters = allCounters.filter(
    (counter) => !trackedCounters.some((tracked) => tracked.counter.idPdc === counter.idPdc),
  );
  if (untrackedCounters.length > 0) {
    console.log(`\n${untrackedCounters.length} counters not tracked yet:`);
    for (const counter of untrackedCounters) {
      console.log(counter.name);
    }
  }

  console.log(`\n${trackedCounters.length} counters processed in ${Math.round((Date.now() - startedAt) / 1000)}s`);

  writeReport(results);

  if (failures.length > 0) {
    console.error(`\n${failures.length} counter(s) could not be updated:`);
    for (const { name, error } of failures) {
      console.error(`- ${name}: ${error.message}`);
    }
    process.exit(1);
  }
})();

async function updateCounter({ tracked, allCounters, flowLabels, failures, results }) {
  const { file, counter: trackCounter } = tracked;
  const isGrandLyon = trackCounter.source === 'grand-lyon';
  const counter = allCounters.find((c) => c.idPdc === trackCounter.idPdc);
  if (!isGrandLyon && !counter) {
    console.error(`<<<<<<< ${trackCounter.name} >>>>>>> counter not found`, { trackCounter });
    return;
  }

  try {
    const data = isGrandLyon
      ? await getGrandLyonData(trackCounter.idPdc)
      : await getEcoCounterData({ idPdc: trackCounter.idPdc, flows: counter.flows });
    const { counts: measuredCounts, incidents: detectedIncidents } = analyzeCounter(data);
    const { counts, incidents } = estimateMissingCounts({
      channels: data.channels,
      counts: measuredCounts,
      incidents: mergeIncidents(trackCounter.incidents, detectedIncidents),
    });
    const { counts: previousCounts, incidents: previousIncidents = [], ...properties } = trackCounter;
    updateFile({ file, counter: { ...properties, ...(incidents.length > 0 ? { incidents } : {}), counts } });
    results.push({
      name: trackCounter.name,
      incidents,
      previousIncidents,
      revisedMonths: findRevisedMonths(previousCounts, counts),
      flowRevisions: updateFlowHistory({
        file,
        idPdc: trackCounter.idPdc,
        channels: data.channels,
        labels: flowLabels,
      }),
    });
    console.log(`<<<<<<< ${trackCounter.name} >>>>>>>`);
  } catch (error) {
    console.error(`<<<<<<< ${trackCounter.name} >>>>>>> FAILED: ${error.message}`);
    failures.push({ name: trackCounter.name, error });
  }
}

async function getAllCounters() {
  const URL = 'https://www.eco-visio.net/api/aladdin/1.0.0/pbl/publicwebpageplus/3902?withNull=true&pratiques=2,13';
  const res = await fetch(URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (res.ok) {
    const allCounters = await res.json();
    return allCounters.map((counter) => ({
      name: counter.nom,
      idPdc: counter.idPdc,
      flows: counter.pratique.map((item) => ({ id: item.id, type: ECO_COUNTER_MOBILITY_TYPES[item.pratique] })),
    }));
  } else {
    console.error('[getAllCounters] An error happened while fetching counters');
    process.exit(1);
  }
}

async function getFlowLabels() {
  try {
    const { values } = await fetchJson(`${GRAND_LYON_CHANNELS_URL}?maxfeatures=-1&start=1`);
    return new Map(
      values.map((channel) => [
        channel.channel_id,
        { direction: channel.provider_direction_code, name: channel.provider_direction_name },
      ]),
    );
  } catch (error) {
    console.warn(`[getFlowLabels] flow labels unavailable, keeping the stored ones (${error.message})`);
    return null;
  }
}

function getTrackedCounters() {
  const files = fs.readdirSync('content/compteurs/velo');
  return files.map((file) => {
    const filePath = path.join('content/compteurs/velo', file);
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      file,
      counter: data,
    };
  });
}

async function getEcoCounterData({ idPdc, flows }) {
  const channels = [];
  for (const flow of flows) {
    const rows = await fetchEcoCounterRows({ idPdc, flowIds: flow.id, interval: ECO_COUNTER_INTERVALS.month });
    channels.push({
      id: String(flow.id),
      type: flow.type,
      counts: new Map(rows.map(([date, count]) => [toMonth(date), Number(count)])),
    });
  }

  const days = await fetchEcoCounterRows({
    idPdc,
    flowIds: flows.map((flow) => flow.id).join(';'),
    interval: ECO_COUNTER_INTERVALS.day,
  });
  const activeDays = new Map();
  for (const [date, count] of days) {
    if (Number(count) > 0) {
      activeDays.set(toMonth(date), (activeDays.get(toMonth(date)) ?? 0) + 1);
    }
  }

  return { channels, activeDays };
}

function fetchEcoCounterRows({ idPdc, flowIds, interval }) {
  return fetchJson(
    `https://www.eco-visio.net/api/aladdin/1.0.0/pbl/publicwebpageplus/data/${idPdc}?` +
      new URLSearchParams({
        idOrganisme: '3902',
        idPdc,
        flowIds,
        debut: '01/01/2015',
        fin: dayjs().startOf('month').format('DD/MM/YYYY'),
        interval,
      }),
  );
}

function toMonth(usDate) {
  const [month, , year] = usDate.split('/');
  return `${year}-${month}-01`;
}

async function getGrandLyonData(siteId) {
  const { values: siteChannels } = await fetchJson(
    `${GRAND_LYON_CHANNELS_URL}?` +
      new URLSearchParams({ maxfeatures: '-1', start: '1', field: 'site_id', value: String(siteId) }),
  );
  const bikeChannels = siteChannels.filter((channel) => GRAND_LYON_MOBILITY_TYPES.includes(channel.mobility_type));
  if (bikeChannels.length === 0) {
    throw new Error(`no bike channel for site ${siteId} on data.grandlyon.com`);
  }

  const firstYear = Math.min(...bikeChannels.map((channel) => Number((channel.started_at ?? '2015').slice(0, 4))));
  const end = dayjs().startOf('month');
  const channels = new Map(
    bikeChannels.map((channel) => [
      channel.channel_id,
      { id: channel.channel_id, type: channel.mobility_type, counts: new Map() },
    ]),
  );
  const activeDates = new Set();
  for (let year = firstYear; year <= end.year(); year++) {
    const { values } = await fetchJson(
      `${GRAND_LYON_MEASURES_URL}?` +
        new URLSearchParams({
          maxfeatures: '-1',
          start: '1',
          channel_id__in: bikeChannels.map((channel) => channel.channel_id).join(','),
          start_datetime__gte: `${year}-01-01`,
          start_datetime__lt: year === end.year() ? end.format('YYYY-MM-DD') : `${year + 1}-01-01`,
        }),
    );
    for (const { channel_id: channelId, start_datetime: startDatetime, count } of values) {
      const month = `${startDatetime.slice(0, 7)}-01`;
      const { counts } = channels.get(channelId);
      counts.set(month, (counts.get(month) ?? 0) + (count ?? 0));
      if (count > 0) {
        activeDates.add(startDatetime.slice(0, 10));
      }
    }
  }

  const activeDays = new Map();
  for (const date of activeDates) {
    const month = `${date.slice(0, 7)}-01`;
    activeDays.set(month, (activeDays.get(month) ?? 0) + 1);
  }

  return { channels: [...channels.values()], activeDays };
}

async function fetchJson(url) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      return await res.json();
    } catch (error) {
      if (attempt === MAX_ATTEMPTS) {
        throw error;
      }

      const delay = attempt * 5000;
      console.warn(
        `[fetchJson] ${url} attempt ${attempt}/${MAX_ATTEMPTS} failed (${error.message}), retrying in ${delay / 1000}s`,
      );
      await sleep(delay);
    }
  }
}

function updateFile({ file, counter }) {
  const filePath = path.join('content/compteurs/velo', file);
  fs.writeFileSync(filePath, JSON.stringify(counter, null, 2));
}

function writeReport(results) {
  const formatMonth = (month) => dayjs(month).format('MM/YYYY');
  const lines = ['Mise à jour automatique des compteurs via une github action.'];

  const openIncidents = results.flatMap(({ name, incidents, previousIncidents }) =>
    incidents
      .filter((incident) => !incident.to && !incident.ignored)
      .map((incident) => {
        const isNew = !previousIncidents.some(
          (previous) => previous.type === incident.type && previous.from === incident.from,
        );
        const details =
          incident.type === 'partial'
            ? `capteurs sans donnée depuis ${formatMonth(incident.from)} (${Math.round(incident.share * 100)} % du trafic, flux ${incident.channels.join(', ')})`
            : `aucune donnée ou mois incomplet depuis ${formatMonth(incident.from)}`;
        return `- ${name}, ${details}${isNew ? ' (nouveau)' : ''}`;
      }),
  );
  if (openIncidents.length > 0) {
    lines.push(
      '',
      '## Compteurs en panne ou partiels',
      '',
      ...openIncidents,
      '',
      'Dans le fichier du compteur, `"ignored": true` sur un incident écarte une fausse alerte, `"estimate": "off"` retire son estimation et un champ `"message"` remplace le texte du bandeau.',
    );
  }

  const revisions = results
    .filter(({ revisedMonths }) => revisedMonths.length > 0)
    .map(({ name, revisedMonths }) => {
      const largest = revisedMonths.reduce((a, b) =>
        Math.abs(b.after / b.before - 1) > Math.abs(a.after / a.before - 1) ? b : a,
      );
      const change = Math.round((largest.after / largest.before - 1) * 100);
      const period =
        revisedMonths.length === 1
          ? `${formatMonth(revisedMonths[0].month)} modifié`
          : `${revisedMonths.length} mois modifiés de ${formatMonth(revisedMonths[0].month)} à ${formatMonth(revisedMonths.at(-1).month)}`;
      return `- ${name}, ${period} (jusqu'à ${change > 0 ? '+' : ''}${change} %)`;
    });
  if (revisions.length > 0) {
    lines.push('', '## Historique modifié de plus de 5 %', '', ...revisions);
  }

  const flowRevisions = formatFlowRevisions(results);
  if (flowRevisions.length > 0) {
    lines.push(
      '',
      '## Historique par flux modifié de plus de 5 % ou supprimé',
      '',
      ...flowRevisions,
      '',
      `Le détail mois par mois de chaque flux est dans \`${FLOWS_DIRECTORY}\`.`,
    );
  }

  const report = `${lines.join('\n')}\n`;
  console.log(`\n${report}`);
  for (const file of [process.env.GITHUB_STEP_SUMMARY, process.env.COUNTERS_REPORT_PATH]) {
    if (file) {
      fs.appendFileSync(file, report);
    }
  }
}
