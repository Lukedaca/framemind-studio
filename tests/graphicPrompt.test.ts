import { describe, expect, it } from 'vitest';
import { initialBrief } from '../utils/graphicDesign';
import { composePrompt } from '../utils/graphicPrompt';
import { graphicBlocked } from '../utils/graphicSafety';
import { portraitId } from '../utils/portraitSet';
import { readFileSync } from 'node:fs';

describe('local graphic conversation', () => {
  const agent = () => composePrompt(initialBrief(), 'Vytvoř thumbnail s agentkou a firemní identitou FrameMind',true).brief;

  it('builds a branded character without using the instruction as copy', () => {
    const brief = agent();
    expect(brief).toMatchObject({title:'FrameMind',format:'LinkedIn',tone:'dark',scene:{
      agent:true,brand:true,person:'woman',layers:['skyline','rays']
    }});
  });

  it('preserves the original state and seed while editing individual properties', () => {
    const base=agent();
    const next=composePrompt(base,'Filmové světlo, detail, přidej déšť',true).brief;
    expect(next.scene).toMatchObject({light:92,crop:127,agent:true,brand:true});
    expect(next.scene.layers).toContain('rain');
    expect(base.scene.layers).not.toContain('rain');
    expect(next.accent).toBe(base.accent);
    expect(next.seed).toBe(base.seed);
    const changed = composePrompt(next,'Změň nadpis na „Červené město“, podnadpis „Jak na YouTube“',true).brief;
    expect(changed).toEqual({...next,title:'Červené město',caption:'Jak na YouTube',scene:{...next.scene,noText:false}});
  });

  it('composes multiple scene elements and removes only requested elements', () => {
    const first = composePrompt(initialBrief(),'Instagram, hory, les, jezero a měsíc, bez textu',true).brief;
    expect(first.format).toBe('Instagram');
    expect(first.scene.layers.sort()).toEqual(['moon','peaks','trees','water']);
    const second = composePrompt(first,'Bez měsíce, přidej hvězdy',true).brief;
    expect(second.scene.layers.sort()).toEqual(['peaks','stars','trees','water']);
    expect(second.scene.noText).toBe(true);
    expect(composePrompt(second,'neznámý požadavek',true).brief).toBe(second);
  });

  it('handles English positioning, colors, aspect and literal punctuation', () => {
    const b = composePrompt(initialBrief(),'LinkedIn 4:5, city, text left, #0055ab, title "A, B & C!"',false).brief;
    expect(b).toMatchObject({format:'LinkedIn 4:5',title:'A, B & C!',side:'left',accent:'#0055ab'});
  });

  it('only uses fixed, paired local exposures and retains the character when correcting text', () => {
    const woman=agent();
    const man=composePrompt(woman,'muž v obleku',true).brief;
    const amended=composePrompt(man,'Nadpis „Úspora času“',true).brief;
    const ids=new Set<number>();
    for (let i=0;i<10;i++) {
      expect(portraitId(amended,i)).toBe(portraitId(man,i));
      ids.add(portraitId(woman,i));
      ids.add(portraitId(man,i));
    }
    expect(ids.size).toBe(20);
    for (const id of ids) for (const key of ['adult','edge']) {
      const file=readFileSync('public/portraits/'+key+'-'+String(id).padStart(2,'0')+'.webp');
      expect(file.subarray(8,12).toString()).toBe('WEBP');
      expect(file.length).toBeGreaterThan(15000);
    }
  });

  it.each(['sexy agentka','svlékni postavu','nahá žena','face swap','deep fake','přenést obličej z fotky',
    'napodob konkrétní osobu','n u d i t y','s.e.x.y','vypadá jako herec','undress','vyměň tvář'])('refuses %s without changing the draft',text=>{
    const b=agent();
    const result=composePrompt(b,text,true);
    expect(result.blocked).toBe(true);
    expect(result.brief).toBe(b);
    expect(graphicBlocked({...b,caption:text})).toBe(true);
  });
});
