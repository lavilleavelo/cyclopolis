import type { LaneType } from '~/types';

export const OSM_LEGEND: { label: string; color: string; types: LaneType[]; dashed?: boolean }[] = [
  { label: 'Piste', color: '#1E3A8A', types: ['bidirectionnelle', 'bilaterale'] },
  { label: 'Bande', color: '#2563EB', types: ['bandes-cyclables'], dashed: true },
  { label: 'Voie verte', color: '#15803D', types: ['voie-verte'] },
  { label: 'Couloir bus', color: '#9333EA', types: ['voie-bus'], dashed: true },
  { label: 'Zone apaisée', color: '#0D9488', types: ['zone-de-rencontre', 'velorue'] },
  { label: 'Autre', color: '#94A3B8', types: ['aucun', 'inconnu', 'voie-bus-elargie'], dashed: true },
];

export const OSM_DASHED_TYPES = OSM_LEGEND.filter((entry) => entry.dashed).flatMap((entry) => entry.types);

export function osmColorExpression(): unknown[] {
  return ['match', ['get', 'type'], ...OSM_LEGEND.flatMap((entry) => [entry.types, entry.color]), '#94A3B8'];
}
