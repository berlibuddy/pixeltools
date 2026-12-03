/* =============================================================
   PixelTools — src/core/lingua.js
   MOTORE DEI TESTI: ogni frase dell'app ha un nome (chiave) e sta
   nei file delle lingue: src/testi/ (guscio e pezzi comuni) e
   src/tools/<tool>/testi/ (testi di un tool, caricati con il tool).
     t('dash.title')                → "What do you want to do today?"
     t('crochet.x', { name: 'a' })  → sostituisce {name} nel testo
     t('crochet.stitches', { n: 3 }) → plurale giusto: "3 stitches"
   Plurali: la frase è un oggetto { one: '{n} stitch', other: '{n} stitches' };
   la forma la sceglie il browser (Intl.PluralRules), che conosce le
   regole di ogni lingua (anche quelle più complicate, es. il tedesco).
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
const TEXTS = { en: { ...en }, it: { ...it } };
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
const plural = new Intl.PluralRules(lang);

/**
 * Aggiunge i testi di un tool (src/tools/<tool>/testi/): addTexts({ en, it }).
 * Lo chiama il tool quando viene scaricato, prima di mostrare la sua pagina.
 */
export function addTexts(byLang) {
  for (const [code, texts] of Object.entries(byLang)) {
    if (Object.hasOwn(TEXTS, code)) Object.assign(TEXTS[code], texts);
  }
}

/** Testo nella lingua scelta; {nome} viene sostituito con vars.nome, vars.n sceglie il plurale */
export function t(key, vars) {
  let text = TEXTS[lang][key] ?? TEXTS.en[key];
  if (text === undefined) {
    console.warn(`[lingua] frase mancante: ${key}`);
    return key;
  }
  if (typeof text === 'object') text = text[plural.select(Number(vars?.n))] ?? text.other;
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : m));
  return text;
}

/** Numero scritto come nella lingua scelta (es. 2,5 in italiano, 2.5 in inglese) */
export const formatNumber = (value, options) => value.toLocaleString(lang, options);

/**
 * Traduce l'HTML statico: data-t="chiave" → testo,
 * data-t-aria-label / -aria-valuetext / -content / -title / -placeholder / -empty → attributo.
 */
export function translate(root = document) {
  root.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.dataset.t); });
  for (const attr of ['aria-label', 'aria-valuetext', 'content', 'title', 'placeholder', 'data-empty']) {
    const sel = attr.startsWith('data-') ? `data-t-${attr.slice(5)}` : `data-t-${attr}`;
    const data = sel.slice(5).replace(/-(\w)/g, (m, c) => c.toUpperCase()); // t-aria-label → tAriaLabel
    root.querySelectorAll(`[${sel}]`).forEach((el) => el.setAttribute(attr, t(el.dataset[data])));
  }
}

/** Salva la lingua scelta e ricarica la pagina nella lingua nuova */
export function setLang(code) {
  if (!Object.hasOwn(TEXTS, code) || code === lang) return;
  try { localStorage.setItem(STORE_KEY, code); } catch { /* resta per questa visita soltanto */ }
  location.reload();
}
