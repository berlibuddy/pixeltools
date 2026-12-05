/* =============================================================
   PixelTools — src/tools/credits/tool.js
   PAGINA — CREDITI E LICENZE: tutto il codice e i font di altri
   autori inclusi nel sito, con il testo completo della licenza.
   I dati (licenses.json) li scrive lo script scripts/crediti.mjs:
   va rilanciato quando si aggiunge o aggiorna una libreria.
   - view: il markup (view.html) · init: riempie l'elenco
   ============================================================= */
   import { $, h } from '../../core/dom.js';
   import licenses from './licenses.json';
   import './style.css';
   import view from './view.html?raw';
   import { t, addTexts } from '../../core/lingua.js';
   import en from './testi/en.js';
   import it from './testi/it.js';

   addTexts({ en, it }); // i testi della pagina (le licenze restano nella loro lingua originale)

   export { view };

   export function init(ws) {
     // licenses.json (npm run crediti) ha le CHIAVI delle frasi scritte da noi: note, nameKey, licenseKey
     const note = (item) => (item.note ? t(item.note) : '')
       + (item.pdfjsFiles ? t('credits.note.pdfjsFiles', { version: item.pdfjsFiles }) : '');
     const card = (item) => h('article', { class: 'credit' },
       h('h4', {}, item.nameKey ? t(item.nameKey) : item.name, ' ', h('span', { class: 'credit-version' }, /^\d/.test(item.version) ? `v${item.version}` : item.version)),
       h('p', { class: 'credit-meta' },
         h('span', { class: 'tag' }, item.licenseKey ? t(item.licenseKey) : item.license),
         item.copyright && h('span', {}, item.copyright),
       ),
       note(item) && h('p', { class: 'hint' }, note(item)),
       item.url && h('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer' }, t('credits.website')),
       h('details', {},
         h('summary', {}, t('credits.showLicense')),
         h('pre', {}, item.text), // testo semplice (textContent): sicuro
       ),
     );

     $('#credits-main', ws).append(...licenses.filter((item) => item.main).map(card));
     $('#credits-deps', ws).append(...licenses.filter((item) => !item.main).map(card));
   }
