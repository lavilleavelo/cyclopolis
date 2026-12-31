import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const nuxtRequire = createRequire(createRequire(import.meta.url).resolve('nuxt/package.json'));

export default defineConfig({
  test: {
    environment: 'happy-dom',
    exclude: ['tests/e2e/**', 'node_modules/**', '**/worktrees/**'],
  },
  resolve: {
    alias: {
      // Use Nuxt’s Vue installation with pnpm’s isolated dependencies.
      vue: nuxtRequire.resolve('vue'),
      '~': fileURLToPath(new URL('./', import.meta.url)),
      '~~': fileURLToPath(new URL('./', import.meta.url)),
      '@': fileURLToPath(new URL('./', import.meta.url)),
      '@@': fileURLToPath(new URL('./', import.meta.url)),
    },
  },
});
