// Copies the whitebox runtime into one folder of static files that any static
// host can serve as it is (no glf, no node_modules): the page, the modules it
// imports, the levels, and three.js and Rapier with their licences.
//   node scripts/act-bundle.mjs <out dir> [--cdn] [--start=<level>]
// --cdn leaves three.js and Rapier out and loads the same versions from jsDelivr
// instead, for hosts that allow it (a claude.ai artifact does).
// --start=<level> writes the level the page opens with (no #level= in its address) into build.json
// The Rapier build inlines its WebAssembly: the host must allow 'wasm-unsafe-eval'.
// build.json says which commit it is (the page shows it), and whether the working
// tree had changes on top of it.
import fs from 'node:fs/promises';
import { compactPlayer } from './pack-act.mjs';
import { recastModule } from '../src/act/serve.js';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'act');
const args = process.argv.slice(2);
const start = args.find((a) => a.startsWith('--start='))?.slice(8) || null; // --start=harbor: the level the page opens with
const out = path.resolve(args.find((a) => !a.startsWith('--')) || 'act-bundle');
const cdn = args.includes('--cdn');

// the page's own modules: follow relative imports from main.js (and from preview.js: the studio's 3D preview, SU.7)
const files = new Set(['index.html', 'style.css', 'skin.css', 'preview.html']);
const todo = ['main.js', 'preview.js'];
while (todo.length) {
  const f = todo.pop();
  if (files.has(f)) continue;
  files.add(f);
  const text = await fs.readFile(path.join(SRC, f), 'utf8');
  for (const m of text.matchAll(/^\s*import\s[^'"]*['"](\.\.?\/[^'"]+)['"]/gm)) todo.push(path.normalize(path.join(path.dirname(f), m[1])));
}

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(path.join(out, 'levels'), { recursive: true });
for (const f of files) { await fs.mkdir(path.dirname(path.join(out, f)), { recursive: true }); await fs.copyFile(path.join(SRC, f), path.join(out, f)); }
for (const dir of ['levels', 'anim', 'assets']) {
  await fs.mkdir(path.join(out, dir), { recursive: true });
  for (const f of await fs.readdir(path.join(SRC, dir))) {
    if (dir === 'levels' && f === 'poses.json') continue; // every level (the test field, the dungeons); not the pose sheet's
    if (/\.(json|gltf|glb|bin|png|jpg)$/.test(f)) await fs.copyFile(path.join(SRC, dir, f), path.join(out, dir, f)); // assets: the asset list and its model files (props.js)
  }
}

// Publish comparison data as ordinary, independent levels. No preview mode in the runtime.
const sample = JSON.parse(await fs.readFile(new URL('../docs/data/acceptance/strike-comparison.json', import.meta.url), 'utf8'));
const sourceLevel = JSON.parse(await fs.readFile(path.join(SRC, 'levels', sample.source + '.json'), 'utf8'));
for (const id of ['strike-generated','strike-flight']) {
  const {design,result:{strike},take} = JSON.parse(await fs.readFile(new URL('../docs/data/acceptance/'+id+'.json', import.meta.url), 'utf8'));
  sample.variants[id] = { name:design.title, strikes:{blade:{a1:{...strike, motion:{...strike.motion,take}}}} };
}
// The same bag lets the player swap equipment in the field, without changing
// the camera, level geometry, inventory controls or the source animation files.
const kit = JSON.parse(await fs.readFile(new URL('../docs/data/acceptance/strike-kit.json', import.meta.url), 'utf8'));
const {id:held, name:label, ...armament} = kit.weapon;
const gear = {id:held, name:label, kind:'gear', slot:'weapon', armament};
const equipped = (weapon, spare) => ({ equip:{weapon}, bag:[{item:spare,n:1}] });
const field = {
  items:[...sourceLevel.items,gear], actionSets:{authored:kit.strikes},
  start:equipped(held,'blade'), strikes:{[held]:'authored',blade:sample.variants['strike-generated'].strikes.blade}
};
sample.variants['strike-kit'] = { ...field, name:label };
const group = sample.group;
sample.variants['strike-sweep'] = {
  ...field, name:label+' · 连扫三靶',
  pieces:sourceLevel.pieces.map(p=>Object.hasOwn(group,p.id) ? {...p,at:group[p.id]} : p)
};
sample.variants['strike-same'] = {
  ...field, name:'同套动作 · 更换装备', start:equipped('blade',held),
  strikes:{[held]:'authored',blade:'authored'}
};
for (const [id, patch] of Object.entries(sample.variants)) {
  await fs.writeFile(path.join(out, 'levels', id + '.json'), JSON.stringify({ ...sourceLevel, ...sample.common, ...patch }));
}

const three = path.dirname(require.resolve('three'));
const rapier = path.dirname(require.resolve('@dimforge/rapier3d-compat'));
const version = async (dir) => JSON.parse(await fs.readFile(path.join(dir, '..', 'package.json'), 'utf8')).version;
for (const name of cdn ? ['index.html', 'preview.html'] : []) {
  const page = path.join(out, name);
  const html = (await fs.readFile(page, 'utf8'))
    .replace('./vendor/three/three.module.js', `https://cdn.jsdelivr.net/npm/three@${await version(three)}/build/three.module.js`)
    .replace('./vendor/three-addons/', `https://cdn.jsdelivr.net/npm/three@${await version(three)}/examples/jsm/`)
    .replace('./vendor/rapier/rapier.mjs', `https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@${await version(rapier)}/dist/rapier.mjs`);
  if (html.replaceAll('./vendor/recast/', '').includes('./vendor/')) throw new Error(`${name}: an import still points at ./vendor/`);
  await fs.writeFile(page, html);
}
const vendor = cdn ? [] : [
  [path.join(three, 'three.module.js'), 'vendor/three/three.module.js'],
  [path.join(three, 'three.core.js'), 'vendor/three/three.core.js'],
  [path.join(three, '..', 'LICENSE'), 'vendor/three/LICENSE'],
  // the model loader for the asset slot (props.js), with the two helpers it imports
  [path.join(three, '..', 'examples', 'jsm', 'libs', 'zstddec.module.js'), 'vendor/three-addons/libs/zstddec.module.js'],
  [path.join(three, '..', 'examples', 'jsm', 'loaders', 'GLTFLoader.js'), 'vendor/three-addons/loaders/GLTFLoader.js'],
  [path.join(three, '..', 'examples', 'jsm', 'utils', 'BufferGeometryUtils.js'), 'vendor/three-addons/utils/BufferGeometryUtils.js'],
  [path.join(three, '..', 'examples', 'jsm', 'utils', 'SkeletonUtils.js'), 'vendor/three-addons/utils/SkeletonUtils.js'],
  [path.join(rapier, 'rapier.mjs'), 'vendor/rapier/rapier.mjs'],
  [path.join(rapier, '..', 'LICENSE'), 'vendor/rapier/LICENSE'],
];
for (const [from, to] of vendor) {
  await fs.mkdir(path.dirname(path.join(out, to)), { recursive: true });
  await fs.copyFile(from, path.join(out, to));
}
// Recast and Detour (nav.js, plan SB.3b): its packages made into one module, its WebAssembly inlined (like
// Rapier's), shipped with the page in both kinds of build (the CDN's own builds split it into modules that must
// share one WebAssembly; one file here is the copy the tests ran)
{
  const recast = path.dirname(require.resolve('recast-navigation'));
  await fs.mkdir(path.join(out, 'vendor/recast'), { recursive: true });
  await fs.writeFile(path.join(out, 'vendor/recast/recast.mjs'), await recastModule());
  await fs.copyFile(path.join(recast, 'LICENSE'), path.join(out, 'vendor/recast/LICENSE'));
  vendor.push(['', 'vendor/recast/recast.mjs'], ['', 'vendor/recast/LICENSE']);
}

// which version this is: the page shows it, so feedback names the version it is about
const git = (cmd) => { try { return execSync(`git ${cmd}`, { cwd: SRC, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
const build = {
  commit: git('rev-parse --short HEAD') || 'unknown',
  dirty: git('status --porcelain -- .') !== '',
  date: git('log -1 --format=%cs') || new Date().toISOString().slice(0, 10),
  built: new Date().toISOString(),
  ...(start ? { start } : {}),
};
await fs.writeFile(path.join(out, 'build.json'), `${JSON.stringify(build, null, 2)}\n`);
files.add('build.json');
if (build.dirty) console.log('note: src/act has uncommitted changes; the page shows the version as', `${build.commit}+`);

if (!cdn) {
  for (const file of await compactPlayer(out)) files.add(file);
}
const all = [...files, ...(await fs.readdir(path.join(out, 'levels'))).map((f) => `levels/${f}`), ...vendor.map(([, to]) => to)];
let bytes = 0;
for (const f of all) bytes += (await fs.stat(path.join(out, f))).size;
console.log(`${all.length} files, ${(bytes / 1048576).toFixed(1)} MB in ${out}`);
for (const f of all) console.log(' ', f);
