<template>
  <div class="flex h-screen flex-col bg-gray-50 text-gray-900">
    <header class="z-20 flex h-14 shrink-0 items-center gap-3 border-b border-gray-200 bg-white px-3 sm:px-4">
      <NuxtLink to="/" class="shrink-0" title="Retour au site">
        <img
          src="https://cyclopolis.lavilleavelo.org/logo-cyclopolis-header.png"
          alt="Cyclopolis"
          class="hidden h-7 w-auto lg:block"
        />
      </NuxtLink>
      <span class="hidden h-6 w-px shrink-0 bg-gray-200 sm:block" />
      <div class="hidden shrink-0 items-center gap-2 lg:flex">
        <h1 class="hidden whitespace-nowrap text-sm font-semibold text-gray-900 xl:block">Éditeur des voies</h1>
        <span class="rounded-full bg-lvv-pink/10 px-2 py-0.5 text-xs font-semibold text-lvv-pink">2030</span>
      </div>
      <ClientOnly>
        <EditorLinePicker v-if="store.status.value === 'ready'" class="ml-1 min-w-0" />
      </ClientOnly>

      <div class="ml-auto flex shrink-0 items-center gap-2">
        <ClientOnly>
          <EditorGithubAccount v-model="accountOpen" />
          <a
            v-if="store.proposal.value"
            :href="store.proposal.value.url"
            target="_blank"
            rel="noopener"
            class="hidden items-center gap-1 rounded-full px-2 py-1 text-xs text-lvv-blue-600 hover:bg-lvv-blue-100 md:inline-flex"
            title="Votre dernière pull request sur GitHub"
          >
            <Icon name="mdi:source-pull" class="h-4 w-4" />
            <span class="hidden 2xl:inline">Ma pull request</span>
          </a>
          <span
            v-if="savedTime"
            class="hidden items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs text-green-800 md:inline-flex"
            title="Vos modifications restent sur cet ordinateur, même si vous fermez la page. Personne d’autre ne les voit tant que vous ne les proposez pas."
          >
            <Icon name="mdi:content-save-check-outline" class="h-4 w-4" />
            <span class="hidden 2xl:inline">Enregistré dans ce navigateur à</span>
            <span class="2xl:hidden">Enregistré à</span>
            {{ savedTime }}
          </span>
          <div class="flex items-center rounded-md border border-gray-200">
            <button
              type="button"
              :class="iconButton"
              title="Annuler (Ctrl+Z)"
              :disabled="!store.canUndo.value"
              @click="store.undo()"
            >
              <Icon name="mdi:undo" class="h-5 w-5" />
            </button>
            <span class="h-5 w-px bg-gray-200" />
            <button
              type="button"
              :class="iconButton"
              title="Rétablir (Ctrl+Maj+Z)"
              :disabled="!store.canRedo.value"
              @click="store.redo()"
            >
              <Icon name="mdi:redo" class="h-5 w-5" />
            </button>
          </div>
          <button
            type="button"
            class="rounded-md p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
            title="Aide"
            @click="helpOpen = true"
          >
            <Icon name="mdi:help-circle-outline" class="h-5 w-5" />
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-lvv-pink px-3 py-1.5 text-sm font-medium text-white shadow-sm hover:opacity-90 disabled:opacity-40"
            :disabled="store.status.value !== 'ready' || !!store.cutPreview.value || !!store.draft.value"
            title="Relire vos modifications avant de les proposer à l’équipe. Rien n’est publié à cette étape."
            @click="contributeOpen = true"
          >
            <Icon name="mdi:file-eye-outline" class="h-4 w-4" />
            Relire et proposer
            <span
              v-if="store.changedFiles.value.length > 0"
              class="rounded-full bg-white px-1.5 text-xs font-semibold text-lvv-pink"
              :title="`${store.changedFiles.value.length} voie(s) modifiée(s)`"
            >
              {{ store.changedFiles.value.length }}
            </span>
          </button>
        </ClientOnly>
      </div>
    </header>

    <ClientOnly>
      <div
        v-if="store.expired.value && !dismissed"
        class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-b border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
        role="status"
      >
        <span><strong>Connexion GitHub expirée ou refusée.</strong> Vous pouvez continuer à modifier la carte.</span>
        <button type="button" class="font-semibold underline" @click="accountOpen = true">Se reconnecter</button>
        <button type="button" class="hover:underline" @click="dismissed = true">Plus tard</button>
      </div>
      <div class="relative flex min-h-0 flex-1">
        <aside class="w-[22rem] shrink-0 overflow-hidden border-r border-gray-200 bg-white xl:w-96">
          <div v-if="store.status.value === 'ready'" class="h-full">
            <EditorDrawPanel v-if="store.tool.value === 'draw'" />
            <EditorSplitPanel v-else-if="store.cutPreview.value" />
            <EditorSectionPanel v-else-if="store.selected.value" />
            <EditorSectionList v-else />
          </div>
          <div v-else-if="store.status.value === 'error'" class="space-y-3 p-4 text-sm">
            <p class="font-medium text-red-800">Les voies n’ont pas pu être chargées depuis GitHub.</p>
            <p class="text-gray-700">{{ store.loadError.value }}</p>
            <button
              type="button"
              class="rounded-md bg-lvv-blue-600 px-3 py-1.5 text-white"
              @click="start(!!store.savedDraft.value)"
            >
              Réessayer
            </button>
            <button type="button" class="block text-lvv-blue-600 underline" @click="accountOpen = true">
              Gérer la connexion GitHub
            </button>
          </div>
          <div v-else class="flex items-center gap-2 p-4 text-sm text-gray-600">
            <Icon name="mdi:loading" class="h-5 w-5 animate-spin" />
            Chargement des voies depuis la branche 2030…
          </div>
        </aside>

        <main class="relative min-w-0 flex-1">
          <EditorMap />

          <div
            v-if="toolHint"
            class="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-gray-900/85 px-4 py-1.5 text-sm text-white shadow"
          >
            {{ toolHint }}
          </div>

          <EditorMapOptions />

          <div
            v-if="store.busy.value"
            class="absolute inset-x-0 top-14 z-20 mx-auto flex w-fit items-center gap-2 rounded-md bg-white px-4 py-2 text-sm shadow-lg"
          >
            <Icon name="mdi:loading" class="h-5 w-5 animate-spin text-lvv-blue-600" />
            {{ store.busy.value }}
          </div>

          <Transition
            enter-active-class="transition duration-200"
            enter-from-class="translate-y-2 opacity-0"
            leave-active-class="transition duration-150"
            leave-to-class="opacity-0"
          >
            <div
              v-if="store.notice.value"
              :key="store.notice.value.id"
              class="absolute bottom-20 left-1/2 z-20 flex max-w-lg -translate-x-1/2 items-start gap-2 rounded-md px-4 py-2 text-sm shadow-lg"
              :class="
                store.notice.value.tone === 'error'
                  ? 'bg-red-700 text-white'
                  : store.notice.value.tone === 'success'
                    ? 'bg-green-700 text-white'
                    : 'bg-gray-900 text-white'
              "
            >
              <span>{{ store.notice.value.text }}</span>
              <button
                type="button"
                class="opacity-70 hover:opacity-100"
                aria-label="Fermer"
                @click="store.notice.value = null"
              >
                <Icon name="mdi:close" class="h-4 w-4" />
              </button>
            </div>
          </Transition>
        </main>

        <div
          v-if="store.status.value === 'loading'"
          class="absolute inset-0 z-30 flex items-center justify-center bg-white/60"
        >
          <p class="flex items-center gap-2 rounded-md bg-white px-4 py-3 text-sm shadow">
            <Icon name="mdi:loading" class="h-5 w-5 animate-spin text-lvv-blue-600" />
            Chargement des voies depuis la branche 2030…
          </p>
        </div>
      </div>

      <EditorContributeDialog :open="contributeOpen" @close="contributeOpen = false" />
      <EditorHelpDialog :open="helpOpen" @close="helpOpen = false" />

      <EditorModal :open="restoreOpen" title="Reprendre votre travail ?" :closable="false">
        <div class="space-y-4 text-sm text-gray-800">
          <p>
            Ce navigateur a gardé des modifications que vous n’avez pas encore proposées, enregistrées le
            {{ savedAt }}.
          </p>
          <p v-if="savedLabels.length" class="text-gray-600">Elles portent sur {{ savedLabels.join(', ') }}.</p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="rounded-md bg-lvv-blue-600 px-4 py-2 font-medium text-white"
              @click="resume(true)"
            >
              Reprendre mes modifications
            </button>
            <button
              type="button"
              class="rounded-md border border-gray-300 px-4 py-2 hover:bg-gray-50"
              @click="resume(false)"
            >
              Les abandonner
            </button>
          </div>
        </div>
      </EditorModal>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { useEventListener } from '@vueuse/core';
