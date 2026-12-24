// Chytré laso mimo hlavní vlákno: rozklad fotky na dílky jednou na verzi
// obsahu, pak výběr na každý klik. Bez modelu, fotka neopouští počítač.

import { buildRegionMap, selectRegion, type RegionMap } from '../utils/regionSelect';
import { cutObject, regionFocus, type Frame } from '../utils/objectCut';

type Request =
  | { type: 'prepare'; id: number; key: string; rgba: Uint8ClampedArray; width: number; height: number }
  | { type: 'select'; id: number; key: string; fx: number; fy: number }
  | { type: 'object-open'; id: number; rgba: Uint8ClampedArray; width: number; height: number }
  | { type: 'object-cut'; id: number; frame: Frame; hints: Uint8Array };

const post = (message: unknown, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

let prepared: { key: string; map: RegionMap } | null = null;
let opened: { map: RegionMap; focus: ReturnType<typeof regionFocus>; cut: Uint8Array | null } | null = null;

self.onmessage = (event: MessageEvent<Request>) => {
  const msg = event.data;
  try {
    if (msg.type === 'prepare') {
      if (prepared?.key !== msg.key) {
        const started = performance.now();
        prepared = { key: msg.key, map: buildRegionMap(msg.rgba, msg.width, msg.height) };
        post({ type: 'ready', id: msg.id, ms: Math.round(performance.now() - started) });
      } else {
        post({ type: 'ready', id: msg.id, ms: 0 });
      }
      return;
    }
    if (msg.type === 'object-open') {
      const map = buildRegionMap(msg.rgba, msg.width, msg.height);
      opened = { map, focus: regionFocus(msg.rgba, map), cut: null };
      post({ type: 'ready', id: msg.id });
      return;
    }
    if (msg.type === 'object-cut') {
      if (!opened) throw new Error('OBJECT_NOT_OPENED');
      const regions = cutObject(opened.map, msg.frame, opened.focus, msg.hints, opened.cut);
      opened.cut = regions;
      const inside = regions && Uint8Array.from(opened.map.labels, label => regions[label]);
      post({ type: 'object', id: msg.id, inside }, inside ? [inside.buffer] : []);
      return;
    }
    if (!prepared || prepared.key !== msg.key) throw new Error('SEGMENT_NOT_PREPARED');
    const { candidates, best } = selectRegion(prepared.map, msg.fx * prepared.map.w, msg.fy * prepared.map.h);
    post(
      { type: 'result', id: msg.id, best, width: prepared.map.w, height: prepared.map.h, candidates },
      candidates.map(c => c.logits.buffer),
    );
  } catch (error) {
    post({ type: 'error', id: msg.id, error: error instanceof Error ? error.message : String(error) });
  }
};
