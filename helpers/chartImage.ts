import { removeDiacritics } from '~/helpers/helpers';

const EXPORT_WIDTH = 1000;
const MIN_EXPORT_HEIGHT = 500;
const PIXEL_RATIO = 2;
const PADDING_X = 24;
const PADDING_Y = 16;
const ROW_HEIGHT = 32;
const ROW_GAP = 6;
const LOGO_GAP = 8;
const BRAND_GAP = 16;
const COLUMN_GAP = 24;
const FONT_SIZE = 14;
const BRAND_FONT_SIZE = 18;
const ASSO_LOGO_HEIGHT = 26;
const CYCLOPOLIS_LOGO_HEIGHT = 32;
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

export type ChartImageCredits = { assoName: string; address: string; source?: string };

export type ChartLegendEntry = {
  kind: 'partial' | 'estimated';
  variant: 'column' | 'line' | 'band' | 'dense';
  label: string;
  detail: string;
};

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

function drawSwatch(context: CanvasRenderingContext2D, entry: ChartLegendEntry, x: number, middle: number): number {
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
    return SWATCH_SIZE;
  }

  if (entry.variant === 'band') {
    context.fillStyle = PARTIAL_BAND_FILL;
    context.fillRect(x, y, BAND_SWATCH_WIDTH, SWATCH_SIZE);
    return BAND_SWATCH_WIDTH;
  }

  if (entry.variant === 'dense') {
    const tintHeight = SWATCH_SIZE * (1 - ESTIMATE_TINT_RATIO);
    context.fillStyle = ESTIMATE_TINT;
    context.fillRect(x, y, SWATCH_SIZE, tintHeight);
    context.fillStyle = BRAND_COLOR;
    context.fillRect(x, y + tintHeight, SWATCH_SIZE, SWATCH_SIZE - tintHeight);
    return SWATCH_SIZE;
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
  return SWATCH_SIZE;
}

function drawLegend(context: CanvasRenderingContext2D, legend: ChartLegendEntry[], top: number, fontFamily: string) {
  const labelFont = `600 ${LEGEND_FONT_SIZE}px ${fontFamily}`;
  const detailFont = `${LEGEND_FONT_SIZE}px ${fontFamily}`;

  legend.forEach((entry, index) => {
    const middle = top + index * LEGEND_ROW_HEIGHT + LEGEND_ROW_HEIGHT / 2;
    let x = PADDING_X + drawSwatch(context, entry, PADDING_X, middle) + SWATCH_TEXT_GAP;

    context.font = labelFont;
    context.fillStyle = entry.kind === 'partial' ? PARTIAL_LABEL_COLOR : BRAND_COLOR;
    context.fillText(entry.label, x, middle);
    x += context.measureText(`${entry.label} `).width;

    context.font = detailFont;
    context.fillStyle = LEGEND_TEXT_COLOR;
    context.fillText(entry.detail, x, middle);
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
  const [chartImage, assoLogo, cyclopolisLogo] = await Promise.all([
    renderChartSvg(chart, chartHeight),
    loadImage(ASSO_LOGO_URL).catch(() => null),
    loadImage(CYCLOPOLIS_LOGO_URL).catch(() => null),
  ]);

  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas indisponible');
  }

  const fontFamily = getComputedStyle(document.body).fontFamily;
  const font = `${FONT_SIZE}px ${fontFamily}`;
  const brandFont = `bold ${BRAND_FONT_SIZE}px ${fontFamily}`;
  const sourceText = credits.source ? `Source des données : ${credits.source}` : '';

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

  const contentWidth = EXPORT_WIDTH - 2 * PADDING_X;
  const singleRow = !sourceText || brandWidth + BRAND_GAP + addressWidth + COLUMN_GAP + sourceWidth <= contentWidth;
  const legendHeight = legend.length > 0 ? legend.length * LEGEND_ROW_HEIGHT + LEGEND_BOTTOM_GAP : 0;
  const footerTop = chartHeight + legendHeight;
  const footerHeight = 2 * PADDING_Y + ROW_HEIGHT + (singleRow ? 0 : ROW_GAP + ROW_HEIGHT);
  const totalHeight = footerTop + footerHeight;

  canvas.width = EXPORT_WIDTH * PIXEL_RATIO;
  canvas.height = totalHeight * PIXEL_RATIO;
  context.scale(PIXEL_RATIO, PIXEL_RATIO);

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, EXPORT_WIDTH, totalHeight);
  context.drawImage(chartImage, 0, 0, EXPORT_WIDTH, chartHeight);
  context.textBaseline = 'middle';
  drawLegend(context, legend, chartHeight, fontFamily);

  context.fillStyle = BORDER_COLOR;
  context.fillRect(PADDING_X, footerTop, contentWidth, 1);

  const firstRow = footerTop + PADDING_Y + ROW_HEIGHT / 2;

  let x = PADDING_X;
  brand.forEach(({ image, height, fallback, width }) => {
    if (image) {
      context.drawImage(image, x, firstRow - height / 2, width, height);
    } else {
      context.font = brandFont;
      context.fillStyle = BRAND_COLOR;
      context.fillText(fallback, x, firstRow);
    }
    x += width + LOGO_GAP;
  });

  context.font = font;
  context.fillStyle = TEXT_COLOR;
  context.fillText(credits.address, PADDING_X + brandWidth + BRAND_GAP, firstRow);

  if (sourceText) {
    if (singleRow) {
      context.textAlign = 'right';
      context.fillText(sourceText, EXPORT_WIDTH - PADDING_X, firstRow);
    } else {
      context.fillText(sourceText, PADDING_X, firstRow + ROW_HEIGHT + ROW_GAP);
    }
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
