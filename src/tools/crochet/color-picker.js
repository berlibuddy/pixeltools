/* =============================================================
   PixelTools — src/tools/crochet/color-picker.js
   SELETTORE DEI COLORI NOSTRO — versione "classica" (scelta da Dexter il 09/12,
   come Photoshop, Canva, Figma). Uguale su computer e telefono (quello del browser
   cambia da telefono a telefono ed è scarno su Firefox). Si apre dentro la pagina:
   - in alto: colore di prima → colore nuovo, con nome e codice
   - quadrato delle sfumature: verso destra più intenso, verso l'alto più chiaro
   - striscia della tinta (rosso, giallo, verde…), sotto il quadrato
   - codice (#C5202E), da scrivere o incollare
   - 12 colori veloci: il quadrato salta a quel colore, poi si rifinisce
   - niente cambia finché non premi "OK, usa questo colore" (come Google Docs)
   Col dito: si trascina senza far scorrere la pagina. Con la tastiera: frecce
   (Maiusc + freccia = passo più lungo).
   ============================================================= */
import { h } from '../../core/dom.js';
import { toHex, parseHex } from '../../core/pixel-engine.js';
import { colorName } from '../../core/color-names.js';
import { t } from '../../core/lingua.js';

/** Colori veloci: [nome (chiave color.*), tinta, intensità, chiarezza] in HSL */
const QUICK = [
  ['red', 355, 72, 58], ['orange', 24, 85, 58], ['yellow', 46, 90, 58], ['green', 125, 42, 58],
  ['teal', 172, 50, 58], ['skyblue', 200, 70, 58], ['blue', 225, 58, 58], ['purple', 270, 45, 58],
  ['pink', 332, 65, 58], ['brown', 24, 42, 58], ['beige', 36, 38, 58], ['gray', 0, 0, 62],
];

