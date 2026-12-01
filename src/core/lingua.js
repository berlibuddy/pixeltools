/* =============================================================
   PixelTools — src/core/lingua.js
   MOTORE DEI TESTI: ogni frase dell'app ha un nome (chiave) e sta
   nei file delle lingue in src/testi/ (en.js, it.js…).
     t('dash.title')              → "What do you want to do today?"
     t('err.x', { name: 'a.pdf' }) → sostituisce {name} nel testo
   Rete di sicurezza: se una frase manca nella lingua scelta si usa
   quella inglese, mai un buco.
   Lingua all'avvio: quella scelta prima (se c'è), altrimenti quella
   del telefono/computer, altrimenti inglese. Cambiando lingua la
   pagina si ricarica (come fanno molte app): così tutto, anche i tool
   già aperti, riparte nella lingua nuova.
   ============================================================= */
import en from '../testi/en.js';
import it from '../testi/it.js';

/** Lingue disponibili, ognuna scritta nella sua lingua (come fanno le grandi app) */
export const LANGUAGES = { en: 'English', it: 'Italiano' };
const TEXTS = { en, it };
const STORE_KEY = 'pixeltools:lang'; // prefisso: berlibuddy.github.io è condiviso da tutti i siti

function savedLang() {
  try { return localStorage.getItem(STORE_KEY); } catch { return null; } // es. cookie bloccati
}

function pickLang() {
  const saved = savedLang();
  if (Object.hasOwn(TEXTS, saved ?? '')) return saved;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = String(tag).slice(0, 2).toLowerCase(); // "it-IT" → "it"
    if (Object.hasOwn(TEXTS, code)) return code;
  }
  return 'en';
}

export const lang = pickLang();
document.documentElement.lang = lang; // lettori di schermo e sillabazione

/** Testo nella lingua scelta; {nome} viene sostituito con vars.nome */
export function t(key, vars) {
  let text = TEXTS[lang][key] ?? en[key];
  if (text === undefined) {
    console.warn(`[lingua] frase mancante: ${key}`);
    return key;
  }
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : m));
  return text;
}

/**
 * Traduce l'HTML statico: data-t="chiave" → testo,
 * data-t-aria-label / data-t-content / data-t-title → attributo.
 */
export function translate(root = document) {
  root.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  for (const attr of ['aria-label', 'content', 'title']) {
    const data = `t${attr.replace(/(^|-)(\w)/g, (m, d, c) => c.toUpperCase())}`; // aria-label → tAriaLabel
    root.querySelectorAll(`[data-t-${attr}]`).forEach((el) => el.setAttribute(attr, t(el.dataset[data])));
  }
}

/** Salva la lingua scelta e ricarica la pagina nella lingua nuova */
export function setLang(code) {
  if (!Object.hasOwn(TEXTS, code) || code === lang) return;
  try { localStorage.setItem(STORE_KEY, code); } catch { /* resta per questa visita soltanto */ }
  location.reload();
}
