/* Crea ZIP — testi in INGLESE (lingua principale).
   Parole come le grandi app (WinZip, 7-Zip, iLovePDF): "Add folder", "Compression", "Create ZIP".
   Ogni frase nuova va scritta qui E in it.js, poi: npm run testi */
export default {
  'zip.heading': 'Create ZIP Archive',
  'zip.subtitle': 'Add files or whole folders: the folder structure is kept.',
  'zip.drop.title': 'Drop files or folders here',
  'zip.drop.text': 'or click to choose files',
  'zip.addFolder': '📁 Add folder',
  'zip.summary': { one: '{n} file · {size}', other: '{n} files · {size}' },
  'zip.list.empty': 'No files added yet.',
  'zip.list.label': 'Files to archive',
  'zip.name': 'Archive name',
  'zip.defaultName': 'archive',
  'zip.level': 'Compression:',
  'zip.level.none': '0 (none)',
  'zip.hint': '0 = store only (fastest) · 9 = maximum compression. Photos, videos and PDFs usually don’t get much smaller: they’re already compressed.',
  'zip.clear': 'Clear',
  'zip.run': 'Create ZIP',
  'zip.progress': 'Compressing… {p}%',
  'zip.done': { one: '✔ Archive created: {n} file · {before} → {after}{saved}.', other: '✔ Archive created: {n} files · {before} → {after}{saved}.' },
};
