/* =============================================================
   PixelTools — src/main.js
   -------------------------------------------------------------
   Tutto gira nel browser: nessun file viene inviato a un server.

   Questo file avvia l'app e fa da "router": mostra la dashboard
   oppure il tool indicato nell'URL (#merge, #sign…).
   Ogni tool vive in src/tools/<tool>/ (tool.js + view.html,
   a volte style.css) e viene scaricato solo quando lo apri.
   I pezzi comuni sono in src/core/, lo stile comune in src/styles/.

   Librerie da npm (importate solo dai tool che le usano):
     - jszip      (3.10.1)          → creare archivi .zip (Crea ZIP, Converti)
     - pdf-lib    (1.17.1)          → creare e modificare PDF (Unisci, Immagini
                                      in PDF, Firma, export PDF dell'Uncinetto)
     - pdfjs-dist (6.5.438, legacy) → SOLO anteprima pagine nel tool Firma
   Le immagini usano la Canvas API nativa del browser.

   L'elenco dei tool (nomi, icone, colori…) è in src/tools/registry.js.

   Indice:
     1. Dashboard (le card, create dal registro)
     2. Router (dashboard ↔ strumenti)
     3. Avvio
   ============================================================= */
   'use strict';

   import { $, $$, h } from './core/dom.js';
   import { t, translate, lang, LANGUAGES, setLang } from './core/lingua.js';
   import { setupApp } from './core/app.js';
   import { TOOLS, SECTIONS } from './tools/registry.js';

   /* =============================================================
      1. DASHBOARD — una card per ogni tool del registro
      Card bianca con: linguetta colorata (disegnata dal CSS), quadratino
      colorato con l'icona, targhetta della categoria, nome, descrizione
      e freccia. Sul telefono il CSS lascia solo icona, targhetta e nome.
      ============================================================= */
   const ARROW = '<path d="M3 7h8v-2h1v1h1v1h1v2h-1v1h-1v1h-1v-2h-8z"/>';

   /** SVG pixel 16×16 da markup statico nostro (ARROW, LENS…): sicuro */
   function pixelSvg(cls, shapes) {
     const tpl = document.createElement('template');
     tpl.innerHTML = `<svg class="${cls}" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">${shapes}</svg>`;
     return tpl.content.firstElementChild;
   }

   const LENS = '<path d="M5 2h5v1h-5zM4 3h1v1h-1zM10 3h1v1h-1zM3 4h1v5h-1zM11 4h1v5h-1zM4 9h1v1h-1zM10 9h1v1h-1zM5 10h5v1h-5zM11 10h1v1h-1zM12 11h1v1h-1zM13 12h1v1h-1zM12 10h1v1h-1zM13 11h1v1h-1zM11 11h1v1h-1zM12 12h1v1h-1z"/>';

   /** Quadratini sparsi nel riquadro in alto. Disegno FISSO (non cresce con i tool):
       [colonna da destra, riga, colore, opacità] */
   const PIXELS = [
     [0, 0, 'merge', .9], [1, 0, 'img2pdf', .6], [0, 1, 'crochet', .8], [2, 1, 'sign', .5], [1, 2, 'convert', .9],
     [3, 0, 'pixel', .45], [0, 3, 'zip', .7], [2, 3, 'merge', .4], [4, 2, 'img2pdf', .35], [1, 4, 'pixel', .75],
     [3, 4, 'crochet', .5], [0, 5, 'sign', .6], [2, 5, 'zip', .4], [4, 5, 'sign', .3], [1, 6, 'img2pdf', .55],
     [5, 1, 'convert', .3], [6, 3, 'merge', .25], [7, 0, 'crochet', .2], [5, 6, 'pixel', .25], [3, 7, 'convert', .3], [0, 7, 'merge', .5],
   ];

   function renderPixels() {
     const box = h('div', { class: 'hero-pixels', 'aria-hidden': 'true' });
     box.append(...PIXELS.map(([x, y, color, opacity]) => {
       const px = h('span');
       px.style.setProperty('--x', x);
       px.style.setProperty('--y', y);
       px.style.background = `var(--c-${color})`;
       px.style.opacity = opacity;
       return px;
     }));
     $('.hero').prepend(box);
   }

   /** Categorie (Tutti · PDF · …) e ricerca: nascondono le card che non c'entrano */
   function setupFilters() {
     const input = $('.hero-search input');
     const toggle = $('.search-toggle');
     const nav = $('.categories');
     const cards = $$('.tool-card');
     // "creativita" trova anche "Creatività": via maiuscole e accenti
     const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
     let section = '';

     function apply() {
       const words = plain(input.value).split(/\s+/).filter(Boolean);
       let n = 0;
       cards.forEach((card) => {
         const tool = TOOL_BY_ID[card.dataset.tool];
         const text = plain(`${tool.name} ${tool.desc} ${SECTIONS[tool.section] ?? ''}`);
         card.hidden = Boolean(section && tool.section !== section) || !words.every((w) => text.includes(w));
         if (!card.hidden) n++;
       });
       $$('button', nav).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.section === section)));
       $('.dash-empty').hidden = n > 0;
       $('#dash-count').textContent = t('dash.count', { n });
     }

     const used = Object.keys(SECTIONS).filter((id) => TOOLS.some((tool) => tool.section === id && !tool.hidden));
     nav.append(...['', ...used].map((id) => h('button', {
       type: 'button', class: 'category', dataset: { section: id }, 'aria-pressed': String(id === ''),
       onclick: () => { section = id; input.value = ''; apply(); },
     }, id ? SECTIONS[id] : t('dash.all'))));

     input.addEventListener('input', () => { section = ''; apply(); }); // si cerca sempre in tutte le categorie
     input.before(pixelSvg('lens', LENS));
     toggle.append(pixelSvg('lens', LENS));
     toggle.addEventListener('click', () => {
       const open = $('.hero').classList.toggle('search-open');
       toggle.setAttribute('aria-expanded', String(open));
       if (open) input.focus();
       else if (input.value) { input.value = ''; apply(); }
     });
   }

   /** Icona del tool: decorativa (il nome è scritto accanto), quindi alt vuoto */
   const toolIcon = (tool) => h('img', { class: 'tool-icon', src: tool.icon, alt: '', width: 54, height: 54, draggable: 'false' });

   function renderDashboard() {
     const cards = TOOLS.filter((tool) => !tool.hidden).map((tool) => {
       const card = h('a', { class: 'tool-card', href: `#${tool.id}`, dataset: { tool: tool.id } });
       card.style.setProperty('--accent', tool.accent); // così (e non con style="…") la CSP lo permette
       card.append(
         h('div', { class: 'card-body' },
           h('div', { class: 'card-top' },
             h('span', { class: 'card-tile' }, toolIcon(tool)),
             h('span', { class: 'card-tag' }, SECTIONS[tool.section] ?? tool.section),
           ),
           h('h2', {}, tool.name),
           h('p', {}, tool.desc),
           h('span', { class: 'card-go' }, pixelSvg('card-arrow', ARROW)),
         ),
       );
       return card;
     });
     $('#dashboard .tool-grid').append(...cards);
   }

   /* =============================================================
      2. ROUTER — mostra la dashboard o lo strumento indicato nell'URL (#merge, #sign…)
      Usare l'hash fa funzionare anche il tasto "indietro" del browser.
      ============================================================= */
   const TOOL_BY_ID = Object.fromEntries(TOOLS.map((tool) => [tool.id, tool])); // 'merge' → { id, name, … }
   const toolHooks = {}; // funzioni da chiamare quando un tool diventa visibile
   
   /**
    * Tool "a richiesta": ognuno vive in src/tools/<tool>/ e viene
    * scaricato solo la prima volta che lo apri (tool.load() del registro). tool.js esporta:
    *   view → il markup (view.html) · init(ws, toolHooks) → collega i comandi
    * Se il tool ha uno stile suo (style.css), Vite lo carica insieme al tool.
    */
   const loadingTools = {}; // id → Promise: ogni tool si carica una volta sola

   /**
    * Intestazione del tool = la stessa "cartellina" della sua card:
    * linguetta colorata (disegnata dal CSS), quadratino con l'icona e
    * categoria, presi dal registro → ogni tool nuovo la ha già pronta.
    * La categoria sta sopra il nome. Il bottone "Tutti gli strumenti" esce dal riquadro e va sopra.
    * Gira una volta sola per tool, prima che la pagina compaia.
    */
   const BACK_ARROW = '<path d="M13 7h-8v-2h-1v1h-1v1h-1v2h1v1h1v1h1v-2h8z"/>';

   function decorateHeader(ws, tool) {
     const header = ws.querySelector('.ws-header');
     const back = header.querySelector('.ws-back');
     const folder = h('div', { class: 'ws-folder' });
     back.textContent = t('ws.back');
     back.prepend(pixelSvg('back-arrow', BACK_ARROW));
     header.before(back, folder);
     folder.append(header);
     if (tool.icon) header.prepend(h('span', { class: 'card-tile' }, toolIcon(tool)));
     if (tool.section) header.querySelector('h2').before(h('span', { class: 'card-tag' }, SECTIONS[tool.section] ?? tool.section));
   }

   /**
    * Tool con i passi numerati (Firma, Uncinetto, Pixel Art): ogni passo
    * diventa una card. Raggruppa il titolo del passo (.step-title) e tutto
    * quello che lo segue fino al titolo dopo; l'ordine non cambia.
    */
   function stepCards(ws) {
     const sidebar = ws.querySelector('.tool-sidebar, .sign-sidebar');
     if (!sidebar) return;
     let card = null;
     for (const el of [...sidebar.children]) {
       if (el.matches('.step-title')) {
         card = h('div', { class: 'step-card' });
         el.before(card);
       } else if (el.querySelector('.step-title')) { // è già un gruppo (la foto dell'Uncinetto)
         el.classList.add('step-card');
         card = null;
       } else if (el.matches('.tabs')) card = null;
       card?.append(el);
     }
   }

   function loadTool(id) {
     if (!Object.hasOwn(TOOL_BY_ID, id)) return Promise.resolve();
     loadingTools[id] ??= TOOL_BY_ID[id].load().then(({ view, init }) => {
       const tpl = document.createElement('template');
       tpl.innerHTML = view; // markup statico nostro (view.html): sicuro
       const ws = tpl.content.querySelector('.workspace');
       translate(ws); // testi della pagina del tool (data-t) nella lingua scelta
       decorateHeader(ws, TOOL_BY_ID[id]);
       stepCards(ws);
       $('main').append(ws);
       init(ws, toolHooks); // toolHooks: il tool può dire cosa fare quando diventa visibile
     }).catch((err) => {
       delete loadingTools[id]; // al prossimo tentativo riprova da capo
       throw err;
     });
     return loadingTools[id];
   }
   
   async function route() {
     const id = location.hash.slice(1);
     let active = Object.hasOwn(TOOL_BY_ID, id) ? id : null; // hasOwn: #constructor & co. non sono tool
   
     if (active) {
       try {
         await loadTool(active);
       } catch (err) {
         console.error(err);
         const banner = $('#lib-warning');
         banner.textContent = t('ws.loadError');
         banner.hidden = false;
         active = null; // resta sulla dashboard
       }
       if (location.hash.slice(1) !== id) return; // nel frattempo hai già cambiato pagina
     }
   
     $('#dashboard').hidden = Boolean(active);
     $('.search-toggle').hidden = Boolean(active);
     $$('.workspace').forEach((ws) => { ws.hidden = ws.dataset.tool !== active; });
     document.title = active ? `${TOOL_BY_ID[active].title} — PixelTools` : t('app.title');
     window.scrollTo(0, 0);
   
     if (active) {
       $(`#tool-${active} h2`)?.focus({ preventScroll: true }); // accessibilità: annuncia il tool
       toolHooks[active]?.();
     }
   }
   
   /* =============================================================
      3. AVVIO
      ============================================================= */
   // Se un file viene lasciato fuori da una dropzone, il browser NON deve aprirlo
   window.addEventListener('dragover', (e) => e.preventDefault());
   window.addEventListener('drop', (e) => e.preventDefault());
   
   /** Menu della lingua (in alto a destra): una voce per lingua, scritta nella sua lingua */
   function setupLanguagePicker() {
     const select = $('.lang-select');
     select.append(...Object.entries(LANGUAGES).map(([code, name]) => h('option', { value: code }, name)));
     select.value = lang;
     $('.lang-current').textContent = lang.toUpperCase(); // sul bottone si vede solo il codice: EN, IT
     select.addEventListener('change', () => setLang(select.value));
   }

   // Con "defer" il DOM è già pronto quando questo script viene eseguito
   translate();
   setupLanguagePicker();
   renderDashboard();
   renderPixels();
   setupFilters();
   window.addEventListener('hashchange', route);
   route();
   setupApp(); // installazione, uso senza internet, aggiornamenti