import React, { useState } from 'react';
import { emptyCaption, type Caption } from '../../utils/xmp';
import { useTranslation } from '../../contexts/LanguageContext';

export default function CaptionPanel({ busy, write }: {
  busy: boolean;
  write: (caption: Caption, includeLook: boolean) => void;
}) {
  const cs = useTranslation().language === 'cs';
  const [values, setValues] = useState(emptyCaption);
  const [look, setLook] = useState(false);
  const fields = [
    ['creator','Autor','Creator'], ['rights','Autorská práva','Copyright'], ['city','Město','City'],
    ['description','Popis','Description'], ['keywords','Klíčová slova oddělená čárkou','Comma-separated keywords'],
  ] as const;
  return <fieldset className="lab" disabled={busy}><details>
    <summary>IPTC · XMP</summary>
    <div className="space-y-2">
      {fields.map(([key, title, en]) => <label key={key}>{cs ? title : en}
        <input className="fm-input" value={values[key]} maxLength={2000}
          onChange={e => setValues({...values, [key]:e.target.value})}/>
      </label>)}
      <label>{cs ? 'Hodnocení' : 'Rating'}
        <select value={values.rating} onChange={e => setValues({...values, rating:e.target.value})}>
          <option value="">{cs ? 'Vynechat' : 'Omit'}</option>
          <option value="-1">{cs ? 'Vyřadit' : 'Reject'}</option>
          {[0,1,2,3,4,5].map(n => <option value={n} key={n}>{n} ★</option>)}
        </select>
      </label>
      <label><input type="checkbox" checked={look} onChange={() => setLook(!look)}/>
        {cs ? 'Přidat globální úpravy ve formátu Studia' : 'Include global edits in Studio format'}</label>
      <p>{cs ? 'Samostatný soubor k aktuální fotce. Údaje z formuláře se po přepnutí fotky nebo panelu vymažou.' : 'Separate file for the current photo. Fields clear when switching photos or panels.'}</p>
      <button className="fm-btn-ghost w-full" disabled={!look && !Object.values(values).some(v => v.trim())}
        onClick={() => write(values, look)}>{cs ? 'Uložit XMP' : 'Save XMP'}</button>
    </div>
  </details></fieldset>;
}
