<template>
  <EditorModal
    :open="open"
    title="Relire et proposer mes modifications"
    wide
    :closable="phase !== 'sending'"
    @close="close"
  >
    <div class="space-y-5 text-sm text-gray-800">
      <div v-if="phase === 'done' && result" class="space-y-3">
        <p class="flex items-center gap-2 text-base font-medium text-green-800">
          <Icon name="mdi:check-circle" class="h-6 w-6" />
          {{ resultTitle }}
        </p>
        <p>{{ resultText }}</p>
        <a
          :href="result.url"
          target="_blank"
          rel="noopener"
          class="inline-flex items-center gap-1 font-medium text-lvv-blue-600 hover:underline"
        >
          {{ result.kind === 'push' ? 'Voir la modification sur GitHub' : 'Voir la proposition sur GitHub' }}
          <Icon name="mdi:open-in-new" class="h-4 w-4" />
        </a>
        <div class="pt-2">
          <button type="button" :class="primaryButton" @click="close">Continuer à modifier</button>
        </div>
      </div>

      <template v-else>
        <p v-if="changes.length === 0" class="text-gray-600">Vous n’avez encore rien modifié.</p>

        <section v-else class="space-y-3">
          <div class="flex items-center justify-between gap-3">
            <h3 class="font-semibold text-gray-900">Vos modifications</h3>
            <button
              v-if="changes.length > 1"
              type="button"
              class="text-xs text-lvv-blue-600 hover:underline"
              @click="toggleAll"
            >
              {{ allOpen ? 'Tout replier' : 'Tout déplier' }}
            </button>
          </div>
          <div v-for="change in changes" :key="change.path" class="rounded-md border border-gray-200">
            <button
              type="button"
              class="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-gray-50"
              :aria-expanded="openDiffs.has(change.path)"
              @click="toggleDiff(change.path)"
            >
              <Icon
                :name="openDiffs.has(change.path) ? 'mdi:chevron-down' : 'mdi:chevron-right'"
                class="h-5 w-5 shrink-0 text-gray-500"
              />
              <span class="font-medium">{{ change.label }}</span>
              <span class="text-gray-500">{{ change.summary }}</span>
            </button>
            <div v-if="openDiffs.has(change.path)" class="space-y-2 border-t border-gray-200 px-3 py-2">
              <ul class="space-y-0.5 text-gray-700">
                <li v-if="change.added.length">
                  <span class="text-green-700">Ajouté</span> {{ change.added.join(', ') }}
                </li>
                <li v-if="change.modified.length">
                  <span class="text-amber-700">Modifié</span> {{ change.modified.join(', ') }}
                </li>
                <li v-if="change.removed.length">
                  <span class="text-red-700">Supprimé</span> {{ change.removed.join(', ') }}
                </li>
              </ul>
              <EditorDiffView :path="change.path" :before="change.before" :after="change.after" />
            </div>
          </div>
        </section>

        <section v-if="blocking.length > 0" class="space-y-2 rounded-md bg-red-50 px-3 py-3">
          <h3 class="font-semibold text-red-800">À corriger avant de proposer</h3>
          <ul class="space-y-1">
            <li v-for="(issue, index) in blocking" :key="index" class="flex items-start justify-between gap-3">
              <span>
                <span class="font-medium">{{ issue.section }}</span> ({{ issue.label }}). {{ issue.message }}
              </span>
              <button type="button" class="shrink-0 text-lvv-blue-600 hover:underline" @click="show(issue.uid)">
                Voir
              </button>
            </li>
          </ul>
        </section>

        <section v-if="warnings.length > 0" class="space-y-2 rounded-md bg-amber-50 px-3 py-3">
          <h3 class="font-semibold text-amber-900">À vérifier</h3>
          <ul class="space-y-1">
            <li v-for="(issue, index) in warnings" :key="index" class="flex items-start justify-between gap-3">
              <span>
                <span class="font-medium">{{ issue.section }}</span> ({{ issue.label }}). {{ issue.message }}
              </span>
              <button type="button" class="shrink-0 text-lvv-blue-600 hover:underline" @click="show(issue.uid)">
                Voir
              </button>
            </li>
          </ul>
        </section>

        <section v-if="changes.length > 0 && blocking.length === 0" class="space-y-4">
          <div class="flex gap-1 border-b border-gray-200">
            <button
              v-for="tab in TABS"
              :key="tab.id"
              type="button"
              class="-mb-px border-b-2 px-3 py-2 font-medium"
              :class="
                activeTab === tab.id
                  ? 'border-lvv-blue-600 text-lvv-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-800'
              "
              @click="activeTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>

          <div v-if="activeTab === 'github'" class="space-y-4">
            <div v-if="!viewer" class="space-y-3">
              <p>
                Le code et les données de Cyclopolis sont rangés sur GitHub. Pour proposer vos modifications depuis
                l’éditeur, il faut un compte GitHub gratuit et une clé d’accès, appelée jeton.
              </p>
              <ol class="list-decimal space-y-1.5 pl-5">
                <li>
                  Créez un compte sur
                  <a href="https://github.com/signup" target="_blank" rel="noopener" class="text-lvv-blue-600 underline"
                    >github.com</a
                  >
                  si vous n’en avez pas.
                </li>
                <li>
                  <a :href="TOKEN_CREATION_URL" target="_blank" rel="noopener" class="text-lvv-blue-600 underline">
                    Ouvrez cette page de GitHub</a
                  >. La case « public_repo » est déjà cochée. Choisissez une durée de validité, puis cliquez sur «
                  Generate token » tout en bas.
                </li>
                <li>Copiez le jeton affiché, qui commence par ghp_, et collez-le ci-dessous.</li>
              </ol>
              <form class="flex gap-2" @submit.prevent="connect">
                <input
                  v-model="tokenInput"
                  type="password"
                  autocomplete="off"
                  placeholder="ghp_…"
                  class="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-1.5"
                />
                <button type="submit" :class="primaryButton" :disabled="!tokenInput.trim() || connecting">
                  {{ connecting ? 'Connexion…' : 'Se connecter' }}
                </button>
              </form>
              <p class="text-xs text-gray-500">
                Le jeton reste enregistré dans ce navigateur. Il sert uniquement à déposer vos propositions sur GitHub.
                Vous pouvez le supprimer à tout moment.
              </p>
            </div>

            <div v-else class="space-y-4">
              <div class="flex items-center gap-3">
                <img :src="viewer.avatarUrl" alt="" class="h-8 w-8 rounded-full" />
                <p class="flex-1">
                  Connecté à GitHub en tant que <span class="font-medium">{{ viewer.login }}</span>
                </p>
                <button type="button" class="text-xs text-gray-500 hover:underline" @click="disconnect">
                  Se déconnecter
                </button>
              </div>

              <fieldset class="space-y-2">
                <legend class="mb-1 font-medium text-gray-900">Comment publier ?</legend>
                <label
                  v-for="option in targetOptions"
                  :key="option.id"
                  class="flex cursor-pointer gap-3 rounded-md border px-3 py-2"
                  :class="targetKind === option.id ? 'border-lvv-blue-600 bg-lvv-blue-100' : 'border-gray-200'"
                >
                  <input v-model="targetKind" type="radio" :value="option.id" class="mt-1" />
                  <span>
                    <span class="font-medium">{{ option.label }}</span>
                    <span class="block text-gray-600">{{ option.description }}</span>
                  </span>
                </label>
              </fieldset>

              <label v-if="targetKind === 'pull-request'" class="block">
                <span class="font-medium text-gray-900">Titre de la proposition</span>
                <input v-model="title" type="text" class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5" />
              </label>
              <label class="block">
                <span class="font-medium text-gray-900">Un mot pour l’équipe (facultatif)</span>
                <textarea
                  v-model="message"
                  rows="3"
                  class="mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5"
                  placeholder="Par exemple, la source de l’information : délibération, article de presse, visite sur place…"
                />
              </label>

              <div v-if="phase === 'confirm'" class="space-y-2 rounded-md bg-amber-50 px-3 py-3">
                <p class="font-medium text-amber-900">Quelqu’un a modifié les mêmes tronçons que vous entre-temps.</p>
                <p>Si vous continuez, votre version remplace la sienne pour {{ conflicts.join(', ') }}.</p>
                <div class="flex gap-2">
                  <button type="button" :class="primaryButton" @click="send(true)">Proposer quand même</button>
                  <button type="button" :class="secondaryButton" @click="phase = 'idle'">Annuler</button>
                </div>
              </div>

              <div v-else-if="phase === 'sending' || phase === 'preparing'" class="space-y-1">
                <p v-for="item in visibleSteps" :key="item.id" class="flex items-center gap-2">
                  <Icon
                    :name="
                      item.state === 'done' ? 'mdi:check' : item.state === 'active' ? 'mdi:loading' : 'mdi:circle-small'
                    "
                    class="h-4 w-4"
                    :class="item.state === 'active' ? 'animate-spin text-lvv-blue-600' : 'text-gray-500'"
                  />
                  {{ item.label }}
                </p>
              </div>

              <button v-else type="button" :class="primaryButton" @click="send(false)">
                {{ targetKind === 'push' ? 'Publier sur la branche 2030' : 'Proposer à l’équipe' }}
              </button>
            </div>

            <p v-if="error" class="rounded-md bg-red-50 px-3 py-2 text-red-800">{{ error }}</p>
          </div>

          <div v-else class="space-y-3">
            <p>Sans jeton, vous pouvez télécharger les fichiers modifiés et les déposer vous-même sur GitHub.</p>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="change in changes"
                :key="change.path"
                type="button"
                :class="secondaryButton"
                @click="download(change.path)"
              >
                <Icon name="mdi:download" class="h-4 w-4" />
                {{ fileName(change.path) }}
              </button>
            </div>
            <p class="text-gray-600">
              Ouvrez
              <a :href="uploadUrl" target="_blank" rel="noopener" class="text-lvv-blue-600 underline">
                le dossier des voies sur la branche 2030</a
              >, glissez les fichiers dans la page puis cliquez sur « Propose changes ». GitHub prépare alors une
              proposition pour l’équipe.
            </p>
          </div>
        </section>
      </template>
    </div>
  </EditorModal>
