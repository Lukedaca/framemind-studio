import type { ManualEdits } from '../types';
import { applyLook } from './editorHistory';

export interface Caption {
  creator: string;
  rights: string;
  description: string;
  city: string;
  keywords: string;
  rating: string;
}

export const emptyCaption: Caption = { creator:'', rights:'', description:'', city:'', keywords:'', rating:'' };
const escapeXml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

export function toXmp(fields: Caption, edits?: ManualEdits) {
  const values: string[] = [];
  if (fields.creator.trim()) values.push('<dc:creator><rdf:Seq><rdf:li>'+escapeXml(fields.creator.trim())+'</rdf:li></rdf:Seq></dc:creator>');
  for (const key of ['rights','description'] as const) {
    if (fields[key].trim()) values.push('<dc:'+key+'><rdf:Alt><rdf:li xml:lang="x-default">'+escapeXml(fields[key].trim())+'</rdf:li></rdf:Alt></dc:'+key+'>');
  }
  if (fields.city.trim()) values.push('<photoshop:City>'+escapeXml(fields.city.trim())+'</photoshop:City>');
  const words = [...new Set(fields.keywords.split(',').map(s => s.trim()).filter(Boolean))];
  if (words.length) values.push('<dc:subject><rdf:Bag>'+words.map(w => '<rdf:li>'+escapeXml(w)+'</rdf:li>').join('')+'</rdf:Bag></dc:subject>');
  if (/^(-1|[0-5])$/.test(fields.rating)) values.push('<xmp:Rating>'+fields.rating+'</xmp:Rating>');
  if (edits) {
    const {watermark, cropRect, aspectRatio, ...look} = applyLook(edits);
    values.push('<fm:Look>'+escapeXml(JSON.stringify(look))+'</fm:Look>');
  }
  return `<x:xmpmeta xmlns:x="adobe:ns:meta/">
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
 xmlns:fm="https://framemind.cz/ns/studio/1.0/">
${values.join('\n')}
</rdf:Description>
</rdf:RDF>
</x:xmpmeta>`;
}
