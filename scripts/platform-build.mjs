// The platform as one static folder (docs/18), for GitHub Pages or any static host:
//   index.html, studio.js, studio.css   the studio (platform/src, React built with esbuild; plan SU.1)
//   studio-remake.js                the studio's chat, in a worker (platform/src/remake.worker.js; plan SU.2)
//   walk/, isle/                    standalone SU.32 trials with independent saves
//   blind.html, blind.js, blind.css  the blind test page a link opens (platform/src/blind.jsx; plan SU.3)
//   studio/data.json                the studio's canvas: the solver runs only with --solve (scripts/studio-data.mjs)
//   studio/designs.json             the design skeletons (src/act/design), for the worker to check a changed game again
//   act/                            the whitebox runtime (glf act bundle, with three.js and Rapier) and the spec generator's words
//   img/                            the pictures of the base and the modules (docs/img/act)
//
//   node scripts/platform-build.mjs <out dir> [--serve [port]]    (--serve: then serve it at http://127.0.0.1:4600)
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { writeDaybreak } from './daybreak.mjs';
import { writeRebuild } from './rebuild.mjs';
import { labAssets } from './lab-assets.mjs';
import { writeBlueprintPair, writeInventions, writeStudioDraft } from './write-sample.mjs';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const out = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--serve') || 'site');
const at = (...p) => path.join(ROOT, ...p);

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(out, { recursive: true });
await fs.copyFile(at('platform/index.html'), path.join(out, 'index.html'));
const developed=JSON.parse(await fs.readFile(at('platform/lab/works/index.json'),'utf8'));
await fs.cp(at('platform/lab'),path.join(out,'lab'),{recursive:true});
if(developed.some(item=>item.measure||item.replay?.sha256)){
  // Small verified records, so a version comparison needn't fetch game bundles.
  const {measureCopies,writeReplays}=await import('./lab-effort.mjs');
  const records=structuredClone(developed);
  measureCopies(records);
  writeReplays(records,path.join(out,'lab/replays'));
  await fs.writeFile(path.join(out,'lab/works/index.json'),JSON.stringify(records));
}
await fs.copyFile(at('scripts/lab-image/player.mjs'),path.join(out,'lab/player.mjs'));
{
  const file=name=>path.join(out,'lab',name);
  const read=name=>fs.readFile(file(name),'utf8');
  const [html,app,trace,player,style]=await Promise.all(['index.html','app.js','trace.js','player.mjs','style.css'].map(read));
  const {page,script}=labAssets({html,app,trace,player,style});
  await fs.writeFile(file('app.js'),script);
  await fs.writeFile(file('index.html'),page);
}
const esbuild = await import('esbuild');
// Recast (nav.js) is not bundled again: the studio and its worker load act/vendor/recast, the copy the game loads
const recast = { name: 'recast', setup: (b) => b.onResolve({ filter: /^recast-navigation(\/generators)?$/ }, () => ({ path: './act/vendor/recast/recast.mjs', external: true })) };
for (const [entry, name] of [['main.jsx', 'studio'], ['blind.jsx', 'blind']]) {
  await esbuild.build({
    entryPoints: [at('platform/src', entry)], bundle: true, format: 'esm', minify: true, outfile: path.join(out, `${name}.js`),
    jsx: 'automatic', loader: { '.woff2': 'file' }, assetNames: 'fonts/[name]', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [recast],
  });
}
await fs.copyFile(at('platform/blind.html'), path.join(out, 'blind.html'));
const { buildWalk } = await import('./walk-build.mjs');
await buildWalk(path.join(out, 'walk/index.html'));
const { buildIsle } = await import('./isle-build.mjs');
await buildIsle(path.join(out, 'isle/index.html'));
// the studio's chat runs in a worker (plan SU.2): the model, the checks and the solver, with Rapier in it
// (Rapier from act/vendor, the copy the game loads: one download, cached for both)
await esbuild.build({
  entryPoints: [at('platform/src/remake.worker.js')], bundle: true, format: 'esm', minify: true, outfile: path.join(out, 'studio-remake.js'), logLevel: 'warning',
  plugins: [{ name: 'rapier', setup: (b) => b.onResolve({ filter: /^@dimforge\/rapier3d-compat$/ }, () => ({ path: './act/vendor/rapier/rapier.mjs', external: true })) }, recast],
});
// three.js and Rapier go in the folder too (not --cdn): the site then needs no host but its own, which
// matters where cdn.jsdelivr.net is slow or blocked (mainland China)
const r = spawnSync(process.execPath, [at('scripts/act-bundle.mjs'), path.join(out, 'act')], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);
writeDaybreak(out);
await writeRebuild(out);
await writeBlueprintPair(out, 'nightwatch', 'lostfound', 'SU.64');
// Only publication knows which outputs are on display. This list never
// enters the studio worker or the first-generation conversation.
const records = {
  'invent-h':JSON.parse(await fs.readFile(at('docs/data/acceptance/discovery/desktop5.json'),'utf8')),
  'invent-g':JSON.parse(await fs.readFile(at('docs/data/acceptance/discovery/desktop4.json'),'utf8')),
  'invent-e':JSON.parse(await fs.readFile(at('docs/data/acceptance/discovery/desktop3.json'),'utf8')),
  'invent-d':JSON.parse(await fs.readFile(at('docs/data/acceptance/discovery/desktop2.json'),'utf8')),
  'invent-c':JSON.parse(await fs.readFile(at('docs/data/acceptance/discovery/round15.json'),'utf8')),
};
for (const [id,round] of Object.entries({'invent-b':'round13','invent-a':'round8'})) {
  records[id]=JSON.parse(await fs.readFile(at('docs/data/acceptance/inventions',round+'.json'),'utf8'));
}
const inventions = await writeInventions(out,records);
inventions.splice(2,0,await writeStudioDraft(out,'invent-f',JSON.parse(await fs.readFile(at('docs/data/acceptance/discovery/studio2.json'),'utf8'))));
// A query on main.js alone does not version its static imports. Keep the vendor
// import maps, and ship first-party modules together for each browser entry.
await esbuild.build({
  entryPoints: ['main', 'preview'].map((name) => at(`src/act/${name}.js`)),
  outdir: path.join(out, 'act'), bundle: true, format: 'esm', packages: 'external', logLevel: 'warning',
});
await fs.copyFile(at('platform/src/launch.js'), path.join(out, 'act/launch.js'));
for (const page of ['index.html', 'blind.html', 'act/index.html', 'act/preview.html']) {
  const file = path.join(out, page);
  const html = await fs.readFile(file, 'utf8');
  // (every stylesheet goes through the loader, in the page's order: a later one is written to lie over an earlier one)
  const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)];
  const module = html.match(/<script type="module" src="([^"]+)"><\/script>/);
  if (!module) throw new Error(`${page}: missing entry module`);
  const loader = page.startsWith('act/') ? 'launch.js' : 'act/launch.js';
  const tag = `<script src="${loader}" data-entry="${module[1]}"${styles.length ? ` data-style="${styles.map((s) => s[1]).join(' ')}"` : ''}></script>`;
  await fs.writeFile(file, html.replace(/<link data-player [^>]+>/,'').replace(/<link rel="stylesheet" href="[^"]+">/g, '').replace(module[0], tag));
}
await fs.copyFile(at('src/act/specgen.js'), path.join(out, 'act/specgen.js'));
await fs.cp(at('docs/img/act'), path.join(out, 'img'), { recursive: true });

