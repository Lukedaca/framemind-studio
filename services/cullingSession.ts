import type { UploadedFile, CullingGenre, CullingResult, CullingFocusRegion, CullingIntent, CullingOutputTarget, CullingStrictnessLevel } from '../types';
import { validateFocusRegions } from '../utils/cullingRegions';
import { CULLING_ENGINE_VERSION, type PhotoAnalysis, type SimilarityInput, type SimilarityAssignment } from '../utils/cullingEngine';
import { MEASUREMENT_VERSION, type CullingRequest, type CullingResponse } from '../utils/cullingProtocol';
import type { CullingInspection, InspectionPoint } from '../utils/cullingInspection';
import type { Criterion } from '../utils/cullingCriteria';

type RequestBody = CullingRequest extends infer R ? R extends { id: number } ? Omit<R, 'id'> : never : never;
interface Pending { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }

export function cullingInput(file: UploadedFile) {
  const source = file.cullingSource ?? 'image';
  const original = file.originalFile instanceof Blob ? file.originalFile : file.file;
  return { source, file: source === 'image' ? original : file.baseFile ?? file.file, metadataFile: original };
}

// Exact Blob identity, never filename/size guesses. No decoded pixels are cached.
const measurements = new WeakMap<Blob, { metadata: Blob; source: string; focus: string; analysis: PhotoAnalysis }>();
/**
 * The measurement saved with the photo itself, so it survives a restart. Its pixels
 * cannot have changed: edits never replace the imported file that culling reads.
 */
function savedAnalysis(file: UploadedFile, source: string, focusRegions: CullingFocusRegion[]): PhotoAnalysis | undefined {
  const saved = file.culling;
  if (saved?.engineVersion !== CULLING_ENGINE_VERSION || saved.analysisStatus !== 'done' || saved.source !== source ||
    saved.metrics.measured !== MEASUREMENT_VERSION || JSON.stringify(saved.focusRegions ?? []) !== JSON.stringify(focusRegions)) return undefined;
  const { metrics, focusRegion, focusRegions: regions, aspectRatio, exif } = saved;
  return { metrics, focusRegion, focusRegions: regions, aspectRatio, source: saved.source, exif };
}
const duplicateProofs = new WeakMap<Blob, WeakMap<Blob, boolean>>();

/** The worker died or stopped answering; the photo it held may still be readable. */
class WorkerLost extends Error {}
/** Workers lost in a row, without a single answer between them, after which the run ends. */
const MAX_LOST = 6;

// One owned worker at a time. Cancellation rejects every waiter immediately. A lost worker
// is replaced and its request repeated once, so one photo cannot take the rest with it.
export class CullingSession {
  private worker!: Worker;
  private nextId = 0;
  private closed = false;
  private lost = 0;
  /** Ended by itself because no worker survived, not by cancelling. */
  failed = false;
  private failure: Error = new DOMException('Culling cancelled', 'AbortError');
  private pending = new Map<number, Pending>();

  constructor() { this.start(); }

  private start() {
    const worker = this.worker = new Worker(new URL('../workers/culling.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<CullingResponse>) => {
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.lost = 0;
      this.pending.delete(data.id); clearTimeout(pending.timer);
      if (data.error) pending.reject(new Error(data.error)); else pending.resolve(data.value);
    };
    worker.onerror = (event) => { if (this.worker === worker) this.lose(event.message || 'Culling worker failed'); };
    worker.onmessageerror = () => { if (this.worker === worker) this.lose('Unreadable culling worker response'); };
  }

  private lose(message: string) {
    if (this.closed) return;
    const error = new WorkerLost(message);
    if (++this.lost >= MAX_LOST) { this.failed = true; this.close(error); return; }
    this.worker.terminate();
    const waiting = [...this.pending.values()]; this.pending.clear();
    try { this.start(); } catch { this.failed = true; this.close(error); }
    for (const pending of waiting) { clearTimeout(pending.timer); pending.reject(error); }
  }

  private async request<T>(body: RequestBody): Promise<T> {
    try { return await this.send<T>(body); }
    catch (error) {
      if (!(error instanceof WorkerLost) || this.closed) throw error;
      return this.send<T>(body);
    }
  }

  private send<T>(body: RequestBody): Promise<T> {
    if (this.closed) return Promise.reject(this.failure);
    const id = ++this.nextId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => this.lose('Culling worker timed out'), body.kind === 'group' ? 120_000 : 60_000);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
      try { this.worker.postMessage({ ...body, id }); }
      catch (error) { this.pending.delete(id); clearTimeout(timer); reject(error instanceof Error ? error : new Error(String(error))); }
    });
  }

  async analyze(file: UploadedFile, force = false, selection: CullingFocusRegion | CullingFocusRegion[] | null | undefined = file.culling?.focusRegions ?? file.culling?.focusRegion, automatic = true): Promise<PhotoAnalysis> {
    if (this.closed) throw this.failure;
    const input = cullingInput(file), cached = measurements.get(input.file);
    const focusRegions = selection ? Array.isArray(selection) ? selection : [selection] : [];
    validateFocusRegions(focusRegions);
    const focus = JSON.stringify({ regions: focusRegions, automatic });
    if (!force && cached?.metadata === input.metadataFile && cached.source === input.source && cached.focus === focus) return cached.analysis;
    const analysis = (!force && automatic && savedAnalysis(file, input.source, focusRegions)) || await this.request<PhotoAnalysis>({ kind: 'analyze', ...input, focusRegions, automatic });
    measurements.set(input.file, { metadata: input.metadataFile, source: input.source, focus, analysis });
    return analysis;
  }
  inspect(file: UploadedFile, point: InspectionPoint): Promise<CullingInspection> {
    return this.request({ kind: 'inspect', file: cullingInput(file).file, point });
  }
  async verifyDuplicate(file: UploadedFile, reference: UploadedFile): Promise<boolean> {
    const input = cullingInput(file), ref = cullingInput(reference);
    const bytesOnly = input.source !== 'image' || ref.source !== 'image';
    const a = bytesOnly ? input.metadataFile : input.file, b = bytesOnly ? ref.metadataFile : ref.file;
    if (a === b) return true;
    const cached = duplicateProofs.get(a)?.get(b);
    if (cached !== undefined) return cached;
    const identical = await this.request<boolean>({ kind: 'verify-duplicate', file: a, reference: b, bytesOnly });
    const map = duplicateProofs.get(a) ?? new WeakMap<Blob, boolean>();
    map.set(b, identical); duplicateProofs.set(a, map);
    const reverse = duplicateProofs.get(b) ?? new WeakMap<Blob, boolean>();
    reverse.set(a, identical); duplicateProofs.set(b, reverse);
    return identical;
  }
  score(analysis: PhotoAnalysis, genre: CullingGenre | null, intent?: CullingIntent, target?: CullingOutputTarget, strictness?: CullingStrictnessLevel): Promise<CullingResult> {
    return this.request({ kind: 'score', analysis, genre, intent, target, strictness });
  }
  criteria(file: Blob): Promise<Record<Criterion, number>> {
    return this.request({ kind: 'criteria', file });
  }
  async group(items: SimilarityInput[]): Promise<Map<string, SimilarityAssignment>> {
    return new Map(await this.request<[string, SimilarityAssignment][]>({ kind: 'group', items }));
  }
  close(error: Error = new DOMException('Culling cancelled', 'AbortError')): void {
    if (this.closed) return;
    this.closed = true; this.failure = error; this.worker.terminate();
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
  }
}
