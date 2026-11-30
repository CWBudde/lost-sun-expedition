import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    sourcemap: true,
    rolldownOptions: { input: { main: 'index.html', renderDev: 'render-dev.html' } },
  },
  server: { host: true },
});
