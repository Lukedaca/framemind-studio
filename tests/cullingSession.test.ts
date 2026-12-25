import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CullingSession } from '../services/cullingSession';
import type { CullingResult, UploadedFile } from '../types';
import { CULLING_ENGINE_VERSION } from '../utils/cullingEngine';
import { MEASUREMENT_VERSION } from '../utils/cullingProtocol';
class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  postMessage = vi.fn(); terminate = vi.fn();
  constructor() { FakeWorker.instances.push(this); }
}
const image = (): UploadedFile => ({ id: 'a', file: new File(['image'], 'a.jpg'), previewUrl: '', originalPreviewUrl: '' });

describe('owned local culling worker', () => {
  beforeEach(() => { FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker); });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
  it('cancel terminates decoding and rejects all pending work immediately', async () => {
    const session = new CullingSession();
    const pending = session.analyze(image());
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    session.close(); await rejected;
    expect(FakeWorker.instances[0].terminate).toHaveBeenCalledTimes(1);
    await expect(session.analyze(image())).rejects.toMatchObject({ name: 'AbortError' });
    session.close(); expect(FakeWorker.instances[0].terminate).toHaveBeenCalledTimes(1);
  });
  it('starts a new worker after a fault and repeats the photo once', async () => {
    const session = new CullingSession(), pending = session.analyze(image());
    FakeWorker.instances[0].onerror!({ message: 'decoder crashed' });
    expect(FakeWorker.instances[0].terminate).toHaveBeenCalled();
    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(2));
    const retry = FakeWorker.instances[1], request = retry.postMessage.mock.calls[0][0];
    retry.onmessage!({ data: { id: request.id, value: { source: 'image' } } });
    await expect(pending).resolves.toMatchObject({ source: 'image' }); session.close();
  });
  it('gives up on a photo that breaks two workers but measures the next one', async () => {
    const session = new CullingSession(), rejected = expect(session.analyze(image())).rejects.toThrow('decoder crashed');
    FakeWorker.instances[0].onerror!({ message: 'decoder crashed' });
    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(2));
    FakeWorker.instances[1].onerror!({ message: 'decoder crashed' }); await rejected;
    const next = session.analyze(image()), worker = FakeWorker.instances.at(-1)!;
    expect(worker.terminate).not.toHaveBeenCalled();
    worker.onmessage!({ data: { id: worker.postMessage.mock.calls[0][0].id, value: { source: 'image' } } });
    await expect(next).resolves.toMatchObject({ source: 'image' }); session.close();
  });
  it('terminates a stalled decode and ends the run when no worker survives', async () => {
    vi.useFakeTimers(); const stalled = new CullingSession(), all: Promise<unknown>[] = [];
    for (let photo = 0; photo < 3; photo++) {
      const lost = expect(stalled.analyze(image())).rejects.toThrow(photo < 2 ? 'timed out' : /timed out|keeps failing/);
      await vi.advanceTimersByTimeAsync(120_000); await lost; all.push(lost);
    }
    expect(stalled.failed).toBe(true);
    await expect(stalled.analyze(image())).rejects.toThrow();
    for (const worker of FakeWorker.instances) expect(worker.terminate).toHaveBeenCalled();
  });
  it('keeps RAW pixel preview separate from original metadata input', async () => {
    const original = new File(['raw'], 'a.CR2'), preview = image();
    const session = new CullingSession();
    const pending = session.analyze({ ...preview, originalFile: original, cullingSource: 'embedded-jpeg-preview' });
    const request = FakeWorker.instances[0].postMessage.mock.calls[0][0];
    expect(request.file).toBe(preview.file); expect(request.metadataFile).toBe(original);
    FakeWorker.instances[0].onmessage!({ data: { id: request.id, value: { source: 'embedded-jpeg-preview' } } });
    await expect(pending).resolves.toMatchObject({ source: 'embedded-jpeg-preview' }); session.close();
  });
  it('resumes across workers only for the exact pixel and metadata Blobs', async () => {
    const source = image(), session = new CullingSession();
    const first = session.analyze(source);
    const worker = FakeWorker.instances[0], request = worker.postMessage.mock.calls[0][0];
    worker.onmessage!({ data: { id: request.id, value: { source: 'image', aspectRatio: 1.5 } } });
    await first; session.close();
    const resumed = new CullingSession();
    await expect(resumed.analyze(source)).resolves.toMatchObject({ aspectRatio: 1.5 });
    expect(FakeWorker.instances[1].postMessage).not.toHaveBeenCalled();
    // Same name, size and timestamp do not establish content identity.
    const replacement = { ...source, file: new File(['other'], source.file.name, { lastModified: source.file.lastModified }) };
    const fresh = resumed.analyze(replacement);
    const next = FakeWorker.instances[1].postMessage.mock.calls[0][0];
    FakeWorker.instances[1].onmessage!({ data: { id: next.id, value: { source: 'image', aspectRatio: 2 } } });
    await expect(fresh).resolves.toMatchObject({ aspectRatio: 2 });
    resumed.close();
    await expect(resumed.analyze(source)).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('takes the measurement saved with the photo after a restart, unless it is old, unfinished or of other regions', async () => {
    const region = { x: 0.1, y: 0.1, width: 0.1, height: 0.1 };
    const saved = { engineVersion: CULLING_ENGINE_VERSION, analysisStatus: 'done', source: 'image', aspectRatio: 1.5, exif: { iso: 800 },
      focusRegion: region, focusRegions: [region], metrics: { measured: MEASUREMENT_VERSION }, finalScore: 90, decision: 'keep' } as unknown as CullingResult;
    const photo = (culling: Partial<CullingResult>) => ({ ...image(), culling: { ...saved, ...culling } as CullingResult });
    const session = new CullingSession(), worker = FakeWorker.instances[0];
    const analysis = await session.analyze(photo({}));
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(analysis).toEqual({ metrics: saved.metrics, focusRegion: region, focusRegions: [region], aspectRatio: 1.5, source: 'image', exif: { iso: 800 } });
    const measured = [session.analyze(photo({ metrics: {} as CullingResult['metrics'] })), session.analyze(photo({ engineVersion: 'local-1.0' })),
      session.analyze(photo({ analysisStatus: 'error' })), session.analyze(photo({ source: 'embedded-jpeg-preview' })), session.analyze(photo({}), false, []), session.analyze(photo({}), true)];
    expect(worker.postMessage).toHaveBeenCalledTimes(measured.length);
    const cancelled = Promise.all(measured.map(m => expect(m).rejects.toMatchObject({ name: 'AbortError' })));
    session.close(); await cancelled;
  });
  it('forced remeasurement bypasses completed measurements', async () => {
    const source = image(), session = new CullingSession(), worker = FakeWorker.instances[0];
    const pending = session.analyze(source);
    worker.onmessage!({ data: { id: worker.postMessage.mock.calls[0][0].id, value: { source: 'image' } } });
    await pending;
    const forced = session.analyze(source, true);
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    worker.onmessage!({ data: { id: worker.postMessage.mock.calls[1][0].id, value: { source: 'image' } } });
    await forced; session.close();
  });
  it('keys measurement reuse by all selected regions and remeasures when they are cleared', async () => {
    const source = image(), session = new CullingSession(), worker = FakeWorker.instances[0];
    const regions = [{ x: 0.1, y: 0.1, width: 0.1, height: 0.1 }, { x: 0.5, y: 0.5, width: 0.1, height: 0.1 }];
    const first = session.analyze(source, false, regions);
    const request = worker.postMessage.mock.calls[0][0];
    expect(request.focusRegions).toEqual(regions);
    worker.onmessage!({ data: { id: request.id, value: { source: 'image', focusRegions: regions } } });
    await first;
    await session.analyze(source, false, regions.map(r => ({ ...r })));
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    const cleared = session.analyze(source, false, []);
    expect(worker.postMessage.mock.calls[1][0].focusRegions).toEqual([]);
    worker.onmessage!({ data: { id: worker.postMessage.mock.calls[1][0].id, value: { source: 'image', focusRegions: [] } } });
    await cleared; session.close();
  });
  it('rejects invalid selection before sending work to the decoder', async () => {
    const session = new CullingSession(), worker = FakeWorker.instances[0];
    await expect(session.analyze(image(), false, { x: -1, y: 0, width: 0.1, height: 0.1 })).rejects.toThrow('Invalid focus');
    expect(worker.postMessage).not.toHaveBeenCalled(); session.close();
  });
  it('inspection and analysis use the immutable RAW import preview after edits', async () => {
    const baseFile = new File(['preview'], 'base.jpg'), edited = image();
    const original = new File(['raw'], 'source.CR2');
    const source: UploadedFile = { ...edited, baseFile, originalFile: original, cullingSource: 'embedded-jpeg-preview' };
    const session = new CullingSession(), worker = FakeWorker.instances[0];
    const pending = session.inspect(source, { x: 0.1, y: 0.9 });
    const request = worker.postMessage.mock.calls[0][0];
    expect(request.file).toBe(baseFile); expect(request.point).toEqual({ x: 0.1, y: 0.9 });
    const rejected = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    session.close(); await rejected;
    const analysis = new CullingSession(), pendingAnalysis = analysis.analyze(source);
    expect(FakeWorker.instances[1].postMessage.mock.calls[0][0]).toMatchObject({ file: baseFile, metadataFile: original });
    const cancelled = expect(pendingAnalysis).rejects.toMatchObject({ name: 'AbortError' });
    analysis.close(); await cancelled;
  });
});
