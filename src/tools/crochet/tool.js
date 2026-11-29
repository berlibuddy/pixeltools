/* =============================================================
   PixelTools — src/tools/crochet/tool.js
   TOOL — FOTO IN UNCINETTO: foto → schema C2C / Filet / Punto basso (PNG e PDF).
   - view: il markup del tool (view.html), inserito nella pagina
           solo la prima volta che il tool viene aperto
   - init: collega i comandi (riceve la <section> del tool)
   ============================================================= */
   import { luma, toHex, colorDist, boxSample, paletteFromImage, majorityLabels, simplify, patternStats, importantColors, stylize, keepOutlines } from '../../core/pixel-engine.js';
import { nameColors } from '../../core/color-names.js';
   import { $, $$, h, clamp } from '../../core/dom.js';
   import { createEditor, recount, paletteEntry } from './editor.js';
   import { formatBytes, baseName, isImage, downloadBlob } from '../../core/files.js';
   import { fileToCanvas, canvasToBlob } from '../../core/images.js';
   import { setStatus, runTask, setupDropzone } from '../../core/ui.js';
   import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'; // libreria da npm (prima arrivava dalla CDN)
   import { CONFIG } from '../../core/config.js';
   import './style.css';
   import view from './view.html?raw';
   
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
       c2c: { label: 'C2C / Tapestry', hint: 'Ogni quadretto è un blocco (C2C) o un punto (tapestry). Le lettere indicano il colore.' },
       filet: { label: 'Filet', hint: 'Nero = quadretto pieno, bianco = quadretto vuoto. Con la soglia scegli cosa diventa pieno.' },
       sc: { label: 'Punto basso', hint: 'Il punto basso è più largo che alto: lo schema ha più righe, così il lavoro finito non esce schiacciato.' },
     };
     const LETTERS = 'ABCDEFGHIJKLMNOP'; // una lettera per colore (max 16)
     const SIMPLIFY_NAMES = ['nessuna', 'poco', 'medio', 'tanto'];
     const STYLIZE_NAMES = ['nessuna', 'leggera', 'media', 'forte'];
     /* Stili: ognuno imposta colori, stilizza e semplifica (provati su disegni e foto il 18/11) */
     const STYLES = {
       sagoma: { colors: 2, stylize: 3, simplify: 3, hint: 'Due colori: la forma pulita del soggetto. Funziona quando il soggetto si stacca bene dallo sfondo.' },
       semplice: { colors: 4, stylize: 2, simplify: 3, hint: 'Macchie grandi e pochi colori: il più facile da lavorare.' },
       dettagliato: { colors: 6, stylize: 1, simplify: 1, hint: 'Più colori e più dettagli, ma più cambi di colore.' },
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
         const t = Number(threshIn.value);
         labels = new Uint8Array(n);
         for (let i = 0; i < n; i++) {
           const dark = luma(px[i * 3], px[i * 3 + 1], px[i * 3 + 2]) < t;
           labels[i] = dark !== invertIn.checked ? 1 : 0; // 1 = pieno
         }
         colors = [{ rgb: [255, 255, 255], name: 'Vuoto' }, { rgb: [17, 17, 17], name: 'Pieno' }];
       } else {
         // Colori presi dalla foto vera; ogni punto prende il colore "a maggioranza"
         // della sua cella; poi la pulizia toglie i punti sparsi (cursore Semplifica)
         // Con "Stilizza" le macchie vengono dalla foto stilizzata e i contorni scuri dall'originale
         const pal = paletteFromImage(S.srcData, Number(colorsIn.value));
         const st = Number(stylizeIn.value);
         let base = majorityLabels(S.srcData, W, H, pal);
         if (st > 0) {
           S.styled[st] ??= stylize(S.srcData, st);
           base = keepOutlines(majorityLabels(S.styled[st], W, H, pal), base, pal);
         }
         labels = simplify(base, W, H, pal, Number(simplifyIn.value));
         colors = pal.map((c) => ({ rgb: c }));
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
           name: colors[j].name || `Colore ${idx + 1}`,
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
     function drawPattern(target, P, { cell = 16, symbols = true, dpr = 1 } = {}) {
       const cw = cell;
       const ch = Math.max(4, Math.round(cell * P.ratio));
       const pad = 6;
       const num = Math.max(24, Math.round(cell * 2)); // spazio per i numeri
       const gw = P.W * cw;
       const gh = P.H * ch;
       const cssW = pad + gw + num;
       const cssH = pad + gh + num;
   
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

     const puntiTxt = (n) => `${n} ${n === 1 ? 'punto' : 'punti'}`;
     // Codice del colore (#E0242C): non sempre visibile, compare toccando il quadratino.
     // Si ricorda quali codici sono aperti anche quando la legenda si ridisegna.
     const hexShown = new Set();
     function renderLegend(P) {
       legendEl.replaceChildren(...P.palette.filter((c) => c.count > 0).map((c) => {
         const open = hexShown.has(c.hex);
         const code = h('small', { class: 'legend-hex', hidden: !open }, c.hex);
         const btn = h('button', {
           type: 'button', class: 'legend-swatch-btn', title: c.hex,
           'aria-label': `Codice del colore ${c.name}`, 'aria-expanded': String(open),
         }, swatchOf(c.hex));
         btn.addEventListener('click', () => {
           const show = code.hidden;
           code.hidden = !show;
           btn.setAttribute('aria-expanded', String(show));
           if (show) hexShown.add(c.hex); else hexShown.delete(c.hex);
         });
         return h('li', { class: 'legend-item' },
           btn,
           h('span', { class: 'legend-letter' }, c.letter),
           h('span', { class: 'legend-name' }, c.name, code),
           h('span', { class: 'legend-count' }, puntiTxt(c.count)));
       }));
     }
   
     function renderInfo(P) {
       let txt = `${P.W} × ${P.H} punti · ${P.palette.filter((c) => c.count > 0).length} colori · ${P.W * P.H} punti totali`;
       if (P.tech === 'sc') {
         const g = gauge();
         txt += ` · circa ${Math.round((P.W * 10) / g.st)} × ${Math.round((P.H * 10) / g.rows)} cm`;
       }
       info.textContent = txt;
     }
   
     /* Indicatore di difficoltà (non per il Filet: lì ci sono solo pieno e vuoto).
        Soglie provate su foto di prova: disegno piatto = facile, bradipo = media,
        foto vere (gatto, astronauta, caffè) = difficile.
        - cambi di colore per riga, in proporzione alla larghezza: ≤ 8% facile, ≤ 15% media
        - tapestry (punto basso): righe con più di 2 colori ≤ 10% facile, ≤ 35% media */
     const VERDICTS = ['Facile', 'Media', 'Difficile'];
     const num = (v) => v.toLocaleString('it-IT', { maximumFractionDigits: 1 });
     function renderDifficulty(P) {
       if (P.tech === 'filet') { diffBox.hidden = true; return; }
       const st = patternStats(P.cells, P.W, P.H);
       const share = st.changesAvg / P.W;
       let level = share <= 0.08 ? 0 : share <= 0.15 ? 1 : 2;
       const rows = [['Cambi di colore per riga', `in media ${num(st.changesAvg)} · al massimo ${st.changesMax}`]];
       if (P.tech === 'sc') {
         const over = st.rowsOver2 / P.H;
         level = Math.max(level, over <= 0.10 ? 0 : over <= 0.35 ? 1 : 2);
         rows.push(['Colori al massimo in una riga', st.colorsRowMax > 2 ? `${st.colorsRowMax} (meglio 2) · in ${st.rowsOver2} righe su ${P.H}` : String(st.colorsRowMax)]);
       } else {
         rows.push(['Bobine (zone di colore)', String(st.zones)]);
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
       const showColors = level < 2 && imp > chosen && !sagoma && !S.blank;
       diffColors.hidden = !showColors;
       if (showColors) {
         diffColorsText.textContent = `Questa foto ha ${imp} colori importanti: con ${chosen} alcuni finiscono insieme.`;
         diffColorsBtn.textContent = `Usa ${imp} colori`;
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

     /* ---------- 9c-bis. Ritocchi "a strato" (28/11) ----------
        I ritocchi stanno SOPRA lo schema calcolato, come un foglio trasparente:
        - ov: quadretto → colore che gli hai dato (es. 125 → "#111111")
        - rc: colori della foto che hai cambiato con "Cambia colore" (da → a)
        - ex: colori aggiunti con "+ Nuovo colore"
        Cambiando stile, colori, Stilizza, Semplifica (o soglia del Filet) lo schema si
        ricalcola e i ritocchi si rimettono sopra. Se il loro colore non c'è più, si usa
        quello quasi uguale (stessa tinta un po' diversa) oppure si aggiunge alla legenda. */
     const L = { ov: new Map(), rc: [], ex: [] };
     const SAME_COLOR = 300; // sotto questa distanza due colori sono "lo stesso" (es. 7BBEFA ≈ 79BCF8)
     const hasLayers = () => L.ov.size > 0 || L.rc.length > 0 || L.ex.length > 0;
     const dist = (a, b) => colorDist(a.r, a.g, a.b, b.r, b.g, b.b);
     const freeLetter = (pal) => [...LETTERS].find((l) => !pal.some((c) => c.letter === l));
     /** Impostazioni che NON cambiano la griglia: i ritocchi restano */
     const settingsNow = () => ({
       colors: colorsIn.value, stylize: stylizeIn.value, simplify: simplifyIn.value,
       thresh: threshIn.value, invert: invertIn.checked,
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
       pal.push(paletteEntry(hex, freeLetter(pal), `Colore ${pal.length + 1}`));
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
       if (B.tech !== 'filet') nameColors(pal); // "Marrone chiaro", "Rosso"… (il Filet resta Vuoto / Pieno)
     }

     const layers = {
       get: () => ({ set: settingsNow(), ov: new Map(L.ov), rc: L.rc.map((r) => ({ ...r })), ex: [...L.ex] }),
       same: (a, b) => JSON.stringify(a.set) === JSON.stringify(b.set)
         && a.ov.size === b.ov.size && [...a.ov].every(([k, v]) => b.ov.get(k) === v)
         && JSON.stringify(a.rc) === JSON.stringify(b.rc) && JSON.stringify(a.ex) === JSON.stringify(b.ex),
       /** Rimette uno stato (Annulla / Ripeti): impostazioni nei cursori + ritocchi */
       set(st) {
         colorsIn.value = st.set.colors;
         stylizeIn.value = st.set.stylize;
         simplifyIn.value = st.set.simplify;
         threshIn.value = st.set.thresh;
         threshOut.textContent = st.set.thresh;
         invertIn.checked = st.set.invert;
         syncOutputs();
         syncStyle();
         L.ov = new Map(st.ov);
         L.rc = st.rc.map((r) => ({ ...r }));
         L.ex = [...st.ex];
         clearTimeout(timer);
         regenerate();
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
         }
         P.palette[idx] = { ...next, count: old.count };
         if (P.tech !== 'filet') nameColors(P.palette);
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
         return S.base?.tech === 'filet' ? Math.max(0, pal.findIndex((c) => c.name === 'Vuoto')) : 0;
       },
     };

     /** Numero di ritocchi sotto lo schema + bottone "Torna all'originale" */
     function renderLayersInfo() {
       const n = L.ov.size, rc = L.rc.length, ex = L.ex.length;
       resetBtn.disabled = !hasLayers();
       if (!hasLayers()) { editHint.textContent = 'Correggi i quadretti col mouse o col dito.'; return; }
       const parts = [];
       if (n) parts.push(`${n} ${n === 1 ? 'quadretto ritoccato' : 'quadretti ritoccati'}`);
       if (rc) parts.push(`${rc} ${rc === 1 ? 'colore cambiato' : 'colori cambiati'}`);
       if (ex) parts.push(`${ex} ${ex === 1 ? 'colore nuovo' : 'colori nuovi'}`);
       editHint.textContent = `${parts.join(' · ')}: restano anche se cambi stile o colori.`;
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
       editStart.hidden = editor.on;
       if (size?.capped) setStatus(status, `⚠ Altezza limitata a ${MAX_ROWS} righe: riduci la larghezza.`, 'warn');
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
       L.ov.clear(); L.rc = []; L.ex = [];
       editor.reset();
       p.apply();
       editor.reset();
     });
     $('#cr-confirm-no').addEventListener('click', () => { pendingGrid?.revert(); closeConfirm(); });
     let timer;
     const schedule = () => { clearTimeout(timer); timer = setTimeout(regenerate, 120); };
   
     /* ---------- 9c. Controlli ---------- */
     function setTech(t) {
       S.tech = t;
       S.grid.tech = t;
       $$('input[name="cr-tech"]', ws).forEach((r) => { r.checked = r.value === t; });
       $$('.tech-panel', ws).forEach((panel) => {
         panel.hidden = !panel.dataset.show.split(' ').includes(t);
       });
       techHint.textContent = TECH[t].hint;
     }
     $$('input[name="cr-tech"]', ws).forEach((radio) => {
       radio.addEventListener('change', () => {
         const t = radio.value;
         gridChange('tech', 'Cambiando la tecnica i ritocchi si perdono.', $('.choice-list', ws), () => {
           setTech(t);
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
       colorsOut.textContent = colorsIn.value;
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
       for (const [id, p] of Object.entries(STYLES)) if (p.colors === v.colors && p.stylize === v.stylize && p.simplify === v.simplify) found = id;
       ws.querySelectorAll('input[name="cr-style"]').forEach((r) => { r.checked = r.value === found; });
       styleHint.textContent = found ? STYLES[found].hint : 'Impostazioni scelte da te con i cursori qui sotto.';
     }
     ws.querySelectorAll('input[name="cr-style"]').forEach((r) => r.addEventListener('change', () => {
       const p = STYLES[r.value];
       colorsIn.value = p.colors;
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
       gridChange('width', 'Cambiando la larghezza i ritocchi si perdono.', widthIn.closest('.field-row'),
         () => { S.grid.W = W; schedule(); }, () => { widthIn.value = S.grid.W; });
     });
     [gaugeSt, gaugeRows].forEach((el) => el.addEventListener('input', () => {
       const g = readGauge();
       if (g.st === S.grid.st && g.rows === S.grid.rows) return;
       const apply = () => { Object.assign(S.grid, g); schedule(); };
       if (S.tech !== 'sc' || S.blank) { apply(); return; } // fuori dal punto basso il campione non cambia la griglia
       gridChange('gauge', 'Cambiando il campione i ritocchi si perdono.', gaugeSt.closest('.field-row'), apply,
         () => { gaugeSt.value = S.grid.st; gaugeRows.value = S.grid.rows; });
     }));
     symbolsIn.addEventListener('change', renderPreview);
   
     /* ---------- 9d. Caricamento foto ---------- */
     setupDropzone($('#cr-dropzone'), (files) => {
       const file = files.find(isImage);
       if (!file) { setStatus(status, '✖ Seleziona un\'immagine (JPG, PNG, WebP…).', 'error'); return; }
       gridChange('photo', 'Con una foto nuova i ritocchi si perdono.', $('#cr-dropzone'), () => loadPhoto(file), () => {});
     });
     async function loadPhoto(file) {
       try {
         setStatus(status, 'Leggo la foto…');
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
         setStatus(status, '✔ Schema pronto. Cambia larghezza e colori: l\'anteprima si aggiorna da sola.', 'success');
         regenerate();
         editor.reset();
       } catch (err) {
         console.error(err);
         setStatus(status, `✖ ${err.message}`, 'error');
       }
     }
   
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
       L.ov.clear(); L.rc = []; L.ex = [];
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
         ? [paletteEntry('#FFFFFF', 'A', 'Vuoto'), paletteEntry('#111111', 'B', 'Pieno')]
         : [paletteEntry('#F7F3EA', 'A', 'Colore 1'), paletteEntry('#1F2347', 'B', 'Colore 2')];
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
       gridChange('blank', 'Con un foglio nuovo i ritocchi si perdono.', blankBox, () => {
         makeBlank(W, H);
         blankBox.hidden = true;
         blankOpen.setAttribute('aria-expanded', 'false');
         setStatus(status, '✔ Foglio pronto: scegli un colore e disegna.', 'success');
         if (!editor.on) openEditor();
       }, () => {});
     });

     /* ---------- 9f. Esportazione ---------- */
     /** Celle grandi per la stampa, senza superare ~4000 px */
     const exportCell = (P) => clamp(Math.floor(4000 / Math.max(P.W, P.H * P.ratio)), 8, 24);
     const fileStem = () => `${S.blank ? 'foglio' : baseName(S.fileName) || 'foto'}_schema-uncinetto`;
   
     pngBtn.addEventListener('click', () => runTask(pngBtn, status, async () => {
       const out = document.createElement('canvas');
       drawPattern(out, S.pattern, { cell: exportCell(S.pattern), symbols: symbolsIn.checked });
       const blob = await canvasToBlob(out, 'image/png');
       out.width = out.height = 0;
       downloadBlob(blob, `${fileStem()}.png`);
       setStatus(status, `✔ PNG scaricato (${formatBytes(blob.size)}).`, 'success');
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
       page.drawText('Schema uncinetto', { x: m, y: ph - m - 18, size: 20, font: bold, color: black });
       page.drawText(`${TECH[P.tech].label}  -  ${P.W} x ${P.H} punti  -  ${P.palette.filter((c) => c.count > 0).length} colori`,
         { x: m, y: ph - m - 36, size: 10, font, color: black });
       const img = document.createElement('canvas');
       drawPattern(img, P, { cell: exportCell(P), symbols: true });
       const png = await pdf.embedPng(await (await canvasToBlob(img, 'image/png')).arrayBuffer());
       img.width = img.height = 0;
       const top = ph - m - 50;
       const scale = Math.min((pw - 2 * m) / png.width, (top - m) / png.height, 1);
       page.drawImage(png, { x: m, y: top - png.height * scale, width: png.width * scale, height: png.height * scale });
   
       // Pagina 2: legenda filati
       page = pdf.addPage([pw, ph]);
       let y = ph - m - 18;
       page.drawText('Legenda filati', { x: m, y, size: 18, font: bold, color: black });
       y -= 36;
       for (const c of P.palette.filter((col) => col.count > 0)) {
         if (y < m + 40) { page = pdf.addPage([pw, ph]); y = ph - m - 18; }
         page.drawRectangle({
           x: m, y: y - 5, width: 18, height: 18,
           color: rgb(c.r / 255, c.g / 255, c.b / 255), borderColor: black, borderWidth: 0.8,
         });
         page.drawText(c.letter, { x: m + 28, y, size: 12, font: bold, color: black });
         page.drawText(`${c.name}   ${c.hex}`, { x: m + 50, y, size: 11, font, color: black });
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
         'Le righe si contano dal basso (riga 1). Linee grigie ogni 5 punti, linee nere ogni 10.',
         TECH[P.tech].hint,
       ];
       if (P.tech === 'sc') {
         const g = gauge();
         notes.push(`Campione: ${g.st} punti x ${g.rows} righe in 10 cm. Misura finale circa ${Math.round((P.W * 10) / g.st)} x ${Math.round((P.H * 10) / g.rows)} cm.`);
       }
       notes.push('Creato con PixelTools - tutto nel browser, nessun upload.');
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
       setStatus(status, `✔ PDF scaricato: schema + legenda (${formatBytes(bytes.length)}).`, 'success');
     }));
   
     /* ---------- 9g. Ridimensionamento e visibilità ---------- */
     let resizeTimer;
     window.addEventListener('resize', () => {
       clearTimeout(resizeTimer);
       resizeTimer = setTimeout(() => { if (!ws.hidden) renderPreview(); }, 150);
     });
     // Quando il tool diventa visibile il riquadro ha la sua larghezza reale
     toolHooks.crochet = () => requestAnimationFrame(renderPreview);
   }