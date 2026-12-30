/* =============================================================
   PixelTools — src/core/app.js
   L'APP SUL TELEFONO: installazione, uso senza internet, aggiornamenti.
   Il lavoro "senza internet" lo fa src/sw.js; qui c'è quello che si vede:
   - il bottone "Installa": solo dove si può e solo se non è già installata.
     Su iPhone il browser non lo permette: si spiegano i due tocchi da fare;
   - l'avviso "C'è una versione nuova": si aggiorna solo se lo si tocca,
     per non chiudere un lavoro a metà.
   ============================================================= */
import { $, h } from './dom.js';
import { t } from './lingua.js';

const HOUR = 60 * 60 * 1000;
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// L'iPad si presenta come un Mac: lo si riconosce dal tocco
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Un avviso alla volta, in basso. Non blocca la pagina; ✕ lo chiude */
function showNotice(content, action) {
  $('.app-notice')?.remove();
  const close = () => box.remove();
  const box = h('div', { class: 'app-notice', role: 'status' },
    h('div', { class: 'app-notice-text' }, ...content),
    action && h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: (e) => { e.target.disabled = true; action.fn(); } }, action.label),
    h('button', { class: 'app-notice-close', type: 'button', 'aria-label': t('app.close'), onclick: close }, '✕'));
  document.body.append(box);
}

/* ---------- Installare ---------- */
function setupInstall() {
  if (installed()) return;
  const phone = matchMedia('(max-width: 600px)'); // come in style.css
  let ask = null; // la domanda del browser, tenuta da parte finché si tocca il bottone

  const button = h('button', { class: 'btn btn-small install-button', type: 'button', hidden: true, onclick: async () => {
    if (!ask) { showNotice([h('strong', {}, t('app.appleTitle')), h('p', {}, t('app.appleSteps')), h('p', { class: 'hint' }, t('app.appleData'))]); return; }
    const question = ask;
    ask = null; // vale una volta sola
    button.hidden = true;
    question.prompt();
  } }, t('app.install'));
  // Computer: nella barra in alto. Telefono: lì non c'è posto, sta sotto la frase della dashboard
  const place = () => { if (phone.matches) $('.hero').append(button); else $('.badge').after(button); };
  place();
  phone.addEventListener('change', place);

  if (isApple() && navigator.standalone === false) button.hidden = false;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e; button.hidden = false; });
  window.addEventListener('appinstalled', () => { ask = null; button.hidden = true; });
}

/* ---------- Senza internet e aggiornamenti ---------- */
async function setupWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return; // con npm run dev i file cambiano di continuo
  let updating = false;
  const offer = (worker) => showNotice([h('strong', {}, t('app.updateTitle')), h('p', {}, t('app.updateText'))], {
    label: t('app.update'),
    fn: () => {
      if (worker.state !== 'installed') { location.reload(); return; } // già entrata da un'altra scheda
      updating = true;
      worker.postMessage('update');
    },
  });
  // Ricarica solo la scheda dove si è toccato "Aggiorna": le altre possono avere un lavoro aperto
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });

  try {
    const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    const watch = (worker) => worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker); // la prima volta non è un aggiornamento
    });
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));

    // L'app può restare aperta per giorni: tornandoci si guarda se c'è altro
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - last < HOUR) return;
      last = Date.now();
      reg.update().catch(() => {}); // senza internet: sarà per la prossima volta
    });
  } catch (err) {
    console.warn('App senza internet non disponibile:', err); // es. finestra privata: il sito funziona lo stesso
  }
}

export function setupApp() {
  setupInstall();
  // Dopo la pagina: scaricare la copia non deve rallentare la prima apertura
  if (document.readyState === 'complete') setupWorker();
  else window.addEventListener('load', setupWorker, { once: true });
}
