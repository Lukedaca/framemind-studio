import { describe, expect, it } from 'vitest';
import { initialBrief } from '../utils/graphicDesign';
import { composePrompt } from '../utils/graphicPrompt';

describe('local graphic conversation', () => {
  const agent = () => composePrompt(initialBrief(), 'Vytvoř thumbnail se sexy agentkou a firemní identitou FrameMind',true).brief;

  it('builds a branded character without using the instruction as copy', () => {
    const brief = agent();
    expect(brief).toMatchObject({title:'FrameMind',format:'LinkedIn',tone:'dark',scene:{
      agent:true,brand:true,glamour:true,layers:['skyline','rays']
    }});
  });

  it('preserves the original state and seed while editing individual properties', () => {
    const base=agent();
    const next=composePrompt(base,'Bez brýlí, blond vlasy, červené sako, přidej déšť',true).brief;
    expect(next.scene).toMatchObject({glasses:false,hair:'blonde',suit:'#f53d39',agent:true,brand:true});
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
});
