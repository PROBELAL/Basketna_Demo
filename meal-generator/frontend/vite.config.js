import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves this project below /<repository-name>/.
  base: '/Basketna_Demo/',
  plugins: [react()],
  server: {
    port: 5173,
    // Keep the local development proxy; production uses VITE_API_BASE_URL.
    proxy: { '/api': 'http://localhost:5000' },
  },
});
