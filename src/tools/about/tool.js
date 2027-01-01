/* =============================================================
   PixelTools — src/tools/about/tool.js
   PAGINA — IL PROGETTO + SCRIVICI. Il bottone apre il programma di
   posta: nessun modulo, nessun dato passa da un nostro server.
   L'indirizzo è scritto anche per intero, per chi vuole copiarlo.
   ============================================================= */
import { $ } from '../../core/dom.js';
import { addTexts } from '../../core/lingua.js';
import { OWNER } from '../../core/titolare.js';
import './style.css';
import view from './view.html?raw';
import en from './testi/en.js';
import it from './testi/it.js';

addTexts({ en, it });

export { view };

export function init(ws) {
  $('#about-mail', ws).href = `mailto:${OWNER.email}?subject=PixelTools`;
  $('#about-address', ws).textContent = OWNER.email;
}
