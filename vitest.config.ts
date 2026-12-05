import { defineConfig } from 'vitest/config';

// Samostatný config — testy nepotřebují dev server ani pluginy z vite.config.ts.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