</template>

<script setup lang="ts">
import { fileOutput } from '~/composables/useEditorStore';
import {
  fetchPullRequestState,
  fetchViewer,
  REPOSITORY,
  REPOSITORY_URL,
  type SubmitResult,
  type SubmitStep,
  type SubmitTarget,
  submitChanges,
  TOKEN_CREATION_URL,
  type Viewer,
} from '~/helpers/editor/github';
import { describeChanges, findSection } from '~/helpers/editor/operations';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();

const store = useEditorStore();

const TABS = [
  { id: 'github', label: 'Proposer depuis l’éditeur' },
  { id: 'download', label: 'Déposer les fichiers à la main' },
] as const;

const primaryButton =
  'inline-flex items-center gap-1.5 rounded-md bg-lvv-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-lvv-blue-500 disabled:opacity-40';
const secondaryButton =
  'inline-flex items-center gap-1.5 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm hover:bg-gray-50';

const activeTab = ref<(typeof TABS)[number]['id']>('github');
const viewer = shallowRef<Viewer | null>(null);
const tokenInput = ref('');
const connecting = ref(false);
const targetKind = ref<SubmitTarget['kind']>('pull-request');
const proposalOpen = ref(false);
const title = ref('');
const message = ref('');
const phase = ref<'idle' | 'preparing' | 'confirm' | 'sending' | 'done'>('idle');
const step = ref<SubmitStep | 'prepare'>('prepare');
const error = ref<string | null>(null);
const conflicts = ref<string[]>([]);
const result = shallowRef<SubmitResult | null>(null);

