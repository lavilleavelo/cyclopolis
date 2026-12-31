import { StorageSerializers, useLocalStorage, watchDebounced } from '@vueuse/core';
import type { InjectionKey } from 'vue';
import { getEditableFiles } from '~/helpers/editor/files';
import { type Cut, cutParts, dedupe, distance, formatLength, lineLength } from '~/helpers/editor/geometry';
import { EMPTY_FEATURE_FILE, parseFeatureFile, writeFeatureFile } from '~/helpers/editor/geojson-file';
import {
  fetchBranchHead,
  fetchViewer,
  type Viewer,
  fetchBranchTip,
  fetchRawFile,
  GitHubError,
  REPOSITORY,
  type SubmitResult,
  type SubmitTarget,
} from '~/helpers/editor/github';
import { getPageLinks, type PageLink } from '~/helpers/editor/links';
import { OsmNetwork, parseOverpassRoutes, parseOverpassWays } from '~/helpers/editor/osm-network';
import {
  addSection,
  deleteSection,
  deleteVertex,
  describeChanges,
  findItem,
  findSection,
  insertVertex,
  isFileDirty,
  moveVertex,
  newUid,
  replaceBetween,
  setCoordinates,
  setProperty,
  splitSection,
  uniqueName,
  updateProperties,
} from '~/helpers/editor/operations';
import { rebaseItems } from '~/helpers/editor/rebase';
import {
  encodePolyline,
  matchToOsm,
  type OsmSummary,
  routeBetween,
  type RoutingMode,
  snapToOsm,
  summarizeEdges,
} from '~/helpers/editor/routing';
import {
  type Coord,
  type EditorFile,
  type EditorFiles,
  type EditorItem,
  type FileItem,
  isSection,
  type MapFeatureCollection,
  type SectionFeature,
  type SectionProperties,
} from '~/helpers/editor/types';
import { validateFiles } from '~/helpers/editor/validation';

export type Tool = 'edit' | 'split' | 'select' | 'draw' | 'reroute';

export type Waypoint = { id: number; coord: Coord; exact: boolean };

export type DraftTarget =
  | { kind: 'new'; afterUid: string | null }
  | { kind: 'extend'; uid: string; end: 'start' | 'end' };

export type DraftLeg = { status: 'pending' | 'done' | 'failed'; coordinates: Coord[]; detour?: string };

export type Draft = { target: DraftTarget; waypoints: Waypoint[]; legs: Record<string, DraftLeg> };

export type Analysis = { key: string; status: 'loading' | 'done' | 'error'; summary?: OsmSummary; error?: string };

export type Notice = { id: number; text: string; tone: 'info' | 'success' | 'error' };

export type OsmState = {
  status: 'idle' | 'loading' | 'ready' | 'error';
  network: OsmNetwork | null;
  features: MapFeatureCollection | null;
  routes: Record<number, Coord[][]>;
};

type SavedDraft = {
  version: 1;
  savedAt: string;
  files: Record<string, { original: string; items: FileItem[] }>;
};

export type Proposal = { url: string; repo: string; branch: string; createdAt: string; labels: string[] };

const DRAFT_KEY = 'cyclopolis-editor-draft';

function readSavedDraft(): SavedDraft | null {
  if (!import.meta.client) {
    return null;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
    return saved?.version === 1 && Object.keys(saved.files ?? {}).length > 0 ? saved : null;
  } catch {
    return null;
  }
}

