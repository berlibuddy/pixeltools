/* =============================================================
   PixelTools — src/tools/pallini/scena.js
   IL CAPIBARA E LA PIANTA: ogni pallino è un frutto del colore della sua
   abitudine. La pianta non muore e non perde niente da sola.
   Quando arriva un pallino nuovo lui annaffia, e il frutto spunta.

   Disegni (di Dexter) in scena.webp, coordinate in scena.json. Frutti e
   fiori sono grigi: il colore si mette qui. Tutto è in "pixel del disegno";
   quanto è grande sullo schermo lo decide style.css.
   ============================================================= */
import atlasUrl from './scena.webp';
import PARTS from './scena.json';

const H = 292;          // altezza della scena
const CONTENT = 300;    // larghezza di capibara + pianta: il resto è prato
const GROUND = 258;     // dove poggia i piedi
const POT = { x: 196, y: 233 }; // centro della terra nel vaso
const CAPY = { x: 7, y: 61 };
const SPOUT = [[151, 133], [150, 147], [147, 155], [151, 141]]; // da dove esce l'acqua, per ogni fotogramma
const TICK = 80;        // millisecondi per fotogramma: 12 al secondo, da videogioco
const GROWN = 99;       // età di un frutto già cresciuto

/* ---------- Lo scheletro della pianta ----------
   È sempre lo stesso: crescendo si allunga, ma quello che è nato resta dov'è.
   12 rami, uno a destra e uno a sinistra (più corti: lì c'è lui). */
const BRANCHES = Array.from({ length: 12 }, (_, k) => {
  const side = k % 2 ? -1 : 1;
  return { y: 22 + k * 11.5, side, room: Math.min((side > 0 ? 8 : 5) - (k > 8 ? 2 : 0), side > 0 ? 8 : 4), tilt: [-12, 0, 12][(k * 5 + 1) % 3] };
});
/** Posto del frutto numero i: prima i rami in basso, poi si sale */
const SLOTS = BRANCHES.flatMap(({ room }, k) => Array.from({ length: room }, (_, j) => ({ k, j, turn: k * 3.6 + j * 5.5 })))
  .sort((a, b) => a.turn - b.turn);
