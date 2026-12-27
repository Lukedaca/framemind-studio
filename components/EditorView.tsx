import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import CanvasViewport, { type CanvasViewportHandle, type RetouchTool } from './editor/CanvasViewport';
import { sampleRetouch, type SampleStroke, type SamplePatch } from '../services/sampleRetouch';
import AdjustPanel from './editor/AdjustPanel';
import StyleDialog from './editor/StyleDialog';
import { ProofButton } from './ProofWindow';
import ToolDock from './editor/ToolDock';
import DeliveryPanel from './editor/DeliveryPanel';
import CaptionPanel from './editor/CaptionPanel';
import { toXmp } from '../utils/xmp';
import { matchTone, sampleTone } from '../utils/darkroom';
import { decodeRaw, developRaw, type RawRecipe } from '../services/rawDevelop';
import { renderRawPng } from '../services/rawPng';
import { storePatch,storeMask,withOp,flatten,thinMask,changedAreas,type RetouchParams } from '../services/retouchStack';
import { mapCrop, matchGeometry, replayRetouch } from '../services/redevelop';
import { isIdentity } from '../utils/registerImage';
import type { RetouchLayer } from '../types';
import { deliveryEdits, sheet, type Delivery } from '../utils/delivery';
import RetouchPanel from './editor/RetouchPanel';
import ObjectPicker from './editor/ObjectPicker';
import { loadSprite, naturalScale, renderInsert, startPlace, type InsertPatch, type LoadedSprite } from '../services/insertObject';
import type { ObjectPlacement, ObjectSprite } from '../types';
import RetouchVariants, { type RetouchVariant } from './editor/RetouchVariants';
import ExportPanel, { type ExportOptions } from './editor/ExportPanel';
import { Segmented } from './editor/ui';
import type { UploadedFile, EditorAction, History, ManualEdits, View } from '../types';
import { encodeCanvas, inpaintRegion, inpaintVariantKey, prepareInpaintMask, outputType, type InpaintPatch } from '../services/localInpaint';
import type { InpaintContext } from '../utils/inpaintMath';
import { encodeForSegment, renderSegmentMask, segmentAt, type SegmentCandidate } from '../services/localSegment';
import type { LassoStatus } from './editor/RetouchPanel';

// Jeden objekt vybraný lasem: tři velikosti (část/objekt/celek) a zvolená.
interface LassoObject {
  candidates: SegmentCandidate[];
  level: number;
  subtract: boolean;
}
import { computeAutoAdjust } from '../utils/autoAdjust';
import { applyEditsAndExport } from '../utils/imageProcessor';
import { EditorPreviewRenderer } from '../utils/editorPreview';
import { applyFileEdits, applyLook, INITIAL_EDITS } from '../utils/editorHistory';
import { confirmAction } from '../utils/confirmAction';
import {
  buildEditedFileName,
  downloadBlob,
  pickDirectoryForSave,
  saveBlobToDirectory,
  saveBlobWithPicker,
  supportsNativeDirectoryPicker,
  supportsNativeSavePicker,
} from '../utils/fileSave';
import { useTranslation } from '../contexts/LanguageContext';
import { useProject } from '../contexts/ProjectContext';

interface EditorViewProps {
  files: UploadedFile[];
  activeFileId: string | null;
  onSetFiles: (updater: (files: UploadedFile[]) => UploadedFile[], actionName: string) => void;
  onSetActiveFileId: (id: string | null) => void;
  activeAction: EditorAction;
  addNotification: (message: string, type?: 'info' | 'error') => void;
  history: History;
  onUndo: () => void;
  onRedo: () => void;
  onNavigate: (payload: { view: View; action?: string }) => void;
  onToggleSidebar: () => void;
}

type Mode = 'adjust' | 'retouch' | 'export';

const modeFromAction = (action: EditorAction): Mode => {
  if (action?.action === 'export') return 'export';
  if (action?.action === 'retouch' || action?.action === 'remove-object') return 'retouch';
  return 'adjust';
};

const BRUSH_KEY = 'fm_retouch_brush';
const CONTEXT_KEY = 'fm_retouch_context';

const releaseRetouchLayer = (patch: Pick<InpaintPatch, 'layer'>) => {
  patch.layer.width = patch.layer.height = 1;
};

const releaseRetouchVariants = (variants: RetouchVariant[]) => {
  for (const { patch } of variants) releaseRetouchLayer(patch);
};

interface RetouchAttempt {
  request: number;
  scope: string;
  source: HTMLCanvasElement;
  version: number;
  fileId: string;
  name: string;
  type: string;
}

interface PendingRetouch {
  attempt: RetouchAttempt;
  mask: Promise<Blob | null>;
  params: (context: InpaintContext) => RetouchParams;
  variants: RetouchVariant[];
}

// Nastavení štětce si studio pamatuje mezi spuštěními (jen preference v prohlížeči).
const loadBrush = () => {
  const fallback = { size: 48, hardness: 85, strength: 100 };
  try {
    const saved = JSON.parse(localStorage.getItem(BRUSH_KEY) || 'null');
    if (!saved) return fallback;
    const clamp = (v: unknown, min: number, max: number, d: number) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;
    return {
      size: clamp(saved.size, 8, 240, fallback.size),
      hardness: clamp(saved.hardness, 0, 100, fallback.hardness),
      strength: clamp(saved.strength, 10, 100, fallback.strength),
    };
  } catch {
    return fallback;
  }
};

