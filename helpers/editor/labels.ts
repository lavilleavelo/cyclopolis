import type { LaneQuality, LaneStatus, LaneType } from '~/types';

export const STATUS_OPTIONS: { value: LaneStatus; label: string }[] = [
  { value: 'done', label: 'Terminé' },
  { value: 'wip', label: 'En travaux' },
  { value: 'tested', label: 'En test' },
  { value: 'planned', label: 'Prévu' },
  { value: 'priority-2030', label: 'Priorité 2030' },
  { value: 'postponed', label: 'Souhaité' },
  { value: 'unknown', label: 'À définir' },
];

export const TYPE_OPTIONS: { value: LaneType; label: string }[] = [
  { value: 'bidirectionnelle', label: 'Piste bidirectionnelle' },
  { value: 'bilaterale', label: 'Piste bilatérale' },
  { value: 'bandes-cyclables', label: 'Bandes cyclables' },
  { value: 'voie-verte', label: 'Voie verte' },
  { value: 'velorue', label: 'Vélorue' },
  { value: 'voie-bus', label: 'Voie bus' },
  { value: 'voie-bus-elargie', label: 'Voie bus élargie' },
  { value: 'zone-de-rencontre', label: 'Zone de rencontre' },
  { value: 'aucun', label: 'Aucun aménagement' },
  { value: 'inconnu', label: 'Inconnu' },
];

export const QUALITY_OPTIONS: { value: LaneQuality; label: string }[] = [
  { value: 'satisfactory', label: 'Satisfaisante' },
  { value: 'unsatisfactory', label: 'Non satisfaisante' },
];

export function statusLabel(status: string): string {
  return STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status;
}

export function typeLabel(type: string): string {
  return TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;
}

export function toInputDate(doneAt: string | undefined): string {
  const match = doneAt?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : '';
}

export function fromInputDate(value: string): string | undefined {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : undefined;
}
