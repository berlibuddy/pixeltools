/* =============================================================
   PixelTools — src/core/tabs.js
   Schede ("tabs") per i tool con tanti comandi, solo sul telefono
   (come Instagram, Snapseed, Canva). Sul computer le schede non si
   vedono e tutti i comandi restano nella loro colonna, come prima.

   Come si usa (markup):
     <div class="tabs" role="tablist" aria-label="…">
       <button class="tab" role="tab" type="button" data-tab-id="stile">Stile</button> …
     </div>
     <… data-tab="stile">  ogni comando dice in quale scheda sta
                           (anche più elementi sparsi: l'ordine sul
                           computer non cambia)
   Poi: setupTabs(radice)
   ============================================================= */

let uid = 0;   // numeri unici: più tool con le schede possono stare nella pagina insieme

/**
 * Collega le schede dentro `root`.
 * @returns {{ select(id: string): void }}
 */
export function setupTabs(root) {
  const list = root.querySelector('[role="tablist"]');
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const items = [...root.querySelectorAll('[data-tab]')];
  let current = tabs[0].dataset.tabId;

  // ogni scheda "controlla" gli elementi della sua scheda (per i lettori di schermo)
  tabs.forEach((tab) => {
    tab.id ||= `tab-${++uid}`;
    const ids = items
      .filter((el) => el.dataset.tab === tab.dataset.tabId)
      .map((el, k) => (el.id ||= `${tab.id}-p${k}`));
    tab.setAttribute('aria-controls', ids.join(' '));
  });

  function select(id, focus = false) {
    current = id;
    root.dataset.tabActive = id;   // per lo stile: es. i messaggi verdi solo nella scheda "Scarica"
    for (const tab of tabs) {
      const on = tab.dataset.tabId === id;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    }
    // .tab-off nasconde solo sul telefono (vedi style.css): sul computer non cambia niente
    for (const el of items) el.classList.toggle('tab-off', el.dataset.tab !== id);
  }

  list.addEventListener('click', (e) => {
    const tab = e.target.closest('[role="tab"]');
    if (tab) select(tab.dataset.tabId);
  });
  // tastiera come le schede vere: frecce, Home, Fine
  list.addEventListener('keydown', (e) => {
    const i = tabs.findIndex((tab) => tab.dataset.tabId === current);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(tabs[(next + tabs.length) % tabs.length].dataset.tabId, true);
  });

  select(current);
  return { select };
}
