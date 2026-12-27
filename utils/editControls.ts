import type { Darkroom } from './darkroom';


type BasicKey = 'brightness' | 'contrast' | 'saturation' | 'vibrance' | 'shadows' | 'highlights' | 'clarity' | 'sharpness' | 'noiseReduction';
export interface Control {
  basic?: BasicKey;
  tone?: keyof Darkroom;
  cs: string;
  en: string;
  min?: number;
  initial?: number;
}
interface Section { id: string; cs: string; en: string; open?: boolean; items: Control[] }

export const SECTIONS: Section[] = [
  { id: 'light', cs: 'Světlo', en: 'Light', open: true, items: [
    { basic: 'brightness', cs: 'Jas', en: 'Brightness' },
    { basic: 'contrast', cs: 'Kontrast', en: 'Contrast' },
    { basic: 'highlights', cs: 'Světlé tóny', en: 'Highlights' },
    { basic: 'shadows', cs: 'Stíny', en: 'Shadows' },
    { tone: 'white', cs: 'Bílá', en: 'Whites' },
    { tone: 'black', cs: 'Černá', en: 'Blacks' },
  ] },
  { id: 'color', cs: 'Barva', en: 'Colour', open: true, items: [
    { tone: 'temperature', cs: 'Teplota', en: 'Temperature' },
    { tone: 'tint', cs: 'Odstín', en: 'Tint' },
    { basic: 'saturation', cs: 'Sytost', en: 'Saturation' },
    { basic: 'vibrance', cs: 'Živost', en: 'Vibrance' },
  ] },
  { id: 'detail', cs: 'Detail', en: 'Detail', open: true, items: [
    { basic: 'clarity', cs: 'Zřetelnost', en: 'Clarity', min: 0 },
    { basic: 'sharpness', cs: 'Ostrost', en: 'Sharpness', min: 0 },
    { tone: 'lumaNoise', cs: 'Jasový šum', en: 'Luminance noise', min: 0 },
    { tone: 'chromaNoise', cs: 'Barevný šum', en: 'Colour noise', min: 0 },
    { basic: 'noiseReduction', cs: 'Redukce šumu rozostřením', en: 'Noise reduction by blur', min: 0 },
    { tone: 'haze', cs: 'Odstranění oparu', en: 'Dehaze' },
  ] },
  { id: 'curves', cs: 'Křivky RGB', en: 'RGB curves', items: [
    { tone: 'low', cs: 'Stíny', en: 'Shadows' },
    { tone: 'mid', cs: 'Středy', en: 'Midtones' },
    { tone: 'high', cs: 'Světla', en: 'Highlights' },
    { tone: 'red', cs: 'Červená', en: 'Red' },
    { tone: 'green', cs: 'Zelená', en: 'Green' },
    { tone: 'blue', cs: 'Modrá', en: 'Blue' },
  ] },
  { id: 'hsl', cs: 'Jednotlivé barvy (HSL)', en: 'Single colours (HSL)', items: [
    { tone: 'hue', cs: 'Odstín', en: 'Hue' },
    { tone: 'sat', cs: 'Sytost', en: 'Saturation' },
    { tone: 'light', cs: 'Světlost', en: 'Lightness' },
  ] },
  { id: 'grading', cs: 'Tónování', en: 'Colour grading', items: [
    { tone: 'shade', cs: 'Stíny', en: 'Shadows' },
    { tone: 'tone', cs: 'Středy', en: 'Midtones' },
    { tone: 'shine', cs: 'Světla', en: 'Highlights' },
  ] },
  { id: 'local', cs: 'Lokální světlo', en: 'Local light', items: [
    { tone: 'radial', cs: 'Radiální filtr', en: 'Radial filter' },
    { tone: 'gradient', cs: 'Přechod shora', en: 'Top gradient' },
    { tone: 'x', cs: 'Střed vodorovně', en: 'Centre across', min: 1, initial: 50 },
    { tone: 'y', cs: 'Střed svisle', en: 'Centre down', min: 1, initial: 50 },
    { tone: 'radius', cs: 'Poloměr', en: 'Radius', min: 1, initial: 40 },
  ] },
];

export const GLOBAL_SECTIONS = SECTIONS.filter(section => section.id !== 'local');
export const lookKey = (c: Control) => c.basic ?? (['hue', 'sat', 'light'].includes(c.tone!) ? 'hsl' : c.tone!);
export const LOOK_KEYS = new Set<string>(GLOBAL_SECTIONS.flatMap(section => section.items.map(lookKey)));
