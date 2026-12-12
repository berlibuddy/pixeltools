/* =============================================================
   PixelTools — src/tools/crochet/editor.js
   EDITOR DELLO SCHEMA (Uncinetto): ritocco a mano e disegno su foglio vuoto.
   Funziona col mouse e col dito (Pointer Events: un solo codice per entrambi).
   - Strumenti: Matita · Gomma (rimette lo sfondo) · Riempi (secchiello) · Prendi (contagocce)
   - Sul telefono: un dito disegna, DUE dita spostano lo schema e pizzicando lo ingrandiscono
     (come nelle app di disegno). Se il primo dito aveva già colorato, torna tutto com'era.
   - Annulla / Ripeti (anche Ctrl+Z, Ctrl+Y, Ctrl+Maiusc+Z), zoom − / +
   - Colori: tocchi un quadratino per sceglierlo, "Cambia colore", "+ Nuovo colore"
     (con il selettore nostro "classico", color-picker.js; il colore cambia solo con OK)
   Lo schema (P) è lo stesso oggetto che usano anteprima, legenda, PNG e PDF:
   P = { W, H, cells: Uint8Array, palette: [{ r, g, b, hex, letter, name, ink, count }], tech }
   RITOCCHI "A STRATO" (28/11): l'editor non salva lo schema intero ma i RITOCCHI
   (quali quadretti hai toccato, con che colore; colori cambiati o aggiunti) insieme
   alle impostazioni. Li gestisce tool.js con `layers`; qui si usano solo così:
     layers.get() / set(s) / same(a, b)   stato da ricordare per Annulla / Ripeti
     layers.setCell(i, colore)            un quadretto ritoccato
     layers.recolor(colore, hex)          "Cambia colore"
     layers.addColor(hex) → colore        "+ Nuovo colore"
     layers.bg()                          colore dello sfondo (per la Gomma)
   ============================================================= */
import { $, h } from '../../core/dom.js';
import { luma, toHex, parseHex } from '../../core/pixel-engine.js';
import { t } from '../../core/lingua.js';
import { createColorPicker } from './color-picker.js';

const HISTORY_MAX = 100;
const NEW_COLOR = '#5BB8FF'; // colore di partenza di "+ Nuovo colore" (come prima)
/* Una frase per strumento: si legge solo quella che serve (più facile da capire) */
const TOOL_HINTS = {
  pencil: () => t('crochet.tool.pencil.hint'),
  eraser: (bg) => t('crochet.tool.eraser.hint', { bg }),
  fill: () => t('crochet.tool.fill.hint'),
  pick: () => t('crochet.tool.pick.hint'),
};

/** Ricalcola i punti di ogni colore */
export function recount(P) {
  for (const c of P.palette) c.count = 0;
  for (const i of P.cells) P.palette[i].count++;
}

/** Riempi: colora la zona dello stesso colore che si tocca sui lati (come il secchiello) */
export function floodFill(cells, W, H, start, color) {
  const from = cells[start];
  if (from === color) return 0;
  const stack = [start];
  let n = 0;
  cells[start] = color;
  while (stack.length) {
    const i = stack.pop(), x = i % W;
    n++;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i + W < W * H ? i + W : -1]) {
      if (j >= 0 && cells[j] === from) { cells[j] = color; stack.push(j); }
    }
  }
  return n;
}

/** Celle sulla linea da (x0,y0) a (x1,y1): il dito veloce non lascia buchi */
export function lineCells(x0, y0, x1, y1) {
  const out = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return out;
}

/** Voce della palette da un colore esadecimale */
export function paletteEntry(hex, letter, name) {
  const [r, g, b] = parseHex(hex);
  return { r, g, b, hex: toHex(r, g, b), letter, name, ink: luma(r, g, b) > 140 ? '#111111' : '#ffffff', count: 0 };
}

/**
 * Collega l'editor alla pagina del tool.
 * opts: canvas, stage, letters, getPattern(), getLayout() → { pad, cw, ch, cssW },
 *       redraw() (solo il disegno), refresh() (disegno + legenda + numeri), zoomBy(f)
 */
