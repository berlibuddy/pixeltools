/* =============================================================
   PixelTools — src/tools/crochet/color-picker.js
   SELETTORE DEI COLORI NOSTRO (09/12, versione A scelta da Dexter)
   Uguale su computer e telefono (quello del browser cambia da telefono a telefono
   ed è scarno su Firefox). Si apre dentro la pagina, sotto i bottoni dei colori:
   - in alto: colore di prima → colore nuovo, con nome e codice
   - tavolozza: 12 colori base (come le famiglie della cartella dei filati)
     e le 6 sfumature del colore scelto, dal chiaro allo scuro
   - niente cambia finché non premi "OK, usa questo colore" (come Google Docs)
   Prossimo passo: scheda "Su misura" (Tinta · Chiaro/Scuro · Intensità,
   "Prendi dalla foto", codice).
   ============================================================= */
import { h } from '../../core/dom.js';
import { toHex, parseHex } from '../../core/pixel-engine.js';
import { colorName } from '../../core/color-names.js';
import { t } from '../../core/lingua.js';

/** Famiglie: [nome (chiave color.*), tinta, intensità] in HSL. Il grigio va dal bianco al nero. */
const FAMILIES = [
  ['red', 355, 72], ['orange', 24, 85], ['yellow', 46, 90], ['green', 125, 42],
  ['teal', 172, 50], ['skyblue', 200, 70], ['blue', 225, 58], ['purple', 270, 45],
  ['pink', 332, 65], ['brown', 24, 42], ['beige', 36, 38], ['gray', 0, 0],
];
const SHADES = [86, 72, 58, 45, 32, 20]; // chiarezza delle 6 sfumature
const GRAYS = [100, 82, 62, 42, 22, 6];
const FAMILY_TILE = 2; // la sfumatura che rappresenta la famiglia nel quadrato in alto

/** HSL (0–360, 0–100, 0–100) → [r, g, b] */
function hslToRgb(hue, sat, light) {
  const s = sat / 100, l = light / 100;
  const k = (n) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
const shadeHex = (fam, k) => toHex(...hslToRgb(fam[1], fam[2], fam[2] ? SHADES[k] : GRAYS[k]));

/** Famiglia con la sfumatura più vicina a un colore: la tavolozza si apre nel posto giusto */
function nearestFamily(hex) {
  const [x, y, z] = parseHex(hex);
  let best = 0, bestD = Infinity;
  FAMILIES.forEach((fam, i) => SHADES.forEach((_, k) => {
    const [r, g, b] = parseHex(shadeHex(fam, k));
    const d = (r - x) ** 2 + (g - y) ** 2 + (b - z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }));
  return best;
}

/**
 * Crea il selettore (nascosto) dentro `host`.
 * Ritorna { show({ value, label, opener, onOk }), close(), isOpen() }.
 */
export function createColorPicker(host) {
  let onOk = null;
  let opener = null; // il bottone che l'ha aperto: ci torna il cursore quando si chiude
  let chosen = '#000000';
  let family = 0;

  const oldSw = h('span', { class: 'cp-sw cp-sw-old' });
  const newSw = h('span', { class: 'cp-sw cp-sw-new' });
  const title = h('span', { class: 'cp-title' });
  const nameEl = h('strong', { class: 'cp-name' });
  const hexEl = h('small', { class: 'cp-hex' });
  const head = h('div', { class: 'cp-head' },
    h('div', { class: 'cp-compare', 'aria-hidden': 'true' }, oldSw, h('span', { class: 'cp-arrow' }, '→'), newSw),
    h('div', { class: 'cp-label', 'aria-live': 'polite' }, title, nameEl, hexEl));

  const famLabel = h('span', { class: 'cr-editlabel', id: 'cp-families-label' }, t('crochet.cp.families'));
  const shadeLabel = h('span', { class: 'cr-editlabel', id: 'cp-shades-label' }, t('crochet.cp.shades'));
  const famBox = h('div', { class: 'cp-grid', role: 'group', 'aria-labelledby': 'cp-families-label' });
  const shadeBox = h('div', { class: 'cp-grid cp-shades', role: 'group', 'aria-labelledby': 'cp-shades-label' });
  const palette = h('div', { class: 'cp-pane' }, famLabel, famBox, shadeLabel, shadeBox);

  const cancelBtn = h('button', { type: 'button', class: 'btn btn-small' }, t('crochet.cp.cancel'));
  // sui telefoni più stretti (< 360 px) solo "OK", così il bottone resta su una riga
  const okBtn = h('button', { type: 'button', class: 'btn btn-small btn-primary' },
    h('span', { class: 'cp-ok-long' }, t('crochet.cp.ok')), h('span', { class: 'cp-ok-short' }, t('crochet.cp.okShort')));
  const panel = h('div', { class: 'cp', id: 'cr-color-picker', role: 'group', 'aria-label': t('crochet.cp.title'), hidden: true },
    head, palette, h('div', { class: 'cp-actions' }, cancelBtn, okBtn));
  host.append(panel);

  /** Un quadrato da toccare (colore dal JavaScript: permesso dalla CSP) */
  function cell(hex, label, pressed, onclick) {
    const b = h('button', { type: 'button', class: 'cp-cell', 'aria-label': label, 'aria-pressed': String(pressed), title: label, onclick });
    b.style.background = hex;
    return b;
  }
  function paint() {
    const [r, g, b] = parseHex(chosen);
    newSw.style.background = chosen;
    nameEl.textContent = colorName(r, g, b);
    hexEl.textContent = chosen;
    famBox.replaceChildren(...FAMILIES.map((fam, i) => cell(shadeHex(fam, FAMILY_TILE), t(`color.${fam[0]}`), i === family, () => {
      family = i;
      choose(shadeHex(fam, FAMILY_TILE), famBox, i);
    })));
    shadeBox.replaceChildren(...SHADES.map((_, k) => {
      const hex = shadeHex(FAMILIES[family], k);
      return cell(hex, hex, hex === chosen, () => choose(hex, shadeBox, k));
    }));
  }
  /** Sceglie un colore e rimette il cursore sullo stesso quadrato (la tavolozza si ridisegna) */
  function choose(hex, box, i) {
    const ring = !!document.activeElement?.matches(':focus-visible'); // riquadro solo con la tastiera
    chosen = hex;
    paint();
    box.children[i]?.focus({ focusVisible: ring });
  }

  function close({ back = true } = {}) {
    if (panel.hidden) return;
    panel.hidden = true;
    onOk = null;
    opener?.setAttribute('aria-expanded', 'false');
    if (back) opener?.focus();
  }
  cancelBtn.addEventListener('click', () => close());
  okBtn.addEventListener('click', () => {
    const f = onOk;
    close();
    f?.(chosen);
  });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } });

  return {
    isOpen: () => !panel.hidden,
    close,
    show({ value, label, opener: btn, onOk: cb }) {
      if (opener && opener !== btn) opener.setAttribute('aria-expanded', 'false');
      opener = btn;
      onOk = cb;
      chosen = value.toUpperCase();
      oldSw.style.background = chosen;
      title.textContent = label;
      family = nearestFamily(chosen);
      paint();
      panel.hidden = false;
      opener?.setAttribute('aria-expanded', 'true');
      panel.scrollIntoView({ block: 'nearest' });
      famBox.children[family]?.focus({ focusVisible: !!btn?.matches(':focus-visible') });
    },
  };
}
