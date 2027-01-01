import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: [
        'src/shared/**/*.ts',
        'src/core/**/*.ts',
        'src/storage/**/*.ts',
        'src/platform/windows/*-parser.ts',
        'src/platform/artwork/**/*.ts',
      ],
      exclude: ['src/**/*.d.ts', 'src/**/index.ts'],
      thresholds: {
        'src/core/**/*.ts': {
          lines: 85,
          functions: 85,
          branches: 85,
          statements: 85,
        },
        'src/storage/**/*.ts': {
          lines: 80,
          functions: 80,
          branches: 80,
          statements: 80,
        },
        'src/platform/windows/*-parser.ts': {
          lines: 85,
          functions: 85,
          branches: 80,
          statements: 85,
        },
        'src/platform/artwork/**/*.ts': {
          lines: 75,
          functions: 75,
          branches: 65,
          statements: 75,
        },
      },
    },
  },
});
