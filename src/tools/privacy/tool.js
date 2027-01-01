/* =============================================================
   PixelTools — src/tools/privacy/tool.js
   PAGINA — PRIVACY: cosa succede ai dati di chi usa il sito.
   Il testo compare nella lingua scelta e, sotto, sempre anche in
   tedesco (l'attività è a Berlino): testi/de.js serve solo qui.
   ⚠️ Il testo deve restare VERO: va riletto quando cambia qualcosa
   (hosting, login, AI, statistiche, video di altri siti, dati salvati).
   ============================================================= */
import { $, h } from '../../core/dom.js';
import { t, lang, addTexts } from '../../core/lingua.js';
import { OWNER } from '../../core/titolare.js';
import './style.css';
import view from './view.html?raw';
import en from './testi/en.js';
import it from './testi/it.js';
import de from './testi/de.js';

addTexts({ en, it });

export { view };

/** Ultima modifica del testo (anno-mese-giorno): da aggiornare quando il testo cambia */
const UPDATED = '2027-01-01';

const GITHUB_PRIVACY = 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement';
const DATE_LOCALE = { en: 'en-GB', it: 'it-IT', de: 'de-DE' };

/** Tutta la pagina in una lingua: say('privacy.x') restituisce la frase */
function page(say, code) {
  const section = (id, ...content) => [
    h('h3', {}, say(`privacy.${id}.title`)),
    ...(content.length ? content : [h('p', {}, say(`privacy.${id}.text`))]),
  ];
  const date = new Date(`${UPDATED}T12:00:00`)
    .toLocaleDateString(DATE_LOCALE[code], { day: 'numeric', month: 'long', year: 'numeric' });

  return [
    ...section('who', h('address', {},
      OWNER.name, h('br'), OWNER.city, h('br'),
      h('a', { href: `mailto:${OWNER.email}` }, OWNER.email))),
    ...section('short'),
    ...section('device',
      h('p', {}, say('privacy.device.text')),
      h('ul', {}, ...['language', 'pallini', 'backup', 'offline'].map((id) => h('li', {}, say(`privacy.device.${id}`)))),
      h('p', {}, say('privacy.device.why')),
      h('p', {}, say('privacy.device.delete'))),
    ...section('hosting',
      h('p', {}, say('privacy.hosting.text')),
      h('p', {}, say('privacy.hosting.more'), ' ',
        h('a', { href: GITHUB_PRIVACY, target: '_blank', rel: 'noopener noreferrer' }, say('privacy.hosting.link')))),
    ...section('contact'),
    ...section('rights',
      h('p', {}, say('privacy.rights.text')),
      h('p', {}, say('privacy.rights.complaint'))),
    h('p', { class: 'hint' }, `${say('privacy.updated')} ${date}`),
  ];
}

export function init(ws) {
  $('#privacy-text', ws).append(...page(t, lang));
  $('#privacy-german-text', ws).append(...page((key) => de[key], 'de'));
}
