/* =============================================================
   PixelTools — scripts/testi.mjs   (npm run testi)
   Controlla i file delle lingue: src/testi/ (guscio e pezzi comuni)
   e src/tools/<tool>/testi/ (testi di ogni tool). Per ogni lingua
   stampa le frasi che mancano rispetto all'inglese (en.js), quelle in
   più (chiavi scritte male o non più usate) e quelle vuote. Controlla
   anche i plurali ({ one, other }: "other" non deve mancare mai) e le
   chiavi doppie tra cartelle diverse. Una riga per lingua.
   Esce con errore se qualcosa non torna.
   ============================================================= */
import { readdirSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const load = async (dir, file) => (await import(pathToFileURL(path.join(dir, file)).href)).default;
const isPlural = (v) => v !== null && typeof v === 'object';
const okValue = (v) => (isPlural(v)
  ? typeof v.other === 'string' && Object.values(v).every((x) => typeof x === 'string' && x.trim())
  : typeof v === 'string' && v.trim() !== '');

const toolsDir = path.resolve('src/tools');
const dirs = [path.resolve('src/testi'), ...readdirSync(toolsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(path.join(toolsDir, d.name, 'testi')))
  .map((d) => path.join(toolsDir, d.name, 'testi'))];

let problems = 0;
const seen = new Map(); // chiave → cartella (per le chiavi doppie)

for (const dir of dirs) {
  const where = path.relative(process.cwd(), dir);
  const en = await load(dir, 'en.js');
  for (const k of Object.keys(en)) {
    if (seen.has(k)) { problems++; console.log(`✗ ${where}: chiave doppia "${k}" (c'è già in ${seen.get(k)})`); }
    seen.set(k, where);
  }
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js')).sort()) {
    const code = file.replace(/\.js$/, '');
    const texts = await load(dir, file);
    const missing = Object.keys(en).filter((k) => !Object.hasOwn(texts, k));
    const extra = Object.keys(texts).filter((k) => !Object.hasOwn(en, k));
    const bad = Object.keys(texts).filter((k) => !okValue(texts[k]));
    const form = Object.keys(texts).filter((k) => Object.hasOwn(en, k) && isPlural(en[k]) !== isPlural(texts[k]));
    const n = missing.length + extra.length + bad.length + form.length;
    problems += n;
    const parts = [`${Object.keys(texts).length} frasi`];
    if (missing.length) parts.push(`MANCANO: ${missing.join(', ')}`);
    if (extra.length) parts.push(`IN PIÙ: ${extra.join(', ')}`);
    if (bad.length) parts.push(`VUOTE O SBAGLIATE: ${bad.join(', ')}`);
    if (form.length) parts.push(`PLURALE DIVERSO DALL'INGLESE: ${form.join(', ')}`);
    console.log(`${n ? '✗' : '✓'} ${where}/${code}: ${parts.join(' · ')}`);
  }
}
process.exitCode = problems ? 1 : 0;
