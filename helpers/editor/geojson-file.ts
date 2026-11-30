import type { FileItem, GeoFeature } from './types';

export const EMPTY_FEATURE_FILE = '{\n\t"type": "FeatureCollection",\n\t"features": []\n}\n';

type Span = [number, number];

type FeaturesLayout = { open: number; close: number; elements: Span[] };

function skipWhitespace(raw: string, index: number): number {
  let i = index;
  while (i < raw.length && ' \t\n\r'.includes(raw[i]!)) {
    i++;
  }
  return i;
}

function skipString(raw: string, index: number): number {
  let i = index + 1;
  while (i < raw.length && raw[i] !== '"') {
    i += raw[i] === '\\' ? 2 : 1;
  }
  return i + 1;
}

function skipValue(raw: string, index: number): number {
  const first = raw[index];
  if (first === '"') {
    return skipString(raw, index);
  }
  if (first === '{' || first === '[') {
    let depth = 0;
    let i = index;
    while (i < raw.length) {
      const char = raw[i];
      if (char === '"') {
        i = skipString(raw, i);
        continue;
      }
      if (char === '{' || char === '[') {
        depth++;
      } else if (char === '}' || char === ']') {
        depth--;
        if (depth === 0) {
          return i + 1;
        }
      }
      i++;
    }
    throw new Error('JSON invalide');
  }
  let i = index;
  while (i < raw.length && !',}] \t\n\r'.includes(raw[i]!)) {
    i++;
  }
  return i;
}

function locateFeatures(raw: string): FeaturesLayout {
  let i = skipWhitespace(raw, 0);
  if (raw[i] !== '{') {
    throw new Error('Le fichier ne contient pas un objet GeoJSON');
  }
  i = skipWhitespace(raw, i + 1);
  while (i < raw.length && raw[i] !== '}') {
    const keyEnd = skipString(raw, i);
    const key = JSON.parse(raw.slice(i, keyEnd));
    i = skipWhitespace(raw, keyEnd);
    i = skipWhitespace(raw, i + 1);
    if (key === 'features') {
      const open = i + 1;
      const elements: Span[] = [];
      let j = skipWhitespace(raw, open);
      while (raw[j] !== ']') {
        const end = skipValue(raw, j);
        elements.push([j, end]);
        j = skipWhitespace(raw, end);
        if (raw[j] === ',') {
          j = skipWhitespace(raw, j + 1);
        }
      }
      return { open, close: j, elements };
    }
    i = skipWhitespace(raw, skipValue(raw, i));
    if (raw[i] === ',') {
      i = skipWhitespace(raw, i + 1);
    }
  }
  throw new Error('Le fichier ne contient pas de liste « features »');
}

export function detectIndent(raw: string): string {
  if (/\n\t/.test(raw)) {
    return '\t';
  }
  const spaces = raw.match(/\n( +)\S/);
  return spaces ? spaces[1]! : '\t';
}

export function serializeValue(value: unknown, indent: string, level = 0): string {
  const inner = indent.repeat(level + 1);
  const outer = indent.repeat(level);
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return '[]';
    }
    if (value.every((item) => typeof item === 'number')) {
      return `[${value.map((item) => JSON.stringify(item)).join(', ')}]`;
    }
    return `[\n${value.map((item) => inner + serializeValue(item, indent, level + 1)).join(',\n')}\n${outer}]`;
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    if (entries.length === 0) {
      return '{}';
    }
    return `{\n${entries
      .map(([key, item]) => `${inner}${JSON.stringify(key)}: ${serializeValue(item, indent, level + 1)}`)
      .join(',\n')}\n${outer}}`;
  }
  return JSON.stringify(value);
}

export function parseFeatureFile(raw: string): GeoFeature[] {
  const parsed = JSON.parse(raw);
  if (parsed?.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
    throw new Error('Le fichier n’est pas une FeatureCollection GeoJSON');
  }
  return parsed.features;
}

export function sameFeature(a: GeoFeature | undefined, b: GeoFeature | undefined): boolean {
  return a === b || (!!a && !!b && JSON.stringify(a) === JSON.stringify(b));
}

export function writeFeatureFile(raw: string, items: FileItem[]): string {
  const originals = parseFeatureFile(raw);
  const layout = locateFeatures(raw);
  const indent = detectIndent(raw);
  const first = layout.elements[0];
  const last = layout.elements.at(-1);
  const leading = first ? raw.slice(layout.open, first[0]) : `\n${indent.repeat(2)}`;
  const trailing = last ? raw.slice(last[1], layout.close) : `\n${indent}`;
  const leadingIndent = leading.slice(leading.lastIndexOf('\n') + 1);
  const level =
    indent === '\t'
      ? leadingIndent.split('\t').length - 1
      : Math.max(1, Math.round(leadingIndent.length / indent.length));

  if (items.length === 0) {
    return raw.slice(0, layout.open) + raw.slice(layout.close);
  }

  const isUnchanged = (item: FileItem) =>
    item.originalIndex !== null && sameFeature(item.feature, originals[item.originalIndex]);

  let body = '';
  items.forEach((item, position) => {
    const previous = items[position - 1];
    if (previous) {
      const keepsSeparator =
        isUnchanged(previous) && isUnchanged(item) && item.originalIndex === previous.originalIndex! + 1;
      body += keepsSeparator
        ? raw.slice(layout.elements[previous.originalIndex!]![1], layout.elements[item.originalIndex!]![0])
        : `,${leading}`;
    }
    if (isUnchanged(item)) {
      const [start, end] = layout.elements[item.originalIndex!]!;
      body += raw.slice(start, end);
    } else {
      body += serializeValue(item.feature, indent, level);
    }
  });

  return raw.slice(0, layout.open) + leading + body + trailing + raw.slice(layout.close);
}