// Preview builds skip progression checks. Cache explicit solver runs only.
{
  const crypto = await import('node:crypto');
  const h = crypto.createHash('sha1');
  const walk = async (d) => { for (const e of (await fs.readdir(d, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) { const p = path.join(d, e.name); if (e.isDirectory()) await walk(p); else if (/\.(js|json|mjs)$/.test(e.name)) h.update(p).update(await fs.readFile(p)); } };
  await walk(at('src/act')); h.update(await fs.readFile(at('scripts/studio-data.mjs'))); for (const f of ['project.js', 'entries.js', 'ideas.js']) h.update(await fs.readFile(at('platform/src', f)));
  h.update(JSON.stringify((await fs.readdir(at('docs/img/act'))).sort()));
  const cache = at(`node_modules/.cache/studio/${h.digest('hex')}.json`);
  const { studioData, forPublication, DESIGNS } = await import('./studio-data.mjs');
  const solve = args.includes('--solve') && !args.includes('--fast');
  let text = solve && await fs.readFile(cache, 'utf8').catch(() => null);
  if (!text) {
    if (solve) console.log('studio: checking routes…');
    const { projects, deck } = await studioData({ solve });
    text = JSON.stringify({ projects, deck });
    if (solve) { await fs.mkdir(path.dirname(cache), { recursive: true }); await fs.writeFile(cache, text); }
  }
  // The cache describes the games. A clean build after a commit can have the
  // exact same games as a dirty preview. Stamp both pages with this build.
  const stamp = path.join(out, 'act/build.json');
  const { data, build } = forPublication(JSON.parse(text), JSON.parse(await fs.readFile(stamp, 'utf8')));
  await fs.writeFile(stamp, JSON.stringify(build, null, 2) + '\n');
  await fs.mkdir(path.join(out, 'studio'), { recursive: true });
  await fs.writeFile(path.join(out, 'studio/data.json'), JSON.stringify({...data,inventions,developed}));
  await fs.writeFile(path.join(out, 'studio/designs.json'), JSON.stringify(DESIGNS));
  // the base, list by list (SU.5): fast, so made every time
  const { baseData } = await import('./base-data.mjs');
  await fs.writeFile(path.join(out, 'studio/base.json'), JSON.stringify(baseData()));
}
console.log(`platform: ${out}`);

if (args.includes('--serve')) {
  const port = Number(args[args.indexOf('--serve') + 1]) || 4600;
  const types = { '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
  http.createServer(async (req, res) => {
    let p = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(out)) { res.writeHead(403).end(); return; }
    try { if ((await fs.stat(p)).isDirectory()) p = path.join(p, 'index.html'); res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }).end(await fs.readFile(p)); } catch { res.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
}
