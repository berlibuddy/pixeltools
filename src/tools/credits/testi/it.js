/* Pagina Crediti e licenze — testi in ITALIANO.
   Stesse chiavi di en.js: se una manca, la pagina mostra quella inglese.
   I testi delle LICENZE restano nella loro lingua originale (inglese): sono testi legali. */
export default {
  'credits.heading': 'Crediti e licenze',
  'credits.subtitle': 'PixelTools usa questi progetti open source. Grazie ai loro autori!',
  'credits.intro': 'Qui trovi tutto il codice e i font di altri autori inclusi nel sito, con la loro licenza. Apri "Mostra licenza" per leggere il testo completo.',
  'credits.main': 'Librerie e font',
  'credits.deps': 'Pezzi inclusi dentro le librerie',
  'credits.website': 'Sito del progetto ↗',
  'credits.showLicense': 'Mostra licenza',
  // Note scritte da noi (le chiavi arrivano da licenses.json, generato da npm run crediti)
  'credits.note.jszip': 'Licenza doppia (MIT oppure GPLv3): PixelTools la usa con la licenza MIT. Contiene già al suo interno pako e gli altri piccoli pacchetti elencati qui.',
  'credits.note.pdfLib': 'Contiene codice derivato da: PDFKit (MIT, © 2014 Devon Govett), base64-arraybuffer (MIT, © 2012 Niklas von Hertzen), XPDF (Apache 2.0, © 1996-2003 Glyph & Cog, LLC), pdf.js (Apache 2.0, © 2012 Mozilla Foundation).',
  'credits.note.pdfjs': 'Usiamo la versione "legacy" (più compatibile con i browser), che contiene anche core-js (vedi sotto).',
  'credits.note.coreJs': 'Incluso dentro pdf.js "legacy" (non è installato a parte).',
  'credits.note.jbig2': 'Legge le immagini JBIG2 dei PDF scansionati (anteprima della Firma). Versione JavaScript preparata da Mozilla per pdf.js.',
  'credits.note.openjpeg': 'Legge le immagini JPEG 2000 dei PDF (anteprima della Firma). Versione JavaScript preparata da Mozilla per pdf.js.',
  'credits.note.foxit': 'Times, Courier, Symbol, ZapfDingbats… per i PDF che non includono questi font.',
  'credits.note.liberation': 'Sostituisce Helvetica/Arial nei PDF che non includono il font. Licenza GPL v2 con eccezione per i font (usarli per mostrare un documento non rende GPL il documento). Distribuiti senza modifiche: i file originali sono al link "Sito del progetto"; progetto: https://github.com/liberationfonts/liberation-fonts',
  'credits.note.cmap': 'Tabelle per mostrare il testo cinese, giapponese e coreano.',
  'credits.note.pdfjsFiles': ' (file inclusi in pdfjs-dist {version})',
  'credits.name.jbig2': 'Decodificatore JBIG2 (PDFium)',
  'credits.name.foxit': 'Font standard Foxit (PDFium)',
  'credits.license.liberation': 'GPL-2.0 con eccezione per i font',
};
