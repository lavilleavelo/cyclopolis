<template>
  <Listbox :model-value="store.currentPath.value ?? ''" @update:model-value="select">
    <div class="relative">
      <ListboxButton
        class="flex w-60 items-center gap-2 rounded-md border border-gray-300 bg-white py-1 pl-1.5 pr-2 text-left text-sm hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-lvv-blue-600"
      >
        <EditorLineBadge v-if="current" :descriptor="current" />
        <span class="min-w-0 flex-1 truncate font-medium text-gray-900">{{
          current?.label ?? 'Choisir une voie'
        }}</span>
        <span
          v-if="current && changedPaths.has(current.path)"
          class="h-2 w-2 shrink-0 rounded-full bg-amber-500"
          title="Voie modifiée"
        />
        <Icon name="mdi:chevron-down" class="h-4 w-4 shrink-0 text-gray-400" />
      </ListboxButton>

      <ListboxOptions
        class="absolute left-0 z-30 mt-1 max-h-[70vh] w-72 overflow-auto rounded-md bg-white py-1 text-sm shadow-lg ring-1 ring-black/5 focus:outline-none"
      >
        <template v-for="group in groups" :key="group.category">
          <li class="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-gray-400 first:pt-1.5">
            {{ group.label }}
          </li>
          <ListboxOption
            v-for="descriptor in group.files"
            :key="descriptor.path"
            v-slot="{ active, selected }"
            :value="descriptor.path"
            as="template"
          >
            <li class="flex cursor-pointer items-center gap-2 px-3 py-1.5" :class="active ? 'bg-gray-100' : ''">
              <EditorLineBadge :descriptor="descriptor" />
              <span class="flex-1 truncate" :class="selected ? 'font-semibold text-gray-900' : 'text-gray-700'">
                {{ descriptor.label }}
              </span>
              <span v-if="changedPaths.has(descriptor.path)" class="rounded bg-amber-100 px-1.5 text-xs text-amber-800">
                modifiée
              </span>
              <Icon v-if="selected" name="mdi:check" class="h-4 w-4 shrink-0 text-lvv-blue-600" />
            </li>
          </ListboxOption>
        </template>
      </ListboxOptions>
    </div>
  </Listbox>
</template>

<script setup lang="ts">
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/vue';
import { CATEGORY_LABELS } from '~/helpers/editor/files';

const store = useEditorStore();

const groups = computed(() =>
  (['main', 'secondary', 'other'] as const).map((category) => ({
    category,
    label: CATEGORY_LABELS[category],
    files: store.descriptors.filter((descriptor) => descriptor.category === category),
  })),
);

const changedPaths = computed(() => new Set(store.changedFiles.value.map((file) => file.path)));

const current = computed(() => store.descriptors.find((descriptor) => descriptor.path === store.currentPath.value));

function select(path: string) {
  store.selectLine(path);
  store.focusOn({ path });
}
</script>
