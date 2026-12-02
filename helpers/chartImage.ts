import { removeDiacritics } from '~/helpers/helpers';

const EXPORT_WIDTH = 1000;
const MIN_EXPORT_HEIGHT = 500;
const PIXEL_RATIO = 2;
const PADDING_X = 24;
const PADDING_Y = 16;
const ROW_HEIGHT = 32;
const TEXT_LINE_HEIGHT = 18;
const LOGO_GAP = 8;
const BRAND_GAP = 16;
const COLUMN_GAP = 24;
const FONT_SIZE = 14;
const BRAND_FONT_SIZE = 18;
const ASSO_LOGO_HEIGHT = 26;
const CYCLOPOLIS_LOGO_HEIGHT = 32;
const SOURCE_LOGO_HEIGHT = 40;
const TEXT_COLOR = '#6B7280';
const BRAND_COLOR = '#152B68';
const BORDER_COLOR = '#E5E7EB';
const ASSO_LOGO_URL = '/logo-la-ville-a-velo.png';
const CYCLOPOLIS_LOGO_URL = '/logo-cyclopolis-header.png';
const LEGEND_FONT_SIZE = 13;
const LEGEND_ROW_HEIGHT = 20;
const LEGEND_BOTTOM_GAP = 12;
const SWATCH_SIZE = 12;
const BAND_SWATCH_WIDTH = 16;
const SWATCH_TEXT_GAP = 8;
const LEGEND_TEXT_COLOR = '#4B5563';
const PARTIAL_COLOR = '#D97706';
const PARTIAL_LABEL_COLOR = '#B45309';
const PARTIAL_BAND_FILL = 'rgba(217, 119, 6, 0.25)';
const PARTIAL_HATCH_BACKGROUND = 'rgba(21, 43, 104, 0.3)';
const ESTIMATE_HATCH_BACKGROUND = 'rgba(21, 43, 104, 0.12)';
const ESTIMATE_TINT = 'rgba(21, 43, 104, 0.35)';
const ESTIMATE_TINT_RATIO = 0.45;
const MAX_FILENAME_LENGTH = 80;
const REVOKE_DELAY_MS = 1000;

export type ExportableChart = {
  options: { chart?: { height?: unknown }; title?: { text?: string | null } };
  series: { options: { id?: string; custom?: { hiddenInImage?: boolean } } }[];
  currentResponsive?: { undoOptions?: Record<string, unknown> & { chart?: Record<string, unknown> } };
  exporting?: { getSVG: (chartOptions: Record<string, unknown>, async: true) => Promise<string> };
};

export type ChartSource = { name: string; logo?: string };

export type ChartImageCredits = { assoName: string; address: string; source?: ChartSource };

type ChartLegendSwatchEntry = {
  kind: 'partial' | 'estimated';
  variant: 'column' | 'line' | 'band' | 'dense';
  label: string;
  detail: string;
};

export type ChartLegendEntry = ChartLegendSwatchEntry | { kind: 'note'; text: string };

