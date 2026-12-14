import { families, interpret, palette, type Brief, type Layer, type Scene, type Side } from './graphicDesign';

const layers: [Layer, RegExp, string, string][] = [
  ['skyline', /mest\w*|mrakodrap\w*|metropol\w*|skylin\w*|city|praha/, 'město', 'city'],
  ['stars', /hvezd\w*|vesmir\w*|galaxi\w*|stars?|space/, 'hvězdy', 'stars'],
  ['sun', /slunc\w*|z[aá]pad\w*|vychod\w*|sun\w*/, 'slunce', 'sun'],
  ['peaks', /hor[ayueo]\w*|horsk\w*|skal\w*|vrchol\w*|mountain\w*|peaks?/, 'hory', 'mountains'],
  ['water', /vod[auye]\w*|jezer\w*|ocean\w*|mor[eis]\w*|rek[auy]\w*|water|lake|sea/, 'voda', 'water'],
  ['grid', /mriz\w*|perspektiv\w*|grid\w*|retro\w*/, 'mřížka', 'grid'],
  ['network', /sit[eim]?|uzl\w*|obvod\w*|technolog\w*|datov\w*|digital\w*|network\w*|circuit\w*/, 'síť', 'network'],
  ['rays', /paprsk\w*|laser\w*|pruh\w*|reflektor\w*|beams?|rays?/, 'paprsky', 'rays'],
  ['mist', /mlh\w*|kour\w*|opar\w*|fog|mist|smoke/, 'mlha', 'mist'],
  ['rain', /dest\w*|de[sš]ti\w*|kapk\w*|rain\w*/, 'déšť', 'rain'],
  ['trees', /les[ayeiu]?|strom\w*|smrk\w*|forest\w*|trees?/, 'les', 'forest'],
  ['moon', /mesic\w*|luna|moon/, 'měsíc', 'moon'],
];

function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
}

function platform(t: string): Brief['format'] | undefined {
  const square = /1\s*:\s*1|ctver|square/.test(t);
  const portrait = /4\s*:\s*5|na vysku|portrait/.test(t);
  if (/tiktok|story|stories|reels?|9\s*:\s*16|shorts/.test(t)) return 'Stories / Reels / TikTok';
  if (/instagram|\big\b/.test(t)) return square ? 'Instagram 1:1' : 'Instagram';
  if (/youtube|\byt\b|16\s*:\s*9/.test(t)) return 'YouTube';
  if (/facebook|\bfb\b/.test(t)) return 'Facebook';
  if (/linkedin|linked-in/.test(t) || square || portrait) return square ? 'LinkedIn 1:1' : portrait ? 'LinkedIn 4:5' : 'LinkedIn';
}

const opposite: Record<Side,Side> = {left:'right',right:'left',top:'bottom',bottom:'top'};

function excluded(t: string, match: RegExpExecArray) {
  return /\b(bez|odeber|odstran|smaz|vymaz|nechci|zrus|no|remove|without)\s+(?:\w+\s+){0,2}$/.test(t.slice(0,match.index));
}
function contains(t: string, pattern: RegExp) {
  return new RegExp('\\b(?:' + pattern.source + ')\\b').exec(t);
}

function words(raw: string) {
  const quotes: string[] = [];
  let title: string | undefined, caption: string | undefined;
  const control = raw.replace(/[„“"«]([^"”“»]+)[“”"»]/gu, (_, value, offset) => {
    const prefix = normalize(raw.slice(0,offset));
    if (/(?:podnadpis|podtitulek|subtitle|caption|podtext)\w*\s*(?:na|bude|je|:|=)?\s*$/.test(prefix)) caption = value;
    else if (/(?:nadpis|titulek|napis|headline|title|text)\w*\s*(?:na|bude|je|:|=)?\s*$/.test(prefix)) title = value;
    else quotes.push(value);
    return ' ';
  }).replace(/(?:^|[\s,;])((?:pod)?nadpis|(?:pod)?titulek|subtitle|caption|headline|title|text)\s*(?::|=|\bna\b)\s*([^,;\n]+)/giu,
    (_, key, value) => {
      if (/^(pod|subtitle|caption)/i.test(key)) caption ??= value.trim();
      else title ??= value.trim();
      return ' ';
    });
  title ??= quotes.shift();
  caption ??= quotes.shift();
  return { title, caption, control: normalize(control) };
}

