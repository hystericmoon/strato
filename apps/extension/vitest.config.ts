import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  // WxtVitest is built against the root vite; vitest bundles its own copy, hence the cast.
  plugins: [WxtVitest() as never],
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