type LegendFonts = { label: string; detail: string; note: string };
type LegendRow = { note?: string; entries: ChartLegendSwatchEntry[] };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Impossible de charger ${src}`));
    image.src = src;
  });
}

async function renderChartSvg(chart: ExportableChart, height: number): Promise<HTMLImageElement> {
  if (!chart.exporting) {
    throw new Error("Le module d'export de Highcharts n'est pas chargé");
  }

  const responsiveUndo = chart.currentResponsive?.undoOptions ?? {};
  const hiddenSeries = chart.series
    .filter((series) => series.options.id && series.options.custom?.hiddenInImage)
    .map((series) => ({ id: series.options.id, visible: false, showInLegend: false }));
  const svg = await chart.exporting.getSVG(
    {
      ...responsiveUndo,
      ...(hiddenSeries.length > 0 ? { series: hiddenSeries } : {}),
      chart: {
        ...responsiveUndo.chart,
        width: EXPORT_WIDTH,
        height,
        events: { load: undefined, layOutTitle: undefined },
      },
    },
    true,
  );
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

function drawHatch(
  context: CanvasRenderingContext2D,
  box: { x: number; y: number; size: number },
  colors: { background: string; stripe: string },
  stripe: { width: number; spacing: number },
) {
  const { x, y, size } = box;
  context.save();
  context.beginPath();
  context.rect(x, y, size, size);
  context.clip();
  context.fillStyle = colors.background;
  context.fillRect(x, y, size, size);
  context.strokeStyle = colors.stripe;
  context.lineWidth = stripe.width;
  context.beginPath();
  for (let offset = -size; offset < size; offset += stripe.spacing) {
    context.moveTo(x + offset, y + size);
    context.lineTo(x + offset + size, y);
  }
  context.stroke();
  context.restore();
  context.strokeStyle = colors.stripe;
  context.lineWidth = 1;
  context.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
}

function drawSwatch(context: CanvasRenderingContext2D, entry: ChartLegendSwatchEntry, x: number, middle: number) {
  const color = entry.kind === 'partial' ? PARTIAL_COLOR : BRAND_COLOR;
  const y = middle - SWATCH_SIZE / 2;
  const center = x + SWATCH_SIZE / 2;

  if (entry.variant === 'line') {
    const radius = SWATCH_SIZE / 2 - 1;
    context.beginPath();
    if (entry.kind === 'partial') {
      context.arc(center, middle, radius, 0, 2 * Math.PI);
    } else {
      context.moveTo(center, middle - radius);
      context.lineTo(center + radius, middle);
      context.lineTo(center, middle + radius);
      context.lineTo(center - radius, middle);
      context.closePath();
    }
    context.fillStyle = '#FFFFFF';
    context.fill();
    context.strokeStyle = color;
    context.lineWidth = 2;
    context.stroke();
    return;
  }

  if (entry.variant === 'band') {
    context.fillStyle = PARTIAL_BAND_FILL;
    context.fillRect(x, y, BAND_SWATCH_WIDTH, SWATCH_SIZE);
    return;
  }

  if (entry.variant === 'dense') {
    const tintHeight = SWATCH_SIZE * (1 - ESTIMATE_TINT_RATIO);
    context.fillStyle = ESTIMATE_TINT;
    context.fillRect(x, y, SWATCH_SIZE, tintHeight);
    context.fillStyle = BRAND_COLOR;
    context.fillRect(x, y + tintHeight, SWATCH_SIZE, SWATCH_SIZE - tintHeight);
    return;
  }

  if (entry.kind === 'partial') {
    drawHatch(
      context,
      { x, y, size: SWATCH_SIZE },
      { background: PARTIAL_HATCH_BACKGROUND, stripe: PARTIAL_COLOR },
      { width: 1.5, spacing: 5 },
    );
  } else {
    drawHatch(
      context,
      { x, y, size: SWATCH_SIZE },
      { background: ESTIMATE_HATCH_BACKGROUND, stripe: BRAND_COLOR },
      { width: 1, spacing: 4 },
    );
  }
}

function legendFonts(fontFamily: string): LegendFonts {
  return {
    label: `600 ${LEGEND_FONT_SIZE}px ${fontFamily}`,
    detail: `${LEGEND_FONT_SIZE}px ${fontFamily}`,
    note: `italic ${LEGEND_FONT_SIZE}px ${fontFamily}`,
  };
}

function textWidth(context: CanvasRenderingContext2D, font: string, text: string): number {
  context.font = font;
  return context.measureText(text).width;
}

function swatchWidth(entry: ChartLegendSwatchEntry): number {
  return entry.variant === 'band' ? BAND_SWATCH_WIDTH : SWATCH_SIZE;
}

function entryWidth(context: CanvasRenderingContext2D, fonts: LegendFonts, entry: ChartLegendSwatchEntry): number {
  const detailWidth = entry.detail ? textWidth(context, fonts.detail, ` ${entry.detail}`) : 0;
  return swatchWidth(entry) + SWATCH_TEXT_GAP + textWidth(context, fonts.label, entry.label) + detailWidth;
}

function entriesWidth(
  context: CanvasRenderingContext2D,
  fonts: LegendFonts,
  entries: ChartLegendSwatchEntry[],
): number {
  const gaps = Math.max(0, entries.length - 1) * COLUMN_GAP;
  return entries.reduce((sum, entry) => sum + entryWidth(context, fonts, entry), gaps);
}

function layoutLegend(context: CanvasRenderingContext2D, fonts: LegendFonts, legend: ChartLegendEntry[]): LegendRow[] {
  const contentWidth = EXPORT_WIDTH - 2 * PADDING_X;
  const notes = legend.flatMap((entry) => (entry.kind === 'note' ? [entry.text] : []));
  const entries = legend.filter((entry): entry is ChartLegendSwatchEntry => entry.kind !== 'note');
  const entryRows =
    entries.length === 0 || entriesWidth(context, fonts, entries) <= contentWidth
      ? [entries].filter((row) => row.length > 0)
      : entries.map((entry) => [entry]);

  const lastNote = notes.at(-1);
  const [onlyEntryRow] = entryRows;
  if (
    lastNote &&
    onlyEntryRow &&
    entryRows.length === 1 &&
    textWidth(context, fonts.note, lastNote) + COLUMN_GAP + entriesWidth(context, fonts, onlyEntryRow) <= contentWidth
  ) {
    return [...notes.slice(0, -1).map((note) => ({ note, entries: [] })), { note: lastNote, entries: onlyEntryRow }];
  }

  return [...notes.map((note) => ({ note, entries: [] })), ...entryRows.map((row) => ({ entries: row }))];
}

function drawLegendEntry(
  context: CanvasRenderingContext2D,
  fonts: LegendFonts,
  entry: ChartLegendSwatchEntry,
  x: number,
  middle: number,
) {
  drawSwatch(context, entry, x, middle);
  const labelX = x + swatchWidth(entry) + SWATCH_TEXT_GAP;

  context.font = fonts.label;
  context.fillStyle = entry.kind === 'partial' ? PARTIAL_LABEL_COLOR : BRAND_COLOR;
  context.fillText(entry.label, labelX, middle);

  if (entry.detail) {
    const detailX = labelX + context.measureText(entry.label).width;
    context.font = fonts.detail;
    context.fillStyle = LEGEND_TEXT_COLOR;
    context.fillText(` ${entry.detail}`, detailX, middle);
  }
}

function drawLegend(context: CanvasRenderingContext2D, fonts: LegendFonts, rows: LegendRow[], top: number) {
  rows.forEach((row, index) => {
    const middle = top + index * LEGEND_ROW_HEIGHT + LEGEND_ROW_HEIGHT / 2;
    if (row.note) {
      context.font = fonts.note;
      context.fillStyle = TEXT_COLOR;
      context.fillText(row.note, PADDING_X, middle);
    }

    let x = EXPORT_WIDTH - PADDING_X - entriesWidth(context, fonts, row.entries);
    row.entries.forEach((entry) => {
      drawLegendEntry(context, fonts, entry, x, middle);
      x += entryWidth(context, fonts, entry) + COLUMN_GAP;
    });
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Impossible de générer l'image"))), 'image/png');
  });
}

export async function renderChartImage(
  chart: ExportableChart,
  credits: ChartImageCredits,
  legend: ChartLegendEntry[],
): Promise<Blob> {
  const chartHeight = Math.max(MIN_EXPORT_HEIGHT, Number(chart.options.chart?.height) || 0);
  const sourceLogoUrl = credits.source?.logo;
  const [chartImage, assoLogo, cyclopolisLogo, sourceLogo] = await Promise.all([
    renderChartSvg(chart, chartHeight),
    loadImage(ASSO_LOGO_URL).catch(() => null),
    loadImage(CYCLOPOLIS_LOGO_URL).catch(() => null),
    sourceLogoUrl ? loadImage(sourceLogoUrl).catch(() => null) : null,
  ]);

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas indisponible');
  }

  const fontFamily = getComputedStyle(document.body).fontFamily;
  const font = `${FONT_SIZE}px ${fontFamily}`;
  const brandFont = `bold ${BRAND_FONT_SIZE}px ${fontFamily}`;
  const sourceText = credits.source ? `Source des données : ${credits.source.name}` : '';
  const fonts = legendFonts(fontFamily);
  const legendRows = layoutLegend(context, fonts, legend);

  context.font = brandFont;
  const brand = [
    { image: assoLogo, height: ASSO_LOGO_HEIGHT, fallback: credits.assoName },
    { image: cyclopolisLogo, height: CYCLOPOLIS_LOGO_HEIGHT, fallback: 'Cyclopolis' },
  ].map((logo) => ({
    ...logo,
    width: logo.image
      ? (logo.image.naturalWidth * logo.height) / logo.image.naturalHeight
      : context.measureText(logo.fallback).width,
  }));
  const brandWidth = brand.reduce((sum, { width }) => sum + width, 0) + (brand.length - 1) * LOGO_GAP;
  context.font = font;
  const addressWidth = context.measureText(credits.address).width;
  const sourceWidth = context.measureText(sourceText).width;
  const sourceLogoWidth = sourceLogo ? (sourceLogo.naturalWidth * SOURCE_LOGO_HEIGHT) / sourceLogo.naturalHeight : 0;
  const sourceLogoSpace = sourceLogo ? sourceLogoWidth + BRAND_GAP : 0;

  const contentWidth = EXPORT_WIDTH - 2 * PADDING_X;
  const singleRow =
    !sourceText || brandWidth + BRAND_GAP + addressWidth + COLUMN_GAP + sourceWidth + sourceLogoSpace <= contentWidth;
  const legendHeight = legendRows.length > 0 ? legendRows.length * LEGEND_ROW_HEIGHT + LEGEND_BOTTOM_GAP : 0;
  const footerTop = chartHeight + legendHeight;
  const footerRowHeight = Math.max(singleRow ? ROW_HEIGHT : 2 * TEXT_LINE_HEIGHT, sourceLogo ? SOURCE_LOGO_HEIGHT : 0);
  const footerHeight = 2 * PADDING_Y + footerRowHeight;
  const totalHeight = footerTop + footerHeight;

  canvas.width = EXPORT_WIDTH * PIXEL_RATIO;
  canvas.height = totalHeight * PIXEL_RATIO;
  context.scale(PIXEL_RATIO, PIXEL_RATIO);

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, EXPORT_WIDTH, totalHeight);
  context.drawImage(chartImage, 0, 0, EXPORT_WIDTH, chartHeight);
  context.textBaseline = 'middle';
  drawLegend(context, fonts, legendRows, chartHeight);

  context.fillStyle = BORDER_COLOR;
  context.fillRect(PADDING_X, footerTop, contentWidth, 1);

  const footerMiddle = footerTop + PADDING_Y + footerRowHeight / 2;

  let x = PADDING_X;
  brand.forEach(({ image, height, fallback, width }) => {
    if (image) {
      context.drawImage(image, x, footerMiddle - height / 2, width, height);
    } else {
      context.font = brandFont;
      context.fillStyle = BRAND_COLOR;
      context.fillText(fallback, x, footerMiddle);
    }
    x += width + LOGO_GAP;
  });

  if (sourceLogo) {
    const logoX = EXPORT_WIDTH - PADDING_X - sourceLogoWidth;
    context.drawImage(sourceLogo, logoX, footerMiddle - SOURCE_LOGO_HEIGHT / 2, sourceLogoWidth, SOURCE_LOGO_HEIGHT);
  }

  context.font = font;
  context.fillStyle = TEXT_COLOR;
  const textX = PADDING_X + brandWidth + BRAND_GAP;

  if (singleRow) {
    context.fillText(credits.address, textX, footerMiddle);
    context.textAlign = 'right';
    context.fillText(sourceText, EXPORT_WIDTH - PADDING_X - sourceLogoSpace, footerMiddle);
  } else {
    context.fillText(credits.address, textX, footerMiddle - TEXT_LINE_HEIGHT / 2);
    context.fillText(sourceText, textX, footerMiddle + TEXT_LINE_HEIGHT / 2);
  }

  return canvasToBlob(canvas);
}

export function chartImageFilename(chart: ExportableChart): string {
  const slug = removeDiacritics(chart.options.title?.text ?? '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_FILENAME_LENGTH)
    .replace(/^-+|-+$/g, '');
  return `cyclopolis-${slug || 'graphique'}.png`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}
