import config from '~/config.json';
import { getMainLineNumbers, type LineCategory } from '~/helpers/lines';

export type FileDescriptor = {
  path: string;
  markdownPath: string | null;
  line: number;
  category: LineCategory;
  label: string;
  shortLabel: string;
  pagePath: string | null;
  color: string;
};

const LINES_DIRECTORY = 'content/voies-cyclables';
const OTHER_NETWORKS_DIRECTORY = 'content/autres-reseaux';

export function getEditableFiles(): FileDescriptor[] {
  const main = getMainLineNumbers().map((line) => ({
    path: `${LINES_DIRECTORY}/ligne-${line}.json`,
    markdownPath: `${LINES_DIRECTORY}/ligne-${line}.md`,
    line,
    category: 'main' as const,
    label: `${config.revName.singular} ${line}`,
    shortLabel: String(line),
    pagePath: `/${config.slug}-${line}`,
    color: config.colors.find((color) => color.line === line)?.color ?? '#000000',
  }));
  const secondary = config.secondaryLines.lines.map(({ line, letter }) => ({
    path: `${LINES_DIRECTORY}/ligne-${letter.toLowerCase()}.json`,
    markdownPath: `${LINES_DIRECTORY}/ligne-${letter.toLowerCase()}.md`,
    line,
    category: 'secondary' as const,
    label: `${config.secondaryLines.name.singular} ${letter}`,
    shortLabel: letter,
    pagePath: `/${config.secondaryLines.slug}-${letter.toLowerCase()}`,
    color: config.secondaryLines.color,
  }));
  const other = config.otherNetworks.map((network) => ({
    path: `${OTHER_NETWORKS_DIRECTORY}/${network.id}.json`,
    markdownPath: null,
    line: network.line,
    category: 'other' as const,
    label: network.name,
    shortLabel: '',
    pagePath: null,
    color: network.color,
  }));
  return [...main, ...secondary, ...other];
}

export const CATEGORY_LABELS: Record<LineCategory, string> = {
  main: config.revName.plural,
  secondary: config.secondaryLines.name.plural,
  other: 'Autres réseaux',
};