import { createEditorStore, provideEditorStore } from '~/composables/useEditorStore';

definePageMeta({ layout: false, pageTransition: false });

useHead({
  title: 'Éditeur des voies - Cyclopolis',
  meta: [{ name: 'robots', content: 'noindex, nofollow' }],
});

const store = createEditorStore();
provideEditorStore(store);

const route = useRoute();
const router = useRouter();

const accountOpen = ref(false);
const dismissed = ref(false);
watch(store.expired, () => {
  dismissed.value = false;
});
const contributeOpen = ref(false);
const helpOpen = ref(false);
const restoreOpen = ref(false);

const iconButton =
  'p-1.5 text-gray-600 first:rounded-l-md last:rounded-r-md hover:bg-gray-100 disabled:opacity-30 disabled:hover:bg-transparent';

const savedAt = computed(() => {
  const saved = store.savedDraft.value?.savedAt;
  return saved
    ? new Date(saved).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
    : '';
});

const savedLabels = computed(() =>
  Object.keys(store.savedDraft.value?.files ?? {}).map(
    (path) => store.descriptors.find((descriptor) => descriptor.path === path)?.label ?? path,
  ),
);

const savedTime = computed(() => {
  const saved = store.savedDraft.value?.savedAt;
  if (store.changedFiles.value.length === 0 || !saved) {
    return null;
  }
  return new Date(saved).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
});

