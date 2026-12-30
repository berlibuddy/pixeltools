/* =============================================================
   PixelTools — src/core/backup.js
   BACKUP — salva i dati di un tool in un file e li ricarica.
   Il file è uno ZIP uguale per tutta l'app, con una cartella per tool:
     info.json            { format, version, created, tools }
     <tool>/items.json    gli elementi di dati.js (anche quelli cancellati)
   Così domani lo stesso file potrà contenere più tool: quelli che non
   si conoscono si saltano.

   backupBox({ tool, describe, isValid, onImport }) → il riquadro
     describe(items)  "5 abitudini · 66 pallini"
     isValid(item)    controlla un elemento letto dal file: un backup può
                      essere rovinato o scritto da altri, non ci si fida
     onImport()       dopo aver ricaricato i dati
   ============================================================= */
import { h } from './dom.js';
import { downloadBlob } from './files.js';
import { exportAll, importAll } from './dati.js';
import { t, lang } from './lingua.js';

const FORMAT = 'pixeltools-backup';
const VERSION = 1;
const MAX_FILE = 50 * 1024 * 1024;
const LAST_KEY = 'pixeltools:backup'; // quando è stato salvato l'ultimo, su questo dispositivo

const locale = { it: 'it-IT', en: 'en-GB' }[lang] ?? lang;
const dateText = (ms) => new Date(ms).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
const lastOf = (tool) => { try { return JSON.parse(localStorage.getItem(LAST_KEY))?.[tool] ?? null; } catch { return null; } };
function rememberLast(tool) {
  try {
    const all = JSON.parse(localStorage.getItem(LAST_KEY)) ?? {};
    localStorage.setItem(LAST_KEY, JSON.stringify({ ...all, [tool]: Date.now() }));
  } catch { /* è solo un promemoria */ }
}

/** JSZip pesa: si scarica solo quando serve */
const zipLib = async () => (await import('jszip')).default;

async function createBackup(tool) {
  const items = await exportAll(tool);
  const JSZip = await zipLib();
  const zip = new JSZip();
  const now = new Date();
  zip.file('info.json', JSON.stringify({ format: FORMAT, version: VERSION, created: now.toISOString(), tools: { [tool]: items.length } }, null, 2));
  zip.file(`${tool}/items.json`, JSON.stringify(items));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  downloadBlob(blob, `pixeltools-backup-${day}.zip`);
}

/** Legge un file senza toccare niente. Lancia un errore con una frase per l'utente. */
async function readBackup(file, tool, isValid) {
  if (file.size > MAX_FILE) throw new Error(t('backup.error.file'));
  let info;
  let items;
  try {
    const JSZip = await zipLib();
    const zip = await JSZip.loadAsync(file);
    info = JSON.parse(await zip.file('info.json').async('string'));
    const entry = zip.file(`${tool}/items.json`);
    items = entry ? JSON.parse(await entry.async('string')) : [];
  } catch (err) {
    throw new Error(t('backup.error.file'), { cause: err });
  }
  if (info?.format !== FORMAT || !Array.isArray(items)) throw new Error(t('backup.error.file'));
  if (!(info.version <= VERSION)) throw new Error(t('backup.error.newer'));
  const good = items.filter((x) => x !== null && typeof x === 'object' && x.tool === tool
    && typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 64
    && Number.isFinite(x.created) && Number.isFinite(x.updated) && isValid(x));
  if (!good.some((x) => !x.deleted)) throw new Error(t('backup.error.empty'));
  return { created: Date.parse(info.created) || null, items: good, skipped: items.length - good.length };
}

export function backupBox({ tool, describe, isValid, onImport }) {
  const small = (label, onclick, primary) => h('button', { type: 'button', class: `btn btn-small${primary ? ' btn-primary' : ''}`, onclick }, label);
  const when = h('span', { class: 'backup-when' });
  const area = h('div', { class: 'backup-area' });
  const input = h('input', { type: 'file', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true', accept: '.zip,application/zip' });
  const showWhen = () => { const last = lastOf(tool); when.textContent = last ? t('backup.last', { day: dateText(last) }) : t('backup.never'); };

  const message = (text, type) => h('p', { class: 'backup-msg', role: type === 'error' ? 'alert' : 'status' }, text);
  function home(...extra) {
    area.replaceChildren(h('p', {}, t('backup.text')),
      h('div', { class: 'backup-buttons' }, small(t('backup.save'), save, true), small(t('backup.load'), () => input.click())),
      ...extra);
    showWhen();
  }

  async function save() {
    try {
      await createBackup(tool);
      rememberLast(tool);
      home(message(t('backup.saved')));
    } catch (err) {
      console.error(err);
      home(message(t('backup.error.save'), 'error'));
    }
  }

  input.addEventListener('change', async () => {
    const [file] = input.files;
    input.value = ''; // si può riscegliere lo stesso file
    if (!file) return;
    try {
      preview(await readBackup(file, tool, isValid));
    } catch (err) {
      home(message(`✖ ${err.message}`, 'error'));
    }
  });

  /** Prima si mostra cosa c'è dentro, poi si sceglie */
  function preview(backup) {
    const load = (mode) => async () => {
      try {
        await importAll(tool, backup.items, mode);
        home(message(t('backup.loaded')));
        onImport();
      } catch (err) {
        console.error(err);
        home(message(t('backup.error.load'), 'error'));
      }
    };
    const choose = () => area.replaceChildren(
      h('p', {}, h('strong', {}, backup.created ? t('backup.of', { day: dateText(backup.created) }) : t('backup.title')), h('br'), describe(backup.items.filter((x) => !x.deleted))),
      ...(backup.skipped > 0 ? [h('p', {}, t('backup.skipped', { n: backup.skipped }))] : []),
      h('div', { class: 'backup-choice' }, small(t('backup.merge'), load('merge'), true), h('span', {}, t('backup.mergeText'))),
      h('div', { class: 'backup-choice' }, small(t('backup.replace'), sure), h('span', {}, t('backup.replaceText'))),
      h('div', { class: 'backup-buttons' }, small(t('backup.cancel'), () => home())));
    const sure = () => {
      const no = small(t('backup.no'), choose);
      area.replaceChildren(h('p', {}, h('strong', {}, t('backup.replaceAsk'))),
        h('div', { class: 'backup-buttons' }, small(t('backup.yes'), load('replace')), no));
      no.focus();
    };
    choose();
    area.querySelector('button').focus();
  }

  home();
  const box = h('details', { class: 'backup' }, h('summary', {}, h('strong', {}, t('backup.title')), when), area, input);
  return box;
}
