import { describe, expect, it } from 'vitest';
import { applyFileEdits, applyLook, createHistory, historyReducer, HISTORY_LIMIT, INITIAL_EDITS } from '../utils/editorHistory';
import type { UploadedFile } from '../types';

const original = new File([new Uint8Array([12, 34, 56])], 'photo.jpg', { type: 'image/jpeg' });
const photo: UploadedFile = { id: 'photo', file: original, baseFile: original, originalFile: original, previewUrl: 'blob:original', originalPreviewUrl: 'blob:original' };

describe('nondestructive editor history', () => {
  it('undoes and redoes adjustments without changing image bytes or the imported snapshot', async () => {
    const initial = createHistory([photo]);
    const edited = historyReducer(initial, { type: 'SET', payload: { state: applyFileEdits(initial.present.state, { photo: { ...INITIAL_EDITS, brightness: 35 } }), actionName: 'Brightness' } });
    expect(edited.present.state[0].edits.brightness).toBe(35);
    expect(photo.edits).toBeUndefined();
    expect(edited.present.state[0].file).toBe(original);
    const undone = historyReducer(edited, { type: 'UNDO' });
    expect(undone.present.state).toBe(initial.present.state);
    expect(historyReducer(undone, { type: 'REDO' }).present.state[0].edits.brightness).toBe(35);
    expect([...new Uint8Array(await original.arrayBuffer())]).toEqual([12, 34, 56]);
  });
  it('keeps redo for no-op gestures, and clears it for a real new edit', () => {
    const edited = historyReducer(createHistory([photo]), { type: 'SET', payload: { state: applyFileEdits([photo], { photo: { ...INITIAL_EDITS, brightness: 25 } }), actionName: 'Brightness' } });
    const undone = historyReducer(edited, { type: 'UNDO' });
    expect(historyReducer(undone, { type: 'SET', payload: { state: applyFileEdits(undone.present.state, { photo: INITIAL_EDITS }), actionName: 'No change' } })).toBe(undone);
    const changed = historyReducer(undone, { type: 'SET', payload: { state: applyFileEdits(undone.present.state, { photo: { ...INITIAL_EDITS, saturation: 10 } }), actionName: 'Saturation' } });
    expect(changed.future).toHaveLength(0);
  });
  it('keeps crop, reset and retouch in one ordered history', () => {
    let history = createHistory([photo]);
    const commit = (state: UploadedFile[], actionName: string) => { history = historyReducer(history, { type: 'SET', payload: { state, actionName } }); };
    commit(applyFileEdits(history.present.state, { photo: { ...INITIAL_EDITS, aspectRatio: 1 } }), 'Crop');
    const retouched = new File(['retouched'], 'photo.jpg');
    commit(history.present.state.map(file => ({ ...file, file: retouched, previewUrl: 'blob:retouched' })), 'Retouch');
    commit([{ ...photo, edits: INITIAL_EDITS }], 'Restore original');
    history = historyReducer(history, { type: 'UNDO' });
    expect(history.present.state[0].file).toBe(retouched);
    expect(history.present.state[0].edits.aspectRatio).toBe(1);
    history = historyReducer(history, { type: 'UNDO' });
    expect(history.present.state[0].file).toBe(original);
    expect(history.present.state[0].edits.aspectRatio).toBe(1);
  });
  it('does not carry another project into Undo and bounds retained snapshots', () => {
    let history = createHistory([photo]);
    for (let i = 1; i < 80; i++) history = historyReducer(history, { type: 'SET', payload: { state: applyFileEdits(history.present.state, { photo: { ...INITIAL_EDITS, brightness: i } }), actionName: 'Adjust' } });
    expect(history.past).toHaveLength(HISTORY_LIMIT);
    history = historyReducer(history, { type: 'REPLACE', payload: createHistory([]) });
    expect(history.past).toHaveLength(0);
    expect(historyReducer(history, { type: 'UNDO' }).present.state).toEqual([]);
  });
});

describe('look of one photo for the whole set', () => {
  const source = { ...INITIAL_EDITS, brightness: 20, sharpness: 15, aspectRatio: 1, cropRect: { x: 1, y: 2, width: 3, height: 4 },
    darkroom: { temperature: 30, tint: -5, black: 4, white: 9, haze: 12, red: 1, green: 2, blue: 3, low: 5, mid: 6, high: 7,
      hue: 10, sat: 11, light: 12, band: 4, shade: 13, tone: 14, shine: 15, radial: 60, gradient: 40, x: 20, y: 30, radius: 70 } };

  it('carries light, colour, curves, HSL and toning, but nothing tied to a place in the picture', () => {
    const { radial, gradient, x, y, radius, ...global } = source.darkroom;
    const result = applyLook(source);
    expect(result).toMatchObject({ brightness: 20, sharpness: 15 });
    expect(result.darkroom).toEqual(global);
    expect(result.cropRect).toBeUndefined(); expect(result.aspectRatio).toBeUndefined();
  });

  it('leaves crop, watermark and local light of every photo as they are', () => {
    const watermark = { ...INITIAL_EDITS.watermark!, enabled: true, text: 'Studio' };
    const own = { ...INITIAL_EDITS, watermark, cropRect: { x: 9, y: 9, width: 9, height: 9 }, darkroom: { radial: 25, x: 0, temperature: -80, sat: 50 } };
    const result = applyLook({ ...INITIAL_EDITS, darkroom: { temperature: 30 } }, own);
    expect(result).toMatchObject({ watermark, cropRect: own.cropRect });
    expect(result.darkroom).toEqual({ temperature: 30, radial: 25, x: 0 });
  });

  it('clears an older look and does not mark an untouched photo as edited', () => {
    expect(applyLook(INITIAL_EDITS, { ...INITIAL_EDITS, contrast: 40, darkroom: { mid: 20 } })).toMatchObject({ contrast: 0, darkroom: undefined });
    expect(applyLook({ ...INITIAL_EDITS, darkroom: { radial: 60, tint: 0 } }).darkroom).toBeUndefined();
  });

  it('is one step back for the whole set', () => {
    const set = ['a', 'b', 'c'].map(id => ({ ...photo, id })), start = createHistory(set);
    const state = applyFileEdits(set, Object.fromEntries(set.map(file => [file.id, applyLook(source, file.edits)])));
    const edited = historyReducer(start, { type: 'SET', payload: { state, actionName: 'Whole set' } });
    expect(edited.present.state.every(file => file.edits?.darkroom?.temperature === 30)).toBe(true);
    expect(historyReducer(edited, { type: 'UNDO' }).present.state).toBe(set);
  });
});
