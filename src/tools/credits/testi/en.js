/* Pagina Crediti e licenze — testi in INGLESE (lingua principale).
   I testi delle LICENZE restano nella loro lingua originale (inglese): sono testi legali.
   Ogni frase nuova va scritta qui E in it.js, poi: npm run testi */
export default {
  'credits.heading': 'Credits & licenses',
  'credits.subtitle': 'PixelTools uses these open source projects. Thanks to their authors!',
  'credits.intro': 'Here you’ll find all the code and fonts by other authors included in the site, with their license. Open "Show license" to read the full text.',
  'credits.main': 'Libraries and fonts',
  'credits.deps': 'Parts included inside the libraries',
  'credits.website': 'Project website ↗',
  'credits.showLicense': 'Show license',
  // Note scritte da noi (le chiavi arrivano da licenses.json, generato da npm run crediti)
  'credits.note.jszip': 'Dual license (MIT or GPLv3): PixelTools uses it under the MIT license. It already contains pako and the other small packages listed here.',
  'credits.note.pdfLib': 'Contains code derived from: PDFKit (MIT, © 2014 Devon Govett), base64-arraybuffer (MIT, © 2012 Niklas von Hertzen), XPDF (Apache 2.0, © 1996-2003 Glyph & Cog, LLC), pdf.js (Apache 2.0, © 2012 Mozilla Foundation).',
  'credits.note.pdfjs': 'We use the "legacy" build (works in more browsers), which also contains core-js (see below).',
  'credits.note.coreJs': 'Included inside pdf.js "legacy" (not installed separately).',
  'credits.note.jbig2': 'Reads the JBIG2 images of scanned PDFs (Sign preview). JavaScript version prepared by Mozilla for pdf.js.',
  'credits.note.openjpeg': 'Reads the JPEG 2000 images of PDFs (Sign preview). JavaScript version prepared by Mozilla for pdf.js.',
  'credits.note.foxit': 'Times, Courier, Symbol, ZapfDingbats… for PDFs that don’t include these fonts.',
  'credits.note.liberation': 'Replaces Helvetica/Arial in PDFs that don’t include the font. GPL v2 license with font exception (using them to display a document doesn’t make the document GPL). Distributed unmodified: the original files are at the "Project website" link; project: https://github.com/liberationfonts/liberation-fonts',
  'credits.note.cmap': 'Tables to display Chinese, Japanese and Korean text.',
  'credits.note.pdfjsFiles': ' (files included in pdfjs-dist {version})',
  'credits.name.jbig2': 'JBIG2 decoder (PDFium)',
  'credits.name.foxit': 'Foxit standard fonts (PDFium)',
  'credits.license.liberation': 'GPL-2.0 with font exception',
};
