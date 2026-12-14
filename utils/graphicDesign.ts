export const formats = {
  'LinkedIn': [1200, 627], 'LinkedIn 4:5': [1080, 1350], 'LinkedIn 1:1': [1200, 1200],
  'YouTube': [1920, 1080], 'Instagram': [1080, 1350], 'Instagram 1:1': [1080, 1080],
  'Facebook': [1200, 630], 'Stories / Reels / TikTok': [1080, 1920],
} as const;

export const families = ['Inter Variable', 'Manrope Variable', 'Georgia', 'Geist Mono Variable'];
export type Side = 'left' | 'right' | 'top' | 'bottom';
export type Motif = 'waves' | 'rings' | 'planes' | 'none';
export type Layer = 'skyline' | 'stars' | 'sun' | 'peaks' | 'water' | 'grid' | 'network' | 'rays' | 'mist' | 'rain' | 'trees' | 'moon';
export type Scene = {
  layers: Layer[];
  brand?: boolean;
  agent?: boolean;
  hair?: 'black' | 'blonde' | 'red' | 'brown';
  haircut?: 'bob' | 'long' | 'ponytail';
  suit?: string;
  glasses?: boolean;
  glamour?: boolean;
  outfit?: 'dress' | 'jacket';
  secondary?: string;
  plain?: boolean;
  noText?: boolean;
};
export type Brief = {
  scene?: Scene;
  direction: string;
  format: keyof typeof formats;
  title: string;
  caption: string;
  tone: 'auto' | 'dark' | 'light';
  motif: 'auto' | Motif;
  accent: string;
  font: string;
  side: 'auto' | Side;
  size: number;
  space: number;
  align: number;
  logoSize: number;
  photoSize: number;
  intensity: number;
  centered?: boolean;
  seed: number;
};
export function initialBrief(): Brief {
  return {
    direction: '', format: 'LinkedIn', title: '', caption: '', tone: 'auto', motif: 'auto',
    accent: '', font: '', side: 'auto', size: 100, space: 0, align: -1,
    logoSize: 100, photoSize: 100, intensity: 100, seed: crypto.getRandomValues(new Uint32Array(1))[0],
  };
}

