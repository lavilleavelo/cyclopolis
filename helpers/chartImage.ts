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
const MAX_FILENAME_LENGTH = 80;
const REVOKE_DELAY_MS = 1000;

export type ExportableChart = {
  options: { chart?: { height?: unknown }; title?: { text?: string | null } };
  currentResponsive?: { undoOptions?: Record<string, unknown> & { chart?: Record<string, unknown> } };
  exporting?: { getSVG: (chartOptions: Record<string, unknown>, async: true) => Promise<string> };
};

export type ChartImageCredits = { assoName: string; address: string; source?: string };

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
  const svg = await chart.exporting.getSVG(
    {
      ...responsiveUndo,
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

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Impossible de générer l'image"))), 'image/png');
  });
}

export async function renderChartImage(chart: ExportableChart, credits: ChartImageCredits): Promise<Blob> {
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
  const footerHeight = 2 * PADDING_Y + ROW_HEIGHT + (singleRow ? 0 : ROW_GAP + ROW_HEIGHT);
  const totalHeight = chartHeight + footerHeight;

  canvas.width = EXPORT_WIDTH * PIXEL_RATIO;
  canvas.height = totalHeight * PIXEL_RATIO;
  context.scale(PIXEL_RATIO, PIXEL_RATIO);

  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, EXPORT_WIDTH, totalHeight);
  context.drawImage(chartImage, 0, 0, EXPORT_WIDTH, chartHeight);

  context.fillStyle = BORDER_COLOR;
  context.fillRect(PADDING_X, chartHeight, contentWidth, 1);

  const firstRow = chartHeight + PADDING_Y + ROW_HEIGHT / 2;
  context.textBaseline = 'middle';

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
