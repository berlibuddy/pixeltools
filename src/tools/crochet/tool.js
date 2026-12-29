/* =============================================================
   PixelTools — src/tools/crochet/tool.js
   TOOL — FOTO IN UNCINETTO: foto → schema C2C / Filet / Punto basso (PNG e PDF).
   - view: il markup del tool (view.html), inserito nella pagina
           solo la prima volta che il tool viene aperto
   - init: collega i comandi (riceve la <section> del tool)
   ============================================================= */
   import { luma, lightness, parseHex, toHex, colorDist, boxSample, paletteFromImage, majorityLabels, simplify, patternStats, importantColors, stylize, keepOutlines } from '../../core/pixel-engine.js';
import { nameColors } from '../../core/color-names.js';
   import { $, $$, h, clamp } from '../../core/dom.js';
   import { createEditor, recount, paletteEntry } from './editor.js';
   import { createColorPicker } from './color-picker.js';
   import { formatBytes, baseName, isImage, maybeImage, downloadBlob } from '../../core/files.js';
   import { fileToCanvas, canvasToBlob } from '../../core/images.js';
   import { setStatus, runTask, setupDropzone } from '../../core/ui.js';
   import { setupTabs } from '../../core/tabs.js';
   import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'; // libreria da npm (prima arrivava dalla CDN)
   import { CONFIG } from '../../core/config.js';
   import './style.css';
   import view from './view.html?raw';
   import { t, addTexts, formatNumber } from '../../core/lingua.js';
   import en from './testi/en.js';
   import it from './testi/it.js';

   addTexts({ en, it }); // i testi del tool: arrivano insieme al tool, prima della sua pagina
   
   export { view };
   
   /* =============================================================
      9. TOOL 6 — FOTO IN UNCINETTO
      -------------------------------------------------------------
      Il "motore pixel" (lo riuseremo per il tool Pixel Art):
      1. La foto viene ridotta a una griglia: 1 cella = 1 punto.
         (Filet: ogni cella prende il colore MEDIO dei pixel che copre.)
      2. I colori: si cercano N colori rappresentativi nella foto vera
         (k-means); ogni cella prende il colore che occupa la parte più
         grande della cella ("a maggioranza"), poi la pulizia
         ("Semplifica") toglie i punti sparsi. Il Filet usa la media.
      3. Lo schema viene disegnato su un <canvas> con griglia, numeri
         e lettere; da lì si esporta in PNG o in PDF (pdf-lib).
      Tecniche:
      - C2C / Tapestry: celle quadrate, N colori
      - Filet: solo pieno/vuoto, decide una soglia di luminosità
      - Punto basso: il punto è più largo che alto → servono più
        righe; le calcoliamo dal campione (punti e righe in 10 cm)
      ============================================================= */
   export function init(ws, toolHooks) {
     const status = $('.status', ws);
     const fileLabel = $('#cr-filename');
     const widthIn = $('#cr-width');
     const rowsOut = $('#cr-rows');
     const colorsIn = $('#cr-colors');
     const colorsOut = $('#cr-colors-out');
     const simplifyIn = $('#cr-simplify');
     const simplifyOut = $('#cr-simplify-out');
     const stylizeIn = $('#cr-stylize');
     const stylizeOut = $('#cr-stylize-out');
     const styleHint = $('#cr-style-hint');
     const threshIn = $('#cr-threshold');
     const threshOut = $('#cr-threshold-out');
     const invertIn = $('#cr-invert');
     const gaugeSt = $('#cr-gauge-st');
     const gaugeRows = $('#cr-gauge-rows');
     const symbolsIn = $('#cr-symbols');
     const techHint = $('#cr-tech-hint');
     const canvas = $('#cr-canvas');
     const stage = $('.cr-stage', ws);
     const stageEmpty = $('.stage-empty', ws);
     const info = $('#cr-info');
     const legendEl = $('#cr-legend');
     const legendHint = $('#cr-legend-hint');
     const diffBox = $('#cr-diff');
     const diffVerdict = $('#cr-diff-verdict');
     const diffList = $('#cr-diff-list');
     const diffWarn = $('#cr-diff-warn');
     const diffColors = $('#cr-diff-colors');
     const diffColorsText = $('#cr-diff-colors-text');
     const diffColorsBtn = $('#cr-diff-colors-btn');
     const pngBtn = $('#cr-png');
     const pdfBtn = $('#cr-pdf');
     const editStart = $('#cr-edit-start');
     const editHint = $('#cr-edit-hint');
     const resetBtn = $('#cr-reset');
     const doneBtn = $('#cr-done');
     const confirmRow = $('#cr-confirm');
     const confirmText = $('#cr-confirm-text');
     const blankOpen = $('#cr-blank-open');
     const blankBox = $('#cr-blank');
     const blankW = $('#cr-blank-w');
     const blankH = $('#cr-blank-h');
   
     const TECH = {
       c2c: { label: t('crochet.tech.c2c'), hint: t('crochet.tech.c2c.hint') },
       filet: { label: t('crochet.tech.filet'), hint: t('crochet.tech.filet.hint') },
       sc: { label: t('crochet.tech.sc'), hint: t('crochet.tech.sc.hint') },
     };
     const LETTERS = 'ABCDEFGHIJKLMNOP'; // una lettera per colore (max 16)
     const SIMPLIFY_NAMES = [0, 1, 2, 3].map((k) => t(k ? `crochet.simplify.${k}` : 'crochet.level.0'));
     const STYLIZE_NAMES = [0, 1, 2, 3].map((k) => t(k ? `crochet.stylize.${k}` : 'crochet.level.0'));
     const OPEN = t('crochet.filet.open');   // nomi dei due colori del Filet
     const FILLED = t('crochet.filet.filled');
     const colorN = (n) => t('crochet.colorN', { n });
     /* Stili: ognuno imposta colori, stilizza e semplifica (provati su disegni e foto il 18/11) */
     const STYLES = {
       sagoma: { colors: 2, stylize: 3, simplify: 3, hint: t('crochet.style.sagoma.hint') },
       semplice: { colors: 4, stylize: 2, simplify: 3, hint: t('crochet.style.semplice.hint') },
       dettagliato: { colors: 6, stylize: 1, simplify: 1, hint: t('crochet.style.dettagliato.hint') },
     };
     const MAX_ROWS = 400;
   
     /** Stato del tool */
     const S = {
       srcData: null,   // ImageData della foto (ridotta a max 800 px)
       fileName: '',
       tech: 'c2c',     // 'c2c' | 'filet' | 'sc'
       pattern: null,   // schema mostrato = base + ritocchi
       base: null,      // schema calcolato dalla foto (o foglio vuoto), SENZA ritocchi
       baseKey: '',     // impostazioni con cui è stata calcolata la base (per non ricalcolarla per niente)
       // Griglia "confermata": cambiarla fa perdere i ritocchi, quindi si legge da qui e non dai campi
       grid: { W: 40, tech: 'c2c', st: 20, rows: 24 },
       important: 0,    // colori "importanti" della foto (per il consiglio "Usa N colori")
       styled: [],      // foto stilizzate, una per forza (si ricalcolano solo con una foto nuova)
       layout: null,    // misure dell'anteprima (per sapere quale quadretto si tocca)
       zoom: 1,         // ingrandimento dell'anteprima nell'editor
       blank: false,    // true = foglio vuoto (nessuna foto)
       yarns: [],       // I miei filati (codici #RRGGBB): con 2 o più lo schema usa questi colori
     };
   
     /* ---------- 9a. Calcoli (boxSample, paletteFromImage, majorityLabels, simplify, luma, toHex: vedi src/core/pixel-engine.js) ---------- */
     const gauge = () => ({ st: S.grid.st, rows: S.grid.rows });
     const readGauge = () => ({
       st: clamp(Number(gaugeSt.value) || 20, 1, 100),
       rows: clamp(Number(gaugeRows.value) || 24, 1, 100),
     });
   
     /** Altezza ÷ larghezza di un punto (1 = quadrato) */
     function stitchRatio() {
       if (S.tech !== 'sc') return 1;
       const g = gauge();
       return g.st / g.rows; // larghezza punto = 10/st cm, altezza = 10/rows cm
     }
   
     /** Colonne e righe dello schema */
     function gridSize() {
       const W = S.grid.W;
       const { width: sw, height: sh } = S.srcData;
       const raw = Math.round((W * sh) / sw / stitchRatio());
       return { W, H: clamp(raw, 1, MAX_ROWS), capped: raw > MAX_ROWS };
     }
   
     /** Calcola lo schema completo: celle + palette ordinata dal colore più usato */
     function buildPattern() {
       const { W, H } = gridSize();
       const n = W * H;
       let colors;
       let labels;
   
       if (S.tech === 'filet') {
         const px = boxSample(S.srcData, W, H).rgb;
         const thr = Number(threshIn.value);
         labels = new Uint8Array(n);
         for (let i = 0; i < n; i++) {
           const dark = luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]) < thr;
           labels[i] = dark !== invertIn.checked ? 1 : 0; // 1 = pieno
         }
         colors = [{ rgb: [255, 255, 255], name: OPEN }, { rgb: [17, 17, 17], name: FILLED }];
       } else {
         // Colori presi dalla foto vera; ogni punto prende il colore "a maggioranza"
         // della sua cella; poi la pulizia toglie i punti sparsi (cursore Semplifica)
         // Con "Stilizza" le macchie vengono dalla foto stilizzata e i contorni scuri dall'originale
         const pal = paletteFromImage(S.srcData, yarnsOn() ? S.yarns.length : Number(colorsIn.value));
         const st = Number(stylizeIn.value);
         let base = majorityLabels(S.srcData, W, H, pal);
         if (st > 0) {
           S.styled[st] ??= stylize(S.srcData, st);
           base = keepOutlines(majorityLabels(S.styled[st], W, H, pal), base, pal);
         }
         labels = simplify(base, W, H, pal, Number(simplifyIn.value));
         colors = yarnsOn() ? byLightness(pal, S.yarns.map(parseHex)) : pal.map((c) => ({ rgb: c }));
       }
   
       // Conta i punti per colore, ordina dal più usato e rinumera
       const counts = new Array(colors.length).fill(0);
       labels.forEach((l) => { counts[l]++; });
       const order = colors.map((_, j) => j).filter((j) => counts[j] > 0).sort((a, b) => counts[b] - counts[a]);
       const remap = new Uint8Array(colors.length);
       order.forEach((j, idx) => { remap[j] = idx; });
   
       const palette = order.map((j, idx) => {
         const [r, g, b] = colors[j].rgb;
         return {
           r, g, b,
           hex: toHex(r, g, b),
           count: counts[j],
           letter: LETTERS[idx],
           name: colors[j].name || colorN(idx + 1),
           ink: luma(r, g, b) > 140 ? '#111111' : '#ffffff', // lettera leggibile sul colore
         };
       });
       return { W, H, ratio: stitchRatio(), cells: labels.map((l) => remap[l]), palette, tech: S.tech };
     }
   
     /* ---------- 9b. Disegno dello schema ---------- */
     /**
      * Disegna lo schema su un canvas.
      * cell = larghezza di un punto in px; dpr = densità pixel dello schermo.
      * Righe numerate dal basso (riga 1), colonne da sinistra.
      */
     /** Misure dello schema disegnato (senza disegnarlo): servono anche al PDF */
     function chartGeometry(P, cell) {
       const cw = cell;
       const ch = Math.max(4, Math.round(cell * P.ratio));
       const pad = 6;
       const gutter = Math.max(24, Math.round(cell * 2)); // spazio per i numeri
       return { pad, cw, ch, cssW: pad + P.W * cw + gutter, cssH: pad + P.H * ch + gutter };
     }
     function drawPattern(target, P, { cell = 16, symbols = true, dpr = 1 } = {}) {
       const { pad, cw, ch, cssW, cssH } = chartGeometry(P, cell);
       const gw = P.W * cw;
       const gh = P.H * ch;
   
       target.width = Math.round(cssW * dpr);
       target.height = Math.round(cssH * dpr);
       const ctx = target.getContext('2d');
       ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
       ctx.fillStyle = '#ffffff';
       ctx.fillRect(0, 0, cssW, cssH);
   
       // Celle colorate
       for (let y = 0; y < P.H; y++) {
         for (let x = 0; x < P.W; x++) {
           ctx.fillStyle = P.palette[P.cells[y * P.W + x]].hex;
           ctx.fillRect(pad + x * cw, pad + y * ch, cw, ch);
         }
       }
   
       // Lettere dei colori (solo se le celle sono abbastanza grandi; nel filet bastano pieno/vuoto)
       if (symbols && P.tech !== 'filet' && cw >= 10 && ch >= 9) {
         ctx.font = `600 ${Math.round(Math.min(cw, ch) * 0.62)}px system-ui, sans-serif`;
         ctx.textAlign = 'center';
         ctx.textBaseline = 'middle';
         for (let y = 0; y < P.H; y++) {
           for (let x = 0; x < P.W; x++) {
             const c = P.palette[P.cells[y * P.W + x]];
             ctx.fillStyle = c.ink;
             ctx.fillText(c.letter, pad + x * cw + cw / 2, pad + y * ch + ch / 2 + 0.5);
           }
         }
       }
   
       // Griglia: sottile ogni punto, grigia ogni 5, nera ogni 10 (e sui bordi)
       const LINE = [[1, 'rgba(17,17,17,.18)'], [1, 'rgba(17,17,17,.55)'], [2, '#111111']];
       const level = (k, max) => (k === 0 || k === max || k % 10 === 0 ? 2 : k % 5 === 0 ? 1 : 0);
       const stroke = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
       for (const lv of [0, 1, 2]) { // prima le sottili, poi le spesse sopra
         const [w, color] = LINE[lv];
         const off = w === 1 ? 0.5 : 0; // linee da 1px nitide
         ctx.lineWidth = w;
         ctx.strokeStyle = color;
         for (let x = 0; x <= P.W; x++) {
           if (level(x, P.W) === lv) stroke(pad + x * cw + off, pad, pad + x * cw + off, pad + gh);
         }
         for (let y = 0; y <= P.H; y++) {
           if (level(P.H - y, P.H) === lv) stroke(pad, pad + y * ch + off, pad + gw, pad + y * ch + off);
         }
       }
   
       // Numeri: righe a destra (dal basso), colonne sotto
       ctx.fillStyle = '#111111';
       ctx.font = `${clamp(Math.round(cell * 0.6), 9, 13)}px system-ui, sans-serif`;
       ctx.textAlign = 'left';
       ctx.textBaseline = 'middle';
       for (let r = 1; r <= P.H; r++) {
         if (r === 1 || r % 5 === 0) ctx.fillText(String(r), pad + gw + 6, pad + (P.H - r) * ch + ch / 2);
       }
       ctx.textAlign = 'center';
       ctx.textBaseline = 'top';
       for (let c = 1; c <= P.W; c++) {
         if (c === 1 || c % 5 === 0) ctx.fillText(String(c), pad + (c - 1) * cw + cw / 2, pad + gh + 6);
       }
       return { pad, cw, ch, cssW, cssH };
     }
   
     /** Anteprima: celle grandi quanto basta per stare nel riquadro (× zoom nell'editor) */
     function renderPreview() {
       const P = S.pattern;
       if (!P) return;
       const avail = Math.max(240, stage.clientWidth - 40);
       const fit = clamp(Math.floor((avail - 40) / P.W), 6, 22);
       const maxCell = Math.max(6, Math.floor(4000 / Math.max(P.W, P.H * P.ratio))); // canvas non troppo grande
       const cell = clamp(Math.round(fit * S.zoom), 6, Math.min(48, maxCell));
       // Telefoni: un canvas troppo grande non si disegna → densità ridotta se serve
       const est = (cell * 2 + 30 + P.W * cell) * (cell * 2 + 30 + P.H * cell * P.ratio);
       const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(16e6 / est));
       S.layout = drawPattern(canvas, P, { cell, symbols: symbolsIn.checked, dpr });
       canvas.style.width = `${S.layout.cssW}px`;
       canvas.style.height = `${S.layout.cssH}px`;
     }
   
     // Quadratino colorato: colore impostato così (e non con style="…") perché la CSP lo permetta
     function swatchOf(hex) {
       const el = h('span', { class: 'legend-swatch', 'aria-hidden': 'true' });
       el.style.background = hex;
       return el;
     }

     const puntiTxt = (n) => t('crochet.stitches', { n });
     const colorsTxt = (n) => t('crochet.colorsN', { n });
     // Codice del colore (#E0242C): non sempre visibile, compare toccando il quadratino.
     // Si ricorda quali codici sono aperti anche quando la legenda si ridisegna.
     const hexShown = new Set();
     function renderLegend(P) {
       updateYarnNames();
       yarnBox.hidden = S.blank;   // nel foglio vuoto non c'è una foto da ricolorare
       const canRename = P.tech !== 'filet'; // nel Filet i nomi restano Vuoto / Pieno
       legendHint.hidden = !canRename;
       // Se il cursore era nella legenda (es. Ctrl+Z dopo un nome), dopo il ridisegno torna allo stesso posto
       const had = legendEl.contains(document.activeElement) ? document.activeElement : null;
       const at = had && [...legendEl.children].indexOf(had.closest('li'));
       const cls = had?.classList.contains('legend-swatch-btn') ? '.legend-swatch-btn' : '.legend-name-btn';
       const ring = !!had?.matches(':focus-visible');
       legendEl.replaceChildren(...P.palette.map((c, idx) => ({ c, idx })).filter(({ c }) => c.count > 0).map(({ c, idx }) => {
         const open = hexShown.has(c.hex);
         const code = h('small', { class: 'legend-hex', hidden: !open }, c.hex);
         const btn = h('button', {
           type: 'button', class: 'legend-swatch-btn', title: c.hex,
           'aria-label': t('crochet.legend.code', { name: c.name }), 'aria-expanded': String(open),
         }, swatchOf(c.hex));
         btn.addEventListener('click', () => {
           const show = code.hidden;
           code.hidden = !show;
           btn.setAttribute('aria-expanded', String(show));
           if (show) hexShown.add(c.hex); else hexShown.delete(c.hex);
         });
         // Il nome si tocca per scrivere quello del proprio filato (es. "Drops Paris 12")
         const nameEl = canRename
           ? h('button', { type: 'button', class: 'legend-name-btn', 'aria-label': t('crochet.legend.rename', { name: c.name }) },
             h('span', { class: 'legend-name-text' }, c.name), h('span', { class: 'legend-pen', 'aria-hidden': 'true' }, '✎'))
           : c.name;
         const nameBox = h('span', { class: 'legend-name' }, nameEl, code);
         const count = h('span', { class: 'legend-count' }, puntiTxt(c.count));
         const li = h('li', { class: 'legend-item' }, btn, h('span', { class: 'legend-letter' }, c.letter), nameBox, count);
         if (canRename) nameEl.addEventListener('click', () => startRename(li, nameBox, count, idx));
         return li;
       }));
       if (had && !had.matches('.legend-name-input')) legendEl.children[at]?.querySelector(cls)?.focus({ focusVisible: ring });
     }

     /* Cambiare il nome di un colore (05/12): il nome diventa un campo da scrivere, con OK.
        Invio = OK, Esc = lascia com'era; toccare fuori salva (come le app grandi).
        Campo vuoto = torna il nome automatico ("Rosso"). */
     const NAME_MAX = 40;
     function startRename(li, nameBox, count, idx) {
       const c = S.pattern?.palette[idx];
       if (!c) return;
       const auto = autoName(idx);
       const input = h('input', {
         type: 'text', class: 'legend-name-input', maxlength: String(NAME_MAX), value: c.name,
         placeholder: auto, 'aria-label': t('crochet.legend.nameLabel'), autocomplete: 'off', enterkeyhint: 'done',
       });
       const ok = h('button', { type: 'button', class: 'btn btn-small legend-ok' }, t('crochet.legend.ok'));
       const box = h('span', { class: 'legend-edit' }, input, ok);
       const pos = [...legendEl.children].indexOf(li);
       let done = false;
       /** save: scrive il nome · back: true = tastiera, false = mouse/dito, null = hai toccato altrove */
       const finish = (save, back) => {
         if (done) return;
         done = true;
         if (save && S.pattern?.palette[idx]) {
           layers.rename(idx, input.value);
           renderLegend(S.pattern);
           renderLayersInfo();
           editor.commit(); // entra nella storia: Annulla lo toglie
         } else if (S.pattern) {
           renderLegend(S.pattern);
         }
         // Il cursore torna sul nome (così Ctrl+Z funziona subito); il riquadro tratteggiato solo con la tastiera
         if (back !== null) legendEl.children[pos]?.querySelector('.legend-name-btn')?.focus({ focusVisible: back });
       };
       ok.addEventListener('pointerdown', (e) => e.preventDefault()); // il campo non perde il cursore prima del clic
       ok.addEventListener('click', (e) => finish(true, e.detail === 0)); // detail 0 = premuto con la tastiera
       input.addEventListener('keydown', (e) => {
         if (e.key === 'Enter') { e.preventDefault(); finish(true, true); }
         if (e.key === 'Escape') { e.preventDefault(); finish(false, true); }
       });
       input.addEventListener('blur', () => finish(true, null)); // hai toccato altrove: il cursore resta lì
       nameBox.replaceWith(box);
       count.hidden = true;
       li.classList.add('is-renaming');
       input.focus();
       input.select();
     }
   
     function renderInfo(P) {
       const colors = colorsTxt(P.palette.filter((c) => c.count > 0).length);
       let txt = t('crochet.info', { w: P.W, h: P.H, colors, total: P.W * P.H });
       let short = t('crochet.info.short', { w: P.W, h: P.H, colors });   // sul telefono: sta accanto a "Cambia foto"
       if (P.tech === 'sc') {
         const g = gauge();
         const cm = t('crochet.info.cm', { w: Math.round((P.W * 10) / g.st), h: Math.round((P.H * 10) / g.rows) });
         txt += cm;
         short += cm;
       }
       info.replaceChildren(h('span', { class: 'wide-only' }, txt), h('span', { class: 'narrow-only' }, short));
     }
   
     /* Indicatore di difficoltà (non per il Filet: lì ci sono solo pieno e vuoto).
        Soglie provate su foto di prova: disegno piatto = facile, bradipo = media,
        foto vere (gatto, astronauta, caffè) = difficile.
        - cambi di colore per riga, in proporzione alla larghezza: ≤ 8% facile, ≤ 15% media
        - tapestry (punto basso): righe con più di 2 colori ≤ 10% facile, ≤ 35% media */
     const VERDICTS = [0, 1, 2].map((k) => t(`crochet.diff.${k}`));
     const num = (v) => formatNumber(v, { maximumFractionDigits: 1 });
     function renderDifficulty(P) {
       if (P.tech === 'filet') { diffBox.hidden = true; return; }
       const st = patternStats(P.cells, P.W, P.H);
       const share = st.changesAvg / P.W;
       let level = share <= 0.08 ? 0 : share <= 0.15 ? 1 : 2;
       const rows = [[t('crochet.diff.changes'), t('crochet.diff.changes.value', { avg: num(st.changesAvg), max: st.changesMax })]];
       if (P.tech === 'sc') {
         const over = st.rowsOver2 / P.H;
         level = Math.max(level, over <= 0.10 ? 0 : over <= 0.35 ? 1 : 2);
         rows.push([t('crochet.diff.rowColors'), st.colorsRowMax > 2 ? t('crochet.diff.rowColors.value', { n: st.colorsRowMax, rows: st.rowsOver2, total: P.H }) : String(st.colorsRowMax)]);
       } else {
         rows.push([t('crochet.diff.bobbins'), String(st.zones)]);
       }
       diffVerdict.textContent = VERDICTS[level];
       diffVerdict.dataset.level = String(level);
       diffList.replaceChildren(...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
       diffWarn.hidden = level < 2 || S.blank; // il consiglio parla della foto
       // "Questa foto ha N colori importanti": solo se non è già una foto difficile (lì servono MENO colori)
       const chosen = Number(colorsIn.value);
       const imp = S.important ?? 0;
       // …e non con lo stile "Sagoma": lì i 2 colori sono una scelta voluta
       const sagoma = ws.querySelector('input[name="cr-style"]:checked')?.value === 'sagoma';
       const showColors = level < 2 && imp > chosen && !sagoma && !S.blank && !yarnsOn();
       diffColors.hidden = !showColors;
       if (showColors) {
         diffColorsText.textContent = t('crochet.diff.important', { imp, chosen });
         diffColorsBtn.textContent = t('crochet.diff.useColors', { n: imp });
         diffColorsBtn.dataset.colors = String(imp);
       }
       diffBox.hidden = false;
     }
     diffColorsBtn.addEventListener('click', () => {
       colorsIn.value = diffColorsBtn.dataset.colors;
       syncOutputs();
       syncStyle();
       commitSettings();
     });

     /* ---------- 9c-ter. I miei filati (1e) ----------
        Con 2 o più filati lo schema si calcola con tanti colori quanti filati,
        poi ogni colore della foto prende il filato nella stessa posizione
        dal più chiaro al più scuro: il disegno resta riconoscibile con qualsiasi filato. */
     const YARNS_MAX = 8;
     const PRESETS = {
       grey: ['#F2EEE6', '#B9B6B0', '#77736E', '#2E2C2B'],
       pastel: ['#FFF6EC', '#F4B9C8', '#7C93C4', '#4E4A7E'],
       forest: ['#F6F1E2', '#B9CBA6', '#6E9A5B', '#2E4A2C'],
       sea: ['#F7FAFC', '#9CCBE3', '#3E7FB0', '#1B2F4F'],
       earth: ['#F3E9DA', '#D9A06B', '#A0522D', '#4A2A1A'],
       bw: ['#FFFFFF', '#1A1A1A'],
     };
     const CLOSE_LIGHTNESS = 12;   // sotto questa differenza (su 100) due filati da lontano si confondono
     function yarnsOn() { return S.yarns.length >= 2; }
     /** Colore della foto n° k (dal più scuro) → filato n° k (dal più scuro) */
     function byLightness(pal, yarns) {
       const pOrd = pal.map((_, i) => i).sort((a, b) => luma(...pal[a]) - luma(...pal[b]));
       const yOrd = yarns.map((_, i) => i).sort((a, b) => luma(...yarns[a]) - luma(...yarns[b]));
       const out = [];
       pOrd.forEach((pi, k) => {
         const yi = yOrd[Math.round((k * (yOrd.length - 1)) / Math.max(1, pOrd.length - 1))];
         out[pi] = { rgb: yarns[yi] };
       });
       return out;
     }
     const yarnBox = $('#cr-yarns');
     const yarnList = $('#cr-yarn-list');
     const yarnAdd = $('#cr-yarn-add');
     const yarnClear = $('#cr-yarn-clear');
     const yarnCheck = $('#cr-yarn-check');
     const yarnPicker = createColorPicker($('#cr-yarn-picker'));
     /** Nomi dei filati: gli stessi della legenda ("Grigio chiaro"… o il nome scritto da te con ✎) */
     function yarnNames() {
       const pal = S.yarns.map((hex) => paletteEntry(hex, '', ''));
       nameColors(pal);
       return pal.map((c, i) => (yarnsOn() && S.pattern?.palette.find((p) => p.hex === S.yarns[i])?.name) || c.name);
     }
     /** Dopo un nome scritto in legenda: aggiorna i nomi sui gettoni (senza rifarli) */
     function updateYarnNames() {
       const names = yarnNames();
       if (yarnList.children.length !== S.yarns.length) return;   // si stanno rifacendo: ci pensa renderYarns
       renderYarnCheck(names);
       [...yarnList.children].forEach((li, i) => {
         li.querySelector('.cr-yarn-name').textContent = names[i];
         li.querySelector('.cr-yarn-sw').setAttribute('aria-label', t('crochet.yarns.change', { name: names[i] }));
         li.querySelector('.cr-yarn-del').setAttribute('aria-label', t('crochet.yarns.remove', { name: names[i] }));
       });
     }
     function renderYarns() {
       const names = yarnNames();
       yarnList.replaceChildren(...S.yarns.map((hex, i) => {
         const sw = h('button', {
           class: 'cr-yarn-sw', type: 'button', 'aria-label': t('crochet.yarns.change', { name: names[i] }),
           onclick: (e) => openYarnPicker(e.currentTarget, i),
         }, h('span', { class: 'cr-yarn-dot', 'aria-hidden': 'true' }), h('span', { class: 'cr-yarn-name' }, names[i]));
         sw.firstChild.style.background = hex;
         const del = h('button', {
           class: 'cr-yarn-del', type: 'button', 'aria-label': t('crochet.yarns.remove', { name: names[i] }),
           onclick: () => setYarns(S.yarns.filter((_, k) => k !== i), () => yarnList.children[i]?.querySelector('.cr-yarn-del') ?? yarnAdd),
         }, '✕');
         return h('li', { class: 'cr-yarn' }, sw, del);
       }));
       yarnList.hidden = !S.yarns.length;
       yarnClear.hidden = !S.yarns.length;
       yarnAdd.disabled = S.yarns.length >= YARNS_MAX;
       renderYarnCheck(names);
     }
     /** Controllo: filati con chiaro/scuro quasi uguale ("da lontano si confondono") */
     function renderYarnCheck(names) {
       let msg = '', type = '';
       if (S.yarns.length === 1) { msg = t('crochet.yarns.more'); type = 'info'; }
       else if (yarnsOn()) {
         const L = S.yarns.map((hex) => lightness(...parseHex(hex)));
         const ord = L.map((_, i) => i).sort((a, b) => L[a] - L[b]);
         const k = ord.findIndex((yi, j) => j > 0 && L[yi] - L[ord[j - 1]] < CLOSE_LIGHTNESS);
         if (k > 0) { msg = t('crochet.yarns.close', { a: names[ord[k - 1]], b: names[ord[k]] }); type = 'warn'; }
         else { msg = t('crochet.yarns.ok'); type = 'ok'; }
       }
       yarnCheck.textContent = msg;
       yarnCheck.dataset.type = type;
       yarnCheck.hidden = !msg;
     }
     /** Con i filati il numero di colori lo decidono loro (anche per la storia di Annulla) */
     function syncYarnControls() {
       if (yarnsOn()) colorsIn.value = String(S.yarns.length);
       colorsIn.disabled = yarnsOn();
       syncOutputs();
     }
     /** Filati cambiati: lo schema si ricalcola e il cambio entra nella storia (Annulla lo toglie) */
     /** focusAfter: dove torna il cursore (i gettoni si rifanno: quello toccato non c'è più) */
     function setYarns(list, focusAfter) {
       yarnPicker.close({ back: false });
       S.yarns = list.slice(0, YARNS_MAX);
       syncYarnControls();
       syncStyle();
       if (S.srcData && !S.blank) commitSettings();
       renderYarns();   // dopo il calcolo: i nomi sono quelli della legenda nuova
       focusAfter?.()?.focus({ focusVisible: false });
     }
     function openYarnPicker(btn, idx) {
       if (yarnPicker.isOpen() && btn.getAttribute('aria-expanded') === 'true') { yarnPicker.close(); return; }
       yarnPicker.show({
         value: idx == null ? '#C8A2C8' : S.yarns[idx],
         label: idx == null ? t('crochet.yarns.pick') : t('crochet.yarns.change', { name: yarnNames()[idx] }),
         opener: btn,
         onOk: (hex) => {
           const list = [...S.yarns];
           if (idx == null) { if (!list.includes(hex)) list.push(hex); } else list[idx] = hex;
           setYarns(list, () => (idx == null ? yarnAdd : yarnList.children[idx]?.querySelector('.cr-yarn-sw')));
         },
       });
     }
     yarnAdd.addEventListener('click', () => openYarnPicker(yarnAdd, null));
     yarnClear.addEventListener('click', () => setYarns([]));
     $('#cr-presets').replaceChildren(...Object.entries(PRESETS).map(([id, list]) => {
       const b = h('button', { class: 'cr-preset', type: 'button', onclick: () => setYarns([...list]) },
         h('span', { class: 'cr-preset-sw', 'aria-hidden': 'true' }, ...list.map(() => h('span'))),
         h('span', {}, t(`crochet.yarns.preset.${id}`)));
       [...b.firstChild.children].forEach((s, k) => { s.style.background = list[k]; });
       return b;
     }));
     renderYarns();
     syncYarnControls();

     /* ---------- 9c-bis. Ritocchi "a strato" (28/11) ----------
        I ritocchi stanno SOPRA lo schema calcolato, come un foglio trasparente:
        - ov: quadretto → colore che gli hai dato (es. 125 → "#111111")
        - rc: colori della foto che hai cambiato con "Cambia colore" (da → a)
        - ex: colori aggiunti con "+ Nuovo colore"
        - nm: nomi scritti da te (colore della foto o colore tuo → nome, es. "Drops Paris 12").
          Il nome resta anche se poi cambi quel colore con "Cambia colore".
        Cambiando stile, colori, Stilizza, Semplifica (o soglia del Filet) lo schema si
        ricalcola e i ritocchi si rimettono sopra. Se il loro colore non c'è più, si usa
        quello quasi uguale (stessa tinta un po' diversa) oppure si aggiunge alla legenda. */
     const L = { ov: new Map(), rc: [], ex: [], nm: new Map() };
     const SAME_COLOR = 300; // sotto questa distanza due colori sono "lo stesso" (es. 7BBEFA ≈ 79BCF8)
     const hasLayers = () => L.ov.size > 0 || L.rc.length > 0 || L.ex.length > 0 || L.nm.size > 0;
     const dist = (a, b) => colorDist(a.r, a.g, a.b, b.r, b.g, b.b);
     const freeLetter = (pal) => [...LETTERS].find((l) => !pal.some((c) => c.letter === l));
     /** Impostazioni che NON cambiano la griglia: i ritocchi restano */
     const settingsNow = () => ({
       colors: colorsIn.value, stylize: stylizeIn.value, simplify: simplifyIn.value,
       thresh: threshIn.value, invert: invertIn.checked, yarns: S.yarns.join(' '),
     });

     /** Indice del colore hex nella palette: uguale, quasi uguale, oppure aggiunto (max 16) */
     function colorIndex(pal, hex) {
       const exact = pal.findIndex((c) => c.hex === hex);
       if (exact >= 0) return exact;
       const want = paletteEntry(hex, '', '');
       let best = 0;
       pal.forEach((c, j) => { if (dist(c, want) < dist(pal[best], want)) best = j; });
       if (pal.length && dist(pal[best], want) < SAME_COLOR) return best;
       if (pal.length >= LETTERS.length) return best;
       pal.push(paletteEntry(hex, freeLetter(pal), colorN(pal.length + 1)));
       return pal.length - 1;
     }

     /** Schema mostrato = base (dalla foto) + colori cambiati + ritocchi */
     function compose() {
       const B = S.base;
       const pal = B.palette.map((c) => ({ ...c }));
       for (const { from, to } of L.rc) {
         const was = paletteEntry(from, '', '');
         let j = 0;
         B.palette.forEach((c, k) => { if (dist(c, was) < dist(B.palette[j], was)) j = k; });
         if (dist(B.palette[j], was) < SAME_COLOR) pal[j] = { ...paletteEntry(to, pal[j].letter, pal[j].name), count: 0 };
       }
       for (const hex of L.ex) colorIndex(pal, hex);
       const cells = Uint8Array.from(B.cells);
       for (const [i, hex] of L.ov) if (i < cells.length) cells[i] = colorIndex(pal, hex);
       S.pattern = { ...B, cells, palette: pal };
       recount(S.pattern);
       applyNames(pal);
     }

     /** Posto nella legenda del nome salvato con questa chiave (colore della foto: anche quasi uguale) */
     function nameSlot(pal, key) {
       const B = S.base.palette;
       const want = paletteEntry(key, '', '');
       let j = 0;
       B.forEach((c, k) => { if (dist(c, want) < dist(B[j], want)) j = k; });
       if (B.length && dist(B[j], want) < SAME_COLOR) return j;
       return pal.findIndex((c, k) => k >= B.length && c.hex === key);
     }
     /** Nomi: "Marrone chiaro", "Rosso"… e sopra quelli scritti da te (il Filet resta Vuoto / Pieno) */
     function applyNames(pal) {
       if (S.base.tech === 'filet') return;
       nameColors(pal);
       for (const [key, name] of L.nm) {
         const j = nameSlot(pal, key);
         if (j >= 0) pal[j].name = name;
       }
     }
     /** Nome automatico di un colore (senza quello scritto da te): suggerimento nel campo vuoto */
     function autoName(idx) {
       const pal = S.pattern.palette.map((c) => ({ ...c }));
       nameColors(pal);
       return pal[idx]?.name ?? '';
     }

     const layers = {
       get: () => ({ set: settingsNow(), ov: new Map(L.ov), rc: L.rc.map((r) => ({ ...r })), ex: [...L.ex], nm: new Map(L.nm) }),
       same: (a, b) => JSON.stringify(a.set) === JSON.stringify(b.set)
         && a.ov.size === b.ov.size && [...a.ov].every(([k, v]) => b.ov.get(k) === v)
         && JSON.stringify(a.rc) === JSON.stringify(b.rc) && JSON.stringify(a.ex) === JSON.stringify(b.ex)
         && JSON.stringify([...a.nm]) === JSON.stringify([...b.nm]),
       /** Rimette uno stato (Annulla / Ripeti): impostazioni nei cursori + ritocchi */
       set(st) {
         colorsIn.value = st.set.colors;
         stylizeIn.value = st.set.stylize;
         simplifyIn.value = st.set.simplify;
         threshIn.value = st.set.thresh;
         threshOut.textContent = st.set.thresh;
         invertIn.checked = st.set.invert;
         S.yarns = st.set.yarns ? st.set.yarns.split(' ') : [];
         syncYarnControls();
         syncOutputs();
         syncStyle();
         L.ov = new Map(st.ov);
         L.rc = st.rc.map((r) => ({ ...r }));
         L.ex = [...st.ex];
         L.nm = new Map(st.nm);
         clearTimeout(timer);
         regenerate();
         renderYarns();   // i filati di quel momento (Annulla / Ripeti)
       },
       /** Un quadretto ritoccato (se torna uguale alla base, il ritocco sparisce) */
       setCell(i, idx) {
         const P = S.pattern;
         P.cells[i] = idx;
         if (idx === S.base.cells[i]) L.ov.delete(i); else L.ov.set(i, P.palette[idx].hex);
       },
       /** "Cambia colore": un colore della foto si ricorda come "da → a"; uno tuo si cambia ovunque */
       recolor(idx, value) {
         const P = S.pattern;
         const old = P.palette[idx];
         const next = paletteEntry(value, old.letter, old.name);
         if (idx < S.base.palette.length) {
           const from = S.base.palette[idx].hex;
           L.rc = L.rc.filter((r) => r.from !== from);
           if (next.hex !== from) L.rc.push({ from, to: next.hex });
         } else {
           L.ex = L.ex.map((x) => (x === old.hex ? next.hex : x));
           for (const [k, v] of L.ov) if (v === old.hex) L.ov.set(k, next.hex);
           if (L.nm.has(old.hex)) { // il nome scritto da te segue il colore
             const name = L.nm.get(old.hex);
             L.nm.delete(old.hex);
             L.nm.set(next.hex, name);
           }
         }
         P.palette[idx] = { ...next, count: old.count };
         applyNames(P.palette);
       },
       /** Nome scritto da te. Vuoto (o uguale a quello automatico) = torna il nome automatico */
       rename(idx, value) {
         const P = S.pattern;
         const name = value.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
         for (const key of [...L.nm.keys()]) if (nameSlot(P.palette, key) === idx) L.nm.delete(key);
         if (name && name !== autoName(idx)) {
           L.nm.set(idx < S.base.palette.length ? S.base.palette[idx].hex : P.palette[idx].hex, name);
         }
         applyNames(P.palette);
       },
       addColor(value) {
         const hex = paletteEntry(value, '', '').hex;
         if (!S.pattern.palette.some((c) => c.hex === hex)) L.ex.push(hex);
         compose();
         return S.pattern.palette.findIndex((c) => c.hex === hex);
       },
       /** Sfondo per la Gomma: nel Filet "Vuoto", altrimenti il colore più usato della base */
       bg() {
         const pal = S.base?.palette ?? [];
         return S.base?.tech === 'filet' ? Math.max(0, pal.findIndex((c) => c.name === OPEN)) : 0;
       },
     };

     /** Numero di ritocchi sotto lo schema + bottone "Torna all'originale" */
     function renderLayersInfo() {
       const n = L.ov.size, rc = L.rc.length, ex = L.ex.length, nm = L.nm.size;
       resetBtn.disabled = !hasLayers();
       if (!hasLayers()) { editHint.textContent = t('crochet.edit.hint'); return; }
       const parts = [];
       if (n) parts.push(t('crochet.edits.cells', { n }));
       if (rc) parts.push(t('crochet.edits.changed', { n: rc }));
       if (ex) parts.push(t('crochet.edits.new', { n: ex }));
       if (nm) parts.push(t('crochet.edits.named', { n: nm }));
       editHint.textContent = t('crochet.edits.keep', { list: parts.join(' · ') });
     }

     /** Ricalcola tutto (chiamata quando cambia un'opzione): base dalla foto + ritocchi sopra */
     function regenerate() {
       if (!S.srcData && !S.blank) { rowsOut.textContent = '—'; return; }
       let size = null;
       if (!S.blank) {
         size = gridSize();
         rowsOut.textContent = String(size.H);
         const key = JSON.stringify([settingsNow(), S.grid]);
         if (key !== S.baseKey) { S.base = buildPattern(); S.baseKey = key; }
       }
       compose();
       renderPreview();
       renderLegend(S.pattern);
       renderInfo(S.pattern);
       renderDifficulty(S.pattern);
       renderLayersInfo();
       editor.sync();
       pngBtn.disabled = false;
       pdfBtn.disabled = false;
       renderPdfSizeHint();
       editStart.hidden = editor.on;
       if (size?.capped) setStatus(status, t('crochet.status.capped', { max: MAX_ROWS }), 'warn');
     }
     /** Un cambio di impostazioni finito (cursore lasciato, stile scelto) entra nella storia */
     const commitSettings = () => { clearTimeout(timer); regenerate(); editor.commit(); };

     /* Cambi che rifanno la GRIGLIA (larghezza, tecnica, campione, foto, foglio vuoto):
        i ritocchi non possono restare (i quadretti sono altri) → se ce ne sono, prima
        una riga di conferma sotto il comando toccato (niente finestre del browser). */
     let pendingGrid = null;
     function gridChange(kind, message, anchor, apply, revert) {
       if (!hasLayers()) { editor.reset(); apply(); editor.reset(); return; }
       if (pendingGrid && pendingGrid.kind !== kind) pendingGrid.revert();
       pendingGrid = { kind, apply, revert };
       confirmText.textContent = message;
       anchor.after(confirmRow);
       confirmRow.hidden = false;
     }
     function closeConfirm() { confirmRow.hidden = true; pendingGrid = null; }
     $('#cr-confirm-yes').addEventListener('click', () => {
       const p = pendingGrid;
       closeConfirm();
       if (!p) return;
       L.ov.clear(); L.rc = []; L.ex = []; L.nm.clear();
       editor.reset();
       p.apply();
       editor.reset();
     });
     $('#cr-confirm-no').addEventListener('click', () => { pendingGrid?.revert(); closeConfirm(); });
     let timer;
     const schedule = () => { clearTimeout(timer); timer = setTimeout(regenerate, 120); };
   
     /* ---------- 9c. Controlli ---------- */
     function setTech(tech) {
       S.tech = tech;
       S.grid.tech = tech;
       $$('input[name="cr-tech"]', ws).forEach((r) => { r.checked = r.value === tech; });
       $$('.tech-panel', ws).forEach((panel) => {
         panel.hidden = !panel.dataset.show.split(' ').includes(tech);
       });
       techHint.textContent = TECH[tech].hint;
     }
     $$('input[name="cr-tech"]', ws).forEach((radio) => {
       radio.addEventListener('change', () => {
         const tech = radio.value;
         gridChange('tech', t('crochet.confirm.tech'), $('.choice-list', ws), () => {
           setTech(tech);
           if (S.blank) { makeBlank(S.base.W, S.base.H); return; }
           regenerate();
         }, () => setTech(S.tech));
       });
     });
     techHint.textContent = TECH.c2c.hint;
   
     colorsIn.addEventListener('input', () => { syncOutputs(); syncStyle(); schedule(); });
     for (const inp of [colorsIn, stylizeIn, simplifyIn, threshIn]) inp.addEventListener('change', commitSettings);
     /** Scrive le etichette dei cursori (es. "medio" invece di "2", anche per i lettori di schermo) */
     function syncOutputs() {
       colorsOut.textContent = yarnsOn() ? t('crochet.yarns.colorsNote', { n: S.yarns.length }) : colorsIn.value;
       for (const [inp, out, names] of [[simplifyIn, simplifyOut, SIMPLIFY_NAMES], [stylizeIn, stylizeOut, STYLIZE_NAMES]]) {
         const name = names[Number(inp.value)];
         out.textContent = name;
         inp.setAttribute('aria-valuetext', name);
       }
     }
     /** Se i cursori corrispondono a uno stile lo segna, altrimenti nessuno ("impostazioni tue") */
     function syncStyle() {
       const v = { colors: Number(colorsIn.value), stylize: Number(stylizeIn.value), simplify: Number(simplifyIn.value) };
       let found = null;
       // con i tuoi filati il numero di colori lo decidono loro: lo stile guarda solo Stilizza e Semplifica
       for (const [id, p] of Object.entries(STYLES)) if ((yarnsOn() || p.colors === v.colors) && p.stylize === v.stylize && p.simplify === v.simplify) found = id;
       ws.querySelectorAll('input[name="cr-style"]').forEach((r) => { r.checked = r.value === found; });
       styleHint.textContent = found ? STYLES[found].hint : t('crochet.style.custom.hint');
     }
     ws.querySelectorAll('input[name="cr-style"]').forEach((r) => r.addEventListener('change', () => {
       const p = STYLES[r.value];
       if (!yarnsOn()) colorsIn.value = p.colors;
       stylizeIn.value = p.stylize;
       simplifyIn.value = p.simplify;
       syncOutputs();
       styleHint.textContent = p.hint;
       commitSettings();
     }));
     for (const inp of [simplifyIn, stylizeIn]) inp.addEventListener('input', () => { syncOutputs(); syncStyle(); schedule(); });
     threshIn.addEventListener('input', () => { threshOut.textContent = threshIn.value; schedule(); });
     invertIn.addEventListener('change', commitSettings);
     // Larghezza e campione cambiano la griglia (con ritocchi: prima la conferma)
     widthIn.addEventListener('input', () => {
       const W = clamp(Math.round(Number(widthIn.value) || 40), 10, 200);
       if (W === S.grid.W || S.blank) return;
       gridChange('width', t('crochet.confirm.width'), widthIn.closest('.field-row'),
         () => { S.grid.W = W; schedule(); }, () => { widthIn.value = S.grid.W; });
     });
     [gaugeSt, gaugeRows].forEach((el) => el.addEventListener('input', () => {
       const g = readGauge();
       if (g.st === S.grid.st && g.rows === S.grid.rows) return;
       const apply = () => { Object.assign(S.grid, g); schedule(); };
       if (S.tech !== 'sc' || S.blank) { apply(); return; } // fuori dal punto basso il campione non cambia la griglia
       gridChange('gauge', t('crochet.confirm.gauge'), gaugeSt.closest('.field-row'), apply,
         () => { gaugeSt.value = S.grid.st; gaugeRows.value = S.grid.rows; });
     }));
     symbolsIn.addEventListener('change', renderPreview);
   
     /* ---------- 9d. Caricamento foto ---------- */
     setupDropzone($('#cr-dropzone'), (files) => {
       const file = files.find(isImage) || files.find(maybeImage);
       if (!file) { setStatus(status, t('crochet.status.notImage'), 'error'); return; }
       gridChange('photo', t('crochet.confirm.photo'), $('#cr-dropzone'), () => loadPhoto(file), () => {});
     });
     async function loadPhoto(file) {
       try {
         setStatus(status, t('crochet.status.reading'));
         // max 800 px: più che sufficiente per uno schema da 200 punti, e veloce
         const c = await fileToCanvas(file, { maxSide: 800, background: '#ffffff' });
         S.srcData = c.getContext('2d').getImageData(0, 0, c.width, c.height);
         S.important = importantColors(S.srcData);
         S.styled = [];
         S.blank = false;
         S.baseKey = '';
         c.width = c.height = 0;
         S.fileName = file.name;
         fileLabel.textContent = `🖼 ${file.name} · ${formatBytes(file.size)}`;
         fileLabel.hidden = false;
         stageEmpty.hidden = true;
         canvas.hidden = false;
         setStatus(status, t('crochet.status.ready'), 'success');
         regenerate();
         editor.reset();
         setPhotoOpen(false);
       } catch (err) {
         console.error(err);
         setStatus(status, `✖ ${err.message}`, 'error');
       }
     }
   
     /* ---------- 9d-bis. Telefono: schede e "Cambia foto" ---------- */
     const sidebar = $('.tool-sidebar', ws);
     setupTabs(sidebar);
     const photoBtn = $('#cr-photo-btn');
     function setPhotoOpen(open) {
       sidebar.classList.toggle('cr-photo-open', open);
       photoBtn.setAttribute('aria-expanded', String(open));
       if (open) $('#cr-dropzone').scrollIntoView({ block: 'nearest' });
     }
     photoBtn.addEventListener('click', () => setPhotoOpen(!sidebar.classList.contains('cr-photo-open')));

     /* ---------- 9e. Editor: ritocco a mano e foglio vuoto (vedi editor.js) ---------- */
     const editor = createEditor(ws, {
       canvas, stage, letters: LETTERS,
       getPattern: () => S.pattern,
       getLayout: () => S.layout,
       redraw: renderPreview,
       refresh: () => { recount(S.pattern); renderPreview(); renderLegend(S.pattern); renderInfo(S.pattern); renderDifficulty(S.pattern); renderLayersInfo(); },
       layers,
       zoomBy: (f) => {
         // ingrandisce tenendo fermo il centro di quello che si sta guardando
         const cx = (stage.scrollLeft + stage.clientWidth / 2) / Math.max(1, stage.scrollWidth);
         const cy = (stage.scrollTop + stage.clientHeight / 2) / Math.max(1, stage.scrollHeight);
         S.zoom = clamp(S.zoom * f, 0.5, 6);
         renderPreview();
         stage.scrollLeft = cx * stage.scrollWidth - stage.clientWidth / 2;
         stage.scrollTop = cy * stage.scrollHeight - stage.clientHeight / 2;
       },
     });

     /** Sul telefono (schermo touch) i quadretti partono larghi almeno 18 px: misura adatta al dito */
     function touchZoom() {
       if (!window.matchMedia('(pointer: coarse)').matches) return 1;
       const avail = Math.max(240, stage.clientWidth - 40);
       const fit = clamp(Math.floor((avail - 40) / S.pattern.W), 6, 22);
       return Math.max(1, 18 / fit);
     }

     /* Ritocco a mano: gli strumenti si aprono sopra lo schema. Le impostazioni restano
        attive (niente più blocco): i ritocchi stanno sopra e non si perdono. */
     function openEditor() {
       S.zoom = touchZoom();
       const bg = layers.bg();
       editor.start(S.pattern.palette.length > 1 ? (bg === 0 ? 1 : 0) : 0);
       editStart.hidden = true;
       renderPreview();
       ws.querySelector('input[name="cr-tool"]:checked')?.focus();
     }
     $('#cr-edit-btn').addEventListener('click', openEditor);
     doneBtn.addEventListener('click', () => {
       editor.stop();
       S.zoom = 1;
       editStart.hidden = false;
       renderPreview();
       $('#cr-edit-btn').focus();
     });
     // "Torna all'originale": via tutti i ritocchi in un colpo (si può annullare)
     resetBtn.addEventListener('click', () => {
       L.ov.clear(); L.rc = []; L.ex = []; L.nm.clear();
       regenerate();
       editor.commit();
     });

     // Foglio vuoto: misure scelte da te, due colori di partenza (nel Filet: vuoto e pieno)
     blankOpen.addEventListener('click', () => {
       blankBox.hidden = !blankBox.hidden;
       blankOpen.setAttribute('aria-expanded', String(!blankBox.hidden));
     });
     function makeBlank(W, H) {
       const palette = S.tech === 'filet'
         ? [paletteEntry('#FFFFFF', 'A', OPEN), paletteEntry('#111111', 'B', FILLED)]
         : [paletteEntry('#F7F3EA', 'A', colorN(1)), paletteEntry('#1F2347', 'B', colorN(2))];
       S.base = { W, H, ratio: stitchRatio(), cells: new Uint8Array(W * H), palette, tech: S.tech };
       S.baseKey = '';
       S.blank = true;
       stageEmpty.hidden = true;
       canvas.hidden = false;
       regenerate();
     }
     $('#cr-blank-create').addEventListener('click', () => {
       const W = clamp(Math.round(Number(blankW.value) || 30), 5, 200);
       const H = clamp(Math.round(Number(blankH.value) || 30), 5, 200);
       blankW.value = W;
       blankH.value = H;
       gridChange('blank', t('crochet.confirm.blank'), blankBox, () => {
         makeBlank(W, H);
         blankBox.hidden = true;
         blankOpen.setAttribute('aria-expanded', 'false');
         setStatus(status, t('crochet.status.blank'), 'success');
         if (!editor.on) openEditor();
         setPhotoOpen(false);
       }, () => {});
     });

     /* ---------- 9f. Esportazione ---------- */
     /** Celle grandi per la stampa, senza superare ~4000 px */
     const exportCell = (P) => clamp(Math.floor(4000 / Math.max(P.W, P.H * P.ratio)), 8, 24);
     const fileStem = () => `${S.blank ? t('crochet.file.blank') : baseName(S.fileName) || t('crochet.file.photo')}_${t('crochet.file.suffix')}`;
   
     pngBtn.addEventListener('click', () => runTask(pngBtn, status, async () => {
       const out = document.createElement('canvas');
       drawPattern(out, S.pattern, { cell: exportCell(S.pattern), symbols: symbolsIn.checked });
       const blob = await canvasToBlob(out, 'image/png');
       out.width = out.height = 0;
       downloadBlob(blob, `${fileStem()}.png`);
       setStatus(status, t('crochet.status.png', { size: formatBytes(blob.size) }), 'success');
     }));
   
     pdfBtn.addEventListener('click', () => runTask(pdfBtn, status, async () => {
       const P = S.pattern;
       const pdf = await PDFDocument.create();
       const font = await pdf.embedFont(StandardFonts.Helvetica);
       const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
       const [pw, ph] = CONFIG.a4;
       const m = 36;
       const black = rgb(0.07, 0.07, 0.07);
   
       // Pagina 1: lo schema (sempre con le lettere, utili in stampa)
       let page = pdf.addPage([pw, ph]);
       page.drawText(t('crochet.pdf.title'), { x: m, y: ph - m - 18, size: 20, font: bold, color: black });
       page.drawText(t('crochet.pdf.sub', { tech: TECH[P.tech].label, w: P.W, h: P.H, colors: colorsTxt(P.palette.filter((c) => c.count > 0).length) }),
         { x: m, y: ph - m - 36, size: 10, font, color: black });
       const img = document.createElement('canvas');
       drawPattern(img, P, { cell: exportCell(P), symbols: true });
       const png = await pdf.embedPng(await (await canvasToBlob(img, 'image/png')).arrayBuffer());
       img.width = img.height = 0;
       const top = ph - m - 50;
       const scale = Math.min((pw - 2 * m) / png.width, (top - m) / png.height, 1);
       page.drawImage(png, { x: m, y: top - png.height * scale, width: png.width * scale, height: png.height * scale });

       // Quadretti medi o grandi: dopo lo schema intero, lo schema diviso in pezzi (uno per foglio)
       const lay = pdfLayout(P, pdfSize());
       if (lay) {
         const geo = chartGeometry(P, exportCell(P));
         drawPieceMap(page, lay, { x: m + geo.pad * scale, yTop: top - geo.pad * scale, cw: geo.cw * scale, ch: geo.ch * scale }, { bold });
         page.drawText(t('crochet.pdf.whole'), { x: m, y: m - 14, size: 9, font, color: black });
         for (const piece of lay.pieces) drawPiece(pdf.addPage(lay.page), P, lay, piece, { font, bold });
       }
   
       // Pagina 2: legenda filati
       // I nomi scritti da te possono avere lettere che il font del PDF non conosce (es. emoji):
       // quelle diventano "?" invece di rompere il PDF; un nome troppo lungo si accorcia con "…".
       const known = new Set(font.getCharacterSet());
       const pdfSafe = (text) => [...text].map((ch) => (known.has(ch.codePointAt(0)) ? ch : '?')).join('');
       const fit = (text, size, maxW) => {
         if (font.widthOfTextAtSize(text, size) <= maxW) return text;
         let s = text;
         while (s && font.widthOfTextAtSize(`${s}…`, size) > maxW) s = s.slice(0, -1);
         return `${s.trimEnd()}…`;
       };
       page = pdf.addPage([pw, ph]);
       let y = ph - m - 18;
       page.drawText(t('crochet.legend'), { x: m, y, size: 18, font: bold, color: black });
       y -= 36;
       for (const c of P.palette.filter((col) => col.count > 0)) {
         if (y < m + 40) { page = pdf.addPage([pw, ph]); y = ph - m - 18; }
         page.drawRectangle({
           x: m, y: y - 5, width: 18, height: 18,
           color: rgb(c.r / 255, c.g / 255, c.b / 255), borderColor: black, borderWidth: 0.8,
         });
         page.drawText(c.letter, { x: m + 28, y, size: 12, font: bold, color: black });
         const hexW = font.widthOfTextAtSize(`   ${c.hex}`, 11);
         page.drawText(`${fit(pdfSafe(c.name), 11, pw - m - 100 - (m + 50) - hexW)}   ${c.hex}`, { x: m + 50, y, size: 11, font, color: black });
         page.drawText(puntiTxt(c.count), { x: pw - m - 90, y, size: 11, font, color: black });
         y -= 28;
       }
   
       // Note in fondo (con a capo automatico)
       const wrap = (text, size, maxW) => {
         const lines = [];
         let cur = '';
         for (const word of text.split(' ')) {
           const test = cur ? `${cur} ${word}` : word;
           if (cur && font.widthOfTextAtSize(test, size) > maxW) { lines.push(cur); cur = word; } else cur = test;
         }
         if (cur) lines.push(cur);
         return lines;
       };
       const notes = [
         t('crochet.grid.hint'),
         TECH[P.tech].hint,
       ];
       if (P.tech === 'sc') {
         const g = gauge();
         notes.push(t('crochet.pdf.gauge', { st: g.st, rows: g.rows, w: Math.round((P.W * 10) / g.st), h: Math.round((P.H * 10) / g.rows) }));
       }
       notes.push(t('crochet.pdf.made'));
       y -= 12;
       for (const note of notes) {
         for (const line of wrap(note, 9, pw - 2 * m)) {
           if (y < m) { page = pdf.addPage([pw, ph]); y = ph - m - 18; }
           page.drawText(line, { x: m, y, size: 9, font, color: black });
           y -= 13;
         }
         y -= 4;
       }
   
       const bytes = await pdf.save();
       downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${fileStem()}.pdf`);
       setStatus(status, t('crochet.status.pdf', { size: formatBytes(bytes.length) }), 'success');
     }));
   
     /* ---------- 9f-bis. PDF a quadretti grandi (1h) ----------
        Piccoli = tutto in una pagina (come prima). Medi / Grandi = quadretti di misura vera
        (5 o 7 mm di larghezza; nel punto basso l'altezza segue la proporzione del punto),
        lo schema diviso in pezzi: uno per foglio A4, in verticale o in orizzontale
        (quello che fa meno fogli), ognuno con i suoi numeri di righe e colonne. */
     const MM = 72 / 25.4;   // punti del PDF in un millimetro
     const PM = 30;          // margine del foglio
     const HEAD = 44;        // spazio in alto per titolo e "Pezzo 2 di 4"
     const NUM = 22;         // spazio per i numeri (righe a destra, colonne sotto)
     const pdfSize = () => $('input[name="cr-pdfsize"]:checked')?.value ?? 'fit';
     function pdfLayout(P, size) {
       if (size === 'fit' || !P) return null;
       const cw = Number(size) * MM;
       const ch = cw * P.ratio;
       let best = null;
       for (const page of [CONFIG.a4, [CONFIG.a4[1], CONFIG.a4[0]]]) {   // prima verticale, poi orizzontale
         const perX = Math.floor((page[0] - 2 * PM - NUM) / cw);
         const perY = Math.floor((page[1] - 2 * PM - HEAD - NUM) / ch);
         const nx = Math.ceil(P.W / perX);
         const ny = Math.ceil(P.H / perY);
         if (!best || nx * ny < best.nx * best.ny) best = { page, cw, ch, nx, ny };
       }
       // pezzi di misura simile (non uno pieno e uno con 2 colonne)
       const colsPer = Math.ceil(P.W / best.nx);
       const rowsPer = Math.ceil(P.H / best.ny);
       best.pieces = [];
       for (let ry = 0; ry < best.ny; ry++) {          // si parte dal basso: la riga 1 è nel primo pezzo
         for (let cx = 0; cx < best.nx; cx++) {
           best.pieces.push({
             k: best.pieces.length + 1, cx, ry,
             c0: cx * colsPer + 1, c1: Math.min(P.W, (cx + 1) * colsPer),
             r0: ry * rowsPer + 1, r1: Math.min(P.H, (ry + 1) * rowsPer),
           });
         }
       }
       return best;
     }
     const pdfColor = (hex) => { const [r, g, b] = parseHex(hex); return rgb(r / 255, g / 255, b / 255); };
     /** Riquadri numerati dei pezzi sopra lo schema intero (la "mappa" per unire i fogli) */
     function drawPieceMap(page, lay, g, { bold }) {
       const H = lay.pieces.reduce((mx, p) => Math.max(mx, p.r1), 0);   // righe totali
       for (const p of lay.pieces) {
         const x = g.x + (p.c0 - 1) * g.cw;
         const w = (p.c1 - p.c0 + 1) * g.cw;
         const yBottom = g.yTop - (H - p.r0 + 1) * g.ch;
         const hh = (p.r1 - p.r0 + 1) * g.ch;
         page.drawRectangle({ x, y: yBottom, width: w, height: hh, borderColor: rgb(0.85, 0.1, 0.35), borderWidth: 2.5 });
         const label = String(p.k);
         const size = 16;
         const tw = bold.widthOfTextAtSize(label, size);
         page.drawRectangle({ x: x + 4, y: yBottom + hh - size - 8, width: tw + 8, height: size + 4, color: rgb(0.85, 0.1, 0.35) });
         page.drawText(label, { x: x + 8, y: yBottom + hh - size - 4, size, font: bold, color: rgb(1, 1, 1) });
       }
     }
     /** Un pezzo dello schema su un foglio: quadretti di misura vera, lettere, griglia 5/10, numeri */
     function drawPiece(page, P, lay, p, { font, bold }) {
       const [pw, ph] = lay.page;
       const { cw, ch } = lay;
       const black = rgb(0.07, 0.07, 0.07);
       // intestazione
       page.drawText(`${t('crochet.pdf.title')}  ·  ${t('crochet.pdf.piece', { k: p.k, n: lay.pieces.length })}`, { x: PM, y: ph - PM - 14, size: 13, font: bold, color: black });
       page.drawText(t('crochet.pdf.range', p), { x: PM, y: ph - PM - 30, size: 10, font, color: black });
       // mappa piccola in alto a destra: dove sta questo pezzo
       const box = 9;
       for (const q of lay.pieces) {
         page.drawRectangle({
           x: pw - PM - lay.nx * box + q.cx * box, y: ph - PM - 34 + q.ry * box,   // il primo pezzo (riga 1) in basso a sinistra
           width: box - 1.5, height: box - 1.5,
           color: q.k === p.k ? rgb(0.85, 0.1, 0.35) : rgb(0.88, 0.88, 0.88),
         });
       }
       const x0 = PM;
       const yTop = ph - PM - HEAD;
       const nCols = p.c1 - p.c0 + 1;
       const nRows = p.r1 - p.r0 + 1;
       const gw = nCols * cw;
       const gh = nRows * ch;
       // quadretti e lettere (riga r dal basso → nell'array y = H - r)
       const letterSize = Math.min(cw, ch) * 0.55;
       for (let r = p.r0; r <= p.r1; r++) {
         const y = yTop - (p.r1 - r + 1) * ch;
         for (let c = p.c0; c <= p.c1; c++) {
           const col = P.palette[P.cells[(P.H - r) * P.W + (c - 1)]];
           const x = x0 + (c - p.c0) * cw;
           page.drawRectangle({ x, y, width: cw, height: ch, color: pdfColor(col.hex) });
           if (P.tech !== 'filet' && letterSize >= 5) {
             const tw = bold.widthOfTextAtSize(col.letter, letterSize);
             page.drawText(col.letter, { x: x + (cw - tw) / 2, y: y + ch / 2 - letterSize * 0.35, size: letterSize, font: bold, color: pdfColor(col.ink) });
           }
         }
       }
       // griglia: sottile ogni punto, grigia ogni 5, nera ogni 10 e sui bordi (come sullo schermo)
       const lv = (k, lo, hi) => (k === lo || k === hi || k % 10 === 0 ? 2 : k % 5 === 0 ? 1 : 0);
       const LINE = [[0.35, rgb(0.72, 0.72, 0.72)], [0.7, rgb(0.42, 0.42, 0.42)], [1.4, black]];
       for (const level of [0, 1, 2]) {
         const [thickness, color] = LINE[level];
         for (let c = p.c0 - 1; c <= p.c1; c++) {       // linea a sinistra della colonna c+1
           if (lv(c, p.c0 - 1, p.c1) !== level) continue;
           const x = x0 + (c - p.c0 + 1) * cw;
           page.drawLine({ start: { x, y: yTop }, end: { x, y: yTop - gh }, thickness, color });
         }
         for (let r = p.r0 - 1; r <= p.r1; r++) {       // linea sopra la riga r (dal basso)
           if (lv(r, p.r0 - 1, p.r1) !== level) continue;
           const y = yTop - (p.r1 - r) * ch;
           page.drawLine({ start: { x: x0, y }, end: { x: x0 + gw, y }, thickness, color });
         }
       }
       // numeri: righe a destra, colonne sotto (ogni 5, la prima e l'ultima del pezzo)
       const ns = 7.5;
       const show = (k, lo, hi) => k === lo || k === hi || k % 5 === 0;
       for (let r = p.r0; r <= p.r1; r++) {
         if (!show(r, p.r0, p.r1)) continue;
         page.drawText(String(r), { x: x0 + gw + 4, y: yTop - (p.r1 - r + 1) * ch + ch / 2 - ns * 0.35, size: ns, font, color: black });
       }
       for (let c = p.c0; c <= p.c1; c++) {
         if (!show(c, p.c0, p.c1)) continue;
         const label = String(c);
         const tw = font.widthOfTextAtSize(label, ns);
         page.drawText(label, { x: x0 + (c - p.c0) * cw + (cw - tw) / 2, y: yTop - gh - ns - 4, size: ns, font, color: black });
       }
     }
     /** Frase sotto la scelta: misura vera dei quadretti e quanti fogli */
     function renderPdfSizeHint() {
       const P = S.pattern;
       const hint = $('#cr-pdfsize-hint');
       if (!P) { hint.textContent = ''; return; }
       const size = pdfSize();
       if (size === 'fit') {
         const [pw, ph] = CONFIG.a4;
         const geo = chartGeometry(P, exportCell(P));
         const scale = Math.min((pw - 72) / geo.cssW, (ph - 36 - 50 - 36) / geo.cssH, 1);
         hint.textContent = t('crochet.pdfsize.hint.fit', { mm: formatNumber(Math.round((geo.cw * scale) / MM * 10) / 10) });
       } else {
         hint.textContent = t('crochet.pdfsize.hint.big', { mm: size, n: pdfLayout(P, size).pieces.length });
       }
     }
     for (const r of $$('input[name="cr-pdfsize"]')) r.addEventListener('change', renderPdfSizeHint);

     /* ---------- 9g. Ridimensionamento e visibilità ---------- */
     let resizeTimer;
     window.addEventListener('resize', () => {
       clearTimeout(resizeTimer);
       resizeTimer = setTimeout(() => { if (!ws.hidden) renderPreview(); }, 150);
     });
     // Quando il tool diventa visibile il riquadro ha la sua larghezza reale
     toolHooks.crochet = () => requestAnimationFrame(renderPreview);
   }