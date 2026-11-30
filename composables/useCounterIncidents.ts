export type CounterIncident = {
  type: 'partial' | 'outage';
  from: string;
  to?: string;
  channels?: string[];
  share?: number;
  message?: string;
  ignored?: boolean;
};

type Incidents = CounterIncident[] | null | undefined;

const PARTIAL_COLOR = '#D97706';

export function isPartialMonth(incidents: Incidents, month: string): boolean {
  return (incidents ?? []).some(
    (incident) => !incident.ignored && incident.from <= month && (!incident.to || month <= incident.to),
  );
}

export function hasPartialMonth(incidents: Incidents, months: string[]): boolean {
  return months.some((month) => isPartialMonth(incidents, month));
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

function fadeColor(hexColor: string): string {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(hexColor.slice(start, start + 2), 16));
  return `rgba(${red}, ${green}, ${blue}, 0.3)`;
}

export function partialColumnStyle(color: string) {
  return {
    color: {
      pattern: {
        path: { d: 'M 0 8 L 8 0 M -2 2 L 2 -2 M 6 10 L 10 6', stroke: PARTIAL_COLOR, strokeWidth: 2 },
        width: 8,
        height: 8,
        backgroundColor: fadeColor(color),
      },
    },
    borderColor: PARTIAL_COLOR,
    borderWidth: 1,
  };
}

export function partialMarkerStyle() {
  return { marker: { fillColor: '#FFFFFF', lineColor: PARTIAL_COLOR, lineWidth: 2 } };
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