const uploadUrl = `${REPOSITORY_URL}/upload/${REPOSITORY.branch}/content/voies-cyclables`;

const openDiffs = ref(new Set<string>());

const changes = computed(() =>
  store.changedFiles.value
    .map((file) => ({
      path: file.path,
      label: file.label,
      before: file.original,
      after: fileOutput(file).content,
      ...describeChanges(file),
    }))
    .map((change) => ({ ...change, summary: summarize(change) })),
);

function plural(count: number, word: string): string {
  return `${count} ${word}${count > 1 ? 's' : ''}`;
}

function summarize(change: { added: string[]; modified: string[]; removed: string[] }): string {
  const parts = [
    change.added.length ? plural(change.added.length, 'ajouté') : null,
    change.modified.length ? plural(change.modified.length, 'modifié') : null,
    change.removed.length ? plural(change.removed.length, 'supprimé') : null,
  ].filter(Boolean);
  return parts.length > 0 ? `· ${parts.join(', ')}` : '· mise en forme du fichier';
}

const allOpen = computed(() => changes.value.every((change) => openDiffs.value.has(change.path)));

function toggleAll() {
  openDiffs.value = allOpen.value ? new Set() : new Set(changes.value.map((change) => change.path));
}

function toggleDiff(path: string) {
  const next = new Set(openDiffs.value);
  if (next.has(path)) {
    next.delete(path);
  } else {
    next.add(path);
  }
  openDiffs.value = next;
}

