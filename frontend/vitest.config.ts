import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Whole-app tests (render <App />, type with user-event) are slow when files run in parallel.
    testTimeout: 15_000,
    // Browser tests (e2e/) run in Playwright: npm run e2e.
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
