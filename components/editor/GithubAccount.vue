<template>
  <button
    type="button"
    :title="label"
    :aria-label="label"
    class="flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm font-medium hover:bg-gray-50"
    :class="expired ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-gray-200 text-gray-800'"
    @click="open = true"
  >
    <img v-if="viewer?.avatarUrl" :src="viewer.avatarUrl" alt="" class="h-5 w-5 rounded-full" />
    <Icon v-else :name="expired ? 'mdi:alert-circle-outline' : 'mdi:github'" class="h-5 w-5" />
    <span class="hidden max-w-44 truncate xl:block">{{ label }}</span>
  </button>
  <EditorModal :open="open" title="Connexion à GitHub" @close="open = false">
    <EditorGithubConnection @connected="open = false" />
  </EditorModal>
</template>
<script setup lang="ts">
const open = defineModel<boolean>({ required: true });
const store = useEditorStore();
const { viewer, expired } = store;
const label = computed(
  () =>
    viewer.value?.login ??
    (expired.value ? 'Se reconnecter' : store.checkingToken.value ? 'Connexion…' : 'Se connecter à GitHub'),
);
</script>