const toolHint = computed(() => {
  if (store.tool.value === 'draw') {
    return (store.draft.value?.waypoints.length ?? 0) === 0
      ? 'Cliquez sur la carte pour placer le départ'
      : 'Cliquez pour continuer, double-cliquez pour terminer';
  }
  if (store.tool.value === 'reroute') {
    return store.rerouteStart.value === null
      ? 'Cliquez sur le premier point de la partie à retracer'
      : 'Cliquez sur le dernier point de la partie à retracer';
  }
  return null;
});

function pathFromQuery(): string | null {
  const value = String(route.query.ligne ?? '').toLowerCase();
  if (!value) {
    return null;
  }
  const descriptor = store.descriptors.find(
    (candidate) =>
      (candidate.shortLabel && candidate.shortLabel.toLowerCase() === value) ||
      candidate.path.endsWith(`/${value}.json`) ||
      candidate.path.endsWith(`/ligne-${value}.json`),
  );
  return descriptor?.path ?? null;
}

async function start(restore = false) {
  await store.load({ restore, path: pathFromQuery() });
  if (store.currentPath.value) {
    store.focusOn({ path: store.currentPath.value });
  }
}

function resume(restore: boolean) {
  restoreOpen.value = false;
  if (!restore) {
    store.discardSavedDraft();
  }
  void start(restore);
}

onMounted(() => {
  if (store.savedDraft.value) {
    restoreOpen.value = true;
  } else {
    void start();
  }
});

watch(
  () => store.currentPath.value,
  (path) => {
    const descriptor = store.descriptors.find((candidate) => candidate.path === path);
    if (!descriptor || store.status.value !== 'ready') {
      return;
    }
    const ligne = descriptor.shortLabel
      ? descriptor.shortLabel.toLowerCase()
      : path!.split('/').at(-1)!.replace('.json', '');
    if (route.query.ligne !== ligne) {
      void router.replace({ query: { ...route.query, ligne } });
    }
  },
);

function isTyping(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  return !!element && (['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName) || element.isContentEditable);
}

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (
    event.cancelBubble ||
    accountOpen.value ||
    contributeOpen.value ||
    helpOpen.value ||
    restoreOpen.value ||
    (isTyping(event.target) && !(store.cutPreview.value && event.key === 'Escape'))
  ) {
    return;
  }
  if (store.cutPreview.value) {
    if (event.key === 'Escape') store.cancelTool();
    return;
  }
  const modifier = event.metaKey || event.ctrlKey;
  const key = event.key.toLowerCase();
  if (modifier && key === 'z') {
    event.preventDefault();
    if (event.shiftKey) {
      store.redo();
    } else {
      store.undo();
    }
    return;
  }
  if (modifier && key === 'y') {
    event.preventDefault();
    store.redo();
    return;
  }
  if (event.key === 'Escape') {
    if (store.tool.value !== 'select') {
      store.cancelTool();
    } else if (store.selectedVertex.value !== null) {
      store.selectVertex(null);
    } else {
      store.selectSection(null);
    }
    return;
  }
  if (event.key === 'Enter' && store.tool.value === 'draw') {
    event.preventDefault();
    void store.finishDraw();
    return;
  }
  if (event.key === 'Backspace' || event.key === 'Delete') {
    if (store.tool.value === 'draw') {
      event.preventDefault();
      store.removeLastWaypoint();
    } else if (store.tool.value === 'select' && store.selectedVertex.value !== null) {
      event.preventDefault();
      store.deleteSelectedVertex();
    }
  }
});
</script>