/** HSL (0–360, 0–100, 0–100) → [r, g, b] */
function hslToRgb(hue, sat, light) {
  const s = sat / 100, l = light / 100;
  const k = (n) => (n + hue / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}
/** HSV, il modello del quadrato (tinta 0–360, intensità 0–100, luce 0–100) → [r, g, b] */
function hsvToRgb(hue, sat, val) {
  const s = sat / 100, v = val / 100;
  const f = (n) => { const k = (n + hue / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [Math.round(f(5) * 255), Math.round(f(3) * 255), Math.round(f(1) * 255)];
}
function rgbToHsv(r, g, b) {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), d = max - Math.min(R, G, B);
  let hue = 0;
  if (d) hue = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [(hue * 60 + 360) % 360, max ? (d / max) * 100 : 0, max * 100];
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const quickHex = (q) => toHex(...hslToRgb(q[1], q[2], q[3]));

/**
 * Crea il selettore (nascosto) dentro `host`.
 * Ritorna { show({ value, label, opener, onOk }), close({ back }), isOpen() }.
 */
export function createColorPicker(host) {
  let onOk = null;
  let opener = null; // il bottone che l'ha aperto: ci torna il cursore quando si chiude
  let chosen = '#000000';
  // Il colore si ricorda anche come HSV: così nel nero o nel grigio la tinta scelta non si perde
  let hsv = [0, 0, 0];

  // --- In alto: prima → dopo ---
  const oldSw = h('span', { class: 'cp-sw cp-sw-old' });
  const newSw = h('span', { class: 'cp-sw cp-sw-new' });
  const title = h('span', { class: 'cp-title' });
  const nameEl = h('strong', { class: 'cp-name' });
  const hexEl = h('small', { class: 'cp-hex' });
  const head = h('div', { class: 'cp-head' },
    h('div', { class: 'cp-compare', 'aria-hidden': 'true' }, oldSw, h('span', { class: 'cp-arrow' }, '→'), newSw),
    h('div', { class: 'cp-label', 'aria-live': 'polite' }, title, nameEl, hexEl));

  // --- Quadrato e striscia ---
  const svMark = h('span', { class: 'cp-sv-mark' });
  const sv = h('div', { class: 'cp-sv', role: 'slider', tabindex: '0', 'aria-label': t('crochet.cp.square') }, svMark);
  const hueMark = h('span', { class: 'cp-hue-mark' });
  const hueBar = h('div', {
    class: 'cp-hue', role: 'slider', tabindex: '0', 'aria-label': t('crochet.cp.hue'),
    'aria-valuemin': '0', 'aria-valuemax': '359',
  }, hueMark);

  // --- Codice ---
  const code = h('input', {
    type: 'text', class: 'cp-code', maxlength: '7', spellcheck: 'false', autocomplete: 'off',
    autocapitalize: 'characters', enterkeyhint: 'done',
  });

  // --- Colori veloci ---
  const quickBox = h('div', { class: 'cp-grid', role: 'group', 'aria-labelledby': 'cp-quick-label' });

  const cancelBtn = h('button', { type: 'button', class: 'btn btn-small' }, t('crochet.cp.cancel'));
  // sui telefoni più stretti (< 360 px) solo "OK", così il bottone resta su una riga
  const okBtn = h('button', { type: 'button', class: 'btn btn-small btn-primary' },
    h('span', { class: 'cp-ok-long' }, t('crochet.cp.ok')), h('span', { class: 'cp-ok-short' }, t('crochet.cp.okShort')));
  const panel = h('div', { class: 'cp', id: 'cr-color-picker', role: 'group', 'aria-label': t('crochet.cp.title'), hidden: true },
    head, sv, hueBar,
    h('label', { class: 'cp-code-row' }, h('span', {}, t('crochet.cp.code')), code),
    h('span', { class: 'cr-editlabel', id: 'cp-quick-label' }, t('crochet.cp.quick')), quickBox,
    h('div', { class: 'cp-actions' }, cancelBtn, okBtn));
  host.append(panel);

  /** Ridisegna tutto dal colore scelto (colori dal JavaScript: permesso dalla CSP) */
  function paint() {
    const [r, g, b] = parseHex(chosen);
    const name = colorName(r, g, b);
    newSw.style.background = chosen;
    nameEl.textContent = name;
    hexEl.textContent = chosen;
    sv.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${toHex(...hsvToRgb(hsv[0], 100, 100))})`;
    svMark.style.left = `${hsv[1]}%`;
    svMark.style.top = `${100 - hsv[2]}%`;
    svMark.style.background = chosen;
    hueMark.style.left = `${(hsv[0] / 360) * 100}%`;
    sv.setAttribute('aria-valuetext', `${name}, ${chosen}`);
    hueBar.setAttribute('aria-valuenow', String(Math.round(hsv[0])));
    hueBar.setAttribute('aria-valuetext', `${colorName(...hsvToRgb(hsv[0], 100, 100))}`);
    if (document.activeElement !== code) code.value = chosen;
    for (const [i, q] of QUICK.entries()) quickBox.children[i]?.setAttribute('aria-pressed', String(quickHex(q) === chosen));
  }
  /** Colore nuovo dal quadrato / dalla striscia */
  const fromHsv = () => { chosen = toHex(...hsvToRgb(...hsv)); paint(); };
  /** Colore nuovo da un codice (colori veloci, campo del codice) */
  const fromHex = (hex) => { chosen = hex.toUpperCase(); hsv = rgbToHsv(...parseHex(chosen)); paint(); };

  quickBox.append(...QUICK.map((q) => {
    const label = t(`color.${q[0]}`);
    const b = h('button', { type: 'button', class: 'cp-cell', 'aria-label': label, title: label, 'aria-pressed': 'false' });
    b.style.background = quickHex(q);
    b.addEventListener('click', () => fromHex(quickHex(q)));
    return b;
  }));

  /** Trascinare col dito o col mouse: il punto resta dentro anche se si esce dal bordo */
  function drag(el, fn) {
    const at = (e) => {
      const r = el.getBoundingClientRect();
      fn(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1));
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault(); // niente selezione del testo; la pagina non scorre (touch-action: none)
      el.focus({ focusVisible: false });
      try { el.setPointerCapture(e.pointerId); } catch { /* dito già sollevato: si prende solo il punto */ }
      at(e);
    });
    el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture?.(e.pointerId)) at(e); });
  }
  drag(sv, (x, y) => { hsv[1] = x * 100; hsv[2] = (1 - y) * 100; fromHsv(); });
  drag(hueBar, (x) => { hsv[0] = Math.min(359.9, x * 360); fromHsv(); });

  /** Frecce della tastiera (Maiusc = passo più lungo) */
  const keys = (el, fn) => el.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    fn(dir, e.shiftKey ? 10 : 2);
  });
  keys(sv, ([dx, dy], step) => { hsv[1] = clamp(hsv[1] + dx * step, 0, 100); hsv[2] = clamp(hsv[2] + dy * step, 0, 100); fromHsv(); });
  keys(hueBar, ([dx, dy], step) => { hsv[0] = (hsv[0] + (dx || dy) * step * 2 + 360) % 360; fromHsv(); });

  // Codice: si accetta solo quando è completo (6 cifre); a metà non succede niente
  code.addEventListener('input', () => {
    const v = code.value.trim().replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(v)) fromHex(`#${v}`);
  });
  code.addEventListener('blur', () => { code.value = chosen; });
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); code.blur(); } });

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
      oldSw.style.background = value;
      title.textContent = label;
      fromHex(value);
      panel.hidden = false;
      opener?.setAttribute('aria-expanded', 'true');
      panel.scrollIntoView({ block: 'nearest' });
      sv.focus({ focusVisible: !!btn?.matches(':focus-visible') });
    },
  };
}
