import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, effectScope, nextTick, ref, shallowRef, watch } from 'vue';
import { createEditorStore } from '~/composables/useEditorStore';
import { GitHubError } from '~/helpers/editor/github';

const tokenKey = 'cyclopolis-editor-github-token';
const draftKey = 'cyclopolis-editor-draft';

describe('Editor store', () => {
  let scope: ReturnType<typeof effectScope>;
  beforeEach(() => {
    vi.useFakeTimers();
    scope = effectScope();
    const imports = {
      ref,
      shallowRef,
      computed,
      watch,
      onMounted: (fn: () => void) => fn(),
      useRuntimeConfig: () => ({ public: { counterStatsApiUrl: '' } }),
    };
    for (const [name, value] of Object.entries(imports)) vi.stubGlobal(name, value);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith('https://api.github.com')) {
          const auth = new Headers(init?.headers).get('Authorization');
          if (auth === 'Bearer expired') return new Response('{}', { status: 401 });
          if (auth === 'Bearer limited') return new Response('{}', { status: 403 });
          return Response.json({ login: 'test', avatar_url: '', permissions: { push: true } });
        }
        if (url.startsWith('/api/')) return Response.json({ elements: [] });
        if (url.endsWith('.md')) return new Response('# Page');
        const line = Number(url.match(/ligne-([15])\.json$/)?.[1]);
        return Response.json({
          type: 'FeatureCollection',
          features: line
            ? [
                {
                  type: 'Feature',
                  properties: {
                    name: 'Commun',
                    line,
                    id: 'shared',
                    type: 'bidirectionnelle',
                    status: 'wip',
                    quality: 'satisfactory',
                    link: '/voie-lyonnaise-' + line,
                  },
                  geometry: {
                    type: 'LineString',
                    coordinates: [
                      [4.8, 45.7],
                      [4.82, 45.7],
                    ],
                  },
                },
              ]
            : [],
        });
      }),
    );
  });
  afterEach(() => {
    scope.stop();
    vi.useRealTimers();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('loads public files and keeps the saved draft when a stored token expires', async () => {
    localStorage.setItem(tokenKey, 'expired');
    const path = 'content/voies-cyclables/ligne-1.json';
    const file = { original: '{"type":"FeatureCollection","features":[]}', items: [] };
    const store = scope.run(createEditorStore)!;
    store.savedDraft.value = { version: 1, savedAt: '2026-12-31', files: { [path]: file } };
    localStorage.setItem(draftKey, JSON.stringify(store.savedDraft.value));
    await store.load({ restore: true });
    expect(store.status.value).toBe('ready');
    expect(store.expired.value).toBe(true);
    expect(store.token.value).toBe('');
    expect(localStorage.getItem(tokenKey)).toBeFalsy();
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toEqual(store.savedDraft.value);
    expect(store.viewer.value).toBeNull();
    expect(await store.connect('valid')).toBe(true);
    expect(store.viewer.value?.login).toBe('test');
    expect(store.expired.value).toBe(false);
  });

  it('keeps the active account on a rejected replacement, a stale response or a permission error', async () => {
    const store = scope.run(createEditorStore)!;
    await store.connect('valid');
    expect(await store.connect('expired')).toBe(false);
    expect(store.expireToken(new GitHubError('old', 401), 'old')).toBe(false);
    expect(store.expireToken(new GitHubError('limited', 403), 'valid')).toBe(false);
    expect(store.token.value).toBe('valid');
    expect(store.viewer.value?.login).toBe('test');
    expect(store.expireToken(new GitHubError('expired', 401), 'valid')).toBe(true);
    expect(store.viewer.value).toBeNull();
    expect(store.expired.value).toBe(true);
  });

  it('previews without writing, saves both halves together, and undoes the entire split', async () => {
    const store = scope.run(createEditorStore)!;
    await store.load({});
    store.selectSection(store.currentFile.value!.items[0]!.uid);
    store.previewSplit({ index: 1, point: [4.81, 45.7] });
    expect(store.cutPreview.value).toHaveLength(2);
    expect(store.changedFiles.value).toHaveLength(0);
    store.splitSelected(['Ouest', 'Est'], true);
    expect(store.changedFiles.value).toHaveLength(2);
    await nextTick();
    await vi.advanceTimersByTimeAsync(900);
    expect(Object.keys(JSON.parse(localStorage.getItem(draftKey)!).files)).toHaveLength(2);
    store.undo();
    expect(store.changedFiles.value).toHaveLength(0);
    store.redo();
    expect(store.changedFiles.value).toHaveLength(2);
  });

  it('does not disconnect on a rate limit', async () => {
    localStorage.setItem(tokenKey, 'limited');
    const store = scope.run(createEditorStore)!;
    await store.load({});
    expect(store.status.value).toBe('ready');
    expect(store.token.value).toBe('limited');
    expect(store.expired.value).toBe(false);
  });
});
