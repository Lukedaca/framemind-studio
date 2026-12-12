import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
    return {
      // Dev server slouží jen vývoji a smoke testům; aplikace je desktopová (Tauri).
      server: {
        port: 3000,
        host: '127.0.0.1',
      },
      // Náhled desktopového buildu (dist-desktop) pro snímky rozhraní.
      preview: {
        host: '127.0.0.1',
      },
      optimizeDeps: { exclude: ['libraw-wasm'] },
      worker: { format: 'es' as const },
      plugins: [
        react(),
      ],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
        // WebView2 CSP permits fonts from local files, including small subsets.
        assetsInlineLimit: 0,
        sourcemap: false,
        rollupOptions: {
          output: {
            manualChunks: {
              vendor: ['react', 'react-dom'],
              motion: ['framer-motion'],
            },
          },
        },
      },
    };
});
