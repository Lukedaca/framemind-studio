import React, { useLayoutEffect, useRef } from 'react';
import { paint } from '../utils/graphicCanvas';
import { initialBrief, type Brief, type Layer } from '../utils/graphicDesign';

const scenes = {
  peaks: { layers: ['stars', 'sun', 'peaks', 'trees', 'water'], accent: '#609aff' },
  skyline: { layers: ['stars', 'moon', 'skyline', 'rain'], accent: '#da5259' },
  network: { layers: ['grid', 'network', 'rays'], accent: '#29b99d' },
} satisfies Record<string, {layers: Layer[]; accent: string}>;

export function ScenePreview({ scene }: { scene: keyof typeof scenes }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const { layers, accent } = scenes[scene];
    paint(ref.current!, { ...initialBrief(), seed: 53, tone: 'dark', motif: 'none', accent,
      scene: { layers, noText: true } }, 0, {}, 640);
  }, [scene]);
  return <canvas aria-hidden ref={ref} />;
}

const names: Record<Layer, [string, string]> = {
  peaks:['Hory','Mountains'], skyline:['Město','City'], network:['Síť','Network'],
  trees:['Les','Forest'], water:['Voda','Water'], grid:['Mřížka','Grid'],
  stars:['Hvězdy','Stars'], sun:['Slunce','Sun'], moon:['Měsíc','Moon'],
  rays:['Paprsky','Rays'], mist:['Mlha','Mist'], rain:['Déšť','Rain'],
};

type Props = { brief: Brief; cs: boolean; change: (patch: Partial<Brief>) => void };
export function ScenePicker({ brief, cs, change }: Props) {
  const layers = brief.scene?.layers ?? [];
  function apply(next: Layer[], accent?: string) {
    change({
      scene: { ...brief.scene, layers: next, plain: !next.length, noText: !brief.title.trim() },
      tone: brief.tone === 'auto' ? 'dark' : brief.tone,
      accent: brief.accent || (brief.scene?.brand ? '' : accent ?? ''),
    });
  }
  function toggle(layer: Layer) {
    const remaining = layers.filter(l => l !== layer);
    if (remaining.length !== layers.length) return apply(remaining);
    const opposite = layer === 'sun' ? 'moon' : layer === 'moon' ? 'sun' : null;
    apply([...remaining.filter(l => l !== opposite), layer]);
  }
  return <section className="art-scenes">
    <h2>{cs ? 'Pozadí' : 'Background'}</h2>
    <div className="art-samples">
      {(Object.keys(scenes) as (keyof typeof scenes)[]).map(id =>
        <button key={id} aria-label={(cs ? 'Pozadí ' : 'Background ') + names[id][cs ? 0 : 1]}
          onClick={() => apply(scenes[id].layers, scenes[id].accent)}>
          <ScenePreview scene={id} />{names[id][cs ? 0 : 1]}
        </button>)}
    </div>
    <details>
      <summary>{cs ? 'Vrstvy pozadí' : 'Background layers'} · {layers.length}</summary>
      <div className="art-layers">
        {(Object.keys(names) as Layer[]).map(id =>
          <button key={id} aria-pressed={layers.includes(id)} onClick={() => toggle(id)}>
            {names[id][cs ? 0 : 1]}
          </button>)}
      </div>
      <button disabled={!layers.length} onClick={() => apply([])}>{cs ? 'Odebrat vrstvy' : 'Clear layers'}</button>
    </details>
  </section>;
}
