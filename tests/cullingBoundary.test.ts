// @vitest-environment node
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('culling dependency boundary', () => {
  it('culling runs on its own code alone: no model, no network, no image upload', () => {
    const root = resolve(import.meta.dirname, '..');
    const visited = new Set<string>();
    const walk = (relative: string) => {
      const file = resolve(root, relative);
      if (visited.has(file)) return;
      visited.add(file);
      const source = readFileSync(file, 'utf8');
      // An SVG namespace is an identifier, not a request to an external host.
      const code = source.replaceAll('http://www.w3.org/2000/svg', '');
      const forbidden = code.match(/onnx|\.wasm|geminiService|@google\/genai|subjectDetection|faceDetection|tasteEngine|aiUsage|apiKey|mediapipe|https?:\/\/|XMLHttpRequest|WebSocket|sendBeacon/);
      expect(forbidden?.[0], relative).toBeUndefined();
      expect(code.match(/\bfetch\s*\(/)?.[0], relative).toBeUndefined();
      for (const match of source.matchAll(/(?:from\s+|import\s*\(|new URL\s*\()\s*['"]([^'"]+)['"]/g)) {
        if (!match[1].startsWith('.')) {
          // Desktop confirmation uses in-process IPC to a native dialog.
          const allowed = ['react', 'exifr', '@tauri-apps/api/core', '@tauri-apps/plugin-dialog'];
          expect(allowed).toContain(match[1]); continue;
        }
        const base = resolve(dirname(file), match[1].split('?')[0]);
        const dependency = [base, base + '.ts', base + '.tsx'].find(p => existsSync(p));
        expect(dependency, match[1]).toBeDefined();
        walk(dependency!);
      }
    };
    walk('components/CullingView.tsx'); walk('workers/culling.worker.ts');
    expect(visited.size).toBeGreaterThan(8);
  });
});
