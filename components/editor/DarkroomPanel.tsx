import React from 'react';
import { Range } from './ui';
import type { Darkroom } from '../../utils/darkroom';
import type { RawRecipe } from '../../services/rawDevelop';

const sections: [string,string,[keyof Darkroom,string,string][]][]=[
  ['Světlo a barvy','Light and colour',[
    ['temperature','Teplota','Temperature'],['tint','Odstín','Tint'],['white','Bílá','Whites'],['black','Černá','Blacks'],['haze','Odstranění oparu','Dehaze']]],
  ['Křivky RGB','RGB curves',[
    ['low','Stíny','Shadows'],['mid','Středy','Midtones'],['high','Světla','Highlights'],
    ['red','Červená','Red'],['green','Zelená','Green'],['blue','Modrá','Blue']]],
  ['HSL','HSL',[['hue','Odstín','Hue'],['sat','Sytost','Saturation'],['light','Světlost','Lightness']]],
  ['Tónování · studené / teplé','Grading · cool / warm',[
    ['shade','Stíny','Shadows'],['tone','Středy','Midtones'],['shine','Světla','Highlights']]],
  ['Lokální světlo','Local light',[
    ['x','Střed X','Centre X'],['y','Střed Y / horizont','Centre Y / horizon'],['radius','Poloměr','Radius'],
    ['radial','Radiální filtr','Radial filter'],['gradient','Přechod shora','Top gradient']]]
];

interface Props {
  cs:boolean; edits:Darkroom; change:(d:Darkroom)=>void; begin:()=>void; end:()=>void;
  zebra:boolean; toggle:()=>void; match?:()=>void; busy:boolean;
  develop?:(recipe:RawRecipe)=>void; recipe?:RawRecipe;
}

export default function DarkroomPanel({cs,edits:d,change,begin,end,zebra,toggle,match,busy,develop,recipe}:Props) {
  const [raw,setRaw]=React.useState(recipe ?? {ev:0,cameraWB:true,recover:true});
  return <fieldset className="lab" disabled={busy}>
    {develop && <details><summary>RAW · {recipe?'sRGB':'JPEG'}</summary>
      <Range label="EV" min={-2} max={2} step={.1} value={raw.ev} onChange={ev=>setRaw({...raw,ev})}/>
      <label><input type="checkbox" checked={raw.cameraWB} onChange={()=>setRaw({...raw,cameraWB:!raw.cameraWB})}/> {cs?'Vyvážení z fotoaparátu':'Camera white balance'}</label>
      <label><input type="checkbox" checked={raw.recover} onChange={()=>setRaw({...raw,recover:!raw.recover})}/> {cs?'Obnova světel':'Recover highlights'}</label>
      <button onClick={()=>develop(raw)}>{cs?'Vyvolat z originálu':'Develop from original'} · 16 → 8 bit</button>
    </details>}
    <div className="flex gap-2"><button aria-pressed={zebra} onClick={toggle}>Zebra</button>
      {match && <button onClick={match}>{cs?'Sjednotit podle této fotky':'Match this frame'}</button>}</div>
    {sections.map(([cz,en,items])=><details key={en}>
      <summary>{cs?cz:en}</summary>
      {en==='HSL' && <div className="flex gap-2">{['red','yellow','lime','cyan','blue','magenta'].map((color,band)=>
        <button key={color} aria-label={(cs?['Červená','Žlutá','Zelená','Azurová','Modrá','Purpurová'][band]:color)}
          style={{background:color,width:24,height:22,outline:band===(d.band??0)?'2px solid white':''}} onClick={()=>change({...d,band})}/>)}</div>}
      {en==='RGB curves' && <svg viewBox="0 0 256 128" className="w-full bg-black/30" aria-hidden>
        <path d="M0 128 L256 0" stroke="#42454a"/>
        <polyline stroke="#a2bcff" fill="none" strokeWidth="2" points={[0,64,128,192,255].map((x,i)=>x+','+(128-(x+.6*([d.black,d.low,d.mid,d.high,d.white][i]??0))/2)).join(' ')}/>
      </svg>}
      {items.map(([key,label,english])=>{
        const position=['x','y','radius'].includes(key),initial=key==='radius'?40:position?50:0;
        return <Range key={key} label={cs?label:english} min={position?1:-100} value={d[key]??initial} defaultValue={initial}
          onChange={v=>change({...d,[key]:v})} onChangeStart={begin} onChangeEnd={end}/>;
      })}
    </details>)}
  </fieldset>;
}
