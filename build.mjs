// Baut die eigenständigen Seiten: index.html (Lichtschlinge) und turnier.html (Turnier 1:1)
import { readFileSync, writeFileSync } from 'node:fs';
const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');

function page(srcFile, scripts, outFile) {
  let src = read(srcFile);
  for (const name of scripts) {
    const tag = `<script src="${name}"></script>`;
    if (!src.includes(tag)) throw new Error(name + '-Einbindung fehlt in ' + srcFile);
    src = src.replace(tag, () => '<script>\n' + read('./src/' + name) + '</script>');
  }
  const cut = src.indexOf('</style>') + 8;
  const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${src.slice(0, cut)}
</head>
<body>${src.slice(cut)}</body>
</html>
`;
  writeFileSync(new URL(outFile, import.meta.url), html);
  console.log(outFile.slice(2), 'geschrieben', html.length, 'Bytes');
}

page('./src/lichtschlinge.html', ['sim.js'], './index.html');
page('./src/turnier.html', ['turnier-spiele.js'], './turnier.html');
