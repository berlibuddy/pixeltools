/* =========================================================
   Nomi dei colori in parole semplici (29/11; in più lingue dal 01/12)
   Invece di "Colore 1 · #9C765A": "Marrone chiaro" / "Light brown", "Rosso"…
   - colorName(r, g, b): nome di un colore da solo (con "chiaro"/"scuro" se serve)
   - nameColors(palette): nomi per tutta la legenda; se due colori hanno lo
     stesso nome, si distinguono tra loro (chiaro / scuro, poi numeri)
   Regole fatte da noi: tinta, chiarezza e saturazione (modello HSL).
   Le famiglie hanno un codice (es. 'brown'); il nome nella lingua scelta
   arriva da src/testi/ (color.brown, color.light = "{name} chiaro"…).
   ========================================================= */
import { t } from './lingua.js';

/** Da RGB (0–255) a tinta (0–360), saturazione e chiarezza (0–1) */
function hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l, c: 0 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l, c: d };
}

/** Famiglia del colore, senza chiaro/scuro (es. 'brown' = "Marrone").
    c = quanto colore c'è davvero (max − min): sui colori molto chiari la saturazione HSL esagera */
function family({ h, s, l, c }) {
  const warm = h >= 15 && h <= 65;
  if (l >= 0.93) return warm && c > 0.04 ? 'cream' : 'white';
  if (l <= 0.13) return 'black';
  if (c < 0.07) return warm && c >= 0.04 && l > 0.6 ? 'beige' : 'gray';
  if (warm && l > 0.6 && c < 0.25) return l > 0.85 ? 'cream' : 'beige';
  if (s < 0.15) return 'gray';
  // marroni e beige: tinta arancio-gialla ma spenta o scura
  if (h >= 10 && h < 50) {
    if (l > 0.55 && s < 0.45) return 'beige';
    if (l < 0.5 && (s < 0.75 || l < 0.35)) return 'brown';
  }
  if (h < 12 || h >= 345) return l > 0.75 ? 'pink' : l < 0.28 ? 'burgundy' : 'red';
  if (h < 40) return 'orange';
  if (h < 65) return l < 0.35 ? 'olive' : 'yellow';
  if (h < 160) return 'green';
  if (h < 195) return 'teal';
  if (h < 240) return l > 0.6 ? 'skyblue' : 'blue';
  if (h < 255) return 'blue';
  if (h < 320) return l > 0.7 ? 'lilac' : 'purple';
  return 'pink';
}

// Nomi che hanno già dentro "chiaro" o "scuro" (non si dice "Bianco chiaro" o "Nero scuro")
const NO_LIGHT = new Set(['white', 'cream', 'beige', 'pink', 'skyblue', 'lilac']);
const NO_DARK = new Set(['black', 'burgundy', 'olive']);

/** Nome della famiglia nella lingua scelta, con "chiaro"/"scuro" (tag: 'light' | 'dark' | '') */
function named(f, tag = '') {
  const name = t(`color.${f}`);
  return tag ? t(`color.${tag}`, { name, lower: name.toLowerCase() }) : name;
}

/** Nome di un colore da solo */
export function colorName(r, g, b) {
  const c = hsl(r, g, b);
  const f = family(c);
  if (c.l > 0.72 && !NO_LIGHT.has(f)) return named(f, 'light');
  if (c.l < 0.3 && !NO_DARK.has(f)) return named(f, 'dark');
  return named(f);
}

/**
 * Dà un nome a ogni colore della palette ({ r, g, b, name } → cambia name).
 * Colori della stessa famiglia si distinguono tra loro, dal più chiaro al più scuro:
 * 2 → chiaro · scuro; 3 → chiaro · (niente) · scuro; 4 o più → numeri (Marrone 1, 2…).
 */
export function nameColors(palette) {
  const groups = new Map();
  palette.forEach((c) => {
    const v = hsl(c.r, c.g, c.b);
    const f = family(v);
    if (!groups.has(f)) groups.set(f, []);
    groups.get(f).push({ c, l: v.l });
  });
  for (const [f, list] of groups) {
    if (list.length === 1) { list[0].c.name = colorName(list[0].c.r, list[0].c.g, list[0].c.b); continue; }
    list.sort((a, b) => b.l - a.l);
    const tags = list.length === 2 ? ['light', 'dark'] : list.length === 3 ? ['light', '', 'dark'] : null;
    list.forEach(({ c }, k) => { c.name = tags ? named(f, tags[k]) : t('color.numbered', { name: named(f), n: k + 1 }); });
  }
  return palette;
}
