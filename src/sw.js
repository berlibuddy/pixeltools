/* =============================================================
   PixelTools — src/sw.js
   SERVICE WORKER: un piccolo programma che il browser tiene da parte.
   Fa aprire l'app anche senza internet, usando una copia dei file.

   - Quando si installa scarica tutti i file dell'app (FILES, scritti da
     vite.config.js a ogni build). O tutti o niente: se ne manca uno, resta
     la versione di prima e il browser riprova più tardi.
   - Una versione nuova aspetta: entra quando la persona tocca "Aggiorna"
     (src/core/app.js) oppure quando l'app è stata chiusa del tutto.
   - I file di pdf.js per i PDF rari si tengono solo se servono (EXTRA).

   ⚠️ Mai togliere questo file dal sito: chi ha già l'app resterebbe fermo
   alla sua versione. Per tornare indietro si pubblica una versione nuova.
   ============================================================= */
const VERSION = '__VERSION__';
const FILES = ['__FILES__'];
const MAIN = '__MAIN__'; // il file JavaScript che index.html deve nominare
const PREFIX = 'pixeltools-'; // lo spazio è condiviso con gli altri siti di berlibuddy.github.io
const APP = `${PREFIX}app-${VERSION}`;
const EXTRA = `${PREFIX}extra`;
const HOME = new URL('./', self.location).href;

const hashed = (file) => file.startsWith('assets/'); // nome con impronta: stesso nome = stesso contenuto

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(APP);
    try {
      await Promise.all(FILES.map(async (file) => {
        const url = new URL(file, HOME).href;
        const old = hashed(file) && await caches.match(url); // già scaricato con la versione prima
        const response = old || await fetch(url, { cache: hashed(file) ? 'default' : 'reload' });
        if (!response.ok) throw new Error(`${file}: ${response.status}`);
        await cache.put(url, response);
      }));
      // Appena pubblicato, il server può dare ancora la pagina vecchia: non mescoliamo le versioni
      const page = await (await cache.match(HOME)).text();
      if (!page.includes(MAIN)) throw new Error('index.html è di un\'altra versione');
    } catch (err) {
      await caches.delete(APP);
      throw err;
    }
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Si tiene anche la versione prima: una scheda ancora aperta può averne bisogno
    const versions = (await caches.keys()).filter((key) => key.startsWith(`${PREFIX}app-`) && key !== APP);
    await Promise.all(versions.slice(0, -1).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(HOME)) return; // il resto non ci riguarda
  const path = url.href.slice(HOME.length).split(/[?#]/)[0];

  if (request.mode === 'navigate') {
    if (path === '' || path === 'index.html') event.respondWith(fromCache(APP, HOME, request));
  } else if (FILES.includes(path)) event.respondWith(fromCache(APP, new URL(path, HOME).href, request));
  else if (hashed(path)) event.respondWith(caches.match(url.href).then((hit) => hit || fetch(request))); // scheda con la versione prima
  else if (path.startsWith('pdfjs-')) event.respondWith(keep(request));
});

async function fromCache(name, key, request) {
  return (await (await caches.open(name)).match(key)) || fetch(request);
}

async function keep(request) {
  const cache = await caches.open(EXTRA);
  const hit = await cache.match(request.url);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request.url, response.clone()).catch(() => {}); // spazio finito: pazienza
  return response;
}
