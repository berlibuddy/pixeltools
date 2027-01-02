/* =============================================================
   PixelTools — src/tools/pallini/stanza.js
   LA STANZA D'INVERNO: quello che sta dietro al capibara e alla pianta.
   Dalla finestra si vedono cielo, nuvole, tetti e neve. Giorno, tramonto e
   notte seguono l'orologio del telefono; di sera si accende la lampada.

   Disegni (di Dexter) in inverno.webp, coordinate in inverno.json.
   Qui dentro si ragiona nei pixel della stanza: 640 × 292. Per vederla intera
   ci sono anche il soffitto (righe sotto zero) e un po' di pavimento in più.
   ============================================================= */
import atlasUrl from './inverno.webp';
import PARTS from './inverno.json';

export const ROOM = { w: 640, h: 292, top: -108, full: 430 };
const GLASS = 157;               // sotto questa riga non c'è più vetro
const ROOFS_TOP = 24;
const BALL = { x: 226, y: 85 };  // la palla della lampada
export const PUFF = { x: 54, y: 260 };  // y = dove tocca terra
export const STOOL = { x: 264, y: 264, h: 22 }; // h = altezza del piano, dove si posa la tazza
const SHADE = [50, 32, 30];

/** A che ora sorge e tramonta il sole, mese per mese (in ore, più o meno come a Berlino) */
const SUN_UP = [8.2, 7.4, 6.4, 6.2, 5.2, 4.8, 5.1, 5.9, 6.7, 7.5, 7.5, 8.1];
const SUN_DOWN = [16.4, 17.3, 18.2, 20.1, 20.9, 21.5, 21.4, 20.5, 19.4, 18.2, 16.3, 15.9];
/** Quanto è notte: 0 giorno, 1 notte. In mezzo un'ora e mezza di alba o di tramonto */
export function nightAt(date) {
  const hour = date.getHours() + date.getMinutes() / 60;
  const month = date.getMonth();
  const dawn = (SUN_UP[month] + 0.75 - hour) / 1.5;
  const dusk = (hour - SUN_DOWN[month] + 0.75) / 1.5;
  return Math.round(Math.min(Math.max(dawn, dusk, 0), 1) * 40) / 40; // a scatti: si ricolora solo ogni paio di minuti
}

function canvasOf(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}
/** Di giorno: il blu che ravviva il cielo, il giallo del sole, la neve dei tetti più chiara, il sole che entra in stanza */
const SKY = ['rgb(30 150 255)', 'rgb(165 222 255)'];
const SUN = ['rgb(255 205 70 / .85)', 'rgb(255 236 170 / .55)'];
/** Alba e tramonto: i colori del cielo, dall'alto giù fino ai tetti */
const DUSK = [[70, 60, 130], [150, 90, 160], [225, 120, 140], [250, 160, 110], [255, 205, 120]];
const SUN_GONE = 0.6; // a questo punto il sole è sparito dietro i tetti, e c'è la luna
const ROOFS_DAY = [1.2, 1.15, 1.05];
const SUNLIGHT = [255, 238, 190, 0.38];
const mix = (day, night, n) => day.map((x, i) => x + (night[i] - x) * n);
const rgb = (parts, scale = 255) => `rgb(${parts.map((x) => Math.round(x * scale)).join(' ')})`;

/** Ombra a quadratini: un ovale senza sfumature, che scende più di quanto sale (la luce arriva dalla finestra) */
export function shadow(ctx, x0, x1, y, up, down, alpha) {
  ctx.fillStyle = `rgb(${SHADE.join(' ')} / ${alpha})`;
  const mid = (x0 + x1) / 2;
  for (let row = -up; row <= down; row++) {
    const half = ((x1 - x0) / 2) * Math.sqrt(Math.max(0, 1 - (row / (row < 0 ? up : down)) ** 2));
    const left = Math.round(mid - half);
    const width = Math.round(mid + half) - left;
    if (width > 0) ctx.fillRect(left, y + row, width, 1);
  }
}

