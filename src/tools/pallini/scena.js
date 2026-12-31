/* =============================================================
   PixelTools — src/tools/pallini/scena.js
   IL CAPIBARA E LA PIANTA: la pianta cresce un po' ogni giorno del mese,
   da sola. Ogni pallino è un frutto del colore della sua abitudine, e nasce
   dove la pianta è cresciuta quel giorno: in basso l'inizio del mese, in alto
   la fine. La pianta non muore e non perde niente da sola.
   Quando arriva un pallino nuovo lui annaffia, e il frutto spunta.
   La stanza attorno, con la finestra e la luce del giorno, è in stanza.js.

   Disegni (di Dexter) in scena.webp, coordinate in scena.json. Frutti e
   fiori sono grigi: il colore si mette qui. Tutto è in "pixel del disegno";
   quanto è grande sullo schermo lo decide style.css.
   ============================================================= */
import atlasUrl from './scena.webp';
import PARTS from './scena.json';
import { ROOM, createRoom, loadRoom, shadow } from './stanza.js';

const H = ROOM.h;       // altezza della scena
// Dove stanno, nella stanza. Lui ha i piedi alla riga 273, il vaso è appena più avanti
const POT = { x: 440, y: 236 }; // centro della terra nel vaso
const CAPY = { x: 263, y: 75 };
const FEET = [[23, 58, 273], [74, 106, 269]]; // da dove a dove toccano le zampe, e a che riga
const SPOUT = [147, 149]; // da dove esce l'acqua, nel disegno del capibara
const TICK = 80;        // millisecondi per fotogramma: 12 al secondo, da videogioco
const GROWN = 99;       // età di un frutto già cresciuto

/* ---------- Lo scheletro della pianta ----------
   È sempre lo stesso: crescendo si allunga, ma quello che è nato resta dov'è.
   12 rami, uno a destra e uno a sinistra (più corti: lì c'è lui). */
const BRANCHES = Array.from({ length: 12 }, (_, k) => {
  const side = k % 2 ? -1 : 1;
  return { y: 22 + k * 11.5, side, room: Math.min((side > 0 ? 8 : 5) - (k > 8 ? 2 : 0), side > 0 ? 8 : 4) };
});
/** I posti sui rami, nell'ordine in cui crescono: prima in basso, poi si sale */
const SLOTS = BRANCHES.flatMap(({ room }, k) => Array.from({ length: room }, (_, j) => ({ k, j, turn: k * 3.6 + j * 5.5 })))
  .sort((a, b) => a.turn - b.turn);
const stemX = (y) => Math.sin(y * 0.028) * 7;
function onBranch(b, t) {
  const len = 13 + t;
  return [stemX(b.y) + b.side * len * 0.93, b.y + len * 0.42 + len * len * 0.0016];
}
/** Quanti posti ha aperto il tempo: 3 il primo del mese, tutti l'ultimo */
const opened = (day, days) => 3 + ((day - 1) * (SLOTS.length - 3)) / (days - 1);
/**
 * Dove sta ogni frutto. Il mese apre i posti un po' al giorno: 3 il primo, tutti l'ultimo.
 * Un frutto prende il posto libero più nuovo del suo giorno; se quel giorno non ce n'è più,
 * la pianta corre avanti. Chi arriva dopo non sposta chi c'era già.
 * @param {number[]} born  il giorno (1–31) di ogni pallino, dal primo segnato
 * @returns {{ slot: number, lap: number, ahead: number }[]} ahead = posti che servono fin qui
 */
function assign(born, days) {
  let used = new Set();
  let lap = 0;      // finiti tutti i posti si ricomincia, un po' spostati
  let ahead = 0;
  return born.map((day) => {
    if (used.size === SLOTS.length) { used = new Set(); lap += 1; }
    let slot = Math.min(Math.max(Math.floor(opened(day, days)), ahead), SLOTS.length) - 1;
    while (slot >= 0 && used.has(slot)) slot -= 1;
    if (slot < 0) { slot = 0; while (used.has(slot)) slot += 1; }
    used.add(slot);
    ahead = Math.max(ahead, slot + 1);
    return { slot, lap, ahead };
  });
}
/** Quanto è cresciuto: 0 appena nato, 1 a metà, 2 grande */
const stage = (age, mid, full) => (age < mid ? 0 : age < full ? 1 : 2);

let atlas; // l'immagine si carica una volta sola, per tutte le scene
function loadAtlas() {
  atlas ??= new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { atlas = undefined; reject(new Error('scena.webp')); };
    img.src = atlasUrl;
  });
  return atlas;
}

