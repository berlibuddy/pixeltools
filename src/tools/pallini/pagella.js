/* =============================================================
   PixelTools — src/tools/pallini/pagella.js
   I due file che escono dalla Pagella (nascono qui, nel browser):
   - reportImage:  l'immagine PNG del mese
   - reminderFile: un promemoria .ics, da aprire nel calendario del telefono
   ============================================================= */
import { canvasToBlob } from '../../core/images.js';

const W = 1080;
const PAD = 60;
const FONT = '"Space Grotesk", system-ui, sans-serif';

/**
 * L'immagine del mese.
 * @param {{ title: string, total: string, lines: string[], rows: { name: string, info: string, count: number, color: string }[],
 *           footer: string, colors: { page: string, paper: string, ink: string, line: string, muted: string, accent: string, empty: string } }} data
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
      const step = inner / 31;
      for (let n = 0; n < 31; n++) {
        ctx.beginPath();
        ctx.roundRect(x + n * step + 2, y + 20, step - 4, 24, 5);
        ctx.fillStyle = n < row.count ? row.color : colors.empty;
        ctx.fill();
      }
    });
  }
  font(30);
  ctx.fillStyle = colors.muted;
  ctx.fillText(footer, PAD, canvas.height - 40);
  return canvasToBlob(canvas, 'image/png');
}

/** Un avviso al giorno per 30 giorni, all'ora del telefono. start = '2027-01-02', time = '19:00' */
export function reminderFile({ text, start, time }) {
  const plain = text.replace(/[\\;,]/g, '\\$&').replace(/[\r\n]+/g, ' ');
  const at = `${start.replaceAll('-', '')}T${time.replace(':', '')}00`;
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PixelTools//Pallini//EN',
    'BEGIN:VEVENT', `UID:${crypto.randomUUID()}@pixeltools`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART:${at}`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY;COUNT=30', `SUMMARY:${plain}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${plain}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  // Regola del formato: righe di 75 byte al massimo, le altre continuano con uno spazio
  const size = (s) => new TextEncoder().encode(s).length;
  const fold = (line) => {
    const out = [''];
    for (const ch of line) { if (size(out.at(-1) + ch) > 74) out.push(' '); out[out.length - 1] += ch; }
    return out.join('\r\n');
  };
  return new Blob([`${lines.map(fold).join('\r\n')}\r\n`], { type: 'text/calendar' });
}