function hash(text: string) {
  let n = 2166136261;
  for (const char of text) n = Math.imul(n ^ char.codePointAt(0)!, 16777619);
  return n >>> 0;
}
export function random(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export const palette: [RegExp, string][] = [
  [/modr|blue/, '#398bff'], [/zelen|green/, '#27bc78'], [/cerven|\bred\b/, '#f53d39'],
  [/oranz|orange/, '#ff7334'], [/fial|purple|violet/, '#9864ff'], [/ruzov|pink/, '#ff559a'],
  [/tyrkys|turquoise|cyan/, '#00c6be'], [/zlat|gold/, '#d6a147'], [/zlut|yellow/, '#ffcf27'],
];
export function interpret(input: string) {
  const t = input.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const accent = t.match(/#[a-f0-9]{6}\b/)?.[0] || palette.find(([re]) => re.test(t))?.[1];
  const motif: Motif = /bez (grafiky|efektu)|plain/.test(t) ? 'none' :
    /kruh|prsten|orbit|ring|circl/.test(t) ? 'rings' :
    /vln|wave|fluid/.test(t) ? 'waves' : /hranat|geometr|sport|plane/.test(t) ? 'planes' : undefined;
  const side: Side = /vpravo|\bright\b/.test(t) ? 'right' : /vlevo|\bleft\b/.test(t) ? 'left' :
    /nahore|\btop\b/.test(t) ? 'top' : /dole|bottom/.test(t) ? 'bottom' : undefined;
  const tone = /tmav|nocni|dark|night/.test(t) ? 'dark' : /svetl|light|bile pozadi/.test(t) ? 'light' : undefined;
  const font = /elegan|luxus|editorial|serif/.test(t) ? families[2] : /mono|kod|code/.test(t) ? families[3] : undefined;
  const energy = /klid|jemn|minimal|calm|quiet/.test(t) ? 0.35 : /akcn|dynam|sport|bold/.test(t) ? 1 : 0.68;
  return { accent, motif, tone, side, font, energy };
}

// Keep copy out of the seed: correcting a typo should never regenerate the artwork.
export function design(b: Brief, index: number) {
  const hint = interpret(b.direction);
  const seed = hash(JSON.stringify([b.seed, b.direction, index]));
  const rng = random(seed);
  const sequence = hash(b.seed + b.direction) + index;
  const [width, height] = formats[b.format];
  const vertical = height > width * 1.4 || (height > width * .8 && sequence % 5 !== 0);
  const sides: Side[] = vertical ? ['top', 'bottom'] : ['left', 'right'];
  const side = b.side === 'auto' ? hint.side ?? sides[sequence % 2] : b.side;
  const motifs: Motif[] = ['waves', 'rings', 'planes'];
  const motif = b.motif === 'auto' ? (b.scene ? 'none' : hint.motif ?? motifs[sequence % 3]) : b.motif;
  const dark = (b.tone === 'auto' ? hint.tone : b.tone) ?? (sequence % 4 < 2 ? 'dark' : 'light');
  const angle = (sequence * 137.508) % 360;
  const hex = [0, 240, 120].map(a =>
    Math.round(147 + 105 * Math.cos((angle + a) * Math.PI / 180)).toString(16).padStart(2, '0')).join('');
  return {
    width, height, side, seed, motif, energy: hint.energy, dark: dark === 'dark',
    accent: b.accent || hint.accent || (b.scene?.brand ? '#834dff' : '#' + hex),
    font: b.font || hint.font || (b.scene?.brand ? families[1] : families[(sequence + Math.floor(sequence / 3)) % 3]),
    share: b.space ? b.space / 100 : b.scene?.agent ? .42 + rng() * .105 : .49 + rng() * .15,
    align: b.align < 0 ? rng() : b.align / 100,
    center: b.centered ?? (rng() > .5 && (side === 'top' || side === 'bottom')),
  };
}

export type Box = { x: number; y: number; w: number; h: number };
export function contain(box: Box, ratio: number, scale = 1): Box {
  const w = Math.min(box.w, box.h * ratio) * scale, h = w / ratio;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

export function regions(d: ReturnType<typeof design>, hasLogo: boolean, logoSize: number) {
  const { width: w, height: h, share, side } = d;
  const unit = Math.min(w, h);
  const pad = Math.max(unit * .065, Math.max(w, h) * .043);
  const across = side === 'left' || side === 'right';
  const pivot = (across ? w : h) * share;
  const near = side === 'left' || side === 'top';
  const copy = {
    x: pad + (side === 'right' ? w - pivot : 0),
    y: pad + (side === 'bottom' ? h - pivot : 0),
    w: across ? pivot - 1.35 * pad : w - pad * 2,
    h: across ? h - pad * 2 : pivot - pad * 1.35,
  };
  const art = {
    x: across && near ? pivot : 0, y: !across && near ? pivot : 0,
    w: across ? w - pivot : w, h: across ? h : h - pivot,
  };
  const photo = { x: art.x + .28 * pad, y: art.y + .28 * pad, w: art.w - .56 * pad, h: art.h - .56 * pad };
  const logo = { ...copy, w: copy.w * .48 * logoSize / 100, h: Math.min(unit * .095 * logoSize / 100, copy.h * .24) };
  if (d.center) logo.x += (copy.w - logo.w) / 2;
  if (hasLogo) {
    copy.y += logo.h + .5 * pad;
    copy.h -= logo.h + .5 * pad;
  }
  return { copy, logo, art, photo, unit, pad };
}

// Preserve explicit breaks. Never silently truncate a word, identifier or URL.
export function wrap(text: string, width: number, measure: (line: string) => number) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/(?<=\s)(?=\S)/u)) {
      if (line && measure((line + word).trimEnd()) > width) {
        lines.push(line.trimEnd());
        line = '';
      }
      line += word;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
