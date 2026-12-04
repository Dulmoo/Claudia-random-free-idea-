// Baut aus dem Quellcode EINE einzige, eigenständige HTML-Datei: dist/murmelwerk.html
// (esbuild bündelt und minimiert JS und CSS, beides wird inline in die Seite geschrieben).
// Aufruf: `npm run build`

import { build, transform } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = join(root, 'dist');

export async function buildSingleFile() {
  const js = await build({
    entryPoints: [join(root, 'src/main.js')],
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    write: false,
  });
  const code = js.outputFiles[0].text.replaceAll('</script', '<\\/script');
  const css = (await transform(await readFile(join(root, 'css/style.css'), 'utf8'), { loader: 'css', minify: true })).code;

  let html = await readFile(join(root, 'index.html'), 'utf8');
  const linkTag = '<link rel="stylesheet" href="css/style.css">';
  const scriptTag = '<script type="module" src="src/main.js"></script>';
  if (!html.includes(linkTag) || !html.includes(scriptTag)) throw new Error('index.html enthält die erwarteten Einbindungen nicht.');
  html = html.replace(linkTag, () => `<style>${css}</style>`).replace(scriptTag, () => `<script type="module">${code}</script>`);

  await mkdir(out, { recursive: true });
  const file = join(out, 'murmelwerk.html');
  await writeFile(file, html);
  return { file, bytes: Buffer.byteLength(html) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { file, bytes } = await buildSingleFile();
  console.log(`✔ ${file} (${(bytes / 1024).toFixed(1)} KB) – eine Datei, keine Abhängigkeiten, läuft auch per Doppelklick (file://).`);
}
