import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: { port: 5290, strictPort: true },
  test: { include: ['test/**/*.test.ts'] },
});
