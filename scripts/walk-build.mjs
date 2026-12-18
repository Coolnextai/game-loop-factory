// Isolated SU.32 trial. One self-contained HTML works on file:// and Pages.
import { build } from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
async function read(file) {
  return (await fs.readFile(path.resolve(root, file), 'utf8')).replaceAll('\r\n', '\n');
}

export const walkPage = () => studyPage('walk');
export async function studyPage(folder) {
  const output = await build({
    absWorkingDir: root, entryPoints: [`platform/${folder}/main.js`], format: 'esm', target: 'es2022',
    bundle: true, write: false, minify: true, legalComments: 'inline',
    plugins: [{ name: 'inventory-only', setup(b) {
      // items -> modifiers -> weapon definitions also imports the nav system.
      // The trials use no runtime navmesh. Skip its eager WASM init.
      b.onResolve({ filter: /^\.\/nav\.js$/ }, (a) => a.importer === path.join(root, 'src/act/combat.js')
        ? { path: path.join(a.resolveDir, a.path), sideEffects: false } : undefined);
    } }],
  });
  const source = output.outputFiles[0].text;
  const css = await read(`platform/${folder}/style.css`);
  const html = (await read(`platform/${folder}/index.html`))
    .replace('/* STYLE */', () => css)
    .replace('/* APP */', () => source.replace(/<\/script/gi, '<\\/script'));
  const license = await read('node_modules/three/LICENSE');
  const body = html + `\n<!--\n${license}\n-->\n`;
  const version = createHash('sha256').update(body).digest('hex').slice(0, 12);
  return { version, body: body.replace('<html lang="zh-CN">', `<html lang="zh-CN" data-version="${version}">`) };
}

export async function buildWalk(file) {
  const { version, body } = await walkPage();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  console.log(`松风渡 ${version} · ${file}`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await buildWalk(path.resolve(process.argv[2] || 'site/walk/index.html'));
}