const stemX = (y) => Math.sin(y * 0.028) * 7;
function onBranch(b, t) {
  const len = 13 + t;
  return [stemX(b.y) + b.side * len * 0.93, b.y + len * 0.42 + len * len * 0.0016];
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
 * @returns {{ el: HTMLCanvasElement, set: (key: string, colors: string[]) => void }}
 *   set: key = mese mostrato · colors = un colore (#rrggbb) per pallino, dal primo segnato
 */
export function createScene(scale) {
  const el = document.createElement('canvas');
  el.className = 'pl-scene';
  el.height = H;
  el.setAttribute('role', 'img');
  const ctx = el.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let img = null;
  let key = null;
  let fruits = [];   // { color, born } born = fotogramma in cui spunta (-GROWN = c'era già)
  let frame = 0;
  let pour = null;   // { from, to } fotogrammi in cui l'acqua esce
  let drops = [];
  let seen = false;  // si vede sullo schermo?
  let timer = 0;

  /* ---------- Pezzi ---------- */
  function part(name, x, y, anchor = 'center') {
    const [sx, sy, w, h] = PARTS[name];
    const left = { center: x - w / 2, left: x, right: x - w }[anchor];
    ctx.drawImage(img, sx, sy, w, h, Math.round(left), Math.round(y - h / 2), w, h);
  }
  function fruit(name, color, x, y) {
    const c = tint(img, name, color);
    ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2));
  }
  /** Linea a quadratini, senza sfumature (quelle del canvas non sono pixel art) */
  function line(points, width, color) {
    ctx.fillStyle = color;
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let s = 0; s <= n; s++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * s) / n - width / 2), Math.round(y0 + ((y1 - y0) * s) / n - width / 2), width, width);
    }
  }

  function drawPlant() {
    const list = fruits.map((x, i) => ({ ...x, i, age: frame - x.born })).filter((x) => x.age >= 0);
    if (!list.length) {
      const [sx, sy, w, h] = PARTS.sprout;
      ctx.drawImage(img, sx, sy, w, h, Math.round(POT.x - w / 2), POT.y - h + 3, w, h);
      return;
    }
    const wind = calm.matches ? 0 : Math.sin((frame * Math.PI) / 22);
    const at = ([x, y]) => [POT.x + x + wind * (Math.max(y, 0) / 150) ** 1.5 * 3, POT.y - y];
    const grow = (age) => Math.min(1, age / 7);

    // Ogni ramo: i frutti che ci stanno. Finiti i posti si ricomincia, un po' spostati
    const branches = new Map();
    list.forEach((x) => {
      const { k, j } = SLOTS[x.i % SLOTS.length];
      const lap = Math.floor(x.i / SLOTS.length);
      if (!branches.has(k)) branches.set(k, []);
      branches.get(k).push({ ...x, j, lap });
    });
    const topK = Math.max(...branches.keys());
    const under = topK ? BRANCHES[topK - 1].y + 9 : 12;
    const height = under + (BRANCHES[topK].y + 9 - under) * grow(Math.max(...branches.get(topK).map((x) => x.age)));

    const stem = [];
    for (let y = -2; y < height; y += 3) stem.push(at([stemX(y), y]));
    stem.push(at([stemX(height), height]));
    const twigs = [...branches].map(([k, own]) => {
      const reach = Math.max(...own.map((x) => x.j + grow(x.age))) * 8.2 - 6;
      const points = [at([stemX(BRANCHES[k].y), BRANCHES[k].y])];
      for (let t = -9; t < reach; t += 3) points.push(at(onBranch(BRANCHES[k], t)));
      return points;
    });
    const thick = Math.max(4, Math.min(6, 3 + Math.floor(list.length / 9))); // il gambo si fa più robusto, la punta resta sottile
    const low = stem.slice(0, Math.max(2, Math.floor((stem.length * 2) / 3)));
    twigs.forEach((points) => line(points, 4, '#4E604E'));
    line(stem, thick, '#4E604E');
    line(low, thick + 2, '#4E604E');
    line(stem, thick - 2, '#7AAA5C');
    line(low, thick, '#7AAA5C');
    line(stem.map(([x, y]) => [x + 1, y]), 1, '#96C470');
    twigs.forEach((points) => line(points, 2, '#7AAA5C'));
    const [tipX, tipY] = stem.at(-1);
    part('crown', tipX, tipY - 5);

    for (const [k, own] of branches) {
      const b = BRANCHES[k];
      const hand = b.side > 0 ? 'left' : 'right';
      const letter = b.side > 0 ? 'r' : 'l';
      const [x, y] = at([stemX(b.y), b.y - 8]);
      part(`low${letter}${stage(Math.max(...own.map((o) => o.age)), 3, 7)}`, x, y, hand);
      own.filter((o) => !o.lap && (o.j === 1 || o.j === 4)).forEach((o) => {
        const [lx, ly] = at(onBranch(b, o.j * 8.2 - 3));
        part(`leaf${b.tilt}${letter}${stage(o.age, 3, 7)}`, lx, ly + 2, hand);
      });
    }
    for (const [k, own] of branches) {
      own.forEach((o) => {
        const [x, y] = at(onBranch(BRANCHES[k], o.j * 8.2 - 2 + (o.lap % 3) * 3));
        const shift = (o.j + o.lap) % 2 ? -7 : 6;
        fruit(`${o.i % 8 === 6 ? 'flower' : 'berry'}${stage(o.age, 2, 4)}`, o.color, x, y + shift); // ogni tanto un fiore
      });
    }
  }

  /** Il fotogramma del capibara: 0 fermo · 1 e 3 si piega · 2 annaffia */
  function pose(f) {
    if (!pour || f < pour.from - 5 || f >= pour.to + 6) return 0;
    if (f < pour.from - 2) return 1;
    if (f < pour.to) return 2;
    return f < pour.to + 3 ? 3 : 1;
  }

  function draw() {
    if (!img || !el.width) return;
    const w = el.width;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#E9F1E4';
    ctx.fillRect(0, 0, w, H);
    ctx.fillStyle = '#CFE0C6';
    ctx.fillRect(0, GROUND - 14, w, H);
    ctx.fillStyle = '#B7CBB0';
    ctx.fillRect(0, GROUND - 14, w, 1);
    ctx.setTransform(1, 0, 0, 1, Math.round((w - CONTENT) / 2), 0);

    ctx.fillStyle = 'rgba(84, 74, 92, .18)';
    [[69, GROUND, 55, 5], [POT.x + 1, GROUND + 20, 33, 6]].forEach(([x, y, rx, ry]) => { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); });

    // Il respiro: la parte sopra scende di un pixel, i piedi restano fermi
    const p = pose(frame);
    const [sx, sy, cw, ch] = PARTS[`capy${p}`];
    const breath = !calm.matches && frame % 30 >= 15 ? 1 : 0;
    const waist = 155;
    ctx.drawImage(img, sx, sy, cw, waist - breath, CAPY.x, CAPY.y + breath, cw, waist - breath);
    ctx.drawImage(img, sx, sy + waist, cw, ch - waist, CAPY.x, CAPY.y + waist, cw, ch - waist);

    const [px, py, pw, ph] = PARTS.pot;
    ctx.drawImage(img, px, py, pw, ph, POT.x - pw / 2, POT.y - 9, pw, ph);
    drawPlant();

    drops.forEach((d) => { const t = frame - d.f; part(`drop${d.size}`, d.x + d.vx * t, d.y + 0.35 * t * t); });
    if (pour && frame >= pour.from + 4 && frame < pour.to + 4) {
      const [ax, ay, aw, ah] = PARTS[`splash${Math.floor((frame - pour.from) / 2) % 4}`];
      ctx.drawImage(img, ax, ay, aw, ah, Math.round(POT.x - 13 - aw / 2), POT.y + 1 - ah, aw, ah);
    }
  }

  /* ---------- Il tempo ---------- */
  function step() {
    frame += 1;
    if (pour && frame >= pour.from && frame < pour.to) {
      const [x, y] = SPOUT[pose(frame)];
      for (let n = 0; n < 2; n++) drops.push({ f: frame, x: CAPY.x + x + 4 + Math.random() * 7 - 3, y: CAPY.y + y + Math.random() * 5 - 2, vx: 1 + Math.random() * 1.6, size: [0, 0, 1, 2][Math.floor(Math.random() * 4)] });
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
  loadAtlas().then((loaded) => { img = loaded; run(); }).catch((err) => { console.error(err); el.hidden = true; }); // senza disegni la pagina funziona lo stesso

  return {
    el,
    set(nextKey, colors) {
      const same = nextKey === key;
      const added = colors.length - fruits.length;
      const live = same && timer && added > 0 && added <= 6; // tanti insieme = un backup: ci sono già tutti
      // I frutti di prima tengono la loro età; quelli nuovi spuntano mentre lui annaffia
      const from = !live ? 0 : pour && frame < pour.to ? pour.from : frame + 7;
      const start = live ? Math.max(from + 9, ...fruits.map((x) => x.born + 4)) : 0;
      fruits = colors.map((color, i) => ({ color, born: same && i < fruits.length ? fruits[i].born : live ? start + (i - fruits.length) * 4 : frame - GROWN }));
      if (live) pour = { from, to: Math.max(from + 24, start + added * 4 + 6) };
      key = nextKey;
      if (!timer) draw();
    },
  };
}