async function mapWithLimit<T, R>(values: T[], limit: number, task: (value: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const index = next++;
      results[index] = await task(values[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toItems(path: string, raw: string): EditorItem[] {
  return parseFeatureFile(raw).map((feature, index) => ({ uid: `${path}#${index}`, originalIndex: index, feature }));
}

function plainItems(items: EditorItem[]): FileItem[] {
  return items.map(({ originalIndex, feature }) => ({ originalIndex, feature }));
}

export function fileOutput(file: EditorFile, theirs?: string | null): { content: string; conflicts: string[] } {
  const items = plainItems(file.items);
  const base = theirs ?? EMPTY_FEATURE_FILE;
  if (theirs === undefined || base === file.original) {
    return { content: writeFeatureFile(file.original, items), conflicts: [] };
  }
  const rebased = rebaseItems(
    file.originalItems.map((item) => item.feature),
    items,
    parseFeatureFile(base),
  );
  return { content: writeFeatureFile(base, rebased.items), conflicts: rebased.conflicts };
}

export function createEditorStore() {
  const descriptors = getEditableFiles();
  const descriptorsByPath = Object.fromEntries(descriptors.map((descriptor) => [descriptor.path, descriptor]));

  const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const loadError = ref<string | null>(null);
  const baseSha = ref<string | null>(null);
  const files = shallowRef<EditorFiles>({});
  const pageLinks = shallowRef<Record<string, PageLink[]>>({});
  const currentPath = ref<string | null>(null);
  const selectedUid = ref<string | null>(null);
  const selectedVertex = ref<number | null>(null);
  const mapZoom = ref(0);
  const tool = ref<Tool>('select');
  const cut = shallowRef<Cut | null>(null);
  const rerouteStart = ref<number | null>(null);
  const draft = shallowRef<Draft | null>(null);
  const busy = ref<string | null>(null);
  const notice = shallowRef<Notice | null>(null);
  const analyses = shallowRef<Record<string, Analysis>>({});
  const past = shallowRef<EditorFiles[]>([]);
  const future = shallowRef<EditorFiles[]>([]);
  const savedDraft = shallowRef<SavedDraft | null>(readSavedDraft());
  const osm = shallowRef<OsmState>({ status: 'idle', network: null, features: null, routes: {} });
  const showOsm = useLocalStorage('cyclopolis-editor-osm-layer', true);
  const showOsmRoute = useLocalStorage('cyclopolis-editor-osm-route', true);
  const apiUrl = useRuntimeConfig().public.counterStatsApiUrl;
  const routingMode = useLocalStorage<RoutingMode>('cyclopolis-editor-routing', 'cycleways');
  const glue = useLocalStorage('cyclopolis-editor-glue', true);
  const showOtherLines = useLocalStorage('cyclopolis-editor-other-lines', true);
  const token = useLocalStorage('cyclopolis-editor-github-token', '');
  const viewer = shallowRef<Viewer | null>(null);
  const expired = ref(false);
  const authError = ref('');
  const checkingToken = ref(false);
  let authRequest = 0;
  let savingAccount = false;

  function disconnect() {
    authRequest++;
    checkingToken.value = false;
    viewer.value = null;
    expired.value = false;
    authError.value = '';
    token.value = '';
  }

  function expireToken(cause: unknown, usedToken: string) {
    if (!(cause instanceof GitHubError) || cause.status !== 401 || !usedToken || usedToken !== token.value)
      return false;
    disconnect();
    expired.value = true;
    return true;
  }

  async function connect(candidate: string) {
    const request = ++authRequest;
    checkingToken.value = true;
    authError.value = '';
    try {
      const account = await fetchViewer(candidate);
      if (request !== authRequest) return false;
      viewer.value = account;
      expired.value = false;
      savingAccount = true;
      token.value = candidate;
      savingAccount = false;
      return true;
    } catch (cause) {
      if (request === authRequest && !expireToken(cause, candidate)) authError.value = errorMessage(cause);
      return false;
    } finally {
      if (request === authRequest) checkingToken.value = false;
    }
  }

  // Also reflect a change of account in a second editor tab.
  onMounted(() => {
    watch(
      token,
      (value) => {
        if (savingAccount) return;
        viewer.value = null;
        if (value) void connect(value);
        else disconnect();
      },
      { immediate: true, flush: 'sync' },
    );
  });

  const proposal = useLocalStorage<Proposal | null>('cyclopolis-editor-proposal', null, {
    serializer: StorageSerializers.object,
  });

  const focusRequest = shallowRef<{ coordinates: Coord[]; nonce: number; detail?: boolean } | null>(null);

  let noticeId = 0;
  let focusNonce = 0;
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;
  let waypointId = 0;
  const pendingLegs = new Set<Promise<unknown>>();

  const currentFile = computed(() => (currentPath.value ? (files.value[currentPath.value] ?? null) : null));
  const selected = computed(() => findSection(files.value, selectedUid.value));
  const cutPreview = computed(() =>
    cut.value && selected.value ? cutParts(selected.value.feature.geometry.coordinates, cut.value) : null,
  );
  const allLinks = computed(
    () => new Set(Object.values(pageLinks.value).flatMap((links) => links.map((link) => link.value))),
  );
  const issues = computed(() => (status.value === 'ready' ? validateFiles(files.value, allLinks.value) : []));
  const changedFiles = computed(() =>
    Object.values(files.value).filter((file) => {
      if (!isFileDirty(file)) {
        return false;
      }
      const changes = describeChanges(file);
      return (
        changes.added.length + changes.modified.length + changes.removed.length > 0 ||
        fileOutput(file).content !== file.original
      );
    }),
  );
  const canUndo = computed(() => past.value.length > 0);
  const canRedo = computed(() => future.value.length > 0);

  function notify(text: string, tone: Notice['tone'] = 'info') {
    noticeId += 1;
    notice.value = { id: noticeId, text, tone };
    if (noticeTimer) {
      clearTimeout(noticeTimer);
    }
    noticeTimer = setTimeout(() => {
      notice.value = null;
    }, 6000);
  }

  function focusOn(target: { uid?: string; path?: string; detail?: boolean }) {
    let coordinates: Coord[] = [];
    if (target.uid) {
      coordinates = findSection(files.value, target.uid)?.feature.geometry.coordinates ?? [];
    } else if (target.path) {
      coordinates = (files.value[target.path]?.items ?? []).flatMap((item) =>
        isSection(item.feature) ? item.feature.geometry.coordinates : [],
      );
    }
    if (coordinates.length > 0) {
      focusNonce += 1;
      focusRequest.value = { coordinates, nonce: focusNonce, detail: target.detail };
    }
  }

  function labelOf(path: string): string {
    return files.value[path]?.label ?? descriptorsByPath[path]?.label ?? path;
  }

  function syncedMessage(synced: string[]): string | undefined {
    if (synced.length === 0) {
      return undefined;
    }
    return `Le même tracé a aussi été mis à jour sur ${synced.map(labelOf).join(', ')}.`;
  }

  function commit(next: EditorFiles, message?: string) {
    if (next === files.value) {
      return;
    }
    past.value = [...past.value.slice(-199), files.value];
    future.value = [];
    files.value = next;
    if (message) notify(message);
    else notice.value = null;
  }

  function undo() {
    const previous = past.value.at(-1);
    if (!previous) {
      return;
    }
    future.value = [...future.value, files.value];
    past.value = past.value.slice(0, -1);
    if (tool.value === 'split' || tool.value === 'reroute') cancelTool();
    selectedVertex.value = null;
    notice.value = null;
    files.value = previous;
  }

  function redo() {
    const next = future.value.at(-1);
    if (!next) {
      return;
    }
    past.value = [...past.value, files.value];
    future.value = future.value.slice(0, -1);
    if (tool.value === 'split' || tool.value === 'reroute') cancelTool();
    selectedVertex.value = null;
    files.value = next;
  }

  watch(files, () => {
    if (selectedUid.value && !findItem(files.value, selectedUid.value)) {
      selectedUid.value = null;
      selectedVertex.value = null;
      if (tool.value === 'edit') cancelTool();
    }
    const coordinates = selected.value?.feature.geometry.coordinates;
    if (selectedVertex.value !== null && (!coordinates || selectedVertex.value >= coordinates.length)) {
      selectedVertex.value = null;
    }
  });

  watchDebounced(
    files,
    (value) => {
      if (status.value !== 'ready') {
        return;
      }
      const dirty = Object.values(value).filter(isFileDirty);
      if (dirty.length === 0) {
        localStorage.removeItem(DRAFT_KEY);
        savedDraft.value = null;
        return;
      }
      const saved: SavedDraft = {
        version: 1,
        savedAt: new Date().toISOString(),
        files: Object.fromEntries(
          dirty.map((file) => [file.path, { original: file.original, items: plainItems(file.items) }]),
        ),
      };
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(saved));
        savedDraft.value = saved;
      } catch {
        notify(
          'Le navigateur n’a pas pu garder vos modifications. Proposez-les ou téléchargez-les sans tarder.',
          'error',
        );
      }
    },
    { debounce: 800 },
  );

  async function fetchJson(path: string) {
    const response = await fetch(`${apiUrl}${path}`);
    if (!response.ok) {
      throw new Error(`${path} ${response.status}`);
    }
    return response.json();
  }

  async function loadOsm() {
    if (osm.value.status === 'loading' || osm.value.status === 'ready') {
      return;
    }
    osm.value = { ...osm.value, status: 'loading' };
    const [cycleways, routes] = await Promise.allSettled([
      fetchJson('/api/overpass-cycleways'),
      fetchJson('/api/overpass-vl'),
    ]);
    const network = cycleways.status === 'fulfilled' ? new OsmNetwork(parseOverpassWays(cycleways.value)) : null;
    osm.value = {
      status: network ? 'ready' : 'error',
      network,
      features: network?.toFeatureCollection() ?? null,
      routes: routes.status === 'fulfilled' ? parseOverpassRoutes(routes.value) : {},
    };
  }

  async function load({ restore = false, path }: { restore?: boolean; path?: string | null } = {}) {
    status.value = 'loading';
    loadError.value = null;
    void loadOsm();
    try {
      let sha: string;
      const savedToken = token.value;
      try {
        sha = await fetchBranchHead(savedToken || null);
      } catch (error) {
        if (error instanceof GitHubError && (error.status === 403 || error.status === 401)) {
          expireToken(error, savedToken);
          // The raw files are public and can also be loaded directly by branch name.
          sha = REPOSITORY.branch;
        } else {
          throw error;
        }
      }
      const loaded = await mapWithLimit(descriptors, 6, async (descriptor) => {
        const [raw, markdown] = await Promise.all([
          fetchRawFile(sha, descriptor.path),
          descriptor.markdownPath ? fetchRawFile(sha, descriptor.markdownPath) : Promise.resolve(null),
        ]);
        return { descriptor, raw: raw ?? EMPTY_FEATURE_FILE, markdown };
      });

      const saved = restore ? savedDraft.value : null;
      const conflicts: string[] = [];
      const nextFiles: EditorFiles = {};
      const nextLinks: Record<string, PageLink[]> = {};
      for (const { descriptor, raw, markdown } of loaded) {
        const originalItems = toItems(descriptor.path, raw);
        let items = originalItems;
        const savedFile = saved?.files[descriptor.path];
        if (savedFile) {
          let restored = savedFile.items;
          if (savedFile.original !== raw) {
            const rebased = rebaseItems(parseFeatureFile(savedFile.original), restored, parseFeatureFile(raw));
            restored = rebased.items;
            conflicts.push(...rebased.conflicts.map((name) => `${descriptor.label} (${name})`));
          }
          items = restored.map((item) => ({
            ...item,
            uid: item.originalIndex === null ? newUid() : `${descriptor.path}#${item.originalIndex}`,
          }));
        }
        nextFiles[descriptor.path] = {
          path: descriptor.path,
          line: descriptor.line,
          category: descriptor.category,
          label: descriptor.label,
          pagePath: descriptor.pagePath,
          original: raw,
          originalItems,
          items,
        };
        if (descriptor.pagePath && markdown) {
          nextLinks[descriptor.path] = getPageLinks(descriptor.pagePath, markdown);
        }
      }

      files.value = nextFiles;
      pageLinks.value = nextLinks;
      baseSha.value = sha;
      past.value = [];
      future.value = [];
      selectedUid.value = null;
      selectedVertex.value = null;
      if (!restore) {
        discardSavedDraft();
      }
      if (path && nextFiles[path]) {
        currentPath.value = path;
      } else if (!currentPath.value || !nextFiles[currentPath.value]) {
        currentPath.value = descriptors[0]!.path;
      }
      status.value = 'ready';
      if (conflicts.length > 0) {
        notify(
          `Quelqu’un a modifié les mêmes tronçons que vous entre-temps. Votre version a été gardée pour ${conflicts.join(', ')}.`,
          'error',
        );
      }
    } catch (error) {
      status.value = 'error';
      loadError.value = errorMessage(error);
    }
  }

  function discardSavedDraft() {
    localStorage.removeItem(DRAFT_KEY);
    savedDraft.value = null;
  }

  function cancelTool() {
    cut.value = null;
    selectedVertex.value = null;
    tool.value = 'select';
    draft.value = null;
    rerouteStart.value = null;
  }

  function selectLine(path: string) {
    if (!files.value[path]) {
      return;
    }
    cancelTool();
    currentPath.value = path;
    selectedUid.value = null;
    selectedVertex.value = null;
  }

  function selectSection(uid: string | null) {
    if (tool.value !== 'select') {
      cancelTool();
    }
    const found = uid ? findItem(files.value, uid) : null;
    if (found) {
      currentPath.value = found.file.path;
    }
    selectedUid.value = found ? uid : null;
    selectedVertex.value = null;
  }

  function selectVertex(index: number | null) {
    selectedVertex.value = index;
  }

  function updateSelectedProperties(patch: Record<string, unknown>) {
    if (!selectedUid.value) {
      return;
    }
    commit(updateProperties(files.value, selectedUid.value, patch));
  }

  function moveSelectedVertex(index: number, coord: Coord, { detach = false }: { detach?: boolean } = {}) {
    if (!selectedUid.value) {
      return;
    }
    const result = moveVertex(files.value, selectedUid.value, index, coord, { glue: glue.value && !detach });
    commit(result.files, syncedMessage(result.synced) ?? 'Point déplacé.');
    selectedVertex.value = index;
  }

  function insertSelectedVertex(afterIndex: number, coord: Coord) {
    if (!selectedUid.value) {
      return;
    }
    const result = insertVertex(files.value, selectedUid.value, afterIndex, coord);
    commit(result.files, syncedMessage(result.synced) ?? 'Point ajouté.');
    selectedVertex.value = afterIndex + 1;
  }

  function deleteSelectedVertex() {
    if (!selectedUid.value || selectedVertex.value === null) {
      return;
    }
    const result = deleteVertex(files.value, selectedUid.value, selectedVertex.value);
    if (!result) {
      notify('Un tracé garde au moins deux points. Supprimez le tronçon s’il ne sert plus.', 'error');
      return;
    }
    commit(result.files, syncedMessage(result.synced) ?? 'Point supprimé.');
    selectedVertex.value = null;
  }

  function chooseTool(mode: 'select' | 'edit' | 'split') {
    notice.value = null;
    cancelTool();
    if (selected.value) tool.value = mode;
  }

  function previewSplit(at: Cut) {
    chooseTool('split');
    cut.value = at;
    if (!cutPreview.value) {
      cut.value = null;
      notify('Choisissez un point entre les deux extrémités du tronçon.', 'error');
    }
  }

  function splitSelected(names: [string, string], syncTwins: boolean) {
    if (!selectedUid.value || !cut.value) return;
    const result = splitSection(files.value, selectedUid.value, cut.value, names, syncTwins);
    if (!result) return;
    cancelTool();
    commit(result.files, 'Tronçon coupé en deux.');
    selectedUid.value = result.uid;
  }

  function deleteSelected() {
    if (!selectedUid.value) {
      return;
    }
    const name = selected.value?.feature.properties.name;
    cancelTool();
    commit(deleteSection(files.value, selectedUid.value), `« ${name} » a été supprimé.`);
    selectedUid.value = null;
  }

  function sectionTemplate(file: EditorFile, start: Waypoint | undefined): SectionProperties | null {
    const touching = start?.exact
      ? file.items.find(
          (item) =>
            isSection(item.feature) &&
            [item.feature.geometry.coordinates[0], item.feature.geometry.coordinates.at(-1)].some(
              (coord) => coord && coord[0] === start.coord[0] && coord[1] === start.coord[1],
            ),
        )
      : null;
    const fromSelection = selected.value?.file.path === file.path ? selected.value.item : null;
    const lastSection = file.items.findLast((item) => isSection(item.feature));
    const template = touching ?? fromSelection ?? lastSection;
    return template && isSection(template.feature) ? template.feature.properties : null;
  }

  function newSectionProperties(file: EditorFile, template: SectionProperties | null): SectionProperties {
    let properties = {} as SectionProperties;
    if (file.category === 'main') {
      properties = setProperty(properties, 'line', file.line);
    }
    properties = setProperty(properties, 'name', uniqueName(file, 'Nouveau tronçon'));
    properties = setProperty(
      properties,
      'status',
      template && template.status !== 'done' ? template.status : 'planned',
    );
    properties = setProperty(properties, 'type', template?.type ?? 'inconnu');
    properties = setProperty(properties, 'quality', template?.quality ?? 'satisfactory');
    if (file.category !== 'other') {
      properties = setProperty(properties, 'link', template?.link ?? file.pagePath ?? undefined);
    }
    return properties;
  }

  function startDraw(target: DraftTarget) {
    cancelTool();
    const waypoints: Waypoint[] = [];
    if (target.kind === 'extend') {
      const found = findSection(files.value, target.uid);
      const coordinates = found?.feature.geometry.coordinates;
      if (!coordinates) {
        return;
      }
      waypointId += 1;
      waypoints.push({
        id: waypointId,
        coord: target.end === 'end' ? coordinates.at(-1)! : coordinates[0]!,
        exact: true,
      });
    }
    tool.value = 'draw';
    selectedVertex.value = null;
    draft.value = { target, waypoints, legs: {} };
  }

  function legKey(from: Waypoint, to: Waypoint): string {
    return `${from.id}>${to.id}`;
  }

  function setLeg(key: string, leg: DraftLeg) {
    if (!draft.value) {
      return;
    }
    draft.value = { ...draft.value, legs: { ...draft.value.legs, [key]: leg } };
  }

  function computeMissingLegs() {
    const current = draft.value;
    if (!current) {
      return;
    }
    for (let i = 1; i < current.waypoints.length; i++) {
      const from = current.waypoints[i - 1]!;
      const to = current.waypoints[i]!;
      const key = legKey(from, to);
      if (current.legs[key]) {
        continue;
      }
      setLeg(key, { status: 'pending', coordinates: [from.coord, to.coord] });
      const task = routeBetween(from, to, routingMode.value, undefined, osm.value.network)
        .then((result) => {
          const straight = distance(from.coord, to.coord);
          const routed = lineLength(result.coordinates);
          const detour =
            routed > Math.max(straight * 2.5, straight + 400)
              ? `Un passage fait ${formatLength(routed)} pour relier deux points distants de ${formatLength(straight)}.`
              : undefined;
          setLeg(key, { status: 'done', coordinates: result.coordinates, detour });
          if (detour) {
            notify(`${detour} Ajoutez un point au milieu, ou tracez ce passage en ligne droite.`, 'error');
          }
        })
        .catch(() => {
          setLeg(key, { status: 'failed', coordinates: [from.coord, to.coord] });
          notify('Le calcul d’itinéraire n’a pas répondu. Ce morceau est tracé en ligne droite.', 'error');
        })
        .finally(() => pendingLegs.delete(task));
      pendingLegs.add(task);
    }
  }

  function addWaypoint(coord: Coord, exact: boolean) {
    if (!draft.value) {
      return;
    }
    waypointId += 1;
    draft.value = { ...draft.value, waypoints: [...draft.value.waypoints, { id: waypointId, coord, exact }] };
    computeMissingLegs();
  }

  function moveWaypoint(id: number, coord: Coord, exact: boolean) {
    if (!draft.value) {
      return;
    }
    const index = draft.value.waypoints.findIndex((waypoint) => waypoint.id === id);
    if (index === -1 || (index === 0 && draft.value.target.kind === 'extend')) {
      return;
    }
    waypointId += 1;
    const waypoints = [...draft.value.waypoints];
    waypoints[index] = { id: waypointId, coord, exact };
    draft.value = { ...draft.value, waypoints };
    computeMissingLegs();
  }

  function removeLastWaypoint() {
    if (!draft.value) {
      return;
    }
    const minimum = draft.value.target.kind === 'extend' ? 1 : 0;
    if (draft.value.waypoints.length <= minimum) {
      cancelTool();
      return;
    }
    draft.value = { ...draft.value, waypoints: draft.value.waypoints.slice(0, -1) };
  }

  const draftLegs = computed(() => {
    const current = draft.value;
    if (!current) {
      return [];
    }
    return current.waypoints.slice(1).map((to, index) => {
      const from = current.waypoints[index]!;
      return current.legs[legKey(from, to)] ?? { status: 'pending' as const, coordinates: [from.coord, to.coord] };
    });
  });

  const draftCoordinates = computed(() => {
    if (!draft.value) {
      return [];
    }
    if (draftLegs.value.length === 0) {
      return draft.value.waypoints.map((waypoint) => waypoint.coord);
    }
    return dedupe(draftLegs.value.flatMap((leg) => leg.coordinates));
  });

  const draftLength = computed(() => lineLength(draftCoordinates.value));

  async function finishDraw() {
    if (!draft.value) {
      return;
    }
    if (pendingLegs.size > 0) {
      busy.value = 'Calcul de l’itinéraire…';
      await Promise.allSettled([...pendingLegs]);
      busy.value = null;
    }
    const current = draft.value;
    if (!current) {
      return;
    }
    const coordinates = draftCoordinates.value;
    if (coordinates.length < 2) {
      notify('Placez au moins deux points sur la carte.', 'error');
      return;
    }
    const target = current.target;
    cancelTool();

    if (target.kind === 'extend') {
      const found = findSection(files.value, target.uid);
      if (!found) {
        return;
      }
      const existing = found.feature.geometry.coordinates;
      const combined =
        target.end === 'end'
          ? [...existing, ...coordinates.slice(1)]
          : [...[...coordinates].reverse(), ...existing.slice(1)];
      const result = setCoordinates(files.value, target.uid, combined);
      commit(result.files, syncedMessage(result.synced) ?? 'Le tronçon a été prolongé.');
      selectedUid.value = target.uid;
      return;
    }

    const file = currentFile.value;
    if (!file) {
      return;
    }
    const feature: SectionFeature = {
      type: 'Feature',
      properties: newSectionProperties(file, sectionTemplate(file, current.waypoints[0])),
      geometry: { type: 'LineString', coordinates },
    };
    const result = addSection(files.value, file.path, feature, target.afterUid);
    commit(result.files, 'Tronçon ajouté. Complétez son nom et son statut.');
    selectedUid.value = result.uid;
    if (routingMode.value !== 'straight') {
      void analyse(result.uid);
    }
  }

  function startReroute() {
    if (!selected.value) {
      return;
    }
    const start = selectedVertex.value;
    cancelTool();
    tool.value = 'reroute';
    rerouteStart.value = start;
  }

  async function pickRerouteVertex(index: number) {
    const found = selected.value;
    if (!found) {
      return;
    }
    if (rerouteStart.value === null || rerouteStart.value === index) {
      rerouteStart.value = index;
      return;
    }
    const coordinates = found.feature.geometry.coordinates;
    const from = rerouteStart.value;
    busy.value = 'Calcul de l’itinéraire…';
    try {
      const route = await routeBetween(
        { coord: coordinates[from]!, exact: true },
        { coord: coordinates[index]!, exact: true },
        routingMode.value,
        undefined,
        osm.value.network,
      );
      const result = replaceBetween(files.value, found.item.uid, from, index, route.coordinates);
      commit(result.files, syncedMessage(result.synced) ?? 'Cette partie du tracé suit maintenant OpenStreetMap.');
    } catch (error) {
      notify(`Le calcul d’itinéraire a échoué. ${errorMessage(error)}`, 'error');
    } finally {
      busy.value = null;
      cancelTool();
    }
  }

  async function snapSelected() {
    const found = selected.value;
    if (!found) {
      return;
    }
    busy.value = 'Recalage sur OpenStreetMap…';
    try {
      const coordinates = await snapToOsm(found.feature.geometry.coordinates, routingMode.value);
      const result = setCoordinates(files.value, found.item.uid, coordinates);
      commit(
        result.files,
        syncedMessage(result.synced) ??
          'Le tracé suit maintenant les rues d’OpenStreetMap. Vérifiez-le, Ctrl+Z annule.',
      );
    } catch (error) {
      notify(`Le recalage a échoué. ${errorMessage(error)}`, 'error');
    } finally {
      busy.value = null;
    }
  }

  async function analyse(uid: string) {
    const found = findSection(files.value, uid);
    if (!found) {
      return;
    }
    const coordinates = found.feature.geometry.coordinates;
    const key = encodePolyline(coordinates);
    const local = osm.value.network?.coverage(coordinates) ?? null;
    analyses.value = {
      ...analyses.value,
      [uid]: local ? { key, status: 'done', summary: local } : { key, status: 'loading' },
    };
    try {
      const streets = summarizeEdges((await matchToOsm(coordinates)).edges);
      const summary: OsmSummary = local
        ? { ...local, names: streets.names.length > 0 ? streets.names : local.names }
        : streets;
      analyses.value = { ...analyses.value, [uid]: { key, status: 'done', summary } };
    } catch (error) {
      if (!local) {
        analyses.value = { ...analyses.value, [uid]: { key, status: 'error', error: errorMessage(error) } };
      }
    }
  }

  const selectedAnalysis = computed(() => {
    const found = selected.value;
    const analysis = found ? analyses.value[found.item.uid] : undefined;
    if (!found || !analysis) {
      return null;
    }
    return { ...analysis, stale: analysis.key !== encodePolyline(found.feature.geometry.coordinates) };
  });

  async function prepareSubmission(target: SubmitTarget) {
    const repo = target.kind === 'update' ? target.repo : `${REPOSITORY.owner}/${REPOSITORY.name}`;
    const branch = target.kind === 'update' ? target.branch : REPOSITORY.branch;
    const tip = await fetchBranchTip(token.value, repo, branch);
    const outputs = await Promise.all(
      changedFiles.value.map(async (file) => {
        const theirs = await fetchRawFile(tip.sha, file.path, repo);
        const output = fileOutput(file, theirs);
        return { path: file.path, label: file.label, ...output, unchanged: output.content === theirs };
      }),
    );
    return { tip, outputs: outputs.filter((output) => !output.unchanged) };
  }

  function afterSubmit(result: SubmitResult, contents: { path: string; content: string }[]) {
    const next: EditorFiles = { ...files.value };
    for (const { path, content } of contents) {
      const file = next[path];
      if (!file) {
        continue;
      }
      const items = toItems(path, content);
      next[path] = { ...file, original: content, originalItems: items, items };
    }
    cancelTool();
    files.value = next;
    past.value = [];
    future.value = [];
    selectedUid.value = null;
    selectedVertex.value = null;
    baseSha.value = result.sha;
    discardSavedDraft();
    if (result.kind === 'pull-request' || result.kind === 'update') {
      proposal.value = {
        url: result.url,
        repo: result.repo,
        branch: result.branch,
        createdAt: proposal.value?.url === result.url ? proposal.value.createdAt : new Date().toISOString(),
        labels: [
          ...new Set([
            ...(proposal.value?.url === result.url ? proposal.value.labels : []),
            ...contents.map((c) => labelOf(c.path)),
          ]),
        ],
      };
    }
  }

  return {
    descriptors,
    status,
    loadError,
    baseSha,
    files,
    pageLinks,
    allLinks,
    currentPath,
    currentFile,
    selectedUid,
    selected,
    selectedVertex,
    mapZoom,
    tool,
    cutPreview,
    chooseTool,
    previewSplit,
    rerouteStart,
    draft,
    draftLegs,
    draftCoordinates,
    draftLength,
    busy,
    notice,
    issues,
    changedFiles,
    canUndo,
    canRedo,
    savedDraft,
    routingMode,
    glue,
    showOtherLines,
    token,
    viewer,
    expired,
    checkingToken,
    authError,
    connect,
    disconnect,
    expireToken,
    proposal,
    selectedAnalysis,
    osm,
    showOsm,
    showOsmRoute,
    focusRequest,
    focusOn,
    notify,
    load,
    discardSavedDraft,
    undo,
    redo,
    cancelTool,
    selectLine,
    selectSection,
    selectVertex,
    updateSelectedProperties,
    moveSelectedVertex,
    insertSelectedVertex,
    deleteSelectedVertex,
    splitSelected,
    deleteSelected,
    startDraw,
    addWaypoint,
    moveWaypoint,
    removeLastWaypoint,
    finishDraw,
    startReroute,
    pickRerouteVertex,
    snapSelected,
    analyse,
    prepareSubmission,
    afterSubmit,
  };
}

export type EditorStore = ReturnType<typeof createEditorStore>;

const EDITOR_STORE: InjectionKey<EditorStore> = Symbol('editor-store');

export function provideEditorStore(store: EditorStore) {
  provide(EDITOR_STORE, store);
}

export function useEditorStore(): EditorStore {
  const store = inject(EDITOR_STORE);
  if (!store) {
    throw new Error('Editor store not provided');
  }
  return store;
}
