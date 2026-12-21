import { defineConfig } from 'vite';

export default defineConfig({
  base: './',

  define: {
    CESIUM_BASE_URL: JSON.stringify('./cesiumStatic/'),
  },

  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        dashboard: 'dashboard.html',
      },
    },
  },
});