export function createEditor(ws, opts) {
  const { canvas, stage, letters, getPattern, getLayout, redraw, refresh, zoomBy, layers } = opts;
  const bar = $('#cr-editbar');
  const paletteEl = $('#cr-palette');
  const undoBtn = $('#cr-undo');
  const redoBtn = $('#cr-redo');
  const colorEditBtn = $('#cr-color-edit-btn');
  const colorAddBtn = $('#cr-color-add-btn');
  const picker = createColorPicker($('#cr-picker-host'));
  const toolHint = $('#cr-tool-hint');

  // saved = l'ultimo stato messo nella storia: serve a registrare anche i cambi di impostazioni
  const E = { on: false, tool: 'pencil', active: 0, undo: [], redo: [], saved: null, pending: null, drawing: false, last: null, frame: 0 };

  /** Mette nella storia lo stato "prima", se è davvero cambiato qualcosa */
  function record(before) {
    const now = layers.get();
    E.saved = now;
    if (!before || layers.same(before, now)) return false;
    E.undo.push(before);
    if (E.undo.length > HISTORY_MAX) E.undo.shift();
    E.redo = [];
    updateButtons();
    return true;
  }

  /* Regola di sicurezza: ogni comando controlla che l'editor sia acceso e che lo schema esista.
     (Bug del 26/11: chiudendo il selettore dei colori DOPO essere usciti dal ritocco,
     l'editor provava a salvare su uno schema che non c'era più → errore in console.) */
  const current = () => (E.on ? getPattern() : null);

  /** Inizio di una modifica: si fotografano i ritocchi (per Annulla) */
  function begin() {
    if (!current()) return;
    if (E.pending) end();
    E.pending = layers.get();
  }
  /** Fine di una modifica: se è cambiato qualcosa va nella storia */
  function end() {
    const before = E.pending;
    E.pending = null;
    if (!current() || !before) return;
    if (!record(before)) return;
    refresh();
    renderPalette();
  }

  function updateButtons() {
    undoBtn.disabled = !E.undo.length;
    redoBtn.disabled = !E.redo.length;
    const P = getPattern();
    if (!P) return;
    const filet = P.tech === 'filet'; // nel Filet ci sono solo pieno e vuoto
    colorEditBtn.hidden = filet;
    colorAddBtn.hidden = filet || P.palette.length >= letters.length;
    if (filet) picker.close({ back: false });
  }

  /** Annulla / Ripeti: vale per i ritocchi E per i cambi di impostazioni (stile, colori…) */
  function step(from, to) {
    if (!getPattern() || !from.length) return;
    E.pending = null;
    to.push(layers.get());
    layers.set(from.pop()); // ricalcola lo schema e ridisegna tutto
    E.saved = layers.get();
    renderPalette();
    updateButtons();
  }

  /* ---------- Colori ---------- */
  function renderPalette() {
    const P = getPattern();
    if (!P) return;
    E.active = Math.max(0, Math.min(E.active, P.palette.length - 1)); // mai un colore che non esiste
    paletteEl.replaceChildren(...P.palette.map((c, i) => {
      const b = h('button', {
        type: 'button', class: 'cr-swatch', role: 'radio',
        'aria-checked': String(i === E.active), 'aria-label': t('crochet.swatch', { letter: c.letter, hex: c.hex }),
        onclick: () => { if (!E.on) return; E.active = i; renderPalette(); },
      }, c.letter);
      b.style.background = c.hex; // colore dal JavaScript: permesso dalla CSP
      b.style.color = c.ink;
      return b;
    }));
    updateButtons();
  }

  /* "Cambia colore" e "+ Nuovo colore" aprono il selettore nostro; ritoccando lo stesso
     bottone si chiude. Lo schema cambia solo con "OK, usa questo colore", e allora va
     nella storia (Annulla lo toglie). Al momento dell'OK si ricontrolla tutto: editor
     acceso, schema e colore ancora esistenti (regola del bug del 26/11). */
  const toggle = (btn, open) => {
    if (picker.isOpen() && btn.getAttribute('aria-expanded') === 'true') picker.close();
    else open();
  };
  colorEditBtn.addEventListener('click', () => toggle(colorEditBtn, () => {
    const P = current();
    if (!P?.palette[E.active]) return;
    const idx = E.active, c = P.palette[idx];
    picker.show({
      value: c.hex, label: t('crochet.cp.change', { letter: c.letter }), opener: colorEditBtn,
      onOk: (hex) => {
        if (!current()?.palette[idx]) return;
        begin();
        layers.recolor(idx, hex);
        end(); // ridisegna schema e legenda
      },
    });
  }));
  // "+ Nuovo colore": il colore scelto diventa quello attivo
  colorAddBtn.addEventListener('click', () => toggle(colorAddBtn, () => {
    const P = current();
    if (!P || P.palette.length >= letters.length) return;
    picker.show({
      value: NEW_COLOR, label: t('crochet.cp.add'), opener: colorAddBtn,
      onOk: (hex) => {
        const Q = current();
        if (!Q || Q.palette.length >= letters.length) return;
        begin();
        E.active = layers.addColor(hex);
        end();
        renderPalette();
      },
    });
  }));

  /* ---------- Strumenti ---------- */
  function setTool(tool) {
    E.tool = tool;
    ws.querySelectorAll('input[name="cr-tool"]').forEach((r) => { r.checked = r.value === tool; });
    toolHint.textContent = TOOL_HINTS[tool](getPattern()?.palette[layers.bg()]?.letter ?? 'A');
  }
  ws.querySelectorAll('input[name="cr-tool"]').forEach((r) => r.addEventListener('change', () => setTool(r.value)));
  undoBtn.addEventListener('click', () => step(E.undo, E.redo));
  redoBtn.addEventListener('click', () => step(E.redo, E.undo));
  $('#cr-zoom-in').addEventListener('click', () => zoomBy(1.5));
  $('#cr-zoom-out').addEventListener('click', () => zoomBy(1 / 1.5));

  /** Quale quadretto c'è sotto il dito / il mouse (null se fuori dallo schema) */
  function cellAt(e) {
    const P = getPattern();
    const L = getLayout();
    const rect = canvas.getBoundingClientRect();
    const k = L.cssW / rect.width; // il canvas può essere mostrato più piccolo o più grande
    const x = Math.floor(((e.clientX - rect.left) * k - L.pad) / L.cw);
    const y = Math.floor(((e.clientY - rect.top) * k - L.pad) / L.ch);
    return x >= 0 && y >= 0 && x < P.W && y < P.H ? [x, y] : null;
  }
  const drawSoon = () => { if (!E.frame) E.frame = requestAnimationFrame(() => { E.frame = 0; redraw(); }); };
  function paint([x, y]) {
    layers.setCell(y * getPattern().W + x, E.tool === 'eraser' ? layers.bg() : E.active);
  }

  /* Dita sullo schema (solo touch): con due dita si sposta e si ingrandisce */
  const touches = new Map(); // pointerId → posizione
  let gesture = null;        // { lastMid, startDist, scale, ending }
  let tap = null;            // Riempi e Prendi agiscono quando il dito si alza (così due dita non li attivano)
  function fingers() {
    const [a, b] = [...touches.values()];
    return { mid: [(a.x + b.x) / 2, (a.y + b.y) / 2], dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }
  function startGesture() {
    if (E.drawing && E.pending && current()) { // il primo dito aveva già colorato: torna com'era, niente storia
      layers.set(E.pending);
      E.pending = null;
      E.drawing = false;
      redraw();
    }
    tap = null;
    const f = fingers();
    const rect = canvas.getBoundingClientRect();
    canvas.style.transformOrigin = `${f.mid[0] - rect.left}px ${f.mid[1] - rect.top}px`;
    gesture = { lastMid: f.mid, startDist: f.dist, scale: 1, ending: false };
  }
  function moveGesture() {
    const f = fingers();
    const dx = f.mid[0] - gesture.lastMid[0], dy = f.mid[1] - gesture.lastMid[1];
    gesture.lastMid = f.mid;
    stage.scrollLeft -= dx;
    const top = stage.scrollTop;
    stage.scrollTop -= dy;
    if (stage.scrollTop === top) window.scrollBy(0, -dy); // lo schema non scorre in verticale: scorre la pagina
    gesture.scale = Math.min(4, Math.max(0.25, f.dist / gesture.startDist));
    canvas.style.transform = `scale(${gesture.scale})`; // anteprima veloce; il ridisegno vero alla fine
  }
  function endGesture() {
    canvas.style.transform = '';
    if (Math.abs(gesture.scale - 1) > 0.08) zoomBy(gesture.scale);
    gesture.ending = true; // il dito rimasto giù non deve disegnare
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!E.on || e.button > 0) return;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2 && !gesture) { e.preventDefault(); startGesture(); return; }
      if (touches.size > 1 || gesture) return;
    }
    const c = cellAt(e);
    if (!c) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    if (E.tool === 'fill' || E.tool === 'pick') { tap = { id: e.pointerId, cell: c }; return; }
    begin();
    E.drawing = true;
    E.last = c;
    paint(c);
    drawSoon();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesture) { if (!gesture.ending && touches.size === 2) moveGesture(); return; }
    if (!E.drawing || !current()) return;
    const c = cellAt(e);
    if (!c) return;
    for (const cell of lineCells(E.last[0], E.last[1], c[0], c[1])) paint(cell);
    E.last = c;
    drawSoon();
  });
  function release(e) {
    touches.delete(e.pointerId);
    if (!E.on) { tap = null; E.drawing = false; return; }
    if (gesture) {
      if (!gesture.ending) endGesture();
      if (!touches.size) gesture = null;
      return;
    }
    if (tap && tap.id === e.pointerId) {
      const { cell } = tap;
      tap = null;
      if (e.type !== 'pointerup') return;
      const P = getPattern();
      if (E.tool === 'pick') { // prendi il colore e torna alla matita
        E.active = P.cells[cell[1] * P.W + cell[0]];
        renderPalette();
        setTool('pencil');
        return;
      }
      begin();
      // Riempi su una copia, poi ogni quadretto cambiato diventa un ritocco
      const filled = Uint8Array.from(P.cells);
      floodFill(filled, P.W, P.H, cell[1] * P.W + cell[0], E.active);
      filled.forEach((v, i) => { if (v !== P.cells[i]) layers.setCell(i, v); });
      end();
      return;
    }
    if (!E.drawing) return;
    E.drawing = false;
    end();
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // Tastiera: Ctrl+Z annulla, Ctrl+Y o Ctrl+Maiusc+Z ripete (non mentre si scrive in un campo)
  ws.addEventListener('keydown', (e) => {
    // anche con gli strumenti chiusi: Annulla vale pure per un cambio di stile
    if (!getPattern() || !(e.ctrlKey || e.metaKey) || e.target.matches('input[type="number"], input[type="text"]')) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); step(E.undo, E.redo); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); step(E.redo, E.undo); }
  });

  return {
    get on() { return E.on; },
    /** Un cambio fatto fuori dall'editor (stile, colori, Torna all'originale) entra nella storia */
    commit() { if (record(E.saved)) renderPalette(); },
    /** La griglia è cambiata (larghezza, tecnica, foto): la storia vecchia non vale più */
    reset() { E.undo = []; E.redo = []; E.pending = null; E.saved = layers.get(); picker.close({ back: false }); updateButtons(); },
    /** Ridisegna i quadratini dei colori (dopo un ricalcolo dello schema) */
    sync() { if (E.on) renderPalette(); },
    start(active = 0) {
      E.on = true;
      E.pending = null;
      E.active = active;
      setTool('pencil');
      bar.hidden = false;
      stage.classList.add('is-editing');
      renderPalette();
    },
    stop() {
      E.on = false;
      E.drawing = false;
      E.pending = null; // una modifica "a metà" si dimentica
      picker.close({ back: false }); // anche un colore scelto e non confermato con OK
      bar.hidden = true;
      stage.classList.remove('is-editing');
      touches.clear();
      gesture = null;
      tap = null;
      canvas.style.transform = '';
    },
  };
}
