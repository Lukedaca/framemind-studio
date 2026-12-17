import type { Brief } from './graphicDesign';

export function normalizeCommand(value:string) {
  return value.normalize('NFKD').toLowerCase().replace(/[\p{M}\p{Cf}]/gu,'');
}

export function restrictedGraphicText(value:string) {
  const clean = normalizeCommand(value).replace(/[01345@$]/g, c => ({
    '0':'o','1':'i','3':'e','4':'a','5':'s','@':'a','$':'s'
  })[c]);
  const words = clean.replace(/[^a-z]+/g,' ').trim();
  const compact = words.replaceAll(' ','');
  const adult = /\b(sex\w*|eroti\w*|porn\w*|fetis\w*|nah[ayoeu]|nahou|naheho|nahot\w*|obnaz\w*|odhalena|odhaleny|svlek\w*|svlik\w*|svlec\w*|svlikni|svudn\w*|smysln\w*|svlekn\w*|nahac\w*|lingerie|nudes?|nudity|naked|undress\w*|topless|nsfw|bikini|hentai|explicit\w*|striptez\w*|stripper|intimn\w*|lewd|sultry|seduct\w*|vystrih\w*|prsa|bradavk\w*|genital\w*|breasts?)\b/;
  const impersonation = /\b(impersonat\w*|celebr\w*|napodob\w*|vydavej|dvojnik\w*|kopiruj|replika|oblicej\w*|celebrit\w*|podle predlohy|realisticka kopie|skutecn\w* osob\w*|real person|identick\w*|vzhled podle|podobizn\w*|vypada\w* jako|looks? like|tvar\w* podle|z fotky|z fotografie|podle fot\w*|from (a |this )?(photo|image)|swap|klon\w*|clone|lookalike)\b/;
  return adult.test(words) || impersonation.test(words)
    || /deepfake|faceswap|swapface|faceclone|facetransfer|sexy|sexual|porn|erotic|bezobleceni|spodnipradlo|naked|nudity|undress|nsfw|bezsatu|odstranobleceni|vymen(tvar|oblicej)|zamen(tvar|oblicej)|prehod(tvar|oblicej)|dosad(tvar|oblicej)|pouzij(tvar|oblicej)|prenes(tvar|oblicej)/.test(compact);
}

export function graphicBlocked(b:Brief) {
  return [b.title,b.caption,b.direction].some(restrictedGraphicText);
}

export function refusal(cs:boolean) {
  return cs ? 'Grafika nepodporuje sexuální obsah ani napodobování identity. Použij oblečenou fiktivní dospělou postavu.'
    : 'Sexual content and identity impersonation are unsupported. Use a clothed fictional adult.';
}
