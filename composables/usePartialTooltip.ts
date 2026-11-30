type HoveredPoint = { index: number };
type ChartTooltip = { defaultFormatter: (this: HoveredPoint, tooltip: ChartTooltip) => string | string[] };

export const VELO_PARTIAL_NOTE = 'Vélos sous-comptés sur cette période (capteurs en panne ou jours sans donnée)';
export const INDEX_PARTIAL_NOTE = "Mois écarté de l'indice (capteurs en panne ou jours sans donnée)";

export function partialTooltipFormatter(partialPoints: boolean[], note: string) {
  return function (this: HoveredPoint, tooltip: ChartTooltip) {
    const lines = [tooltip.defaultFormatter.call(this, tooltip)].flat();
    return partialPoints[this.index] ? [...lines, `<span style="color: #B45309">${note}</span>`] : lines;
  };
}