/** Colora un pezzo grigio: chiari e scuri restano, il giallo al centro del fiore pure */
const tinted = new Map();
function tint(img, name, color) {
  const key = `${name} ${color}`;
  if (tinted.has(key)) return tinted.get(key);
  const [x, y, w, h] = PARTS[name];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, x, y, w, h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const dark = [84, 74, 92];
  const light = [255, 250, 240];
  for (let i = 0; i < px.length; i += 4) {
    if (Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]) >= 45) continue;
    const v = (px[i] + px[i + 1] + px[i + 2]) / 3;
    const shine = Math.min(Math.max((v - 212) / 40, 0), 1);
    const edge = Math.min(Math.max((135 - v) / 45, 0), 1);
    for (let c = 0; c < 3; c++) {
      const body = rgb[c] * (Math.min(Math.max(v, 95), 215) / 200) * (1 - shine) + light[c] * shine;
      px[i + c] = body * (1 - edge) + (rgb[c] * 0.35 + dark[c] * 0.45) * edge;
    }
  }
  ctx.putImageData(data, 0, 0);
  tinted.set(key, canvas);
  return canvas;
}

/**
 * Una scena dentro un <canvas>.
 * @param {number} scale  pixel CSS per ogni pixel del disegno (1 = grande, 0.5 = striscia)
 * @returns {{ el: HTMLCanvasElement, set: (key: string, dots: { color: string, day: number }[], day: number, days: number) => void }}
 *   set: key = mese mostrato · dots = un colore (#rrggbb) e il giorno per ogni pallino, dal primo segnato
 *        day = a che giorno del mese siamo (l'ultimo, se il mese è finito) · days = quanti giorni ha
 */
