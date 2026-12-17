import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from '../contexts/LanguageContext';
import type { UploadedFile } from '../types';
import { design, families, formats, initialBrief, type Brief } from '../utils/graphicDesign';
import { paint, type Assets } from '../utils/graphicCanvas';
import { composePrompt } from '../utils/graphicPrompt';
import { graphicBlocked, refusal } from '../utils/graphicSafety';
import { PortraitSet } from '../utils/portraitSet';
import { downloadBlob } from '../utils/fileSave';
import { applyEditsAndExport } from '../utils/imageProcessor';
import { confirmAction } from '../utils/confirmAction';
import Header from './Header';
import { ScenePicker } from './ScenePreview';
import './graphics.css';

type Props = {
  files: UploadedFile[];
  activeFileId: string | null;
  onToggleSidebar: () => void;
  addNotification: (message: string, type?: 'info' | 'error') => void;
};
type Turn = { message: string; reply: string; before: Brief; index: number };
type Draft = { brief: Brief; index: number; photo?: Blob; logo?: Blob; turns?: Turn[] };
type Asset = 'photo' | 'logo';
const variants = Array.from({ length: 10 }, (_, i) => i);

function draftStore(save?: Draft) {
  return new Promise<Draft | undefined>((resolve, reject) => {
    const open = indexedDB.open('framemind-graphics', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('drafts');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('drafts', save ? 'readwrite' : 'readonly');
      const store = tx.objectStore('drafts');
      const request = save ? store.put(save, 'current') : store.get('current');
      tx.oncomplete = () => resolve(save ? save : request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

async function decode(blob: Blob) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(blob.type)) throw Error('Unsupported image');
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
}

export default function GraphicsView({files, activeFileId, onToggleSidebar, addNotification}: Props) {
  const cs = useTranslation().language === 'cs';
  const t = (a: string, b: string) => cs ? a : b;
  const [draft, setDraft] = useState<Draft>(() => ({ brief: initialBrief(), index: 0 }));
  const [assets, setAssets] = useState<Assets>({});
  const [busy, setBusy] = useState(true);
  const [storage, setStorage] = useState<'loading' | 'writing' | 'saved' | 'error'>('loading');
  const [status, setStatus] = useState<ReturnType<typeof paint>>('empty');
  const [ext, setExt] = useState<'png' | 'jpeg'>('png');
  const [bad, setBad] = useState<number[]>([]);
  const [previous, setPrevious] = useState<Pick<Draft, 'index'> & {seed: number}>();
  const [similar, setSimilar] = useState<number[]>([]);
  const [message,setMessage] = useState('');
  const [warning,setWarning] = useState('');
  const [portraitError,setPortraitError] = useState(false);
  const conversation = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const comparison = useRef<HTMLCanvasElement>(null);
  const [reference, setReference] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const { brief: b, index } = draft;
  const d = design(b, index);
  const comparing = reference !== null && reference !== index;
  useLayoutEffect(() => {
    if (comparison.current && comparing && !busy) {
      paint(comparison.current, b, reference, {...assets, cs}, 960);
    }
  }, [assets, b, reference, comparing, busy, cs]);
  useEffect(() => { setReference(null); }, [b.seed]);
  const active = files.find(f => f.id === activeFileId);
  const change = (patch: Partial<Brief>) => {
    setWarning('');
    setDraft(prev => ({ ...prev, brief: { ...prev.brief, ...patch } }));
  };
  const person = b.scene?.agent ? b.scene.person ?? 'woman' : null;
  useEffect(() => {
    let active = true;
    setPortraitError(false);
    setAssets(prev => prev.portraits ? {...prev, portraits:undefined} : prev);
    if (person) PortraitSet.load(person).then(portraits => {
      if (active) setAssets(prev => ({...prev, portraits}));
    }).catch(() => { if (active) setPortraitError(true); });
    return () => {active=false;};
  },[person]);

  function send() {
    if (busy || !message.trim()) return;
    const {brief,reply,blocked} = composePrompt(b,message.trim(),cs);
    if (blocked) { setWarning(reply); return; }
    setWarning('');
    const turn = {message:message.trim(),reply,before:b,index};
    setDraft(prev => ({...prev,brief,turns:[...(prev.turns ?? []),turn].slice(-30)}));
    setPrevious(undefined);
    setMessage('');
  }
  function undoPrompt() {
    const turn = draft.turns?.at(-1);
    if (!turn) return;
    setWarning('');
    setDraft({...draft, brief:turn.before, index:turn.index,turns:draft.turns.slice(0,-1)});
    setMessage(turn.message);
    setPrevious(undefined);
  }
  useEffect(() => {
    const log = conversation.current;
    if (log) log.scrollTop = log.scrollHeight;
  },[draft.turns]);

  useEffect(() => {
    let alive = true;
    async function init() {
      await Promise.all(families.map(f => document.fonts.load('700 36px "' + f + '"', 'Příliš žluťoučký kůň ABC'))).catch(() => {});
      const mark = new Image();
      mark.src = '/brand/mark.webp';
      try {
        await mark.decode();
        if (alive) setAssets({mark});
        const saved = await draftStore();
        if (saved) {
          const photo = saved.photo && await decode(saved.photo);
          const logo = saved.logo && await decode(saved.logo);
          if (alive) { setDraft(saved); setAssets({ photo, logo, mark }); }
        }
        if (alive) setStorage('saved');
      } catch {
        if (alive) setStorage('error');
      } finally {
        if (alive) setBusy(false);
      }
    }
    void init();
    return () => { alive = false; };
  }, []);

  const canWrite = storage !== 'loading' && storage !== 'error';
  useEffect(() => {
    if (!canWrite) return;
    let alive = true;
    setStorage('writing');
    draftStore(draft).then(() => { if (alive) setStorage('saved'); }, () => { if (alive) setStorage('error'); });
    return () => { alive = false; };
  }, [draft, canWrite]);

  useLayoutEffect(() => {
    if (busy) return;
    setStatus(paint(canvas.current!, b, index, {...assets,cs}));
  }, [assets, b, index, busy, cs]);

  useEffect(() => {
    if (busy) return;
    const timer = setTimeout(() => {
      const failed: number[] = [];
      const repeats: number[] = [];
      // Compare downsampled rendered pixels, including any manual overrides.
      const sample = document.createElement('canvas');
      sample.width = sample.height = 24;
      const ctx = sample.getContext('2d', {willReadFrequently:true})!;
      const seen: Uint8ClampedArray[] = [];
      strip.current?.querySelectorAll('canvas').forEach((el, i) => {
        const result = paint(el, b, i, {...assets,cs}, 210);
        if (result === 'overflow') failed.push(i);
        if (result !== 'ready') return;
        ctx.drawImage(el, 0, 0, 24, 24);
        const pixels = ctx.getImageData(0,0,24,24).data;
        if (seen.some(other => pixels.reduce((sum, v, j) => sum + Math.abs(v - other[j]), 0) < pixels.length * 2)) {
          repeats.push(i);
        } else seen.push(pixels);
      });
      setBad(failed);
      setSimilar(repeats);
    }, 140);
    return () => clearTimeout(timer);
  }, [assets, b, busy, cs]);

  async function setAsset(key: Asset, source?: File | UploadedFile) {
    if (person) return;
    setBusy(true);
    try {
      let blob: Blob;
      if (source instanceof File) blob = source;
      else if (source) blob = source.edits
        ? await applyEditsAndExport(source.previewUrl, source.edits, {format:'png', quality:100, scale:1, maxSize:2400})
        : source.file;
      const image = blob ? await decode(blob) : undefined;
      setAssets(prev => ({ ...prev, [key]: image }));
      setDraft(prev => ({ ...prev, [key]: blob }));
    } catch {
      addNotification(t('Obrázek nelze načíst. Použij PNG, JPEG nebo WebP.', 'Cannot open image. Use PNG, JPEG or WebP.'), 'error');
    } finally { setBusy(false); }
  }

  async function saveImage() {
    if (busy || warning || status !== 'ready' || graphicBlocked(b)) return;
    setBusy(true);
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.current!.toBlob(data => data ? resolve(data) : reject(Error('Encoding failed')), 'image/' + ext, .95));
      const name = b.format.split(/[ /]/)[0] + '-' + d.width + 'x' + d.height + '-' + d.seed;
      await downloadBlob(blob, name + (ext === 'png' ? '.png' : '.jpg'));
    } catch (error) {
      if ((error as Error).name !== 'AbortError') addNotification(t('Export se nezdařil', 'Export failed'), 'error');
    } finally { setBusy(false); }
  }

  async function reset() {
    if (!await confirmAction(t('Vymazat rozpracovanou grafiku včetně vložených obrázků?', 'Clear the current graphic including attached images?'))) return;
    setDraft({brief: initialBrief(), index: 0});
    setWarning('');
    setPrevious(undefined);
    setMessage('');
    setAssets(prev => ({mark:prev.mark}));
  }

  const auto = t('Automaticky', 'Automatic');
  const overflow = t('Text se nevejde. Zkrať ho nebo zvětši prostor pro text.', 'Text does not fit. Shorten it or increase the text area.');
  function range(key: 'space'|'size'|'align'|'intensity'|'photoSize'|'logoSize', name: string, min: number, max: number, value = b[key]) {
    return <label className="art-slider">{name}<output>{value}%</output>
      <input type="range" min={min} max={max} value={value} onChange={e => change({[key]: Number(e.target.value)})} />
    </label>;
  }
  function attach(key: Asset, title: string) {
    return <div className="art-file">
      <label>{assets[key] ? t('Změnit ·', 'Replace ·') : '+'} {title}
        <input type="file" aria-label={title} accept="image/png,image/jpeg,image/webp" onChange={e => {
          const file = e.target.files?.[0];
          if (file) void setAsset(key, file);
          e.target.value = '';
        }}/>
      </label>
      {assets[key] && <button aria-label={t('Odebrat ', 'Remove ') + title} onClick={() => setAsset(key)}>×</button>}
    </div>;
  }
  return <>
    <Header title={t('Grafika', 'Graphics')} onToggleSidebar={onToggleSidebar} actions={<>
      <button disabled={busy} className="fm-btn-ghost" onClick={reset}>{t('Nová grafika', 'New graphic')}</button>
      <select className="art-format" value={b.format} aria-label={t('Formát', 'Format')} disabled={busy}
        onChange={e => change({format: e.target.value as Brief['format']})}>
        {Object.entries(formats).map(([name,[w,h]]) => <option key={name} value={name}>{name} · {w} × {h}</option>)}
      </select>
      <select className="art-format" value={ext} aria-label={t('Typ souboru', 'File type')} disabled={busy}
        onChange={e => setExt(e.target.value as typeof ext)}><option value="png">PNG</option><option value="jpeg">JPEG</option></select>
      <button className="fm-btn-primary" disabled={busy || !!warning || status !== 'ready'} onClick={saveImage}>{t('Uložit obrázek', 'Save image')}</button>
    </>}/>
    <div className="art-workbench">
      <section className="art-stage">
        <div className={'art-stage-images' + (comparing ? ' is-pair' : '')}>
          <div className="art-preview">
            <canvas ref={canvas} aria-label={b.title || t('Náhled', 'Preview')} />
            {comparing && <span>{t('K exportu', 'Export')} · {index + 1}</span>}
          </div>
          {comparing && <div className="art-preview art-reference">
            <canvas ref={comparison} aria-label={t('Připnutá varianta', 'Pinned variation')} />
            <span>{t('Připnuto', 'Pinned')} · {reference + 1}</span>
          </div>}
        </div>
        <div className="art-readout" role="status">
          <span className={status === 'overflow' || status === 'blocked' || portraitError ? 'art-error' : ''}>
            {status === 'blocked' ? refusal(cs) :
            status === 'loading' ? (portraitError ? t('3D portréty nejsou dostupné','3D portraits unavailable') : t('Načítám místní portréty…','Loading local portraits…')) :
            status === 'overflow' ? overflow : status === 'empty' ? t('Napiš zadání do chatu', 'Write a prompt in chat') :
              d.font.replace(' Variable','') + '  ·  ' + d.accent.toUpperCase()}
          </span>
          <span>{d.width} × {d.height} px</span>
        </div>
        <div className="art-choices">
          <div className="art-readout">
            <h2>{t('Varianty', 'Variations')} · {index + 1} / {variants.length}</h2>
            <button disabled={busy || (reference === null && status !== 'ready')} aria-pressed={reference !== null}
              onClick={() => setReference(reference === null ? index : null)}>
              {reference === null ? t('Připnout k porovnání', 'Pin to compare') : t('Odepnout', 'Unpin') + ' · ' + (reference + 1)}
            </button>
            {previous && <button disabled={busy} onClick={() => {
              setDraft(prev => ({ ...prev, brief:{...prev.brief,seed:previous.seed}, index:previous.index }));
              setPrevious(undefined);
              strip.current?.children[previous.index]?.scrollIntoView({block:'nearest',inline:'nearest'});
            }}>{t('Vrátit sadu','Restore set')}</button>}
            <button disabled={busy} onClick={() => {
              setPrevious({seed:b.seed,index});
              change({seed: initialBrief().seed});
              strip.current?.scrollTo(0,0);
              setDraft(prev => ({...prev, index:0}));
            }}>{t('Vytvořit dalších 10', 'Generate 10 more')} ↻</button>
          </div>
          {reference === index && <p className="px-4 pb-2 text-xs text-ink-300">{t('Vyber další variantu pro porovnání', 'Select another variation to compare')}</p>}
          <div className="art-strip custom-scrollbar" ref={strip}>
            {variants.map(i => <button key={i} disabled={busy} aria-pressed={i === index}
              aria-label={t('Varianta ', 'Variation ') + (i + 1)} onClick={() => setDraft(prev => ({ ...prev, index: i }))}>
              <canvas />{reference === i && <small>{t('Připnuto', 'Pinned')}</small>}{bad.includes(i) && <span title={overflow}>!</span>}
              {similar.includes(i) && <span title={t('Velmi podobná varianta','Very similar variation')}>≈</span>}
            </button>)}
          </div>
        </div>
      </section>
      <fieldset disabled={busy} className="art-controls custom-scrollbar">
        <div className={storage === 'error' ? 'art-error' : 'art-note'} role="status">
          {storage === 'error' ? t('Koncept se neukládá', 'Draft storage unavailable') :
            storage === 'saved' ? t('Koncept uložen v počítači', 'Draft saved locally') : t('Pracuji…', 'Working…')}
        </div>
        <section className="art-chat">
          <h2>{t('Zadání grafiky','Design prompt')}</h2>
          <div className="art-log custom-scrollbar" ref={conversation} role="log">
            {!draft.turns?.length && <p>{t('Popiš scénu, postavu a styl. Přesný text dej do uvozovek. Další zprávou návrh upravíš.',
              'Describe the scene, character and style. Quote exact copy. Refine it in the next message.')}</p>}
            {draft.turns?.map((turn,i) => <div key={i}>
              <p className="art-msg">{turn.message}</p>
              <p>{turn.reply}</p>
            </div>)}
          </div>
          <textarea aria-label={t('Zpráva','Message')} rows={3} maxLength={2000}
            placeholder={draft.turns?.length ? t('Co mám změnit?', 'What should change?') :
              t('LinkedIn, portrét ženy, za ní noční město, logo FrameMind', 'LinkedIn, portrait of a woman, city at night, FrameMind branding')}
            value={message} onChange={e => setMessage(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
            }} />
          {warning && <p role="alert" className="art-error">{warning}</p>}
          <div className="art-send">
            {draft.turns?.length ? <button onClick={undoPrompt}>↶ {t('Zpět','Undo')}</button> : <span>Shift + Enter ↵</span>}
            <button disabled={!message.trim()} onClick={send}>{draft.turns?.length ? t('Upravit', 'Refine') : t('Vytvořit', 'Create')} ↑</button>
          </div>
          <details>
            <summary>{t('Co umí Grafika','Graphics guide')}</summary>
            <p>{t('Zkus portrét muže nebo ženy, teplé nebo filmové světlo, detail, noční město, hory, les, jezero, měsíc nebo déšť.',
              'Try a man or woman, warm or cinematic lighting, a close up, city at night, mountains, forest, lake, moon or rain.')}</p>
            <p>{t('Studio rozpoznává konkrétní pokyny bez AI. Pro jiné objekty vlož fotku.',
              'Studio interprets supported instructions without AI. Attach a photo for other subjects.')}</p>
          </details>
        </section>
        {person ? <section className="art-people">
          <h2>{t('Fiktivní 3D portrét','Fictional 3D portrait')}</h2>
          <p className="art-note">{t('Jen oblečené dospělé postavy. Vlastní snímky a loga zůstanou stranou. Export obsahuje označení 3D.',
            'Clothed adults only. Uploaded images and logos are kept separate. Exports carry a 3D label.')}</p>
          <label>{t('Postava','Character')}
            <select value={person} onChange={e=>change({scene:{...b.scene,person:e.target.value as typeof person}})}>
              <option value="woman">{t('Žena','Woman')}</option><option value="man">{t('Muž','Man')}</option>
              <option value="any">{t('Střídat','Alternate')}</option>
            </select>
          </label>
          <label className="art-slider">{t('Filmové světlo','Cinematic lighting')}
            <input type="range" min={0} max={100} value={b.scene.light ?? (12+index*8)}
              onChange={e=>change({scene:{...b.scene,light:Number(e.target.value)}})}/>
          </label>
          <label className="art-slider">{t('Přiblížení','Zoom')}
            <input type="range" min={100} max={130} value={b.scene.crop ?? 100}
              onChange={e=>change({scene:{...b.scene,crop:Number(e.target.value)}})}/>
          </label>
          <button onClick={()=>change({scene:{...b.scene,agent:false}})}>{t('Odebrat postavu','Remove character')}</button>
        </section> : <>
        <div className="art-pair">{attach('photo', t('Fotka', 'Photo'))}{attach('logo', 'Logo')}</div>
        {active && <button className="art-use" onClick={() => setAsset('photo',active)}>{t('Použít aktivní fotku', 'Use current photo')}</button>}
        {assets.photo && range('photoSize',t('Velikost fotky','Photo size'),25,100)}
        </>}
        {((assets.logo && !person) || b.scene?.brand) && range('logoSize',t('Velikost loga','Logo size'),50,180)}
        <ScenePicker brief={b} cs={cs} change={change} />
        <details>
          <summary>{t('Upravit text', 'Edit copy')}</summary>
        <label>{t('Nadpis', 'Headline')}
          <textarea rows={2} maxLength={180} placeholder={t('Text na obrázku', 'Text on the graphic')} value={b.title}
            onChange={e => change({title:e.target.value})} />
        </label>
        <label>{t('Podnadpis', 'Subtitle')}
          <textarea rows={2} maxLength={240} placeholder={t('Volitelný', 'Optional')} value={b.caption} onChange={e => change({caption:e.target.value})} />
        </label>
        </details>
        <details>
          <summary>{t('Vzhled', 'Appearance')}</summary>
          <div className="art-pair">
            <label>{t('Podklad', 'Paper')}
              <select value={b.tone} onChange={e => change({tone:e.target.value as Brief['tone']})}>
                <option value="auto">{auto}</option><option value="dark">{t('Tmavý','Dark')}</option><option value="light">{t('Světlý','Light')}</option>
              </select>
            </label>
            <label>{t('Motiv','Motif')}
              <select value={b.motif} onChange={e => change({motif:e.target.value as Brief['motif']})}>
                <option value="auto">{auto}</option><option value="waves">{t('Vlny','Waves')}</option>
                <option value="planes">{t('Plochy','Planes')}</option><option value="rings">{t('Prstence','Rings')}</option>
                <option value="none">{t('Bez motivu','None')}</option>
              </select>
            </label>
          </div>
          <div className="art-color">
            <label><input type="color" value={d.accent} onChange={e => change({accent:e.target.value})}/>{d.accent.toUpperCase()}</label>
            <button aria-pressed={!!b.accent} onClick={() => change({accent:b.accent ? '' : d.accent})}>
              {b.accent ? t('Uvolnit barvu','Unlock color') : t('Zamknout barvu','Lock color')}
            </button>
          </div>
          {range('intensity',t('Síla motivu','Motif opacity'),0,100)}
        </details>
        <details>
          <summary>{t('Písmo a kompozice','Type and composition')}</summary>
          <label>{t('Písmo','Typeface')}
            <select value={b.font} onChange={e => change({font:e.target.value})}>
              <option value="">{auto}</option>{families.map(f => <option key={f} value={f}>{f.replace(' Variable','')}</option>)}
            </select>
          </label>
          <label>{t('Poloha textu','Text placement')}
            <select value={b.side} onChange={e => change({side:e.target.value as Brief['side']})}>
              <option value="auto">{auto}</option><option value="left">{t('Vlevo','Left')}</option>
              <option value="right">{t('Vpravo','Right')}</option><option value="top">{t('Nahoře','Top')}</option>
              <option value="bottom">{t('Dole','Bottom')}</option>
            </select>
          </label>
          {range('size',t('Velikost nadpisu','Headline size'),50,100)}
          {range('space',t('Prostor pro text','Text area'),35,85,Math.round(d.share*100))}
          {range('align',t('Svislá pozice','Vertical position'),0,100,Math.round(d.align*100))}
          <button onClick={() => change({side:d.side, font:d.font, space:d.share*100, align:d.align*100, centered:d.center})}>
            {t('Zachovat rozložení a písmo','Keep layout and type')}
          </button>
          <button className="block" onClick={() => change({side:'auto',font:'',space:0,align:-1,size:100,centered:undefined})}>{t('Obnovit automatiku','Reset typography')}</button>
        </details>
      </fieldset>
    </div>
  </>;
}
