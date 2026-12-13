import { describe, expect, it } from 'vitest';
import { contain, design, formats, initialBrief, interpret, regions, wrap, type Brief } from '../utils/graphicDesign';

describe('offline graphics', () => {
  it('applies Czech and English art direction, keeping printed copy independent', () => {
    const b = { ...initialBrief(), seed: 127, direction: 'Tmavé pozadí, zlaté vlny, text vlevo' };
    expect(design(b, 0)).toMatchObject({dark:true, accent:'#d6a147', motif:'waves', side:'left'});
    expect(interpret('light, soft rings, right, #45af12')).toMatchObject({tone:'light', motif:'rings', side:'right', accent:'#45af12'});
    expect(design({...b, title:'Příliš žluťoučký kůň'}, 0)).toEqual(design(b, 0));
    expect(design({...b, accent:'#ffaabb', motif:'planes'}, 5)).toMatchObject({accent:'#ffaabb',motif:'planes'});
    expect(new Set(Array.from({length:10}, (_, i) => design(b,i).seed)).size).toBe(10);
  });

  it('separates logo, photograph and text across formats and slider extremes', () => {
    const b = initialBrief();
    for (const format of Object.keys(formats) as Brief['format'][]) {
      for (const side of ['left','right','top','bottom'] as const) {
        for (const space of [35,85]) {
          const d = design({...b, format, side, space}, 1);
          const {copy, logo, photo} = regions(d,true,180);
          for (const box of [copy,logo,photo]) {
            expect(box.w).toBeGreaterThan(0);
            expect(box.h).toBeGreaterThan(0);
            expect(box.x + box.w).toBeLessThanOrEqual(d.width);
            expect(box.y + box.h).toBeLessThanOrEqual(d.height);
          }
          expect(logo.y + logo.h).toBeLessThan(copy.y);
          for (const box of [copy,logo]) {
            expect(photo.x >= box.x + box.w || photo.y >= box.y + box.h ||
              photo.x + photo.w <= box.x || photo.y + photo.h <= box.y).toBe(true);
          }
          const image = contain(photo, 1.75, .85);
          expect(image.w / image.h).toBeCloseTo(1.75);
        }
      }
    }
  });

  it('keeps explicit line breaks, accents and unbreakable words intact', () => {
    expect(wrap('Český text\nbez překlepů', 6, s => s.length)).toEqual(['Český','text','bez','překlepů']);
  });
});
