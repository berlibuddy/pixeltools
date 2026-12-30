/* =============================================================
   PixelTools — src/tools/pallini/pagella.js
   L'immagine PNG del mese, da salvare o condividere (nasce qui, nel browser)
   ============================================================= */
import { canvasToBlob } from '../../core/images.js';

const W = 1080;
const PAD = 60;
const FONT = '"Space Grotesk", system-ui, sans-serif';

/**
 * L'immagine del mese.
 * @param {{ title: string, total: string, lines: string[], rows: { name: string, info: string, count: number, color: string }[],
 *           footer: string, colors: { page: string, paper: string, ink: string, line: string, muted: string, accent: string } }} data
 */
export async function reportImage({ title, total, lines, rows, footer, colors }) {
  await Promise.all([500, 700].map((w) => document.fonts.load(`${w} 40px "Space Grotesk"`))).catch(() => {}); // senza, si usa il carattere di riserva
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = (size, weight = 500) => { ctx.font = `${weight} ${size}px ${FONT}`; };
  const inner = W - PAD * 4;

  /** Va a capo da sola; una parola più lunga della riga viene spezzata */
  function wrap(text) {
    const out = [''];
    for (const word of text.split(/\s+/)) {
      const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
      if (ctx.measureText(next).width <= inner) { out[out.length - 1] = next; continue; }
      if (out.at(-1)) out.push('');
      for (const ch of word) {
        if (ctx.measureText(out.at(-1) + ch).width > inner) out.push('');
        out[out.length - 1] += ch;
      }
    }
    return out;
  }
  function cut(text, max) {
    if (ctx.measureText(text).width <= max) return text;
    const chars = [...text];
    while (chars.length && ctx.measureText(`${chars.join('')}…`).width > max) chars.pop();
    return `${chars.join('')}…`;
  }

  font(38);
  const text = lines.flatMap(wrap);
  const headH = 226 + text.length * 50;
  const rowH = 112;
  const listH = rows.length ? rows.length * rowH + 50 : 0;
  canvas.width = W;
  canvas.height = PAD + headH + (listH ? 40 + listH : 0) + 110;

  ctx.fillStyle = colors.page;
  ctx.fillRect(0, 0, W, canvas.height);
  const card = (y, height, fill) => {
    const box = (dx, color) => { ctx.beginPath(); ctx.roundRect(PAD + dx, y + dx, W - PAD * 2, height, 22); ctx.fillStyle = color; ctx.fill(); };
    box(10, colors.line);
    box(0, fill);
    ctx.lineWidth = 5;
    ctx.strokeStyle = colors.line;
    ctx.stroke();
  };
  const x = PAD * 2;

  card(PAD, headH, colors.accent);
  ctx.fillStyle = colors.ink;
  font(34, 700);
  ctx.fillText(title, x, PAD + 72);
  font(92, 700);
  ctx.fillText(total, x, PAD + 170);
  font(38);
  text.forEach((line, i) => ctx.fillText(line, x, PAD + 236 + i * 50));

  if (listH) {
    const top = PAD + headH + 40;
    card(top, listH, colors.paper);
    rows.forEach((row, i) => {
      const y = top + 74 + i * rowH;
      font(30);
      ctx.fillStyle = colors.muted;
      const infoW = ctx.measureText(row.info).width;
      ctx.fillText(row.info, W - x - infoW, y);
      font(38, 700);
      ctx.fillStyle = colors.ink;
      ctx.fillText(cut(row.name, inner - infoW - 30), x, y);
      const step = inner / 31; // un pallino per volta, solo quelli fatti
      ctx.fillStyle = row.color;
      ctx.strokeStyle = colors.line;
      ctx.lineWidth = 3;
      for (let n = 0; n < Math.min(row.count, 31); n++) {
        ctx.beginPath();
        ctx.arc(x + (n + 0.5) * step, y + 34, step / 2 - 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    });
  }
  font(30);
  ctx.fillStyle = colors.muted;
  ctx.fillText(footer, PAD, canvas.height - 40);
  return canvasToBlob(canvas, 'image/png');
}