const issueRows = computed(() =>
  store.issues.value
    .filter((issue) => issue.changed)
    .map((issue) => ({
      ...issue,
      label: store.files.value[issue.path]?.label ?? issue.path,
      section: findSection(store.files.value, issue.uid)?.feature.properties.name || 'Sans nom',
    })),
);
const blocking = computed(() => issueRows.value.filter((issue) => issue.level === 'error'));
const warnings = computed(() => issueRows.value.filter((issue) => issue.level === 'warning'));

const targetOptions = computed(() => {
  const options: { id: SubmitTarget['kind']; label: string; description: string }[] = [];
  if (store.proposal.value && proposalOpen.value) {
    options.push({
      id: 'update',
      label: 'Ajouter à ma proposition en cours',
      description:
        'Ces changements rejoignent la proposition que vous avez déjà faite et que l’équipe n’a pas encore relue.',
    });
  }
  options.push({
    id: 'pull-request',
    label: 'Proposer à l’équipe',
    description: 'Une personne de l’équipe relit vos changements avant de les publier sur la carte 2030.',
  });
  if (viewer.value?.canPush) {
    options.push({
      id: 'push',
      label: 'Publier directement sur la branche 2030',
      description: 'Vos changements sont en ligne tout de suite, sans relecture.',
    });
  }
  return options;
});

const SUBMIT_STEPS: { id: SubmitStep | 'prepare'; label: string }[] = [
  { id: 'prepare', label: 'Lecture de la dernière version sur GitHub' },
  { id: 'fork', label: 'Copie du dépôt sur votre compte' },
  { id: 'commit', label: 'Enregistrement des fichiers' },
  { id: 'publish', label: 'Publication' },
];

const visibleSteps = computed(() => {
  const steps = SUBMIT_STEPS.filter((candidate) => candidate.id !== 'fork' || !viewer.value?.canPush);
  const activeIndex = steps.findIndex((candidate) => candidate.id === step.value);
  return steps.map((candidate, index) => ({
    ...candidate,
    state: index < activeIndex ? 'done' : index === activeIndex ? 'active' : 'todo',
  }));
});

const resultTitle = computed(() => {
  if (result.value?.kind === 'push') {
    return 'Publié sur la branche 2030.';
  }
  return result.value?.kind === 'update' ? 'Proposition mise à jour.' : 'Proposition déposée.';
});

const resultText = computed(() => {
  if (result.value?.kind === 'push') {
    return 'La carte 2030 affichera ces changements dès la prochaine mise à jour du site.';
  }
  return 'Une personne de l’équipe va relire vos changements. Vous pouvez suivre la discussion sur GitHub. Si vous continuez à modifier, vous pourrez ajouter ces nouveaux changements à la même proposition.';
});

function defaultTitle(): string {
  const labels = changes.value.map((change) => change.label);
  return `Mise à jour de ${labels.length > 1 ? `${labels.slice(0, -1).join(', ')} et ${labels.at(-1)}` : labels[0]}`;
}

