export type CounterIncident = {
  type: 'partial' | 'outage';
  from: string;
  to?: string;
  channels?: string[];
  share?: number;
  message?: string;
  ignored?: boolean;
  estimate?: 'single-sensor' | 'takeover' | 'off';
};

type Incidents = CounterIncident[] | null | undefined;
type MonthCount = { month: string; count: number; estimated?: number };

export type CountBar = {
  measured: number;
  estimated: number;
  partial: boolean;
  hiddenEstimate: boolean;
  indicative: boolean;
};

const LONG_INCIDENT_MONTHS = 12;
const NOTE_COLOR = '#B45309';
const PARTIAL_NOTE = ['Passages sous-comptés sur cette période', '(capteurs en panne ou jours sans donnée)'];
const REMAINING_PARTIAL_NOTE = ['Certains mois restent sous-comptés', "(compteur à l'arrêt ou jours sans donnée)"];

const PARTIAL_COLOR = '#D97706';
const HATCH_PATH = 'M 0 8 L 8 0 M -2 2 L 2 -2 M 6 10 L 10 6';
const ESTIMATE_HATCH_PATH = 'M 0 6 L 6 0 M -1.5 1.5 L 1.5 -1.5 M 4.5 7.5 L 7.5 4.5';
const DENSE_BAR_COUNT = 40;

export function isPartialMonth(incidents: Incidents, month: string): boolean {
  return (incidents ?? []).some(
    (incident) => !incident.ignored && incident.from <= month && (!incident.to || month <= incident.to),
  );
}

export function hasPartialMonth(incidents: Incidents, months: string[]): boolean {
  return months.some((month) => isPartialMonth(incidents, month));
}

export function isUnestimatedMonth(incidents: Incidents, count: MonthCount, showEstimates = true): boolean {
  return !(showEstimates && count.estimated) && isPartialMonth(incidents, count.month);
}

function monthIndex(month: string): number {
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
}

function isLongIncidentMonth(incidents: Incidents, month: string): boolean {
  return (incidents ?? []).some(
    (incident) =>
      incident.type === 'partial' &&
      !incident.ignored &&
      incident.from <= month &&
      (!incident.to || month <= incident.to) &&
      monthIndex(month) - monthIndex(incident.from) >= LONG_INCIDENT_MONTHS,
  );
}

export function summarizeCounts(incidents: Incidents, counts: MonthCount[], showEstimates = true): CountBar {
  const estimatedMonths = counts.filter((count) => (count.estimated ?? 0) > 0);
  const shownMonths = showEstimates ? estimatedMonths : [];

  return {
    measured: counts.reduce((total, count) => total + count.count, 0),
    estimated: shownMonths.reduce((total, count) => total + (count.estimated ?? 0), 0),
    partial: counts.some((count) => isUnestimatedMonth(incidents, count, showEstimates)),
    hiddenEstimate: !showEstimates && estimatedMonths.length > 0,
    indicative: shownMonths.some((count) => isLongIncidentMonth(incidents, count.month)),
  };
}

export function includeEstimates<T extends MonthCount>(counts: T[], incidents: Incidents) {
  return {
    counts: counts.map((count) => ({ ...count, count: count.count + (count.estimated ?? 0) })),
    incidents: counts
      .filter((count) => isUnestimatedMonth(incidents, count))
      .map((count): CounterIncident => ({ type: 'partial', from: count.month, to: count.month })),
  };
}

export function dailyBar(bar: CountBar, days: number): CountBar {
  const measured = days > 0 ? Math.round(bar.measured / days) : 0;
  const total = days > 0 ? Math.round((bar.measured + bar.estimated) / days) : 0;
  return { ...bar, measured, estimated: total - measured };
}

export function isMonthComparisonPartial(incidents: Incidents, month: string, referenceYearOffset: number): boolean {
  const referenceMonth = `${Number(month.slice(0, 4)) - referenceYearOffset}${month.slice(4)}`;
  return hasPartialMonth(incidents, [month, referenceMonth]);
}

export function listIncidents(incidents: Incidents, counts: { month: string }[]): CounterIncident[] {
  const firstMonth = counts[0]?.month;
  const lastMonth = counts.at(-1)?.month;
  if (!firstMonth || !lastMonth) {
    return [];
  }

  return (incidents ?? []).filter((incident) => {
    const isCommissioningMonth = incident.type === 'outage' && incident.to === firstMonth;
    return !incident.ignored && incident.from <= lastMonth && !isCommissioningMonth;
  });
}

export function findOpenPartialIncident(incidents: Incidents): CounterIncident | undefined {
  return (incidents ?? []).find((incident) => incident.type === 'partial' && !incident.to && !incident.ignored);
}

export function formatIncidentMonth(month: string): string {
  return new Date(`${month}T00:00`).toLocaleString('fr-FR', { month: 'long', year: 'numeric' });
}

function fadeColor(hexColor: string, alpha = 0.3): string {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(hexColor.slice(start, start + 2), 16));
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function partialColumnStyle(color: string) {
  return {
    color: {
      pattern: {
        path: { d: HATCH_PATH, stroke: PARTIAL_COLOR, strokeWidth: 2 },
        width: 8,
        height: 8,
        backgroundColor: fadeColor(color),
      },
    },
    borderColor: PARTIAL_COLOR,
    borderWidth: 1,
  };
}

