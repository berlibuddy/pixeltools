/* =============================================================
   PixelTools — src/tools/merge/tool.js
   TOOL — UNISCI PDF
   Combina più PDF in un unico file, nell'ordine scelto (pdf-lib).
   - view: il markup del tool (view.html), inserito nella pagina
           solo la prima volta che il tool viene aperto
   - init: collega bottoni e lista file (riceve la <section> del tool)
   ============================================================= */
   import { $ } from '../../core/dom.js';
   import { formatBytes, isPdf, downloadBlob } from '../../core/files.js';
   import { setStatus, runTask, setupDropzone, FileQueue } from '../../core/ui.js';
   import { PDFDocument } from 'pdf-lib'; // libreria da npm (prima arrivava dalla CDN)
   import view from './view.html?raw';
   import { t, addTexts } from '../../core/lingua.js';
   import en from './testi/en.js';
   import it from './testi/it.js';

   addTexts({ en, it }); // i testi del tool: arrivano insieme al tool, prima della sua pagina
   
   export { view };
   
   export function init(ws) {
     const status = $('.status', ws);
     const runBtn = $('[data-action="run"]', ws);
   
     const queue = new FileQueue($('.file-list', ws), {
       onChange: (q) => { runBtn.disabled = q.size < 2; },
     });
   
     setupDropzone($('.dropzone', ws), (files) => {
       const pdfs = files.filter(isPdf);
       const skipped = files.length - pdfs.length;
       setStatus(status, skipped ? t('merge.skipped', { n: skipped }) : '', 'warn');
       queue.add(pdfs);
     });
   
     $('[data-action="clear"]', ws).addEventListener('click', () => { queue.clear(); setStatus(status); });
   
     runBtn.addEventListener('click', () => runTask(runBtn, status, async () => {
       const merged = await PDFDocument.create();
       const files = queue.files;
   
       for (const [i, file] of files.entries()) {
         setStatus(status, t('merge.progress', { i: i + 1, total: files.length, name: file.name }));
         let pages;
         try {
           const src = await PDFDocument.load(await file.arrayBuffer());
           // copyPages porta le pagine (con font e immagini) dal PDF sorgente a quello nuovo.
           // Sta dentro il try: un PDF rotto a volte si "apre" e si rompe solo qui.
           pages = await merged.copyPages(src, src.getPageIndices());
         } catch (err) {
           throw new Error(t('merge.error.open', { name: file.name }), { cause: err }); // la causa tecnica resta in console
         }
         pages.forEach((page) => merged.addPage(page));
       }
   
       const bytes = await merged.save();
       downloadBlob(new Blob([bytes], { type: 'application/pdf' }), t('merge.fileName'));
       setStatus(status, t('merge.done', { n: merged.getPageCount(), size: formatBytes(bytes.length) }), 'success');
     }));
   }