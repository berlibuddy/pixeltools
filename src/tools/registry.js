/* =============================================================
   PixelTools — src/tools/registry.js
   ELENCO DEI TOOL: da qui nascono la dashboard (le card), i titoli
   delle pagine e il caricamento "a richiesta" di ogni tool.
   Aggiungere un tool = creare la sua cartella + una voce qui sotto.

   Ogni voce:
     id       → nome della cartella e dell'indirizzo (#merge)
     name     → titolo della card              ┐ testi da src/testi/<lingua>.js
     title    → titolo della scheda del browser │ con t('tool.<id>.name') ecc.
     desc     → descrizione della card          ┘ (sempre in en.js E in it.js)
     section  → sezione della dashboard: pdf · images · pixel · files · life
                (il nome sulla targhetta della card è in SECTIONS, qui sotto)
     accent   → colore del tool: linguetta e quadratino della card
                (variabile CSS in src/styles/style.css)
     icon     → immagine icon.webp nella cartella del tool: 192×192 px, sfondo
                trasparente (sotto c'è il quadratino del colore del tool)
     load     → scarica il tool (tool.js) quando lo apri
     hidden   → (facoltativo) true = niente card nella dashboard: la pagina
                si apre da un link (es. #crediti nel footer)
   ============================================================= */
import { t } from '../core/lingua.js';
import mergeIcon from './merge/icon.webp';
import signIcon from './sign/icon.webp';
import img2pdfIcon from './img2pdf/icon.webp';
import convertIcon from './convert/icon.webp';
import zipIcon from './zip/icon.webp';
import crochetIcon from './crochet/icon.webp';
import palliniIcon from './pallini/icon.webp';
import pixelIcon from './pixel/icon.webp';

/* Nome di ogni sezione, come appare sulla targhetta della card
   (servirà anche per le categorie a pillole, più avanti). */
export const SECTIONS = {
  pdf: t('section.pdf'),
  images: t('section.images'),
  pixel: t('section.pixel'),
  files: t('section.files'),
  life: t('section.life'),
};

export const TOOLS = [
  {
    id: 'merge',
    name: t('tool.merge.name'),
    title: t('tool.merge.title'),
    desc: t('tool.merge.desc'),
    section: 'pdf',
    accent: 'var(--c-merge)',
    icon: mergeIcon,
    load: () => import('./merge/tool.js'),
  },
  {
    id: 'sign',
    name: t('tool.sign.name'),
    title: t('tool.sign.title'),
    desc: t('tool.sign.desc'),
    section: 'pdf',
    accent: 'var(--c-sign)',
    icon: signIcon,
    load: () => import('./sign/tool.js'),
  },
  {
    id: 'img2pdf',
    name: t('tool.img2pdf.name'),
    title: t('tool.img2pdf.title'),
    desc: t('tool.img2pdf.desc'),
    section: 'pdf',
    accent: 'var(--c-img2pdf)',
    icon: img2pdfIcon,
    load: () => import('./img2pdf/tool.js'),
  },
  {
    id: 'convert',
    name: t('tool.convert.name'),
    title: t('tool.convert.title'),
    desc: t('tool.convert.desc'),
    section: 'images',
    accent: 'var(--c-convert)',
    icon: convertIcon,
    load: () => import('./convert/tool.js'),
  },
  {
    id: 'zip',
    name: t('tool.zip.name'),
    title: t('tool.zip.title'),
    desc: t('tool.zip.desc'),
    section: 'files',
    accent: 'var(--c-zip)',
    icon: zipIcon,
    load: () => import('./zip/tool.js'),
  },
  {
    id: 'crochet',
    name: t('tool.crochet.name'),
    title: t('tool.crochet.title'),
    desc: t('tool.crochet.desc'),
    section: 'pixel',
    accent: 'var(--c-crochet)',
    icon: crochetIcon,
    load: () => import('./crochet/tool.js'),
  },
  {
    id: 'pixel',
    name: t('tool.pixel.name'),
    title: t('tool.pixel.title'),
    desc: t('tool.pixel.desc'),
    section: 'pixel',
    accent: 'var(--c-pixel)',
    icon: pixelIcon,
    load: () => import('./pixel/tool.js'),
  },
  {
    id: 'pallini',
    name: t('tool.pallini.name'),
    title: t('tool.pallini.title'),
    desc: t('tool.pallini.desc'),
    section: 'life',
    accent: 'var(--c-pallini)',
    icon: palliniIcon,
    load: () => import('./pallini/tool.js'),
  },
  {
    id: 'credits',
    title: t('tool.credits.title'),
    hidden: true, // pagina, non un tool: si apre dal link nel footer
    load: () => import('./credits/tool.js'),
  },
  {
    id: 'privacy',
    title: t('tool.privacy.title'),
    hidden: true, // pagina, non un tool: si apre dal link nel footer
    load: () => import('./privacy/tool.js'),
  },
  {
    id: 'about',
    title: t('tool.about.title'),
    hidden: true, // pagina, non un tool: si apre dal link nel footer
    load: () => import('./about/tool.js'),
  },
];
