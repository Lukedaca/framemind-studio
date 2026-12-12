import React from 'react';
import {presets,type Delivery} from '../../utils/delivery';

export default function DeliveryPanel({profiles,change,contact,toggle,cs,busy}:{
  profiles:Delivery[]; change:(p:Delivery[])=>void; contact:boolean; toggle:()=>void; cs:boolean; busy:boolean;
}) {
  return <fieldset className="lab" disabled={busy}><details>
    <summary>{cs?'Další výstupy dávky':'Additional batch outputs'} · {profiles.length+Number(contact)}</summary>
    {presets.map(p=>{
      const active=profiles.find(i=>i.name===p.name);
      const update=(patch:Partial<Delivery>)=>change(profiles.map(i=>i===active?{...i,...patch}:i));
      return <div key={p.name}>
        <label><input type="checkbox" checked={!!active} onChange={()=>change(active?profiles.filter(i=>i!==active):[...profiles,p])}/> {p.name} · JPEG {p.ratio?' · 4:5':''}</label>
        {active && <div className="variants">
          <label>{cs?'Předpona souboru':'Filename prefix'}
            <input className="fm-input" maxLength={32} value={active.prefix??active.name}
              onChange={e=>update({prefix:e.target.value.replace(/[^\p{L}\p{N} _-]/gu,'')})}/></label>
          <label>{cs?'Poměr stran':'Aspect ratio'}
            <select value={active.ratio??0} onChange={e=>update({ratio:Number(e.target.value)||undefined})}>
              <option value={0}>{cs?'Z editoru':'Editor crop'}</option>
              <option value={0.8}>4:5</option><option value={1}>1:1</option><option value={16/9}>16:9</option>
            </select></label>
          {(['size','quality','sharp'] as const).map((field,i)=><label key={field}>
            {(cs?['Delší strana (0 = plná)','Kvalita','Doostřit']:['Long edge (0 = full)','Quality','Sharpen'])[i]}
            <input type="number" value={active[field]} min={i===1?10:0} max={i===0?30000:100}
              onChange={e=>update({[field]:Math.round(Math.max(+e.target.min,Math.min(+e.target.max,+e.target.value)))})}/>
          </label>)}
          <label><input type="checkbox" checked={active.mark} onChange={()=>update({mark:!active.mark})}/> {cs?'Použít nastavený vodoznak':'Use configured watermark'}</label>
          <p>{active.ratio && (cs?'Středový výřez z celé fotky · ':'Centred crop of the full frame · ')}{cs?'Bez původních EXIF':'Original EXIF removed'}</p>
        </div>}
      </div>;
    })}
    <label><input type="checkbox" checked={contact} onChange={toggle}/> {cs?'Kontaktní arch':'Contact sheet'} · JPEG</label>
  </details></fieldset>;
}
