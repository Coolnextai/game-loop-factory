// The platform as one static folder (docs/18), for GitHub Pages or any static host:
//   index.html, app.js, style.css   the home page (platform/)
//   act/                            the whitebox runtime (glf act bundle, with three.js and Rapier) and the spec generator's words
//   img/                            the pictures of the base and the modules (docs/img/act)
//   gen/examples.json               the recorded generations (docs/data/rogue/run1), every round kept
//
//   node scripts/platform-build.mjs <out dir> [--serve [port]]    (--serve: then serve it at http://127.0.0.1:4600)
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const out = path.resolve(args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--serve') || 'site');
const at = (...p) => path.join(ROOT, ...p);

await fs.rm(out, { recursive: true, force: true });
await fs.cp(at('platform'), out, { recursive: true });
// three.js and Rapier go in the folder too (not --cdn): the site then needs no host but its own, which
// matters where cdn.jsdelivr.net is slow or blocked (mainland China)
const r = spawnSync(process.execPath, [at('scripts/act-bundle.mjs'), path.join(out, 'act')], { stdio: 'inherit' });
if (r.status !== 0) process.exit(r.status || 1);
await fs.copyFile(at('src/act/specgen.js'), path.join(out, 'act/specgen.js'));
await fs.cp(at('docs/img/act'), path.join(out, 'img'), { recursive: true });

const runDir = at('docs/data/rogue/run1'); // the roguelike dungeons DeepSeek wrote (docs/19 2.3)
const recs = [];
for (const f of (await fs.readdir(runDir)).sort()) {
  if (!f.endsWith('.json') || f === 'summary.json') continue;
  const rec = JSON.parse(await fs.readFile(path.join(runDir, f), 'utf8'));
  const last = rec.rounds.filter((x) => x.answer).at(-1);
  recs.push({
    id: rec.id, wish: rec.wish, ok: rec.ok, plan: rec.plan, states: rec.states,
    rounds: rec.rounds.map((x) => ({ secs: x.secs, cost: x.cost, stage: x.stage || 'error', problems: x.problems, error: x.error })),
    dungeon: last?.answer.dungeon, expressed: last?.answer.expressed, unexpressed: last?.answer.unexpressed,
  });
}
await fs.mkdir(path.join(out, 'gen'), { recursive: true });
await fs.writeFile(path.join(out, 'gen/examples.json'), JSON.stringify(recs));
console.log(`platform: ${out} (${recs.length} recorded generations)`);

if (args.includes('--serve')) {
  const port = Number(args[args.indexOf('--serve') + 1]) || 4600;
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
  http.createServer(async (req, res) => {
    let p = path.join(out, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(out)) { res.writeHead(403).end(); return; }
    try { if ((await fs.stat(p)).isDirectory()) p = path.join(p, 'index.html'); res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }).end(await fs.readFile(p)); } catch { res.writeHead(404).end(); }
  }).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
}
