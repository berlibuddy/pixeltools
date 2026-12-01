/* =============================================================
   PixelTools — scripts/testi.mjs   (npm run testi)
   Controlla i file delle lingue in src/testi/: per ogni lingua
   stampa le frasi che mancano rispetto all'inglese (en.js) e quelle
   in più (chiavi scritte male o non più usate). Una riga per lingua.
   Esce con errore se qualcosa non torna.
   ============================================================= */
import { readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('src/testi');
const load = async (file) => (await import(pathToFileURL(path.join(dir, file)).href)).default;

const en = await load('en.js');
const enKeys = Object.keys(en);
let problems = 0;

for (const file of readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
  const code = file.replace(/\.js$/, '');
  const texts = await load(file);
  const missing = enKeys.filter((k) => !Object.hasOwn(texts, k));
  const extra = Object.keys(texts).filter((k) => !Object.hasOwn(en, k));
  const empty = Object.keys(texts).filter((k) => typeof texts[k] !== 'string' || !texts[k].trim());
  problems += missing.length + extra.length + empty.length;
  const parts = [`${Object.keys(texts).length} frasi`];
  if (missing.length) parts.push(`MANCANO: ${missing.join(', ')}`);
  if (extra.length) parts.push(`IN PIÙ: ${extra.join(', ')}`);
  if (empty.length) parts.push(`VUOTE: ${empty.join(', ')}`);
  console.log(`${missing.length + extra.length + empty.length ? '✗' : '✓'} ${code}: ${parts.join(' · ')}`);
}
process.exitCode = problems ? 1 : 0;
