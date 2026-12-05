import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig(() => {
    return {
      // Cross-origin izolace odemyká SharedArrayBuffer → vícevláknový WASM pro
      // lokální retuš (LaMa na jednom vlákně běží několikrát déle). Dev server
      // slouží jen vývoji a smoke testům; aplikace je desktopová (Tauri).
      server: {
        port: 3000,
        host: '127.0.0.1',
        headers: ISOLATION_HEADERS,
      },
      // Náhled desktopového buildu (dist-desktop) pro snímky rozhraní.
      preview: {
        host: '127.0.0.1',
        headers: ISOLATION_HEADERS,
      },
      optimizeDeps: { include: ['onnxruntime-web/webgpu', 'onnxruntime-web/wasm'] },
      plugins: [
        react(),
      ],
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      },
      build: {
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
