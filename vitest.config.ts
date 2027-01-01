import path from 'node:path';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig, defineProject } from 'vitest/config';

const dirname = import.meta.dirname;
const storybookUrl = process.env.SB_URL || 'http://localhost:6006';
// Use the modern transform in tests without changing the library's UMD dependencies.
const testOxc = { jsx: { runtime: 'automatic' } } as const;

export default defineConfig({
  root: dirname,
  test: {
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.d.ts',
        'src/**/*.types.ts',
        'src/**/*.stories.{ts,tsx}',
        'src/**/*.test.{ts,tsx}',
        'src/**/*.css',
        'src/**/*.testUtils.{ts,tsx}',
        'src/index.ts',
        'src/stories/**',
      ],
    },
    projects: [
      defineProject({
        oxc: testOxc,
        test: {
          exclude: ['tests/visual/**'],
          include: ['src/**/*.test.{ts,tsx}'],
          name: 'unit',
          environment: 'jsdom',
          globals: true,
          setupFiles: ['./src/SegmentedChoice/tests/SegmentedChoice.testUtils.tsx'],
        },
      }),
      {
        extends: true,
        oxc: testOxc,
        // Prebundle before the first story to avoid a mid-test Vite reload.
        optimizeDeps: { include: ['react/jsx-dev-runtime'] },
        plugins: [
          storybookTest({
            configDir: path.join(dirname, '.storybook'),
            storybookScript: 'pnpm storybook --ci --no-open -p 6006',
            storybookUrl,
            tags: {
              include: [],
            },
          }),
        ],
        test: {
          exclude: ['tests/visual/**'],
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
