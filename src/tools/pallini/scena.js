/* =============================================================
   PixelTools — src/tools/pallini/scena.js
   IL CAPIBARA E LA PIANTA: il primo del mese sono due foglioline. Da sola
   cresce piano, fino a metà; ogni pallino la fa crescere di più ed è un frutto
   del colore della sua abitudine: in basso l'inizio del mese, in alto la fine. La pianta non muore e non perde niente da sola.
   Lui sta sul puff e beve il caffè. Quando arriva un pallino nuovo entra con
   l'annaffiatoio, annaffia, il frutto spunta. Resta lì un po', se ne arriva un
   altro; poi esce, torna a zampe vuote e si tuffa sul puff. Tra un'inquadratura
   e l'altra c'è una dissolvenza: non si vede mai che si alza o posa le cose.
   La stanza attorno, con la finestra e la luce del giorno, è in stanza.js.

   Disegni (di Dexter) in scena.webp, coordinate in scena.json. Frutti e
   fiori sono grigi: il colore si mette qui. Tutto è in "pixel del disegno";
   quanto è grande sullo schermo lo decide style.css.
   ============================================================= */
import atlasUrl from './scena.webp';
import PARTS from './scena.json';
import { PUFF, ROOM, STOOL, createRoom, loadRoom, shadow } from './stanza.js';

const H = ROOM.h;       // altezza della scena
// Dove stanno, nella stanza. Lui cammina con i piedi alla riga 273, il vaso è appena più avanti
const POT = { x: 440, y: 236 }; // centro della terra nel vaso
const CAPY = { x: 263, y: 75 }; // quando è fermo ad annaffiare
const FLOOR = 273;
const FEET = [[23, 58, 0], [74, 106, 4]]; // da fermo: da dove a dove toccano le zampe, e quanto sono più su
const SPOUT = [147, 149]; // da dove esce l'acqua, nel disegno del capibara
const SEAT = { x: 52, y: 57 };
// Il passo: 9 disegni per 74 pixel. Avanza proprio di quanto si muove il piede, così a terra non scivola
const STRIDE = 74 / 9;
const TROT = 1.5;       // quanto va svelto: disegni del passo per fotogramma
const WAIT = 62;        // dopo aver annaffiato resta 5 secondi: magari arriva un altro pallino
const FADE = 5;         // fotogrammi di dissolvenza
const EMPTY = FADE + 4; // poi un attimo di stanza vuota, così si vede che entra da fuori
// Il ritorno, davanti al puff: dove si ferma, e quanti fotogrammi dura ogni disegno
const SPOT = { x: 203, y: 270 };
const TURN = [0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3]; // si gira, ti guarda, guarda il puff e sorride, si piega
const LEAP = [[0, 0, 0], [0, 0, 0], [0, -4, -14], [1, 26, 10], [1, 12, -1], [1, 2, -3], [1, 0, 5]]; // disegno, x, y
const LAND = [[0, 0.97], [0, 0.86], [0, 0.82], [0, 0.88], [0, 1], [0, 1.06], [0, 1.02], [0, 0.97], [0, 1], [0, 1], [0, 1], [1, 0.95], [1, 1.02]]; // disegno, quanto è schiacciato
const REST = 18;        // poi si gode il puff
const HOPS = 3;         // quando raggiunge un obiettivo: saltelli a braccia in alto
const HOP = 9;
const COFFEE_BACK = 10 * 60 * 1000; // dopo aver annaffiato la tazza resta sullo sgabello, poi la riprende
const seconds = (from, to = from) => Math.round((from + Math.random() * (to - from)) * 12.5); // in fotogrammi
const TICK = 80;        // millisecondi per fotogramma: 12 al secondo, da videogioco
const SPROUT = 12;      // altezza del germoglio, il primo del mese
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
/** I posti che apre il tempo da solo, in tutto il mese: fino al quinto ramo, metà pianta. L'altra metà la fanno i pallini */
const ALONE = SLOTS.findIndex(({ k }) => k === 5);
/** Quanti posti ha aperto il tempo: nessuno il primo del mese (due foglioline), poi un po' al giorno */
const opened = (day, days) => ((day - 1) * ALONE) / (days - 1);
/**
 * Dove sta ogni frutto. Ogni pallino apre un posto in più, oltre a quelli aperti dal tempo, e il
 * frutto prende il più nuovo che c'era quel giorno. Chi arriva dopo non sposta chi c'era già.
 * @param {number[]} born  il giorno (1–31) di ogni pallino, dal primo segnato
 * @returns {{ slot: number, lap: number }[]}
 */