/** La neve: sempre gli stessi fiocchi, da numeri "a caso" ma fissi */
const SNOW = Array.from({ length: 230 }, (_, i) => {
  const r = (k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  return { x: r(1) * ROOM.w, y: r(2) * 180, size: r(3) < 0.4 ? 1 : 2, speed: 0.8 + r(4) };
});

/**
 * @param {HTMLImageElement} img  inverno.webp già caricato
 * @param {(ctx: CanvasRenderingContext2D) => void} furnish  altre cose ferme per terra (ombre, vaso)
 */
export function createRoom(img, furnish) {
  let view = {};     // il pezzo di stanza che si vede: { x, y, w, h }. x sotto zero = muro in più ai lati
  let night = -1;
  let sky, roofs, clouds, glow; // tutto già colorato per quest'ora
  let ready = new Map(); // per ogni inquadratura già vista quest'ora: { room, light }
  let room, light;
  const spare = canvasOf(1, 1);  // due fogli di brutta, per mettere le cose in luce
  const mask = canvasOf(1, 1);

  const put = (ctx, name, x, y) => { const [sx, sy, w, h] = PARTS[name]; ctx.drawImage(img, sx, sy, w, h, Math.round(x), Math.round(y), w, h); };
  /** Un pezzo moltiplicato per un colore */
  function dyed(name, color) {
    const [, , w, h] = PARTS[name];
    const ctx = canvasOf(w, h);
    put(ctx, name, 0, 0);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-in';
    put(ctx, name, 0, 0);
    return ctx.canvas;
  }

  /** Mura e mobili, larghi quanto serve: ai lati il muro e le assi continuano */
  function buildRoom() {
    const ctx = canvasOf(view.w, view.h);
    const [sx, sy, w, h] = PARTS.room;
    ctx.translate(-view.x, -view.y);
    if (view.x < 0) ctx.drawImage(img, sx, sy, 1, h, view.x, ROOM.top, -view.x, h);
    if (view.x + view.w > w) ctx.drawImage(img, sx + w - 1, sy, 1, h, w, ROOM.top, view.x + view.w - w, h);
    put(ctx, 'room', 0, ROOM.top);
    shadow(ctx, PUFF.x + 6, PUFF.x + 206, PUFF.y, 12, 11, 0.22);
    shadow(ctx, PUFF.x + 20, PUFF.x + 186, PUFF.y, 8, 5, 0.47);
    shadow(ctx, STOOL.x - 1, STOOL.x + 45, STOOL.y - 2, 6, 6, 0.24);
    [3, 33].forEach((x) => shadow(ctx, STOOL.x + x - 2, STOOL.x + x + 8, STOOL.y - 1, 2, 2, 0.47));
    put(ctx, 'stool', STOOL.x, STOOL.y - PARTS.stool[3]);
    furnish(ctx);
    return ctx.canvas;
  }

  /** La luce: di giorno piena, di sera bluastra con il giallo attorno alla lampada */
  function buildLight() {
    const { x: left, y: top, w: width, h: height } = view;
    const ctx = canvasOf(width, height);
    const data = ctx.createImageData(width, height);
    const around = mix([1, 1, 1], [0.46, 0.47, 0.67], night);
    const warm = [0.62, 0.5, 0.2].map((x) => x * night);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i += 4) {
        const dx = x + left - BALL.x;
        const dy = y + top - BALL.y;
        const near = Math.exp(-(dx * dx + dy * dy * 0.81) / 24025);
        const ball = dx * dx + dy * dy < 324;
        for (let c = 0; c < 3; c++) data.data[i + c] = ball ? 255 : (around[c] + warm[c] * near) * 255;
        data.data[i + 3] = 255;
      }
    }
    ctx.putImageData(data, 0, 0);
    return ctx.canvas;
  }

  /** L'alone sulla palla, che si somma a quello che c'è dietro */
  function buildGlow() {
    const ctx = canvasOf(160, 160);
    const data = ctx.createImageData(160, 160);
    for (let i = 0; i < 25600; i++) {
      const near = Math.exp(-(((i % 160) - 80) ** 2 + (Math.floor(i / 160) - 80) ** 2) / 1156) * night;
      data.data.set([70 * near, 52 * near, 18 * near, 255], i * 4);
    }
    ctx.putImageData(data, 0, 0);
    return ctx.canvas;
  }

  /** Il sole del disegno, più giallo, con un alone a quadratini */
  function drawSun(ctx, x, y) {
    const [, , w, h] = PARTS.sun;
    const sun = canvasOf(w, h);
    put(sun, 'sun', 0, 0);
    sun.globalCompositeOperation = 'source-atop';
    sun.fillStyle = SUN[0];
    sun.fillRect(0, 0, w, h);
    ctx.fillStyle = SUN[1];
    for (let dy = -20; dy < 20; dy += 2) for (let dx = -20; dx < 20; dx += 2) if ((dx + 1) ** 2 + (dy + 1) ** 2 < 400) ctx.fillRect(x + w / 2 + dx, y + h / 2 + dy, 2, 2);
    ctx.drawImage(sun.canvas, x, y);
  }

  function buildOutside() {
    const ctx = canvasOf(ROOM.w, GLASS);
    [['day', 1], ['night', night]].forEach(([name, alpha]) => {
      const [sx, sy, w, h] = PARTS[name];
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, sx, sy, w, h, 0, 0, w * 2, h * 2);
    });
    // Il cielo di giorno è più azzurro del disegno; verso sera l'aggiunta sparisce
    ctx.globalAlpha = 1 - night;
    ['color', 'multiply'].forEach((how, i) => { ctx.globalCompositeOperation = how; ctx.fillStyle = SKY[i]; ctx.fillRect(0, 0, ROOM.w, GLASS); });
    ctx.globalCompositeOperation = 'source-over';
    // All'alba e al tramonto si tinge a fasce, dal viola all'arancio: niente di giorno, niente di notte
    ctx.globalAlpha = Math.max(0, Math.sin(Math.PI * Math.min(1, night * 1.15))) ** 0.8 * 0.85;
    for (let y = 0; y < GLASS; y += 6) {
      const at = Math.min(y / 37.5, DUSK.length - 1.01);
      const k = Math.floor(at);
      ctx.fillStyle = rgb(mix(DUSK[k], DUSK[k + 1], at - k), 1);
      ctx.fillRect(0, y, ROOM.w, 6);
    }
    ctx.globalAlpha = 1;
    // Il sole scende dietro i tetti (all'alba sale), poi tocca alla luna
    if (night < SUN_GONE) drawSun(ctx, 330, 14 + Math.round((night / SUN_GONE) ** 1.1 * 118)); else put(ctx, 'moon', 330, 14);
    sky = ctx.canvas;

    const cloud = rgb(mix([1, 1, 1], [0.42, 0.47, 0.72], night));
    clouds = Object.fromEntries([0, 1, 2].flatMap((k) => [`small${k}`, `big${k}`]).map((name) => [name, dyed(name, cloud)]));

    // Di notte i tetti si scuriscono, le finestre accese no
    const [, , w, h] = PARTS.houses;
    const town = canvasOf(w, h);
    put(town, 'houses', 0, 0);
    const data = town.getImageData(0, 0, w, h);
    const px = data.data;
    const dim = mix(ROOFS_DAY, [0.36, 0.41, 0.66], night);
    for (let i = 0; i < px.length; i += 4) {
      const lamp = px[i] > 200 && px[i + 1] > 150 && px[i + 2] < 165 && px[i] - px[i + 2] > 70;
      if (!lamp) for (let c = 0; c < 3; c++) px[i + c] *= dim[c];
    }
    town.putImageData(data, 0, 0);
    roofs = town.canvas;
  }

  /** Mette in luce quello che `paint` disegna, senza toccare il resto. `least` = quanto resta chiaro anche al buio */
  function lit(ctx, x, y, w, h, paint, least) {
    if (!night) { paint(ctx); return; }
    const c = spare.canvas;
    for (const t of [spare, mask]) {
      if (t.canvas.width < w || t.canvas.height < h) { t.canvas.width = Math.max(t.canvas.width, w); t.canvas.height = Math.max(t.canvas.height, h); }
      t.setTransform(1, 0, 0, 1, 0, 0);
      t.globalCompositeOperation = 'source-over';
      t.clearRect(0, 0, c.width, c.height);
    }
    spare.setTransform(1, 0, 0, 1, -x, -y);
    paint(spare);
    spare.setTransform(1, 0, 0, 1, 0, 0);
    // La luce, tagliata sulla sagoma del disegno, e poi moltiplicata
    mask.drawImage(light, view.x - x, view.y - y);
    if (least) { mask.globalCompositeOperation = 'lighten'; mask.fillStyle = rgb(mix([1, 1, 1], least, night)); mask.fillRect(0, 0, w, h); }
    mask.globalCompositeOperation = 'destination-in';
    mask.drawImage(c, 0, 0);
    spare.globalCompositeOperation = 'multiply';
    spare.drawImage(mask.canvas, 0, 0);
    ctx.drawImage(c, 0, 0, w, h, x, y, w, h);
  }

  return {
    get night() { return night; },
    lit,
    /** Prepara tutto per questa inquadratura e quest'ora. Se non è cambiato niente non fa niente */
    prepare(next, now) {
      const n = nightAt(now);
      if (n !== night) { night = n; ready = new Map(); buildOutside(); glow = buildGlow(); }
      view = next;
      const key = [view.x, view.y, view.w, view.h].join();
      if (!ready.has(key)) {
        if (ready.size > 3) ready.clear(); // girando il telefono le misure cambiano: non si tengono tutte
        light = buildLight();
        const plain = buildRoom();
        const ctx = canvasOf(view.w, view.h);
        ctx.translate(-view.x, -view.y);
        lit(ctx, view.x, view.y, view.w, view.h, (c) => c.drawImage(plain, view.x, view.y));
        ready.set(key, { room: ctx.canvas, light });
      }
      ({ room, light } = ready.get(key));
    },
    /** Il cielo, le nuvole, i tetti e la neve; poi la stanza davanti */
    drawBack(ctx, frame) {
      ctx.drawImage(sky, 0, 0);
      for (let k = 0; k < 5; k++) ctx.drawImage(clouds[`small${k % 3}`], Math.round(((k * 165 + 30 + frame * 0.22) % 800) - 90), 22 + ((k * 23) % 34));
      for (let k = 0; k < 4; k++) ctx.drawImage(clouds[`big${k % 3}`], Math.round(((k * 215 + 80 + frame * 0.6) % 860) - 110), 38 + ((k * 17) % 26));
      ctx.drawImage(roofs, 0, ROOFS_TOP);
      ctx.fillStyle = rgb(mix([255, 255, 255], [205, 205, 255], night), 1);
      SNOW.forEach((s) => {
        const y = Math.floor((s.y + frame * s.speed) % 180);
        const x = Math.floor((s.x + Math.sin(frame * 0.05 + s.y) * 5 + ROOM.w) % ROOM.w);
        if (y < GLASS) ctx.fillRect(x, y, s.size, s.size);
      });
      ctx.drawImage(room, view.x, view.y);
    },
    /** L'ultima cosa: di giorno il sole che entra, di sera il chiarore della lampada */
    drawGlow(ctx) {
      if (night < 1) {
        const [r, g, b, much] = SUNLIGHT;
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = `rgb(${r} ${g} ${b} / ${much * (1 - night)})`;
        ctx.fillRect(view.x, view.y, view.w, view.h);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (!night) return;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(glow, BALL.x - 80, BALL.y - 80);
      ctx.globalCompositeOperation = 'source-over';
    },
  };
}

let atlas; // l'immagine si carica una volta sola, per tutte le scene
export function loadRoom() {
  atlas ??= new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { atlas = undefined; reject(new Error('inverno.webp')); };
    img.src = atlasUrl;
  });
  return atlas;
}
