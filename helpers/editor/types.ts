import type { LineCategory } from '~/helpers/lines';
import type { LaneQuality, LaneStatus, LaneType } from '~/types';

export type Coord = [number, number];

export type SectionProperties = {
  id?: string;
  line?: number;
  name: string;
  status: LaneStatus;
  doneAt?: string;
  type: LaneType;
  quality: LaneQuality;
  link?: string;
  text?: string;
  variante?: boolean;
  excludeFromStats?: boolean;
  [key: string]: unknown;
};

export type SectionFeature = {
  type: 'Feature';
  properties: SectionProperties;
  geometry: { type: 'LineString'; coordinates: Coord[] };
};

export type PointFeature = {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: { type: 'Point'; coordinates: Coord };
};

export type GeoFeature = SectionFeature | PointFeature;

export type MapFeature = {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: { type: 'LineString'; coordinates: Coord[] } | { type: 'Point'; coordinates: Coord };
};

export type MapFeatureCollection = { type: 'FeatureCollection'; features: MapFeature[] };

export type FileItem = { originalIndex: number | null; feature: GeoFeature };

export type EditorItem = FileItem & { uid: string };

export type EditorFile = {
  path: string;
  line: number;
  category: LineCategory;
  label: string;
  pagePath: string | null;
  original: string;
  originalItems: EditorItem[];
  items: EditorItem[];
};

export type EditorFiles = Record<string, EditorFile>;

export function isSection(feature: GeoFeature): feature is SectionFeature {
  return feature.geometry.type === 'LineString';
}