// Turn a message into an explicit, reversible change. Never interpret quoted copy as styling.
export function composePrompt(current: Brief, raw: string, cs: boolean) {
  const {title, caption, control: t} = words(raw);
  const language = (cz: string, en: string) => cs ? cz : en;
  const first = !current.scene;
  const b: Brief = { ...current };
  const scene: Scene = { ...current.scene, layers: [...(current.scene?.layers ?? [])] };
  const applied: string[] = [];
  const mark = (cz:string, en:string) => applied.push(language(cz,en));
  const format = platform(t);
  if (format) { b.format = format; applied.push(format); }
  if (title !== undefined && title.trim()) { b.title = title; scene.noText = false; mark('nadpis','headline'); }
  if (caption !== undefined) { b.caption = caption; mark('podnadpis','subtitle'); }
  if (/(?:bez|smaz|odeber|odstran|no|remove) (?:podnadpis|podtitul|subtitle)/.test(t)) {
    b.caption = ''; mark('bez podnadpisu','no subtitle');
  }
  if (/bez textu|bez napisu|no text|remove text/.test(t)) {
    b.title = b.caption = ''; scene.noText = true; mark('bez textu','no text');
  }
  const brand = contains(t,/frame\s?mind\w*/);
  if (brand) {
    scene.brand = !excluded(t,brand);
    if (scene.brand) {
      b.tone = 'dark'; b.font = families[1]; b.accent = '#793cff';
      scene.secondary = '#00dcbb';
      if (!b.title && !scene.noText) b.title = 'FrameMind';
      applied.push('FrameMind');
    } else mark('bez značky','brand off');
  }
  const person = contains(t,/agentk\w*|agentku|spionk\w*|zen[ayuo]\w*|woman|female agent|spy|postav[auy]/);
  if (person) {
    scene.agent = !excluded(t,person);
    mark(scene.agent ? 'agentka' : 'bez postavy',scene.agent ? 'agent' : 'no character');
  }
  if (/sexy|glam|svudn|smysln/.test(t)) { scene.glamour = true; mark('večerní styl','evening wear'); }
  if (/business|formalni|kancelar|profesionalni/.test(t)) { scene.glamour = false; mark('kostým','business suit'); }
  if (/\b(sak[oau]|sakem|kostym\w*|suit|jacket)\b/.test(t)) {
    scene.outfit = 'jacket'; mark('sako','jacket');
  } else if (/\b(sat[yue]|satech|satu|dress|gown)\b/.test(t)) {
    scene.outfit = 'dress'; scene.glamour = true; mark('šaty','dress');
  }
  const glasses = contains(t,/bryl\w*|sunglasses|glasses/);
  if (glasses) {
    scene.glasses = !excluded(t,glasses);
    mark(scene.glasses?'brýle':'bez brýlí',scene.glasses?'glasses':'no glasses');
  }
  const hair = /blond|svetl\w* vlas/.test(t) ? 'blonde' : /zrz|rud\w* vlas/.test(t) ? 'red' :
    /hned\w* vlas|brunet/.test(t) ? 'brown' : /cern\w* vlas|cernovlas/.test(t) ? 'black' : undefined;
  if (hair) { scene.hair = hair; mark('barva vlasů','hair color'); }
  const cut = /kratk\w* vlas|mikad|bob\b/.test(t) ? 'bob' : /culik|ponytail/.test(t) ? 'ponytail' :
    /dlouh\w* vlas|long hair/.test(t) ? 'long' : undefined;
  if (cut) { scene.haircut = cut; mark('účes','hairstyle'); }
  const colors: string[] = [];
  const style = t.replace(/\b(\w+)\s+(sako|saku|sakem|kostym\w*|sat\w*|suit|jacket)\b/g, (phrase, word) => {
    const color = interpret(word).accent ?? (/bil|white/.test(word) ? '#e5e3de' : /cern|black/.test(word) ? '#141322' : '');
    if (!color) return phrase;
    scene.suit = color; mark('oděv','outfit'); return '';
  });
  const hints = interpret(style);
  for (const word of style.match(/#[a-f0-9]{6}\b|\w+/g) ?? []) {
    const color = word.startsWith('#') ? word : palette.find(([re])=>re.test(word))?.[1];
    if (color && !colors.includes(color)) colors.push(color);
  }
  if (colors.length) { b.accent = colors[0]; applied.push(colors[0].toUpperCase()); }
  if (colors[1]) { scene.secondary = colors[1]; applied.push(colors[1].toUpperCase()); }
  if (hints.tone || /cern\w* pozadi|black background/.test(style)) {
    b.tone = hints.tone === 'light' ? 'light' : 'dark'; mark(b.tone === 'dark' ? 'tmavé' : 'světlé',b.tone);
  }
  if (hints.font) { b.font = hints.font; applied.push(b.font.replace(' Variable','')); }
  if (hints.side) {
    const subject = /(?:agentk\w*|postav\w*|fotk\w*|photo|woman|agent)\s+(?:(?:bude|dej|posun|na|je)\s+)?(?:vlevo|vpravo|nahore|dole|left|right|top|bottom)/.test(t);
    b.side = subject ? opposite[hints.side] : hints.side;
    mark('rozložení','placement');
  }
  if (/zmens|mensi|smaller|zvets|vetsi|bigger|larger/.test(t)) {
    const diff = /zmens|mensi|smaller/.test(t) ? -15 : 15;
    if (/logo/.test(t)) b.logoSize = Math.min(180, Math.max(50,b.logoSize + diff));
    else if (/fotk|photo/.test(t)) b.photoSize = Math.min(100, Math.max(25,b.photoSize + diff));
    else {
      b.size = Math.min(100, Math.max(50,b.size + diff));
      if (diff > 0) b.space = Math.min(85,(b.space || 55)+8);
    }
    mark('velikost','size');
  }
  if (hints.motif) { b.motif = hints.motif; mark('kresba','drawing'); }
  if (/ciste pozadi|bez pozadi|jednobarevn|plain background/.test(t)) {
    scene.layers = []; scene.plain = true; b.motif = 'none'; mark('čisté pozadí','plain background');
  }
  for (const [layer,pattern,cz,en] of layers) {
    const found = contains(t,pattern);
    if (!found) continue;
    scene.layers = scene.layers.filter(l => l !== layer);
    if (!excluded(t,found)) {
      scene.layers.push(layer); scene.plain = false; mark(cz,en);
    } else mark('bez ' + cz, 'remove ' + en);
  }
  if (first && scene.agent && !scene.layers.length && !scene.plain && !/bez mest|without city/.test(t)) scene.layers.push('skyline','rays');
  if (first && !b.title && !scene.noText) {
    const topic = raw.match(/(?:na téma|na tema|about|téma:|téma |thumbnail o|příspěvek o)\s+([^,;\n]+)/iu)?.[1];
    if (topic) { b.title = topic.trim(); mark('téma jako nadpis','topic as headline'); }
  }
  if (/novou variant|dalsi variant|jiny navrh|zkus znovu|regenerate|try again/.test(t)) {
    b.seed = (b.seed + 7919) >>> 0; mark('nová varianta','new variation');
  }
  if (!applied.length) return {brief:current, reply:language(
    'Pokyn neznám. Popiš prostředí, barvy nebo polohu. Pro jiný objekt můžeš vložit vlastní fotku.',
    'Unrecognized instruction. Try a setting, colors or placement. Attach a photo for a different subject.')};
  if (first) {
    b.direction = '';
    for (const char of t) b.seed = Math.imul(b.seed ^ char.codePointAt(0)!, 16777619) >>> 0;
    if (b.tone === 'auto' && (scene.agent || scene.layers.length)) b.tone = 'dark';
    if (!b.title) scene.noText = true;
  }
  b.scene = scene;
  return {brief:b, reply:applied.join(' · ')};
}
