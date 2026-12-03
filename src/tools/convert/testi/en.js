/* Converti & Comprimi — testi in INGLESE (lingua principale).
   Parole come le grandi app (iLoveIMG, Squoosh, TinyPNG): "Convert to", "Quality", "Download all".
   Ogni frase nuova va scritta qui E in it.js, poi: npm run testi */
export default {
  'convert.heading': 'Image Converter & Compressor',
  'convert.subtitle': 'Choose the output format, the quality and (if you like) a maximum size.',
  'convert.drop.title': 'Drop your images here',
  'convert.drop.text': 'or click to choose them',
  'convert.list.empty': 'No images added yet.',
  'convert.list.label': 'Images to convert',
  'convert.format': 'Convert to',
  'convert.webpUnsupported': ' (not supported by this browser)',
  'convert.quality': 'Quality:',
  'convert.maxSide': 'Max longest side (px)',
  'convert.maxSide.placeholder': 'Original',
  'convert.hint': 'PNG is lossless: quality doesn’t apply. To make files much smaller, use JPG or WebP.',
  'convert.clear': 'Clear',
  'convert.run': 'Convert',
  'convert.results': 'Results',
  'convert.download': 'Download',
  'convert.zip': 'Download all (.zip)',
  'convert.skipped': { one: '⚠ {n} file skipped: it isn’t an image.', other: '⚠ {n} files skipped: they aren’t images.' },
  'convert.progress': 'Converting {i}/{total}: {name}…',
  'convert.done': { one: '✔ {n} image: {before} → {after}', other: '✔ {n} images: {before} → {after}' },
  'convert.noSaving': ' (no savings: try a different format or quality)',
  'convert.fallback': ' ⚠ Your browser doesn’t support the chosen format: PNG was used instead.',
  'convert.zipName': 'converted-images.zip',
};
