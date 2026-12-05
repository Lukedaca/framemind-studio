// Výpočet výplně mimo hlavní vlákno — okno editoru mezitím reaguje.
import { fillHole } from '../utils/patchFill';

interface FillRequest {
  id: number;
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  hole: Uint8Array;
  seed: number;
}

self.onmessage = (event: MessageEvent<FillRequest>) => {
  const { id, rgba, width, height, hole, seed } = event.data;
  try {
    const started = performance.now();
    const result = fillHole(rgba, width, height, hole, { seed });
    const ms = performance.now() - started;
    (self as unknown as Worker).postMessage({ id, type: 'done', result, ms }, [result.buffer]);
  } catch (error) {
    (self as unknown as Worker).postMessage({ id, type: 'error', error: error instanceof Error ? error.message : String(error) });
  }
};