function assign(born, days) {
  let used = new Set();
  let lap = 0;      // finiti tutti i posti si ricomincia, un po' spostati
  return born.map((day, i) => {
    if (used.size === SLOTS.length) { used = new Set(); lap += 1; }
    let slot = Math.min(Math.floor(opened(day, days)) + i + 1, SLOTS.length) - 1;
    while (slot >= 0 && used.has(slot)) slot -= 1;
    if (slot < 0) { slot = 0; while (used.has(slot)) slot += 1; }
    used.add(slot);
    return { slot, lap };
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
 * @param {boolean} strip  true = la striscia nel Mese: sempre la stanza intera, si avvicina solo quando annaffia.
 *                         false = quella grande nel Riepilogo: le inquadrature cambiano da sole
 * @returns {{ el: HTMLCanvasElement, set: (key: string, dots: { color: string, day: number }[], day: number, days: number, mood?: { all?: boolean, party?: boolean }) => void }}
 *   set: key = mese mostrato · dots = un colore (#rrggbb) e il giorno per ogni pallino, dal primo segnato
 *        day = a che giorno del mese siamo (l'ultimo, se il mese è finito) · days = quanti giorni ha
 *        mood.all = oggi le abitudini sono tutte segnate · mood.party = ha appena raggiunto un obiettivo
 */
export function createScene(strip) {
  const scale = strip ? 0.5 : 1; // pixel CSS per ogni pixel della stanza
  const el = document.createElement('canvas');
  el.className = 'pl-scene';
  el.setAttribute('role', 'img');
  const ctx = el.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let img = null;
  let room = null;
  let key = null;
  let fruits = [];   // { color, slot, lap, born } born = fotogramma in cui spunta (-GROWN = c'era già)
  let plantTop = 0;  // quanto è alta la pianta: serve per avvicinarsi senza tagliarla
  let open = 0;      // posti aperti dai giorni passati; la parte dopo la virgola è un rametto a metà
  let frame = 0;
  let pour = null;   // { from, to } fotogrammi in cui l'acqua esce
  let drops = [];
  let seen = false;  // si vede sullo schermo?
  let timer = 0;
  let slow = 0;      // con il movimento ridotto: un disegno al minuto, per la luce
  let across = 0;    // larghezza sullo schermo, in pixel CSS
  let walk = null;   // { step, k, at, until } k = passi che mancano al punto d'arrivo · at = fotogramma in cui è cominciato
                     // step: before · in · stand · out (al vaso), poi gone · back · party · turn · leap · land (al puff)
  let allDone = false; // segnate tutte le abitudini di oggi: non aspetta, va dritto al tuffo
  let party = false;   // raggiunto un obiettivo: prima del tuffo fa festa
  let fade = null;   // { from, canvas } l'inquadratura di prima, che svanisce
  let shot = 'wide'; // relax · plant · puff · wide
  let cutAt = 0;     // fotogramma del prossimo cambio, quando non succede niente
  let sipAt = 0;     // fotogramma del prossimo sorso
  let cupBack = 0;   // ora in cui riprende la tazza (0 = ce l'ha in mano)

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

    // I rami: posto per posto, quanto è cresciuto (da 0 a 1). Un po' li apre il tempo, uno ogni pallino
    const branches = new Map();
    const reach = Math.min(list.reduce((sum, x) => sum + grow(x.age), open), SLOTS.length);
    for (let i = 0; i < reach; i++) {
      const { k, j } = SLOTS[i];
      if (!branches.has(k)) branches.set(k, []);
      branches.get(k).push({ j, size: Math.min(1, reach - i) });
    }
    // Senza rami c'è il germoglio: un gambo corto con due foglioline in punta
    let height = SPROUT;
    if (branches.size) {
      const topK = Math.max(...branches.keys());
      const under = topK ? BRANCHES[topK - 1].y + 9 : SPROUT;
      height = under + (BRANCHES[topK].y + 9 - under) * Math.max(...branches.get(topK).map((x) => x.size));
    }

    plantTop = height;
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

  /** Il capibara in piedi: 0 fermo · 1 annaffia · 3 si rialza, o dà un'occhiata */
  function pose(f) {
    if (!pour) return (walk?.until - f) % 30 > 22 ? 3 : 0; // mentre aspetta dà un'occhiata alla pianta
    if (f < pour.from - 2 || f >= pour.to + 3) return 0;
    return f < pour.to ? 1 : 3;
  }
  /** Seduto: 0 senza tazza · 1 tazza sulla pancia · 2 la alza · 3 beve */
  function sitting() {
    if (cupBack) return 0;
    const t = frame - sipAt;
    if (t < 0 || t >= 22) return 1;
    return t < 3 || t >= 19 ? 2 : 3;
  }
  const whole = (c, name, x, y) => { const [sx, sy, w, h] = PARTS[name]; c.drawImage(img, sx, sy, w, h, Math.round(x), Math.round(y), w, h); };

  function drawSteam(x, y) {
    ctx.globalAlpha = 0.62 - 0.2 * room.night;
    whole(ctx, `steam${Math.floor(frame / 4) % 4}`, x - 12, y - 43);
    ctx.globalAlpha = 1;
  }
  function drawRelax() {
    const sit = walk ? null : sitting();
    const landing = walk?.step === 'land';
    room.lit(ctx, SEAT.x - 20, SEAT.y - 14, 250, 220, (c) => {
      if (landing) drawLanding(c);
      else if (walk) whole(c, 'puff', PUFF.x, PUFF.y + 1 - PARTS.puff[3]);
      else whole(c, `seat${sit}`, SEAT.x, SEAT.y);
    });
    if (walk || sit === 0) { // la tazza aspetta sullo sgabello
      const y = STOOL.y - STOOL.h - PARTS.mug[3];
      room.lit(ctx, STOOL.x, y, 42, 30, (c) => whole(c, 'mug', STOOL.x + 8, y));
      drawSteam(STOOL.x + 22, y + 3);
    } else if (sit === 1) drawSteam(188, 159);
  }
  /** Plof: il puff si schiaccia da terra e rimbalza */
  function drawLanding(c) {
    const t = frame - walk.at;
    if (t >= LAND.length) { whole(c, 'seat0', SEAT.x, SEAT.y); return; }
    const [k, high] = LAND[t];
    const [sx, sy, w, h] = PARTS[`land${k}`];
    const [dx, dy] = PARTS.off[`land${k}`];
    const wide = 1 + (1 - high) * 0.45;
    const mid = PUFF.x + 98;
    const bottom = PUFF.y + 1;
    c.drawImage(img, sx, sy, w, h, Math.round(mid + (PUFF.x + dx - mid) * wide), Math.round(bottom + dy * high), Math.round(w * wide), Math.round(h * high));
  }

  /** Ombre di chi sta in piedi: una larga sotto il corpo e una scura sotto ogni zampa, più leggera se è alzata */
  function drawShadows(x, feet, floor) {
    const mid = x + (Math.min(...feet.map((f) => f[0])) + Math.max(...feet.map((f) => f[1]))) / 2;
    shadow(ctx, mid - 62, mid + 62, floor, 9, 8, 0.2);
    feet.forEach(([from, to, up]) => shadow(ctx, x + from - 3, x + to + 3, floor - Math.min(up, 4) + (up > 4 ? 1 : 0), 4, 3, up > 4 ? 0.28 : 0.49));
  }
  /** Cammina: con l'annaffiatoio verso il vaso, oppure a zampe vuote verso il puff. Verso sinistra è lo stesso disegno allo specchio */
  function drawSteps(x, n, left, free, floor) {
    const legs = ((n % 9) + 9) % 9;
    const step = PARTS.steps[legs];
    const other = ((Math.floor(n / 9) % 2) + 2) % 2; // a ogni passo si scambiano le braccia
    drawShadows(x, step.feet.map(([from, to, up]) => (left ? [154 - to, 154 - from, up] : [from, to, up])), floor);
    room.lit(ctx, x - 24, floor - 206, 203, 210, (c) => {
      c.save();
      if (left) { c.translate(2 * x + 155, 0); c.scale(-1, 1); }
      const top = floor - step.low;
      const body = free ? `free${other * 2 + (step.body ? 1 : 0)}` : `walk${step.body}`;
      whole(c, `legs${legs}`, x - 20, top);
      whole(c, body, x + (free ? step.free[other] : 0), top - PARTS[body][3]);
      c.restore();
    });
  }
  function drawWatering() {
    drawShadows(CAPY.x, FEET, FLOOR);
    room.lit(ctx, CAPY.x - 20, 70, 195, 206, (c) => {
      const [sx, sy, w, h] = PARTS[`capy${pose(frame)}`];
      const breath = !calm.matches && frame % 30 >= 15 ? 1 : 0; // la parte sopra scende di un pixel, i piedi restano fermi
      const waist = 155;
      c.drawImage(img, sx, sy, w, waist - breath, CAPY.x, CAPY.y + breath, w, waist - breath);
      c.drawImage(img, sx, sy + waist, w, h - waist, CAPY.x, CAPY.y + waist, w, h - waist);
    });
  }
  /** Fermo davanti al puff: i disegni della girata, con i piedi sempre nello stesso punto */
  function drawStanding(name, feet, up = 0) {
    const [, , w, h] = PARTS[name];
    const mid = (Math.min(...feet.map((f) => f[0])) + Math.max(...feet.map((f) => f[1]))) / 2;
    const x = Math.round(SPOT.x - mid);
    drawShadows(x, up ? feet.map(([a, b]) => [a + 6, b - 6, 9]) : feet, SPOT.y);
    room.lit(ctx, x, SPOT.y - h - up, w, h, (c) => whole(c, name, x, SPOT.y - h - up));
  }
  function drawLeap([k, dx, dy]) {
    const name = `leap${k}`;
    const [ox, oy] = PARTS.off[name];
    const [, , w, h] = PARTS[name];
    const x = PUFF.x + ox + dx;
    const y = PUFF.y + 1 + oy + dy;
    if (!k) shadow(ctx, SPOT.x - 50, SPOT.x + 50, SPOT.y, 7, 6, dy ? 0.16 : 0.3);
    room.lit(ctx, x, y, w, h, (c) => whole(c, name, x, y));
  }
  function drawWalker() {
    const { step, k } = walk;
    const t = frame - walk.at;
    if (step === 'stand') drawWatering();
    else if (step === 'in') drawSteps(Math.round(CAPY.x - k * STRIDE), -Math.round(k), false, false, FLOOR);
    else if (step === 'out') drawSteps(Math.round(CAPY.x - k * STRIDE), Math.round(k) - 2, true, false, FLOOR);
    else if (step === 'back') drawSteps(Math.round(SPOT.x - 85 + k * STRIDE), -Math.round(k), true, true, SPOT.y);
    else if (step === 'party') {
      const up = Math.round(Math.sin(((t % HOP) / HOP) * Math.PI) * 16);
      if (up > 3) drawStanding('leap0', PARTS.leapFeet, up); else drawStanding('turn1', PARTS.turnFeet[1]);
    } else if (step === 'turn') drawStanding(`turn${TURN[t]}`, PARTS.turnFeet[TURN[t]]);
    else if (step === 'leap') drawLeap(LEAP[t]);
  }
  function drawWater(c) {
    drops.forEach((d) => { const t = frame - d.f; part(c, `drop${d.size}`, d.x + d.vx * t, d.y + 0.35 * t * t); });
    if (pour && frame >= pour.from + 4 && frame < pour.to + 4) {
      const [ax, ay, aw, ah] = PARTS[`splash${Math.floor((frame - pour.from) / 2) % 4}`];
      c.drawImage(img, ax, ay, aw, ah, Math.round(POT.x - 13 - aw / 2), POT.y + 1 - ah, aw, ah);
    }
  }
  function floorShadows(c) {
    shadow(c, POT.x - 32, POT.x + 36, 282, 8, 9, 0.24);
    shadow(c, POT.x - 24, POT.x + 25, 283, 5, 4, 0.51);
  }

  /** Il pezzo di stanza da inquadrare, con le stesse proporzioni dello spazio sullo schermo */
  function frameOf() {
    const ratio = across / (H * scale);
    const box = (h, center) => {
      const w = Math.round(h * ratio);
      const x = Math.round(center - w / 2);
      return { x: w < ROOM.w ? Math.min(Math.max(x, 0), ROOM.w - w) : Math.round((ROOM.w - w) / 2), y: H - h, w, h };
    };
    if (shot === 'plant') return strip ? box(H - Math.max(0, Math.min(64, POT.y - plantTop - 24)), 395) : box(H, 402);
    if (strip && shot === 'puff') { const near = box(262, 0); return { ...near, x: Math.round(152 - near.w / 2) }; }
    if (strip) return box(H, 275);
    if (shot === 'relax' || shot === 'puff') return box(H, 187);
    return { ...box(ROOM.full, 290), y: ROOM.top };
  }

  function draw() {
    if (!img || !across) return;
    const view = frameOf();
    if (el.width !== view.w) el.width = view.w;
    if (el.height !== view.h) el.height = view.h;
    room.prepare(view, new Date());
    ctx.setTransform(1, 0, 0, 1, -view.x, -view.y);
    room.drawBack(ctx, frame);
    drawRelax();
    if (walk) drawWalker();
    room.lit(ctx, 320, 0, 240, H, (c) => { // la pianta e l'acqua restano ben visibili anche di sera
      const [px, py, pw, ph] = PARTS.pot;
      c.drawImage(img, px, py, pw, ph, POT.x - pw / 2, POT.y - 9, pw, ph);
      drawPlant(c);
      drawWater(c);
    }, [0.78, 0.78, 0.86]);
    room.drawGlow(ctx);
    if (fade) {
      ctx.globalAlpha = 1 - (frame - fade.from + 1) / (FADE + 1);
      ctx.drawImage(fade.canvas, view.x, view.y, view.w, view.h);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------- La regia ---------- */
  function cut(next) {
    // Nel taglio nessuno guarda: è il momento di riprendere la tazza
    if (cupBack && !walk && Date.now() >= cupBack) cupBack = 0;
    if (timer && el.width) {
      const copy = document.createElement('canvas');
      copy.width = el.width;
      copy.height = el.height;
      copy.getContext('2d').drawImage(el, 0, 0);
      fade = { from: frame, canvas: copy };
    }
    shot = next;
    if (next === 'plant') cutAt = frame + seconds(7);
    else if (next === 'relax') { cutAt = frame + seconds(24, 36); sipAt = frame + seconds(3); }
    else { cutAt = frame + seconds(7); sipAt = frame + seconds(strip ? 5 : 2); }
  }
  const home = () => cut(strip ? 'wide' : 'relax');
  /** Passo dopo passo. Ogni scena comincia da un fotogramma, `at` */
  const go = (step, k = 0) => { walk = { step, k, at: frame, until: 0 }; };
  /** Prima la stanza vuota, poi entra. Parte da così lontano che all'inizio non si vede */
  function arrive() {
    cut('plant');
    go('before', Math.ceil((CAPY.x + 155 - frameOf().x) / STRIDE / TROT) * TROT);
  }
  /** Tra quanti fotogrammi è davanti al vaso */
  const eta = () => Math.ceil(walk.k / TROT) + (walk.step === 'before' ? EMPTY - (frame - walk.at) : 0);
  function act() {
    const t = frame - walk.at;
    if (walk.step === 'before') {
      if (t >= EMPTY) go('in', walk.k);
    } else if (walk.step === 'in') {
      walk.k = Math.max(0, walk.k - TROT);
      if (!walk.k) go('stand');
    } else if (walk.step === 'stand') {
      if (pour) walk.until = pour.to + (allDone ? 12 : WAIT);
      else if (frame >= walk.until) go('out', 1);
    } else if (walk.step === 'out') {
      walk.k += TROT;
      if (CAPY.x - walk.k * STRIDE + 160 < frameOf().x) { go('gone'); cut('puff'); }
    } else if (walk.step === 'gone') {
      if (t >= EMPTY) { const { x, w } = frameOf(); go('back', Math.ceil((x + w - SPOT.x + 85) / STRIDE / TROT) * TROT); }
    } else if (walk.step === 'back') {
      walk.k = Math.max(0, walk.k - TROT);
      if (!walk.k) go(party ? 'party' : 'turn');
    } else if (walk.step === 'party') {
      if (t >= HOPS * HOP) { party = false; go('turn'); }
    } else if (walk.step === 'turn') {
      if (t >= TURN.length) go('leap');
    } else if (walk.step === 'leap') {
      if (t >= LEAP.length) go('land');
    } else if (t >= LAND.length + REST) { walk = null; cupBack = Date.now() + COFFEE_BACK; home(); }
  }
  function direct() {
    if (frame > sipAt + 22) sipAt = frame + seconds(8, 15);
    if (walk) {
      act();
    } else if (strip) {
      // La striscia resta ferma: si stacca un momento solo se c'è da riprendere la tazza
      if (shot === 'plant' ? frame >= cutAt : cupBack && Date.now() >= cupBack) (shot === 'plant' ? home() : cut('plant'));
    } else if (frame >= cutAt) cut(shot !== 'relax' ? 'relax' : Math.random() < 0.6 ? 'plant' : 'wide');
  }

  /* ---------- Il tempo ---------- */
  function step() {
    frame += 1;
    direct();
    if (pour && frame >= pour.from && frame < pour.to) {
      for (let n = 0; n < 2; n++) drops.push({ f: frame, x: CAPY.x + SPOUT[0] + Math.random() * 6 - 3, y: CAPY.y + SPOUT[1] + Math.random() * 5 - 3, vx: 1 + Math.random() * 1.6, size: [0, 0, 1, 2][Math.floor(Math.random() * 4)] });
    }
    if (fade && frame - fade.from >= FADE) fade = null;
    drops = drops.filter((d) => d.y + 0.35 * (frame - d.f) ** 2 < POT.y - 2);
    if (pour && frame > pour.to + 6) pour = null;
    draw();
  }
  function run() {
    clearInterval(timer);
    clearInterval(slow);
    timer = 0;
    const on = seen && img && !document.hidden; // ferma quando non si vede: non consuma batteria
    if (on && !calm.matches) timer = setInterval(step, TICK);
    else {
      draw();
      if (on) slow = setInterval(draw, 60000);
    }
  }
  /** Tutto già cresciuto, niente acqua, lui di nuovo sul puff */
  function settle() {
    fruits.forEach((x) => { x.born = Math.min(x.born, frame - GROWN); });
    pour = null;
    drops = [];
    party = false;
    if (walk) cupBack = Date.now() + COFFEE_BACK;
    walk = null;
    cut('wide'); // si ricomincia sempre dalla stanza intera
    fade = null;
  }

  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (!seen) settle(); run(); }).observe(el);
  document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); run(); });
  calm.addEventListener('change', () => { settle(); run(); });
  new ResizeObserver(([entry]) => {
    const w = Math.round(entry.contentRect.width);
    if (w && w !== across) { across = w; draw(); }
  }).observe(el);
  Promise.all([loadAtlas(), loadRoom()]).then(([loaded, winter]) => { room = createRoom(winter, floorShadows); img = loaded; run(); }).catch((err) => { console.error(err); el.hidden = true; }); // senza disegni la pagina funziona lo stesso

  return {
    el,
    set(nextKey, dots, day, days, mood = {}) {
      const same = nextKey === key;
      const added = dots.length - fruits.length;
      const live = same && timer && added > 0 && added <= 6; // tanti insieme = un backup: ci sono già tutti
      // I frutti di prima tengono la loro età; quelli nuovi spuntano mentre lui annaffia
      if (live) {
        party ||= Boolean(mood.party);
        if (walk?.step === 'out') walk = { ...walk, step: 'in' }; // stava andando via: torna indietro
        else if (!['before', 'in', 'stand'].includes(walk?.step)) arrive();
      }
      allDone = Boolean(mood.all);
      const from = !live ? 0 : pour && frame < pour.to ? pour.from : frame + eta() + 4;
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
