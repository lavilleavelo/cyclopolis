<template>
  <div class="space-y-3 text-sm">
    <p v-if="store.expired.value" role="status" class="rounded-md bg-amber-50 p-3 text-amber-900">
      GitHub a refusé le jeton enregistré. Vos modifications sont conservées. Connectez-vous à nouveau pour les
      proposer.
    </p>
    <p v-if="viewer" class="flex items-center gap-2">
      <img :src="viewer.avatarUrl" alt="" class="h-7 w-7 rounded-full" />
      Connecté en tant que <strong>{{ viewer.login }}</strong>
    </p>
    <p v-else>Vous pouvez modifier la carte sans compte. Pour publier depuis l’éditeur, utilisez un jeton GitHub.</p>
    <ol class="list-decimal space-y-1 pl-5">
      <li>
        <a :href="TOKEN_CREATION_URL" target="_blank" rel="noopener" class="font-medium text-lvv-blue-600 underline"
          >Créer un jeton sur GitHub</a
        >
        avec « public_repo » coché.
      </li>
      <li>Choisissez une durée, cliquez sur « Generate token » puis copiez le jeton ici.</li>
    </ol>
    <form class="flex gap-2" @submit.prevent="connect">
      <input
        v-model="input"
        type="password"
        aria-label="Jeton GitHub"
        autocomplete="off"
        placeholder="ghp_…"
        class="min-w-0 flex-1 rounded-md border border-gray-300 px-3 py-1.5"
      />
      <button
        type="submit"
        class="rounded-md bg-lvv-blue-600 px-4 py-2 font-medium text-white disabled:opacity-40"
        :disabled="!input.trim() || store.checkingToken.value"
      >
        {{ store.checkingToken.value ? 'Connexion…' : viewer ? 'Remplacer le jeton' : 'Se connecter' }}
      </button>
    </form>
    <p v-if="store.authError.value" role="alert" class="text-red-800">{{ store.authError.value }}</p>
    <p class="text-xs text-gray-600">Le jeton reste dans ce navigateur jusqu’à la déconnexion. Ne le partagez pas.</p>
    <button
      v-if="store.token.value"
      type="button"
      class="font-medium text-lvv-blue-600 underline"
      @click="store.disconnect()"
    >
      Se déconnecter
    </button>
  </div>
</template>
<script setup lang="ts">
import { TOKEN_CREATION_URL } from '~/helpers/editor/github';

const emit = defineEmits<{ connected: [] }>();
const store = useEditorStore();
const viewer = store.viewer;
const input = ref('');
async function connect() {
  if (await store.connect(input.value.trim())) {
    input.value = '';
    emit('connected');
  }
}
</script>
