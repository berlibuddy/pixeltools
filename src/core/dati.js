/* =============================================================
   PixelTools — src/core/dati.js
   MOTORE DEI DATI — salva nel browser (IndexedDB) le cose scritte
   dall'utente. Serve a tutti i tool: oggi Pallini, poi gli altri.
   Niente server: i dati restano su questo dispositivo, in questo browser.

   Ogni elemento è un oggetto semplice con:
     id       codice unico
     tool     di chi è ("pallini")
     type     che cos'è, lo decide il tool ("habit", "task"…)
     created  quando è nato          (millisecondi)
     updated  ultima modifica        (millisecondi)
     deleted  true = cancellato
   Id e date sono già pronti per il backup ("tieni il più recente") e per
   una futura sincronizzazione. Per questo una cosa cancellata non sparisce
   dal database: viene solo segnata.

   - loadAll(tool)      tutti gli elementi vivi di un tool
   - newItem(…)         crea un elemento (non lo salva)
   - saveItem(item)     salva; la promessa finisce quando è scritto davvero
   - removeItem(item)   lo segna come cancellato (saveItem lo riporta in vita)
   - exportAll(tool)    tutto, anche i cancellati (per il backup, vedi backup.js)
   - importAll(…)       rimette gli elementi di un backup
   - onOtherTab(tool, fn)  avvisa se un'altra scheda del browser ha salvato
   ============================================================= */
const DB_NAME = 'pixeltools-dati'; // l'indirizzo github.io è condiviso con altri siti: nome chiaro
const DB_VERSION = 1;
const STORE = 'items';

let dbPromise = null;

function openDb() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('tool', 'tool');
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('database bloccato da un\'altra scheda'));
    req.onsuccess = () => {
      const db = req.result;
      const forget = () => { dbPromise = null; };
      db.onversionchange = () => { db.close(); forget(); }; // un'altra scheda ha una versione più nuova
      db.onclose = forget;
      resolve(db);
    };
  }).catch((err) => { dbPromise = null; throw err; }); // al prossimo giro si riprova
  return dbPromise;
}

export async function loadAll(tool) {
  return (await exportAll(tool)).filter((item) => !item.deleted);
}

export async function exportAll(tool) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).index('tool').getAll(tool);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function newItem(tool, type, data) {
  const now = Date.now();
  return { ...data, id: crypto.randomUUID(), tool, type, created: now, updated: now };
}

const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel(DB_NAME) : null;

async function write(item) {
  item.updated = Date.now();
  const copy = structuredClone(item); // com'è adesso, anche se cambia mentre il database si apre
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(copy);
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('scrittura annullata')); // es. spazio finito
  });
  channel?.postMessage(item.tool);
  askToKeep();
}

export function saveItem(item) { delete item.deleted; return write(item); }
export function removeItem(item) { item.deleted = true; return write(item); }

/**
 * Rimette gli elementi di un backup. Tutto o niente: se qualcosa va storto non cambia nulla.
 *  merge:   aggiunge quello che manca; se un elemento c'è già tiene il più recente
 *  replace: alla fine ci sono solo gli elementi del backup
 */
export async function importAll(tool, items, mode) {
  const now = Date.now();
  const mine = new Map((await exportAll(tool)).map((x) => [x.id, x]));
  const changes = mode === 'replace'
    ? [...items.map((x) => ({ ...x, updated: now })),
      ...[...mine.values()].filter((x) => !x.deleted && !items.some((y) => y.id === x.id)).map((x) => ({ ...x, deleted: true, updated: now }))]
    : items.filter((x) => !mine.has(x.id) || x.updated > mine.get(x.id).updated);
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    changes.forEach((x) => tx.objectStore(STORE).put(x));
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('scrittura annullata'));
  });
  channel?.postMessage(tool);
  askToKeep();
}

export function onOtherTab(tool, fn) {
  channel?.addEventListener('message', (e) => { if (e.data === tool) fn(); });
}

/** Chiede al browser di non cancellare i dati quando il telefono è pieno (una volta, dopo il primo salvataggio) */
let asked = false;
function askToKeep() {
  if (asked) return;
  asked = true;
  navigator.storage?.persist?.().catch(() => {});
}