watch(
  () => props.open,
  async (open) => {
    if (!open) {
      return;
    }
    error.value = null;
    openDiffs.value = new Set();
    if (phase.value === 'done') {
      phase.value = 'idle';
      result.value = null;
    }
    title.value = defaultTitle();
    if (store.proposal.value) {
      const state = await fetchPullRequestState(store.proposal.value.url);
      proposalOpen.value = state === 'open';
      if (state === 'merged' || state === 'closed') {
        store.proposal.value = null;
      }
    } else {
      proposalOpen.value = false;
    }
    if (store.token.value && !viewer.value) {
      await loadViewer(store.token.value);
    }
    targetKind.value = targetOptions.value[0]!.id;
  },
);

async function loadViewer(token: string) {
  try {
    viewer.value = await fetchViewer(token);
    return true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause);
    viewer.value = null;
    return false;
  }
}

async function connect() {
  connecting.value = true;
  error.value = null;
  const token = tokenInput.value.trim();
  if (await loadViewer(token)) {
    store.token.value = token;
    tokenInput.value = '';
    targetKind.value = targetOptions.value[0]!.id;
  }
  connecting.value = false;
}

function disconnect() {
  store.token.value = '';
  viewer.value = null;
}

function buildBody(): string {
  const lines = ['Modifications préparées avec l’éditeur de Cyclopolis.', ''];
  if (message.value.trim()) {
    lines.push(message.value.trim(), '');
  }
  for (const change of changes.value) {
    lines.push(`### ${change.label}`);
    if (change.added.length) {
      lines.push(`- Ajouté : ${change.added.join(', ')}`);
    }
    if (change.modified.length) {
      lines.push(`- Modifié : ${change.modified.join(', ')}`);
    }
    if (change.removed.length) {
      lines.push(`- Supprimé : ${change.removed.join(', ')}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function currentTarget(): SubmitTarget {
  if (targetKind.value === 'update' && store.proposal.value) {
    const { repo, branch, url } = store.proposal.value;
    return { kind: 'update', repo, branch, url };
  }
  return targetKind.value === 'push' ? { kind: 'push' } : { kind: 'pull-request' };
}

async function send(force: boolean) {
  if (!viewer.value) {
    return;
  }
  error.value = null;
  phase.value = 'preparing';
  step.value = 'prepare';
  try {
    const target = currentTarget();
    const prepared = await store.prepareSubmission(target);
    if (prepared.outputs.length === 0) {
      error.value = 'Ces changements sont déjà sur GitHub. Il n’y a rien à proposer.';
      phase.value = 'idle';
      return;
    }
    const found = prepared.outputs.flatMap((output) => output.conflicts.map((name) => `${output.label} (${name})`));
    if (found.length > 0 && !force) {
      conflicts.value = found;
      phase.value = 'confirm';
      return;
    }
    phase.value = 'sending';
    const labels = prepared.outputs.map((output) => output.label);
    const submitted = await submitChanges({
      token: store.token.value,
      viewer: viewer.value,
      target,
      tip: prepared.tip,
      files: prepared.outputs.map((output) => ({ path: output.path, content: output.content })),
      commitMessage: `Mise à jour de ${labels.join(', ')} avec l’éditeur`,
      title: title.value.trim() || defaultTitle(),
      body: buildBody(),
      onStep: (current) => {
        step.value = current;
      },
    });
    store.afterSubmit(submitted, prepared.outputs);
    result.value = submitted;
    phase.value = 'done';
    message.value = '';
  } catch (cause) {
    const text = cause instanceof Error ? cause.message : String(cause);
    error.value = /422/.test(text)
      ? `${text} Quelqu’un a peut-être publié en même temps que vous. Réessayez dans un instant.`
      : text;
    phase.value = 'idle';
  }
}

function fileName(path: string): string {
  return path.split('/').at(-1)!;
}

function download(path: string) {
  const file = store.files.value[path];
  if (!file) {
    return;
  }
  const blob = new Blob([fileOutput(file).content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(path);
  link.click();
  URL.revokeObjectURL(url);
}

function show(uid: string) {
  store.selectSection(uid);
  store.focusOn({ uid });
  close();
}

function close() {
  if (phase.value === 'confirm') {
    phase.value = 'idle';
  }
  emit('close');
}
</script>