const EditorView: React.FC<EditorViewProps> = (props) => {
  const { files, activeFileId, onSetFiles, onSetActiveFileId, activeAction, addNotification, history, onUndo, onRedo } = props;
  const { t,language } = useTranslation();
  const cs=language==='cs';
  const [clean,setClean]=useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [panel,setPanel]=useState(()=>Number(localStorage.getItem('fm.panel'))||340);
  const [thumb,setThumb]=useState(()=>Number(localStorage.getItem('fm.thumb'))||80);
  const [zebra,setZebra]=useState(false);
  const [profiles,setProfiles]=useState<Delivery[]>([]);
  const [contact,setContact]=useState(false);
  const [paused,setPaused]=useState(false);
  const resume=useRef<(()=>void)|null>(null);
  const cancel=useRef(false);
  const [batch,setBatch]=useState(false);
  const [replaying,setReplaying]=useState(false);
  const jobRef=useRef(false);
  const stop=()=>{ cancel.current=true; resume.current?.(); };
  useEffect(()=>()=>{cancel.current=true;resume.current?.();},[]);
  const { storageStatus, retryStorage } = useProject();

  const [mode, setMode] = useState<Mode>(() => modeFromAction(activeAction));
  const [draftEdits, setDraftEdits] = useState<Record<string, ManualEdits> | null>(null);
  const draftRef = useRef<Record<string, ManualEdits> | null>(null);
  const [editedPreview, setEditedPreview] = useState<{ sourceKey: string; url: string } | null>(null);
  const previewRendererRef = useRef<EditorPreviewRenderer | null>(null);
  const [exportOptions, setExportOptions] = useState<ExportOptions>({ format: 'jpeg', quality: 92, scale: 1 });
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState(false);

  const [initialBrush] = useState(loadBrush);
  const [brushSize, setBrushSize] = useState(initialBrush.size);
  // Tvrdost a síla v procentech, jak je ukazují posuvníky.
  const [brushHardness, setBrushHardness] = useState(initialBrush.hardness);
  const [retouchStrength, setRetouchStrength] = useState(initialBrush.strength);
  useEffect(() => {
    try {
      localStorage.setItem(BRUSH_KEY, JSON.stringify({ size: brushSize, hardness: brushHardness, strength: retouchStrength }));
    } catch {
      /* jen preference */
    }
  }, [brushSize, brushHardness, retouchStrength]);
  const [retouching, setRetouching] = useState(false);
  const [retouchContext, setRetouchContext] = useState<InpaintContext>(() => {
    try {
      const saved = localStorage.getItem(CONTEXT_KEY);
      return saved === 'detail' || saved === 'wide' ? saved : 'auto';
    } catch { return 'auto'; }
  });
  const [compareVariants, setCompareVariants] = useState(false);
  const [harmonize, setHarmonize] = useState(() => { try { return localStorage.getItem('fm_retouch_harmonize') !== '0'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem('fm_retouch_harmonize', harmonize ? '1' : '0'); } catch {} }, [harmonize]);
  const [variantProgress, setVariantProgress] = useState<{ current: number; total: number } | null>(null);
  const [pendingRetouch, setPendingRetouch] = useState<PendingRetouch | null>(null);
  const pendingRetouchRef = useRef<PendingRetouch | null>(null);
  const retouchRequestRef = useRef(0);
  const retouchScopeRef = useRef('');
  const retouchBusy = !!busyLabel || retouching || pendingRetouch !== null;
  useEffect(() => {
    try { localStorage.setItem(CONTEXT_KEY, retouchContext); } catch { /* preference only */ }
  }, [retouchContext]);
  // --- Chytré laso ---
  const [retouchTool, setRetouchTool] = useState<Exclude<RetouchTool, 'none'>>(() => {
    try { const value = localStorage.getItem('fm_retouch_tool'); return value === 'clone' || value === 'heal' || value === 'lasso' ? value : 'brush'; } catch { return 'brush'; }
  });
  useEffect(() => { try { localStorage.setItem('fm_retouch_tool', retouchTool); } catch {} }, [retouchTool]);
  const [lassoObjects, setLassoObjects] = useState<LassoObject[]>([]);
  const [lassoStatus, setLassoStatus] = useState<LassoStatus>({ state: 'idle' });
  const [lassoBusy, setLassoBusy] = useState(false);
  const lassoBusyRef = useRef(false);
  const encodedKeyRef = useRef<string | null>(null);
  const encodingRef = useRef<{ key: string; promise: Promise<string | null> } | null>(null);

  const [feather, setFeather] = useState(0);
  const [showChanges, setShowChanges] = useState(false);
  const [changes, setChanges] = useState<{ map: HTMLCanvasElement; share: number } | null>(null);

  const viewportRef = useRef<CanvasViewportHandle>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  // Verze obsahu plátna po posledním vloženém výřezu a URL souboru, ze kterého retuš vyšla.
  const currentVersionRef = useRef(0);
  const baseUrlRef = useRef<string | null>(null);
  const workingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [savingRetouch, setSavingRetouch] = useState(false);
  const savingRef = useRef(false);
  savingRef.current = savingRetouch;
  const activeFile = useMemo(() => files.find((f) => f.id === activeFileId), [files, activeFileId]);
  const layers = activeFile?.retouchStack?.layers;
  useEffect(() => {
    setChanges(null);
    if (!showChanges || mode !== 'retouch' || !layers?.length || !activeFile) return;
    let cancelled = false;
    (async () => {
      const base = await createImageBitmap(activeFile.retouchStack!.base);
      const { width, height } = base;
      base.close();
      const result = await changedAreas(layers, width, height);
      if (!cancelled) setChanges(result);
    })().catch((e) => console.error('Edited areas could not be shown:', e));
    return () => { cancelled = true; };
  }, [showChanges, mode, layers, activeFile?.id]);
  const [linesOnly,setLinesOnly]=useState(false);
  const [perspective,setPerspective]=useState(0);
  const manualEdits = (activeFileId && draftEdits?.[activeFileId]) || activeFile?.edits || INITIAL_EDITS;
  const activeIndex = files.findIndex((f) => f.id === activeFileId);
  const previewSourceKey = activeFile ? `${activeFile.id}:${activeFile.previewUrl}` : null;
  const editedPreviewUrl = editedPreview?.sourceKey === previewSourceKey ? editedPreview.url : null;
  retouchScopeRef.current = `${previewSourceKey}|${mode}`;

  useEffect(() => {
    // Navigation, undo or another image replacement invalidates unfinished previews.
    retouchRequestRef.current += 1;
    if (pendingRetouchRef.current) releaseRetouchVariants(pendingRetouchRef.current.variants);
    pendingRetouchRef.current = null;
    setPendingRetouch(null);
    setRetouching(false);
    setVariantProgress(null);
    return () => {
      retouchRequestRef.current += 1;
      if (pendingRetouchRef.current) releaseRetouchVariants(pendingRetouchRef.current.variants);
      pendingRetouchRef.current = null;
    };
  }, [previewSourceKey, mode]);

  useEffect(() => {
    const renderer = new EditorPreviewRenderer();
    previewRendererRef.current = renderer;
    return () => { renderer.dispose(); previewRendererRef.current = null; };
  }, []);

  useEffect(() => () => {
    if (editedPreview) URL.revokeObjectURL(editedPreview.url);
  }, [editedPreview]);

  useEffect(() => {
    if (activeAction) setMode(modeFromAction(activeAction));
  }, [activeAction]);

  const commitEdits = useCallback((updates: Record<string, ManualEdits>, label: string) => {
    onSetFiles(previous => applyFileEdits(previous, updates), label);
  }, [onSetFiles]);

  const beginEdit = useCallback(() => { draftRef.current ??= {}; }, []);
  const finishEdit = useCallback(() => {
    const updates = draftRef.current;
    draftRef.current = null;
    setDraftEdits(null);
    if (updates) commitEdits(updates, t.editor_history_adjust);
  }, [commitEdits, t.editor_history_adjust]);

  // A navigation/unmount commits the last gesture as well.
  useEffect(() => () => {
    const updates = draftRef.current;
    draftRef.current = null;
    if (updates) commitEdits(updates, t.editor_history_adjust);
  }, [commitEdits, t.editor_history_adjust]);

  const setEdit = useCallback(<K extends keyof ManualEdits>(key: K, value: ManualEdits[K]) => {
    if (!activeFileId) return;
    const previous = draftRef.current?.[activeFileId] || filesRef.current.find(file => file.id === activeFileId)?.edits || INITIAL_EDITS;
    const updates = { [activeFileId]: { ...previous, [key]: value } };
    if (draftRef.current) {
      draftRef.current = { ...draftRef.current, ...updates };
      setDraftEdits(draftRef.current);
    } else commitEdits(updates, t.editor_history_adjust);
  }, [activeFileId, commitEdits, t.editor_history_adjust]);

  const undo = useCallback(() => { finishEdit(); onUndo(); }, [finishEdit, onUndo]);
  const redo = useCallback(() => { finishEdit(); onRedo(); }, [finishEdit, onRedo]);

  const restoreOriginal = () => {
    if (!activeFile) return;
    finishEdit();
    onSetFiles(previous => {
      let changed = false;
      const next = previous.map(file => {
        if (file.id !== activeFile.id) return file;
        const base = file.baseFile || (file.previewUrl === file.originalPreviewUrl ? file.file : undefined);
        if (!base) return file;
        const unchanged = applyFileEdits([file], { [file.id]: INITIAL_EDITS })[0] === file && file.file === base;
        if (unchanged) return file;
        changed = true;
        return { ...file, retouchStack:undefined,rawRecipe:undefined, file: base, previewUrl: file.originalPreviewUrl, edits: INITIAL_EDITS };
      });
      return changed ? next : previous;
    }, t.editor_restore_original);
  };

  // Bezeztrátový, omezený náhled mimo hlavní vlákno. Export zůstává v plném rozlišení.
  useEffect(() => {
    if (!activeFile || !previewSourceKey || mode === 'retouch') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const blob = await previewRendererRef.current?.render(activeFile.file, previewSourceKey, manualEdits, zebra && mode==='adjust');
        if (!blob || cancelled) return;
        setEditedPreview({ sourceKey: previewSourceKey, url: URL.createObjectURL(blob) });
      } catch (e) {
        if (!cancelled && !(e instanceof DOMException && e.name === 'AbortError')) console.error('Preview generation failed:', e);
      }
    }, 40);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [previewSourceKey, activeFile?.file, manualEdits, mode, zebra]);

  // --- Retuš ---
  // Uložení retušované fotky do souboru běží na pozadí a vždy jen jedno;
  // tahy mezi tím se do souboru dostanou dalším kolem (bere se nejnovější verze).
  const saveRef = useRef<{ running: boolean; pending: boolean }>({ running: false, pending: false });

  const saveRetouched = useCallback(async (fileId: string, name: string, type: string, layer:Promise<RetouchLayer>) => {
    const state = saveRef.current;
    if (state.running) {
      state.pending = true;
      return;
    }
    state.running = true;
    setSavingRetouch(true);
    try {
      do {
        state.pending = false;
        const vp = viewportRef.current;
        // Ukládá se plátno, do kterého se retuš vložila — ne to, co je zrovna
        // vidět (při Porovnat je na plátně originál).
        const source = workingCanvasRef.current;
        if (!vp || !source) return;
        const version = currentVersionRef.current;
        const [file,item] = await Promise.all([encodeCanvas(source,name,type),layer]);
        // Mezitím přišel další tah → uložit znovu až s ním.
        if (state.pending || version !== currentVersionRef.current) continue;
        // Mezitím se fotka změnila jinak (zpět, jiná fotka) → výsledek zahodit.
        const current = filesRef.current.find((f) => f.id === fileId);
        if (!current || current.previewUrl !== baseUrlRef.current) return;
        const url = URL.createObjectURL(file);
        vp.commitSource(url, version);
        baseUrlRef.current = url;
        onSetFiles((prev) => prev.map((f) => (f.id === fileId ? { ...f, file, previewUrl: url, retouchStack:{base:f.retouchStack?.base??f.file,layers:[...(f.retouchStack?.layers??[]),item]} } : f)), t.retouch_history_entry);
      } while (state.pending);
    } catch (e) {
      console.error('Saving retouched photo failed:', e);
      addNotification(t.retouch_failed, 'error');
    } finally {
      state.running = false;
      setSavingRetouch(false);
    }
  }, [onSetFiles, addNotification, t]);

  const isRetouchCurrent = useCallback((attempt: RetouchAttempt) => {
    const viewport = viewportRef.current;
    // The imperative handle is recreated on render; source pixels and version identify the work.
    return !!viewport && attempt.request === retouchRequestRef.current &&
      attempt.scope === retouchScopeRef.current &&
      viewport.getContentVersion() === attempt.version &&
      viewport.getSourceCanvas() === attempt.source;
  }, []);

  const applyRetouchPatch = useCallback((attempt: RetouchAttempt, patch: InpaintPatch | SamplePatch | InsertPatch, mask: Promise<Blob | null>, params: RetouchParams) => {
    try {
      const viewport = viewportRef.current;
      if (!viewport || !isRetouchCurrent(attempt)) return;
      const version = viewport.applyPatch(attempt.source, patch.layer, patch.x, patch.y);
      if (version < 0) return;
      currentVersionRef.current = version;
      workingCanvasRef.current = attempt.source;
      saveRetouched(attempt.fileId, attempt.name, attempt.type, withOp(storePatch(patch.layer,patch.x,patch.y),mask,params,{width:attempt.source.width,height:attempt.source.height}));
    } finally {
      // applyPatch copies synchronously; release only after its drawImage completes.
      releaseRetouchLayer(patch);
    }
  }, [isRetouchCurrent, saveRetouched]);

  const cancelRetouchPreview = useCallback(() => {
    retouchRequestRef.current += 1;
    if (pendingRetouchRef.current) releaseRetouchVariants(pendingRetouchRef.current.variants);
    pendingRetouchRef.current = null;
    setPendingRetouch(null);
    viewportRef.current?.clearMask();
    setLassoObjects([]);
  }, []);

  const runRetouch = useCallback(async (fromLasso = false, sample?: SampleStroke) => {
    const vp = viewportRef.current;
    let mask = vp?.getMaskCanvas();
    if (!activeFile || !vp || !mask || !vp.hasMask() || retouchBusy || savingRef.current) return;
    const source = vp.getSourceCanvas();
    if (!source) return;
    const attempt: RetouchAttempt = {
      request: ++retouchRequestRef.current,
      scope: retouchScopeRef.current,
      source,
      version: vp.getContentVersion(),
      fileId: activeFile.id,
      name: activeFile.file.name,
      type: outputType(activeFile.file),
    };
    setRetouching(true);
    baseUrlRef.current = activeFile.previewUrl;
    const variants: RetouchVariant[] = [];
    let previewOwnsLayers = false;
    try {
      if (retouchTool === 'clone' || retouchTool === 'heal') {
        if (!sample) return;
        const patch = sampleRetouch(source, mask, sample, retouchTool === 'heal', retouchStrength / 100,perspective);
        if (patch) applyRetouchPatch(attempt, patch, storeMask(mask), { tool: 'sample', stroke: sample, heal: retouchTool === 'heal', strength: retouchStrength / 100, perspective });
        else { vp.clearMask(); addNotification(t.retouch_clone_outside, 'info'); }
        return;
      }
      if(linesOnly && !fromLasso) {
        const refined=thinMask(source,mask);
        if(!refined){vp.clearMask();addNotification(cs?'V masce není průběžná tenká linie':'No thin line inside the mask','info');return;}
        mask=refined;
      }
      const prepared = prepareInpaintMask(source, mask);
      const hardness = fromLasso ? (feather > 0 ? 0.5 : 1) : brushHardness / 100, strength = retouchStrength / 100;
      const params = (context: InpaintContext): RetouchParams => ({ tool: 'fill', hardness, strength, context, harmonize });
      const cropKeys = new Set<string>();
      const choices: InpaintContext[] = compareVariants ? ['auto', 'detail', 'wide'] : [retouchContext];
      const contexts = choices.filter(context => {
        const key = inpaintVariantKey(prepared, context);
        if (cropKeys.has(key)) return false;
        cropKeys.add(key);
        return true;
      });
      for (const [index, context] of contexts.entries()) {
        if (!isRetouchCurrent(attempt)) return;
        if (compareVariants) setVariantProgress({ current: index + 1, total: contexts.length });
        const patch = await inpaintRegion(source, mask, { hardness, strength, context, harmonize, isCancelled: () => !isRetouchCurrent(attempt) }, prepared);
        if (!isRetouchCurrent(attempt)) { releaseRetouchLayer(patch); return; }
        variants.push({ context, patch });
      }
      if (compareVariants) {
        const pending = { attempt, variants, mask: storeMask(mask), params };
        pendingRetouchRef.current = pending;
        setPendingRetouch(pending);
        previewOwnsLayers = true;
      } else applyRetouchPatch(attempt, variants[0].patch, storeMask(mask), params(variants[0].context));
    } catch (e) {
      if (!isRetouchCurrent(attempt)) return;
      vp.clearMask();
      const message = e instanceof Error ? e.message : String(e);
      if (message === 'INPAINT_CANCELLED') return;
      if (message !== 'EMPTY_MASK') {
        console.error('Local retouch failed:', e);
        addNotification(t.retouch_failed, 'error');
      }
    } finally {
      if (!previewOwnsLayers) releaseRetouchVariants(variants);
      if (attempt.request === retouchRequestRef.current) {
        setRetouching(false);
        setVariantProgress(null);
      }
    }
  }, [linesOnly,cs,perspective,feather,activeFile, retouchTool, retouchBusy, compareVariants, retouchContext, harmonize, isRetouchCurrent, applyRetouchPatch, addNotification, t, brushHardness, retouchStrength]);

  // Laso: fotka se „přečte" (rozloží na dílky) jednou na každou verzi obsahu.
  const ensureEncoded = useCallback(async () => {
    const vp = viewportRef.current;
    const source = vp?.getSourceCanvas();
    if (!vp || !source || !activeFile) return null;
    const key = `${activeFile.id}|${vp.getContentVersion()}`;
    if (encodedKeyRef.current === key) return key;
    // Stejnou verzi už někdo čte (otevření lasa + rychlý klik) — počkat na ni.
    if (encodingRef.current?.key === key) return encodingRef.current.promise;
    const promise = (async () => {
      setLassoStatus({ state: 'reading' });
      await encodeForSegment(source, key);
      encodedKeyRef.current = key;
      setLassoStatus({ state: 'ready' });
      return key;
    })();
    encodingRef.current = { key, promise };
    try {
      return await promise;
    } finally {
      if (encodingRef.current?.promise === promise) encodingRef.current = null;
    }
  }, [activeFile]);

  const lassoError = useCallback((e: unknown) => {
    const message = e instanceof Error ? e.message : String(e);
    console.error('Smart lasso failed:', e);
    setLassoStatus({ state: 'error', message: `${t.lasso_error} (${message})` });
  }, [t.lasso_error]);

  // Otevření lasa rovnou připraví fotku, ať první klik nečeká.
  useEffect(() => {
    if (mode !== 'retouch' || retouchTool !== 'lasso' || retouching) return;
    ensureEncoded().catch(lassoError);
  }, [mode, retouchTool, retouching, activeFile?.id, ensureEncoded, lassoError]);

  // Jiná fotka = starý výběr neplatí.
  useEffect(() => {
    setLassoObjects([]);
  }, [activeFile?.id]);

  // Výběr = sjednocení objektů, Alt+klik ubírá; kreslí se do masky plátna.
  useEffect(() => {
    if (retouchTool !== 'lasso') return;
    const vp = viewportRef.current;
    const mask = vp?.getMaskCanvas();
    if (!vp || !mask) return;
    if (lassoObjects.length === 0) {
      vp.setMask(null);
      return;
    }
    const selection = document.createElement('canvas');
    selection.width = mask.width;
    selection.height = mask.height;
    const ctx = selection.getContext('2d')!;
    for (const obj of lassoObjects) {
      ctx.globalCompositeOperation = obj.subtract ? 'destination-out' : 'source-over';
      ctx.drawImage(renderSegmentMask(obj.candidates[obj.level], mask.width, mask.height), 0, 0);
    }
    // Měkkost je v pixelech fotky, maska má vlastní měřítko. Přechod musí ležet
    // vně výběru: uvnitř by pod výplní prosvítal zbytek odstraňovaného objektu.
    const width = vp.getImageSize()?.width ?? mask.width;
    if (feather > 0) {
      const soft = document.createElement('canvas');
      soft.width = mask.width;
      soft.height = mask.height;
      const softCtx = soft.getContext('2d')!;
      softCtx.filter = `blur(${feather * mask.width / width / 2}px)`;
      softCtx.drawImage(selection, 0, 0);
      softCtx.filter = 'none';
      softCtx.globalCompositeOperation = 'lighter';
      softCtx.drawImage(soft, 0, 0);
      softCtx.drawImage(soft, 0, 0);
      vp.setMask(soft);
    } else vp.setMask(selection);
  }, [lassoObjects, retouchTool, feather]);

  const onLassoClick = useCallback(async (point: { x: number; y: number }, subtract: boolean) => {
    if (lassoBusyRef.current || retouchBusy) return;
    lassoBusyRef.current = true;
    setLassoBusy(true);
    try {
      const key = await ensureEncoded();
      const size = viewportRef.current?.getImageSize();
      if (!key || !size) return;
      const { candidates, best } = await segmentAt(key, point, size.width, size.height);
      if (candidates.length) setLassoObjects((prev) => [...prev, { candidates, level: best, subtract }]);
    } catch (e) {
      lassoError(e);
    } finally {
      lassoBusyRef.current = false;
      setLassoBusy(false);
    }
  }, [ensureEncoded, lassoError, retouchBusy]);

  const changeLassoLevel = (level: number) =>
    setLassoObjects((prev) => prev.map((obj, i) => (i === prev.length - 1 ? { ...obj, level } : obj)));

  const removeLassoSelection = async () => {
    await runRetouch(true);
    setLassoObjects([]);
  };

  // --- Přidání objektu ---
  const [picking, setPicking] = useState(false);
  const [insertSource, setInsertSource] = useState<string | null>(null);
  const [insertObject, setInsertObject] = useState<LoadedSprite | null>(null);
  const [place, setPlace] = useState<ObjectPlacement | null>(null);
  const [insertPreview, setInsertPreview] = useState<(InsertPatch & { place: ObjectPlacement }) | null>(null);
  const inserting = mode === 'retouch' && retouchTool === 'insert';
  const floating = useMemo(() => (inserting && insertObject && place ? { sprite: insertObject.sprite, place, preview: insertPreview } : null),
    [inserting, insertObject, place, insertPreview]);

  const discardInsert = useCallback(() => {
    setPicking(false);
    setInsertObject(null);
    setPlace(null);
    setInsertPreview(null);
  }, []);
  // Uvolnit bitmapy a vrstvy, které už nikdo nekreslí.
  useEffect(() => () => { insertObject?.image.close(); insertObject?.shadow?.close(); }, [insertObject]);
  useEffect(() => () => { if (insertPreview) releaseRetouchLayer(insertPreview); }, [insertPreview]);
  useEffect(() => { discardInsert(); setInsertSource(null); }, [activeFile?.id, mode, discardInsert]);

  // Přesný vzhled (světlo, ostrost, zrno) se dopočítá, jakmile se objekt zastaví.
  useEffect(() => {
    if (!inserting || !insertObject || !place) return;
    const timer = setTimeout(() => {
      const source = viewportRef.current?.getSourceCanvas();
      const patch = source && renderInsert(source, insertObject, place);
      setInsertPreview(patch ? { ...patch, place } : null);
    }, 50);
    return () => clearTimeout(timer);
  }, [inserting, insertObject, place]);

  const loadInsertSource = async (id: string) => {
    if (id === activeFile?.id) {
      const source = viewportRef.current?.getSourceCanvas();
      if (!source) throw new Error('PHOTO_NOT_READY');
      return source;
    }
    const file = filesRef.current.find(f => f.id === id);
    if (!file) throw new Error('PHOTO_NOT_FOUND');
    const bitmap = await createImageBitmap(file.file);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas;
  };
  const insertFailed = (error: unknown) => {
    console.error('Adding an object failed:', error);
    addNotification(t.retouch_failed, 'error');
  };
  const pickObject = async (sprite: ObjectSprite) => {
    try {
      const size = viewportRef.current?.getImageSize();
      if (!size) return;
      setInsertObject(await loadSprite(sprite));
      setPlace(startPlace(sprite, size, sprite.sourceId === activeFile?.id));
      setPicking(false);
    } catch (error) { insertFailed(error); }
  };
  const applyInsert = () => {
    const vp = viewportRef.current, source = vp?.getSourceCanvas();
    if (!activeFile || !vp || !source || !insertObject || !place || retouchBusy || savingRef.current) return;
    const patch = renderInsert(source, insertObject, place);
    if (!patch) { addNotification(t.insert_outside, 'info'); return; }
    baseUrlRef.current = activeFile.previewUrl;
    // Vrstva masku nepotřebuje: co přidat a kam, nese sám postup.
    const mask = document.createElement('canvas');
    mask.width = mask.height = 1;
    applyRetouchPatch({
      request: ++retouchRequestRef.current, scope: retouchScopeRef.current, source, version: vp.getContentVersion(),
      fileId: activeFile.id, name: activeFile.file.name, type: outputType(activeFile.file),
    }, patch, storeMask(mask), { tool: 'insert', sprite: insertObject.sprite, place, strength: 1 });
    discardInsert();
  };

  const changeRetouchTool = (tool: Exclude<RetouchTool, 'none'>) => {
    // Výběr z lasa zůstane v masce — štětcem se dá doladit a puštěním tahu odstranit.
    setLassoObjects([]);
    if (tool === 'clone' || tool === 'heal' || tool === 'insert') viewportRef.current?.clearMask();
    setPicking(tool === 'insert' && !insertObject);
    setRetouchTool(tool);
  };

  // --- Automatická úprava (lokálně, z histogramu) ---
  const [autoRunning, setAutoRunning] = useState(false);
  const runAuto = async () => {
    if (!activeFile || !activeFileId) return;
    setAutoRunning(true);
    try {
      const bitmap = await createImageBitmap(activeFile.file, { resizeWidth: 320, resizeQuality: 'medium' });
      const c = document.createElement('canvas');
      c.width = bitmap.width;
      c.height = bitmap.height;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const auto = computeAutoAdjust(ctx.getImageData(0, 0, c.width, c.height).data);
      const latest = filesRef.current.find(file => file.id === activeFileId);
      if (latest) commitEdits({ [activeFileId]: { ...(latest.edits || INITIAL_EDITS), ...auto } }, t.adjust_auto);
      if (Object.values(auto).every(value => value === 0)) addNotification(t.adjust_auto_nothing, 'info');
    } catch (e) {
      console.error('Auto adjust failed:', e);
      addNotification(t.msg_error, 'error');
    } finally {
      setAutoRunning(false);
    }
  };

  const applyEditsToAll = useCallback(async () => {
    if (!activeFile || filesRef.current.length < 2) return;
    finishEdit();
    const count = filesRef.current.length;
    if (!await confirmAction(t.adjust_apply_all_confirm.replace('{count}', String(count)))) return;
    const source = filesRef.current.find(f => f.id === activeFile.id)?.edits || manualEdits;
    const updates = Object.fromEntries(filesRef.current.map(file => [file.id, applyLook(source, file.edits)]));
    commitEdits(updates, t.adjust_apply_all.replace('{count}', String(count)));
    addNotification(t.adjust_apply_all_done.replace('{count}', String(count)), 'info');
  }, [activeFile, finishEdit, manualEdits, commitEdits, addNotification, t]);

  const hasPhotoEdits = (file: UploadedFile) => {
    if (!file.edits) return false;
    const e = file.edits;
    return e.brightness !== 0 || e.contrast !== 0 || e.saturation !== 0 || e.vibrance !== 0 ||
      e.shadows !== 0 || e.highlights !== 0 || e.clarity !== 0 || e.sharpness !== 0 ||
      e.noiseReduction !== 0 || !!e.aspectRatio || !!e.cropRect || !!e.darkroom || !!e.masks?.length;
  };

  // --- Export ---
  const canUseNativeSave = supportsNativeSavePicker();
  const buildExport = useCallback(async (file: UploadedFile, profile?:Delivery) => {
    const url = URL.createObjectURL(file.file);
    try {
      const base = file.edits || INITIAL_EDITS;
      const edits = profile ? deliveryEdits(base,profile) : base;
      const options = profile ? {format:'jpeg' as const,scale:1,quality:profile.quality,maxSize:profile.size||undefined} : exportOptions;
      const blob = await applyEditsAndExport(url, edits, options);
      return { blob, fileName: (profile ? (profile.prefix?.trim()||profile.name)+'_' : '')+buildEditedFileName(file.file.name, options.format) };
    } finally {
      URL.revokeObjectURL(url);
    }
  }, [exportOptions]);

  const withBusy = async (label: string, job: () => Promise<void>) => {
    if(jobRef.current) return;
    jobRef.current=true; cancel.current=false;
    setBusyLabel(label);
    try {
      await job();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      console.error(label,e);
      addNotification(label+' — '+(e instanceof Error ? e.message : t.msg_error),'error');
    } finally {
      jobRef.current=false; setBatch(false); setReplaying(false); setPaused(false); resume.current=null;
      setBusyLabel(null);
    }
  };

  const handleRawPng = () => withBusy('RAW → PNG 16 bit', async () => {
    if (!activeFile?.originalFile || !activeFile.rawRecipe || activeFile.retouchStack) return;
    const { originalFile, rawRecipe, baseFile } = activeFile;
    const raw = await decodeRaw(originalFile, rawRecipe, baseFile);
    if (cancel.current) return;
    const blob = await renderRawPng(raw, rawRecipe.ev, manualEdits);
    if (!cancel.current) await downloadBlob(blob, '16bit_' + buildEditedFileName(originalFile.name, 'png'));
  });

  const handleDownload = () => withBusy(t.export_running, async () => {
    if (!activeFile) return;
    const { blob, fileName } = await buildExport(activeFile);
    await downloadBlob(blob, fileName);
  });

  const handleSaveAs = () => withBusy(t.export_running, async () => {
    if (!activeFile) return;
    const { blob, fileName } = await buildExport(activeFile);
    await saveBlobWithPicker(blob, fileName, exportOptions.format);
    addNotification(t.export_saved_to_folder, 'info');
  });

  const handleExportAll = () => withBusy(t.export_batch_processing, async () => {
    const dir = supportsNativeDirectoryPicker() ? await pickDirectoryForSave() : null;
    const total=files.length*(1+profiles.length)+(contact?Math.ceil(files.length/30):0);
    setBatch(true);
    let done=0;
    const checkpoint=async()=>{
      if(resume.current) await new Promise<void>(resolve=>{resume.current=resolve;});
      if(cancel.current) throw new DOMException('Stopped','AbortError');
      setBusyLabel(t.export_batch_processing+' '+(done+1)+'/'+total);
    };
    const write=async(blob:Blob,name:string)=>{
      if(cancel.current) return;
      if(dir) await saveBlobToDirectory(dir,blob,name);
      else await downloadBlob(blob,name);
      done++;
    };
    for(const profile of [undefined,...profiles]) for (const file of files) {
      await checkpoint();
      const {blob,fileName}=await buildExport(file,profile);
      await write(blob,fileName);
    }
    if(contact) for(let i=0;i<files.length;i+=30) {
      await checkpoint();
      const blob=await sheet(files.slice(i,i+30).map(f=>f.file),i,async k=>{
        await checkpoint();
        return (await buildExport(files[k],{name:'Sheet',size:500,quality:92,sharp:0,mark:true})).blob;
      });
      await write(blob,'Contact_'+(1+i/30)+'.jpg');
    }
    if(!cancel.current) addNotification(dir ? done+' '+t.export_batch_saved_to_folder : t.export_batch_native_fallback,'info');
  });

  const changeLayers = (layers:RetouchLayer[])=>withBusy(t.retouch_running,async()=>{
    if(!activeFile?.retouchStack) return;
    const base=activeFile.retouchStack.base;
    const file=await flatten(base,layers);
    if(cancel.current || filesRef.current.find(f=>f.id===activeFile.id)!==activeFile) return;
    const url=URL.createObjectURL(file);
    onSetFiles(prev=>prev.map(f=>f===activeFile?{...f,file,previewUrl:url,
      retouchStack:layers.length?{base,layers}:undefined}:f),t.retouch_history_entry);
  });

  const develop = (recipe:RawRecipe)=>withBusy('RAW · LibRaw',async()=>{
    if(!activeFile?.originalFile) return;
    const {retouchStack:stack,rawRecipe,baseFile}=activeFile;
    const layers=stack?.layers??[], crop=activeFile.edits?.cropRect, from=stack?.base??activeFile.file;
    const stale=()=>cancel.current || filesRef.current.find(f=>f.id===activeFile.id)!==activeFile;
    // Retouching from versions without layers is already part of the pixels.
    const merged=!rawRecipe && from!==baseFile;
    const base=await developRaw(activeFile.originalFile,recipe,baseFile);
    if(stale()) return;
    let file=base, retouchStack:UploadedFile['retouchStack'], cropRect:ManualEdits['cropRect'];
    if(merged || layers.length || crop) {
      const map=merged?null:await matchGeometry(from,base,!!rawRecipe);
      const pixelsOnly=layers.filter(item=>!item.op).length;
      if(stale()) return;
      if(!map || (pixelsOnly && !isIdentity(map))) {
        if(!await confirmAction(cs?'Retuš nebo ořez nejde na nové vyvolání spolehlivě přenést. Vyvolat bez nich? Tlačítko Zpět vrátí dosavadní verzi.':'Retouching or crop cannot be carried over reliably. Develop without them? Undo restores the current version.')) return;
      } else {
        if(pixelsOnly && !await confirmAction(cs?`Starší vrstvy retuše (${pixelsOnly}) nemají uložený postup. Zůstanou v původních barvách, po vyvolání zkontroluj jejich okraje. Pokračovat?`:`Older retouch layers (${pixelsOnly}) have no recorded strokes. They keep their previous colours, so check their edges afterwards. Continue?`)) return;
        setReplaying(true);
        const result=await replayRetouch(base,layers,map,{isCancelled:stale,
          onProgress:(current,total)=>setBusyLabel((cs?'Přepočítávám retuš ':'Recomputing retouch ')+current+' / '+total)});
        file=result.file;
        if(layers.length) retouchStack={base,layers:result.layers};
        if(crop) cropRect=mapCrop(crop,map,result.width,result.height);
      }
    }
    if(stale()) return;
    const url=URL.createObjectURL(file);
    onSetFiles(prev=>prev.map(f=>f===activeFile?{...f,file,previewUrl:url,retouchStack,rawRecipe:recipe,
      edits:{...(f.edits??INITIAL_EDITS),cropRect}}:f),'RAW · LibRaw');
  });

  const match = ()=>withBusy(cs?'Sjednocení série':'Matching series',async()=>{
    if (!activeFile || !await confirmAction(t.adjust_match_confirm.replace('{count}',String(files.length-1)))) return;
    const stats=async(f:UploadedFile)=>{
      const bmp=await createImageBitmap(f.file,{resizeWidth:128,resizeHeight:128});
      try { return sampleTone(bmp); } finally { bmp.close(); }
    };
    const ref=await stats(activeFile);
    const updates:Record<string,ManualEdits>={};
    const clamp=(n:number)=>Math.max(-100,Math.min(100,n));
    for (const [i,f] of files.entries()) {
      if(cancel.current || filesRef.current!==files) return;
      if(f===activeFile) continue;
      setBusyLabel((i+1)+' / '+files.length);
      const delta=matchTone(ref,await stats(f));
      const d=manualEdits.darkroom;
      updates[f.id]={...(f.edits??INITIAL_EDITS),brightness:clamp(manualEdits.brightness+delta.brightness),
        contrast:clamp(manualEdits.contrast+delta.contrast),saturation:manualEdits.saturation,vibrance:manualEdits.vibrance,
        darkroom:{...f.edits?.darkroom,temperature:clamp((d?.temperature??0)+delta.temperature),tint:clamp((d?.tint??0)+delta.tint)}};
    }
    if(!cancel.current && filesRef.current===files) commitEdits(updates,cs?'Sjednocení série':'Match series');
  });

  // --- Navigace mezi fotkami a klávesy ---
  const goTo = useCallback((index: number) => {
    const target = files[index];
    if (!target || target.id === activeFileId || retouchBusy) return;
    finishEdit();
    viewportRef.current?.clearMask();
    onSetActiveFileId(target.id);
  }, [files, activeFileId, onSetActiveFileId, finishEdit, retouchBusy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (retouchBusy || jobRef.current || target.closest('dialog')) return;
      const textInput = target.tagName === 'TEXTAREA' || target.isContentEditable || (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range');
      if (textInput) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (savingRef.current) return;
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (!savingRef.current) redo();
        return;
      }
      if (target.tagName === 'INPUT') return;
      if(e.key==='Escape') setClean(false);
      if(e.key.toLowerCase()==='f' && !e.ctrlKey && !e.altKey && !e.metaKey) setClean(v=>!v);
      if (e.key === 'ArrowLeft') goTo(activeIndex - 1);
      if (e.key === 'ArrowRight') goTo(activeIndex + 1);
      if (mode === 'retouch' && e.key === '[') setBrushSize((s) => Math.max(8, Math.round(s / 1.2)));
      if (mode === 'retouch' && e.key === ']') setBrushSize((s) => Math.min(240, Math.round(s * 1.2)));
      if (e.key === '\\' && !e.repeat) setIsComparing(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\') setIsComparing(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeIndex, goTo, mode, undo, redo, retouchBusy]);

  if (!activeFile) {
    return (
      <div className="flex h-full flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
        <p className="font-display text-3xl text-ink-100">{t.editor_no_image}</p>
        {history.past.length > 0 && <button onClick={undo} className="fm-btn-ghost">{t.retouch_undo}</button>}
        {history.future.length > 0 && <button onClick={redo} className="fm-btn-primary">{t.editor_redo}</button>}
        <button onClick={() => props.onNavigate({ view: 'upload' })} className="fm-btn-primary px-6">
          {t.editor_go_import}
        </button>
      </div>
    );
  }

  // V retuši se ukazuje originální soubor (plné rozlišení, bez posuvníků), aby
  // maska seděla na pixely, které se opravdu retušují.
  const viewportSrc = isComparing
    ? activeFile.originalPreviewUrl
    : mode === 'retouch'
      ? activeFile.previewUrl
      : editedPreviewUrl || activeFile.previewUrl;

  return (
    <div style={{'--panel':panel+'px','--thumb':thumb+'px'} as React.CSSProperties} className={'workbench flex h-full flex-1 flex-col overflow-hidden'+(clean?' clean':'')}>
      {syncOpen && <StyleDialog files={files} active={activeFile} onApply={commitEdits} onClose={() => setSyncOpen(false)} />}
      {/* Horní lišta */}
      <header className="relative z-20 flex h-12 flex-shrink-0 items-center gap-3 border-b border-hairline bg-ink-950/80 px-3 backdrop-blur-xl sm:px-5">
        <button onClick={props.onToggleSidebar} className="fm-icon-btn lg:hidden" aria-label="Menu">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 6h14M3 10h14M3 14h14" strokeLinecap="round" /></svg>
        </button>
        <div className="hidden min-w-0 flex-1 items-center gap-3 md:flex">
          <p className="truncate text-[13px] font-medium text-ink-100">{activeFile.file.name}</p>
          <span className="h-3.5 w-px flex-shrink-0 bg-hairline" aria-hidden />
          <p className="flex-shrink-0 font-mono text-[11px] tabular-nums text-ink-400">{activeIndex + 1} / {files.length}</p>
          <span className="h-3.5 w-px flex-shrink-0 bg-hairline" aria-hidden />
          <p className={`flex-shrink-0 text-[11px] ${storageStatus === 'error' ? 'text-[#ffb3c0]' : 'text-ink-500'}`} role="status" aria-live="polite">
            {storageStatus === 'error' ? t.storage_save_failed : storageStatus === 'saving' || draftEdits ? t.storage_saving : t.storage_saved}
            {storageStatus === 'error' && <button onClick={retryStorage} className="ml-2 underline">{t.storage_retry}</button>}
          </p>
        </div>
        {/* Na úzkém okně je menu schované, proto tu kroky zůstávají po ruce. */}
        <div className="flex-1 md:flex-none lg:hidden">
          <Segmented<Mode>
            value={mode}
            // Přes navigaci, ať s režimem drží krok i zvýraznění v postranním panelu.
            onChange={(m) => { if (!retouchBusy) props.onNavigate({ view: 'editor', action: m === 'adjust' ? 'base-edit' : m }); }}
            options={[
              { value: 'adjust', label: t.editor_mode_adjust },
              { value: 'retouch', label: t.editor_mode_retouch },
              { value: 'export', label: t.editor_mode_export },
            ]}
          />
        </div>
        <div className="flex flex-1 items-center justify-end gap-1">
          <ProofButton src={viewportSrc} cs={cs} fail={()=>addNotification(t.msg_error,'error')}/>
          <details className="relative">
            <summary className="fm-icon-btn cursor-pointer" aria-label={cs?'Rozložení':'Layout'}>
              <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><rect x="3" y="4" width="14" height="12" rx="2" /><path d="M12 4v12" /></svg>
            </summary>
            <div className="lab absolute top-10 right-0 bg-surface w-52">
              <label>{cs?'Šířka panelu':'Panel width'} {panel}
                <input type="range" min={280} max={430} step={10} value={panel} onChange={e=>{setPanel(+e.target.value);localStorage.setItem('fm.panel',e.target.value);}}/></label>
              <label>{cs?'Náhledy':'Thumbnails'} {thumb}
                <input type="range" min={60} max={150} step={10} value={thumb} onChange={e=>{setThumb(+e.target.value);localStorage.setItem('fm.thumb',e.target.value);}}/></label>
            </div>
          </details>
          <button className="fm-icon-btn" onClick={()=>setClean(true)} title={cs?'Celá plocha (F)':'Clean view (F)'}>
            <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 3.500H3.500V7M13 3.500h3.500V7M7 16.500H3.500V13M13 16.500h3.500V13" /></svg>
          </button>
          <button onClick={undo} disabled={history.past.length === 0 || retouchBusy || savingRetouch} className="fm-icon-btn" title={`${t.retouch_undo} (Ctrl+Z)`}>
            <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7.5 5 3.5 9l4 4M4 9h8a4.5 4.5 0 0 1 0 9h-2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button onClick={redo} disabled={history.future.length === 0 || retouchBusy || savingRetouch} className="fm-icon-btn" title="Ctrl+Shift+Z">
            <svg viewBox="0 0 20 20" className="h-[18px] w-[18px] -scale-x-100" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M7.5 5 3.5 9l4 4M4 9h8a4.5 4.5 0 0 1 0 9h-2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <button
            disabled={retouchBusy}
            onPointerDown={() => setIsComparing(true)}
            onPointerUp={() => setIsComparing(false)}
            onPointerLeave={() => setIsComparing(false)}
            className={`fm-chip ml-1 ${isComparing ? 'is-active' : ''}`}
            title={`${t.editor_compare_hint} (\\)`}
          >
            {t.editor_compare}
          </button>
          <button onClick={restoreOriginal} disabled={retouchBusy || savingRetouch || autoRunning} className="fm-icon-btn ml-1" title={t.editor_restore_original} aria-label={t.editor_restore_original}>
            <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden><path d="M4 8a6 6 0 1 1 0 5M4 3v5h5" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {mode === 'retouch' && <ToolDock value={retouchTool} onChange={changeRetouchTool} disabled={retouchBusy || savingRetouch || !!busyLabel} />}
        <main className="fm-stage relative isolate min-h-[45vh] flex-1 overflow-hidden">
          <CanvasViewport
            ref={viewportRef}
            imageSrc={viewportSrc}
            activeTool={mode === 'retouch' && !isComparing ? retouchTool : 'none'}
            brushSize={brushSize}
            brushHardness={brushHardness / 100}
            onStrokeEnd={sample => runRetouch(false, sample)}
            onLassoClick={onLassoClick}
            processing={retouchBusy || savingRetouch}
            overlay={isComparing ? null : changes?.map}
            floating={isComparing ? null : floating}
            onPlace={setPlace}
          />
          {inserting && picking && !isComparing && (
            <ObjectPicker sourceId={insertSource ?? activeFile.id} loadSource={loadInsertSource} onPick={pickObject} onClose={() => setPicking(false)} onError={insertFailed} />
          )}
          {isComparing && <span className="fm-chip is-active pointer-events-none absolute left-1/2 top-4 -translate-x-1/2">{t.editor_original}</span>}
          {clean && <button className="absolute right-2 top-2 bg-black/70 p-2" onClick={()=>setClean(false)}>Esc</button>}
          {batch && <div className="absolute bottom-4 left-4 flex gap-2">
            <button className="fm-btn-ghost" onClick={()=>{
              if(paused){resume.current?.();resume.current=null;}else resume.current=()=>{};
              setPaused(!paused);
            }}>{paused?(cs?'Pokračovat':'Resume'):(cs?'Pozastavit':'Pause')}</button>
            <button className="fm-btn-ghost" onClick={stop}>{cs?'Zastavit':'Stop'}</button>
          </div>}
          {replaying && <button className="fm-btn-ghost absolute bottom-4 left-4" onClick={stop}>{cs?'Zastavit':'Stop'}</button>}
          {mode === 'retouch' && !retouchBusy && !isComparing && (retouchTool !== 'insert' || floating) && (
            <p className="stage-hint">
              {retouchTool === 'clone' || retouchTool === 'heal' ? t.retouch_sample_hint : retouchTool === 'lasso' ? t.lasso_stage_hint : retouchTool === 'insert' ? t.insert_stage_hint : t.retouch_hint}
            </p>
          )}
          {(retouching || busyLabel) && (
            <div className="pointer-events-none absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-hairline bg-ink-950/80 px-4 py-1.5 text-[12px] text-ink-100 backdrop-blur-md">
              <span className="fm-spinner" />
              {busyLabel || (variantProgress !== null ? t.retouch_variants_progress.replace('{current}', String(variantProgress.current)).replace('{total}', String(variantProgress.total)) : t.retouch_running)}
            </div>
          )}
        </main>

        {/* Panel */}
        <aside className="fm-panel w-full flex-shrink-0 overflow-y-auto custom-scrollbar lg:w-[clamp(300px,24vw,420px)]">
          {mode === 'adjust' && (
            <AdjustPanel
              key={previewSourceKey}
              file={activeFile.file}
              edits={manualEdits}
              previewUrl={editedPreviewUrl}
              onChange={setEdit}
              onChangeStart={beginEdit}
              onChangeEnd={finishEdit}
              onAuto={runAuto}
              isAutoRunning={autoRunning}
              fileCount={files.length}
              onSync={() => { finishEdit(); setSyncOpen(true); }}
              onApplyToAll={applyEditsToAll}
              onMatch={files.length>1?match:undefined}
              busy={!!busyLabel}
              zebra={zebra}
              onZebra={()=>setZebra(!zebra)}
              recipe={activeFile.rawRecipe}
              onDevelop={activeFile.cullingSource==='embedded-jpeg-preview' && activeFile.originalFile?develop:undefined}
              onReset={() => activeFileId && commitEdits({ [activeFileId]: { ...INITIAL_EDITS, watermark: manualEdits.watermark } }, t.manual_reset)}
            />
          )}
          {mode === 'retouch' && (
            <fieldset disabled={!!busyLabel || retouchBusy || savingRetouch} className="min-w-0">
            <RetouchPanel
              context={retouchContext}
              onContextChange={setRetouchContext}
              compareVariants={compareVariants}
              harmonize={harmonize}
              onHarmonizeChange={setHarmonize}
              onCompareVariantsChange={setCompareVariants}
              brushSize={brushSize}
              onBrushSizeChange={setBrushSize}
              brushHardness={brushHardness}
              onBrushHardnessChange={setBrushHardness}
              strength={retouchStrength}
              onStrengthChange={setRetouchStrength}
              linesOnly={linesOnly}
              onLinesOnlyChange={setLinesOnly}
              perspective={perspective}
              onPerspectiveChange={setPerspective}
              layers={activeFile.retouchStack?.layers ?? []}
              onLayersChange={changeLayers}
              showChanges={showChanges}
              onShowChanges={setShowChanges}
              changedShare={changes?.share ?? null}
              feather={feather}
              onFeatherChange={setFeather}
              tool={retouchTool}
              insert={{
                files,
                activeFileId: activeFile.id,
                sourceId: insertSource ?? activeFile.id,
                onSource: id => { setInsertSource(id); setPicking(true); },
                picking,
                onPick: () => setPicking(true),
                place,
                baseScale: insertObject ? naturalScale(insertObject.sprite, viewportRef.current?.getImageSize()?.width ?? insertObject.sprite.photoWidth) : 1,
                hasShadow: !!insertObject?.shadow,
                onPlace: setPlace,
                onInsert: applyInsert,
                onDiscard: discardInsert,
              }}
              lasso={{
                status: lassoStatus,
                busy: lassoBusy,
                objectCount: lassoObjects.length,
                level: lassoObjects.length ? lassoObjects[lassoObjects.length - 1].level : null,
                levelCount: lassoObjects.length ? lassoObjects[lassoObjects.length - 1].candidates.length : 0,
                onLevelChange: changeLassoLevel,
                onRemove: removeLassoSelection,
                onClear: () => setLassoObjects([]),
              }}
            />
            </fieldset>
          )}
          {mode === 'export' && <CaptionPanel key={activeFile.id} busy={!!busyLabel}
            write={(caption, includeLook) => withBusy('XMP', async () => {
              const name = (activeFile.originalFile ?? activeFile.file).name.replace(/\.[^.]+$/, '') + '.xmp';
              const xml = toXmp(caption, includeLook ? manualEdits : undefined);
              await downloadBlob(new Blob([xml], { type:'application/rdf+xml' }), name);
            })}/>}
          {mode==='export' && <DeliveryPanel profiles={profiles} change={setProfiles} contact={contact}
            toggle={()=>setContact(!contact)} cs={cs} busy={!!busyLabel}/>}
          {mode === 'export' && (
            <ExportPanel
              options={exportOptions}
              onOptionsChange={setExportOptions}
              watermark={manualEdits.watermark}
              onWatermarkChange={(wm) => {
                const updates: Record<string, ManualEdits> = {};
                for (const file of filesRef.current) updates[file.id] = { ...(draftRef.current?.[file.id] || file.edits || INITIAL_EDITS), watermark: wm };
                if (draftRef.current) { draftRef.current = updates; setDraftEdits(updates); }
                else commitEdits(updates, t.manual_watermark);
              }}
              onChangeStart={beginEdit}
              onChangeEnd={finishEdit}
              fileCount={files.length}
              canUseNativeSave={canUseNativeSave}
              onDownload={handleDownload}
              onRawPng={activeFile.rawRecipe && activeFile.originalFile ? handleRawPng : undefined}
              rawBlocked={!!activeFile.retouchStack || !!manualEdits.watermark?.enabled || !!manualEdits.noiseReduction}
              onSaveAs={handleSaveAs}
              onExportAll={handleExportAll}
              busy={!!busyLabel}
            />
          )}
        </aside>
      </div>

      {pendingRetouch && (
        <RetouchVariants
          source={pendingRetouch.attempt.source}
          variants={pendingRetouch.variants}
          onApply={patch => {
            try {
              const chosen = pendingRetouch.variants.find(item => item.patch === patch)!;
              applyRetouchPatch(pendingRetouch.attempt, patch, pendingRetouch.mask, pendingRetouch.params(chosen.context));
            } finally {
              releaseRetouchVariants(pendingRetouch.variants);
              pendingRetouchRef.current = null;
              setPendingRetouch(null);
            }
          }}
          onCancel={cancelRetouchPreview}
        />
      )}

      {/* Filmový pás */}
      {files.length > 1 && (
        <nav className="filmstrip custom-scrollbar" aria-label={t.editor_filmstrip}>
          {files.map((f, i) => (
            <button
              key={f.id}
              disabled={retouchBusy}
              onClick={() => goTo(i)}
              className={`fm-thumb relative ${f.id === activeFileId ? 'is-active' : ''}`}
              title={f.file.name + (hasPhotoEdits(f) ? ' · ' + t.editor_edited_badge : '')}
              aria-label={f.file.name}
              aria-current={f.id === activeFileId ? 'true' : undefined}
            >
              <img src={f.previewUrl} alt="" className="h-full w-full object-cover" draggable={false} loading="lazy" />
              {hasPhotoEdits(f) && (
                <span
                  aria-hidden
                  className="absolute bottom-1 right-1 h-2 w-2 rounded-full bg-fm-green shadow-[0_0_0_1.5px_rgba(7,8,11,0.9)]"
                />
              )}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
};

export default EditorView;