export function estimatedColumnStyle(color: string, dense = false) {
  if (dense) {
    return { color: fadeColor(color, 0.35), borderWidth: 0 };
  }

  return {
    color: {
      pattern: {
        path: { d: ESTIMATE_HATCH_PATH, stroke: color, strokeWidth: 1.25 },
        width: 6,
        height: 6,
        backgroundColor: fadeColor(color, 0.12),
      },
    },
    borderColor: color,
    borderWidth: 1,
  };
}

function roundEstimate(value: number): number {
  if (value <= 0) {
    return 0;
  }

  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 2);
  return Math.round(value / step) * step;
}

export function stackEstimateColumns(
  bars: CountBar[],
  { color, maxColor, labels }: { color: string; maxColor: string; labels: boolean },
) {
  const max = Math.max(...bars.map((bar) => bar.measured), 0);
  const colors = bars.map((bar) => (bar.measured === max && max > 0 ? maxColor : color));
  const hasEstimate = bars.some((bar) => bar.estimated > 0);
  const dense = bars.length > DENSE_BAR_COUNT;

  return {
    hasEstimate,
    hasHiddenEstimate: bars.some((bar) => bar.hiddenEstimate),
    dense,
    hasPartialData: bars.some((bar) => bar.partial),
    stacking: hasEstimate ? ('normal' as const) : undefined,
    measured: bars.map((bar, index) => ({
      y: bar.measured,
      color: colors[index],
      borderColor: colors[index],
      ...(labels ? { dataLabels: { color: colors[index], enabled: bar.estimated === 0, inside: false } } : {}),
      ...(bar.partial ? partialColumnStyle(colors[index]!) : {}),
    })),
    estimated: bars.map((bar, index) =>
      bar.estimated > 0
        ? {
            y: bar.estimated,
            custom: { total: roundEstimate(bar.measured + bar.estimated) },
            ...estimatedColumnStyle(colors[index]!, dense),
            dataLabels: {
              enabled: labels,
              inside: false,
              color: colors[index],
              format: '≈ {point.custom.total:,.0f}',
            },
          }
        : null,
    ),
  };
}

function tooltipNote(lines: string[]): string {
  return `<span style="color: ${NOTE_COLOR}">${lines.join('<br/>')}</span>`;
}

export function partialTooltipNote(): string {
  return tooltipNote(PARTIAL_NOTE);
}

export function partialPointNote(): string {
  return ` <span style="color: ${NOTE_COLOR}">(sous-compté, capteurs en panne ou jours sans donnée)</span>`;
}

export function estimateTooltip({ title, bar, unit }: { title: string; bar: CountBar; unit: string }): string {
  const line = (label: string, value: number) => `${label} : <b>${value.toLocaleString('fr-FR')}</b> ${unit}`;
  return [
    `<b>${title}</b>`,
    line('Mesuré', bar.measured),
    line('Estimé', bar.estimated),
    line('Total', bar.measured + bar.estimated),
    ...(bar.indicative ? ["<i>Panne de plus d'un an, estimation approximative</i>"] : []),
    ...(bar.partial ? [tooltipNote(REMAINING_PARTIAL_NOTE)] : []),
  ].join('<br/>');
}

type TooltipContext = { point: { index: number } };
type TooltipApi = { defaultFormatter: (this: TooltipContext, tooltip: TooltipApi) => string | string[] };

export function estimateTooltipFormatter(bars: CountBar[], titles: (string | number)[], unit: string) {
  return function (this: TooltipContext, tooltip: TooltipApi) {
    const bar = bars[this.point.index];
    if (bar && bar.estimated > 0) {
      return estimateTooltip({ title: String(titles[this.point.index] ?? ''), bar, unit });
    }

    const lines = [tooltip.defaultFormatter.call(this, tooltip)].flat();
    return bar?.partial ? [...lines, partialTooltipNote()] : lines;
  };
}

export function partialMarkerStyle() {
  return { marker: { fillColor: '#FFFFFF', lineColor: PARTIAL_COLOR, lineWidth: 2 } };
}

export function estimatedMarkerStyle(color: string) {
  return { marker: { symbol: 'diamond', fillColor: '#FFFFFF', lineColor: color, lineWidth: 2 } };
}

export function partialPlotBands(partialPoints: boolean[]) {
  const bands: { from: number; to: number; color: string }[] = [];
  partialPoints.forEach((isPartial, index) => {
    const previous = bands.at(-1);
    if (isPartial && previous?.to === index - 0.5) {
      previous.to = index + 0.5;
    } else if (isPartial) {
      bands.push({ from: index - 0.5, to: index + 0.5, color: 'rgba(217, 119, 6, 0.15)' });
    }
  });
  return bands;
}

export function partialLineZones(partialPoints: boolean[]) {
  return {
    zoneAxis: 'x',
    zones: partialPoints.map((isPartial, index) => ({
      value: index + 0.5,
      dashStyle: isPartial ? 'ShortDot' : 'Solid',
    })),
  };
}