export function createScene(scale) {
  const el = document.createElement('canvas');
  el.className = 'pl-scene';
  el.height = H;
  el.setAttribute('role', 'img');
  const ctx = el.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let img = null;
  let room = null;
  let key = null;
  let fruits = [];   // { color, slot, lap, ahead, born } born = fotogramma in cui spunta (-GROWN = c'era già)
  let open = 3;      // posti aperti dai giorni passati; la parte dopo la virgola è un rametto a metà
  let frame = 0;
  let pour = null;   // { from, to } fotogrammi in cui l'acqua esce
  let drops = [];
  let seen = false;  // si vede sullo schermo?
  let timer = 0;

  /* ---------- Pezzi ---------- */
  function part(ctx, name, x, y, anchor = 'center') {
    const [sx, sy, w, h] = PARTS[name];
    const left = { center: x - w / 2, left: x, right: x - w }[anchor];
    ctx.drawImage(img, sx, sy, w, h, Math.round(left), Math.round(y - h / 2), w, h);
  }
  /** Una foglia si attacca dal picciolo: è nell'angolo in basso, verso il ramo */
  function leaf(ctx, name, x, y, side) {
    const [sx, sy, w, h] = PARTS[name];
    ctx.drawImage(img, sx, sy, w, h, Math.round(side > 0 ? x - 2 : x - w + 2), Math.round(y) - h + 1, w, h);
  }
  function fruit(ctx, name, color, x, y) {
    const c = tint(img, name, color);
    ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2));
  }
  /** Linea a quadratini, senza sfumature (quelle del canvas non sono pixel art) */
  function line(ctx, points, width, color) {
    ctx.fillStyle = color;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let s = 0; s <= n; s++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * s) / n - width / 2), Math.round(y0 + ((y1 - y0) * s) / n - width / 2), width, width);
    }
  }

  function drawPlant(ctx) {
    const list = fruits.map((x, i) => ({ ...x, i, age: frame - x.born })).filter((x) => x.age >= 0);
    const wind = calm.matches ? 0 : Math.sin((frame * Math.PI) / 22);
    const at = ([x, y]) => [POT.x + x + wind * (Math.max(y, 0) / 150) ** 1.5 * 3, POT.y - y];
    const grow = (age) => Math.min(1, age / 7);

    // I rami: posto per posto, quanto è cresciuto (da 0 a 1). Prima quello che ha fatto crescere
    // il tempo, poi quello che la pianta ha corso avanti per far posto ai frutti
    const branches = new Map();
    const whole = Math.floor(open);
    const reach = Math.max(whole, ...list.map((x) => x.ahead));
    for (let i = 0; i < Math.min(Math.max(reach, Math.ceil(open)), SLOTS.length); i++) {
      const pushed = i < whole ? null : list.find((x) => x.ahead > i);
      const size = i < whole ? 1 : Math.max(i === whole ? open - whole : 0, pushed ? grow(pushed.age) : 0);
      const { k, j } = SLOTS[i];
      if (!branches.has(k)) branches.set(k, []);
      branches.get(k).push({ j, size });
    }
    const topK = Math.max(...branches.keys());
    const under = topK ? BRANCHES[topK - 1].y + 9 : 12;
    const height = under + (BRANCHES[topK].y + 9 - under) * Math.max(...branches.get(topK).map((x) => x.size));

    const stem = [];
    for (let y = -2; y < height; y += 3) stem.push(at([stemX(y), y]));
    stem.push(at([stemX(height), height]));
    const twigs = [...branches].map(([k, own]) => {
      const end = Math.max(...own.map((x) => x.j + x.size)) * 8.2 - 6;
      const points = [at([stemX(BRANCHES[k].y), BRANCHES[k].y])];
      for (let t = -9; t < end; t += 3) points.push(at(onBranch(BRANCHES[k], t)));
      return points;
    });
    const thick = Math.max(4, Math.min(6, 3 + Math.floor(reach / 9))); // il gambo si fa più robusto, la punta resta sottile
    const low = stem.slice(0, Math.max(2, Math.floor((stem.length * 2) / 3)));
    twigs.forEach((points) => line(ctx, points, 4, '#4E604E'));
    line(ctx, stem, thick, '#4E604E');
    line(ctx, low, thick + 2, '#4E604E');
    line(ctx, stem, thick - 2, '#7AAA5C');
    line(ctx, low, thick, '#7AAA5C');
    line(ctx, stem.map(([x, y]) => [x + 1, y]), 1, '#96C470');
    twigs.forEach((points) => line(ctx, points, 2, '#7AAA5C'));
    const [tipX, tipY] = stem.at(-1);
    part(ctx, 'crown', tipX, tipY + 5 - PARTS.crown[3] / 2);

    for (const [k, own] of branches) {
      const b = BRANCHES[k];
      const hand = b.side > 0 ? 'left' : 'right';
      const letter = b.side > 0 ? 'r' : 'l';
      const [x, y] = at([stemX(b.y), b.y - 8]);
      part(ctx, `low${letter}${stage(Math.max(...own.map((o) => o.size)), 0.35, 0.8)}`, x, y, hand);
      own.filter((o) => o.j % 2 || !o.j).forEach((o) => {
        const [lx, ly] = at(onBranch(b, o.j * 8.2 - 6)); // un po' prima della punta: lì il ramo c'è già
        leaf(ctx, `leaf${[-12, 0, 12][(k + o.j) % 3]}${letter}${stage(o.size, 0.35, 0.8)}`, lx, ly, b.side);
      });
    }
    list.forEach((o) => {
      const { k, j } = SLOTS[o.slot];
      const [x, y] = at(onBranch(BRANCHES[k], j * 8.2 - 2 + (o.lap % 3) * 3));
      const size = stage(o.age, 2, 4);
      const shift = [3, 5, 7][size]; // da piccolo sta più vicino al ramo: non deve sembrare staccato
      fruit(ctx, `${o.i % 8 === 6 ? 'flower' : 'berry'}${size}`, o.color, x, y + ((j + o.lap) % 2 ? -shift : shift - 1)); // ogni tanto un fiore
    });
  }

  /** Il fotogramma del capibara: 0 fermo · 1 annaffia · 3 si rialza */
  function pose(f) {
    if (!pour || f < pour.from - 2 || f >= pour.to + 3) return 0;
    return f < pour.to ? 1 : 3;
  }

  function drawCapy(c) {
    const [sx, sy, w, h] = PARTS[`capy${pose(frame)}`];
    const breath = !calm.matches && frame % 30 >= 15 ? 1 : 0; // la parte sopra scende di un pixel, i piedi restano fermi
    const waist = 155;
    c.drawImage(img, sx, sy, w, waist - breath, CAPY.x, CAPY.y + breath, w, waist - breath);
    c.drawImage(img, sx, sy + waist, w, h - waist, CAPY.x, CAPY.y + waist, w, h - waist);
  }
  function drawWater(c) {
    drops.forEach((d) => { const t = frame - d.f; part(c, `drop${d.size}`, d.x + d.vx * t, d.y + 0.35 * t * t); });
    if (pour && frame >= pour.from + 4 && frame < pour.to + 4) {
      const [ax, ay, aw, ah] = PARTS[`splash${Math.floor((frame - pour.from) / 2) % 4}`];
      c.drawImage(img, ax, ay, aw, ah, Math.round(POT.x - 13 - aw / 2), POT.y + 1 - ah, aw, ah);
    }
  }
  /** Le ombre stanno ferme: si disegnano una volta sola, insieme ai mobili */
  function floorShadows(c) {
    shadow(c, CAPY.x + 3, CAPY.x + 127, 273, 9, 8, 0.2);
    FEET.forEach(([from, to, y]) => shadow(c, CAPY.x + from - 3, CAPY.x + to + 3, y, 4, 3, 0.49));
    shadow(c, POT.x - 32, POT.x + 36, 282, 8, 9, 0.24);
    shadow(c, POT.x - 24, POT.x + 25, 283, 5, 4, 0.51);
  }

  /** Da che punto della stanza si guarda: sul telefono lui e la pianta, nella striscia larga tutta la stanza */
  function viewFrom(w) {
    if (w >= ROOM.w) return Math.round((ROOM.w - w) / 2);
    const x = w < 480 ? 402 - w / 2 : 275 - w / 2;
    return Math.round(Math.min(Math.max(x, 0), ROOM.w - w));
  }

  function draw() {
    if (!img || !el.width) return;
    room.prepare(el.width, viewFrom(el.width), new Date());
    ctx.setTransform(1, 0, 0, 1, -room.left, 0);
    room.drawBack(ctx, frame);
    room.lit(ctx, CAPY.x, CAPY.y, 160, 202, drawCapy);
    room.lit(ctx, 320, 0, 240, H, (c) => { // la pianta e l'acqua restano ben visibili anche di sera
      const [px, py, pw, ph] = PARTS.pot;
      c.drawImage(img, px, py, pw, ph, POT.x - pw / 2, POT.y - 9, pw, ph);
      drawPlant(c);
      drawWater(c);
    }, [0.78, 0.78, 0.86]);
    room.drawGlow(ctx);
  }

  /* ---------- Il tempo ---------- */
  function step() {
    frame += 1;
    if (pour && frame >= pour.from && frame < pour.to) {
      for (let n = 0; n < 2; n++) drops.push({ f: frame, x: CAPY.x + SPOUT[0] + Math.random() * 6 - 3, y: CAPY.y + SPOUT[1] + Math.random() * 5 - 3, vx: 1 + Math.random() * 1.6, size: [0, 0, 1, 2][Math.floor(Math.random() * 4)] });
    }
    drops = drops.filter((d) => d.y + 0.35 * (frame - d.f) ** 2 < POT.y - 2);
    if (pour && frame > pour.to + 6) pour = null;
    draw();
  }
  function run() {
    clearInterval(timer);
    timer = 0;
    if (seen && img && !document.hidden && !calm.matches) timer = setInterval(step, TICK); // ferma quando non si vede: non consuma batteria
    else draw();
  }
  /** Tutto già cresciuto, niente acqua */
  function settle() {
    fruits.forEach((x) => { x.born = Math.min(x.born, frame - GROWN); });
    pour = null;
    drops = [];
  }

  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (!seen) settle(); run(); }).observe(el);
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); run(); });
  calm.addEventListener('change', () => { settle(); run(); });
  new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width / scale);
    if (w && w !== el.width) { el.width = w; draw(); }
  }).observe(el);
  Promise.all([loadAtlas(), loadRoom()]).then(([loaded, winter]) => { room = createRoom(winter, floorShadows); img = loaded; run(); }).catch((err) => { console.error(err); el.hidden = true; }); // senza disegni la pagina funziona lo stesso

  return {
    el,
    set(nextKey, dots, day, days) {
      const same = nextKey === key;
      const added = dots.length - fruits.length;
      const live = same && timer && added > 0 && added <= 6; // tanti insieme = un backup: ci sono già tutti
      // I frutti di prima tengono la loro età; quelli nuovi spuntano mentre lui annaffia
      const from = !live ? 0 : pour && frame < pour.to ? pour.from : frame + 7;
      const start = live ? Math.max(from + 9, ...fruits.map((x) => x.born + 4)) : 0;
      const places = assign(dots.map((x) => x.day), days);
      open = opened(day, days);
      fruits = dots.map(({ color }, i) => ({ color, ...places[i], born: same && i < fruits.length ? fruits[i].born : live ? start + (i - fruits.length) * 4 : frame - GROWN }));
      if (live) pour = { from, to: Math.max(from + 24, start + added * 4 + 6) };
      key = nextKey;
      if (!timer) draw();
    },
  };
}
