#!/usr/bin/env node
// Keep a wish's game in the repository as an example, playable without a key (glf serve, "范例"):
//
//   node scripts/save-example.mjs <wish dir> <example id> [--order N] [--date YYYY-MM-DD]
//
// <wish dir> is ~/.glf/wishes/<wish id> (or the --home the wish ran under). Copies the current
// version's game files (project/game/*) and the wish's events.jsonl into examples/wishes/<example id>/,
// and writes example.json: the wish, the controls, what the version took (model calls, minutes,
// cost), what the whole wish took (failed runs included) and the checks. README.md is for the
// person who played it; a stub is written if there is none. Cloud containers lose ~/.glf, so this
// is how a game worth keeping survives.
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'wishes');
const GAME_FILES = ['design.json', 'world.json', 'logic.js', 'params.json', 'params.schema.json'];

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(`--${k}`); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const order = opt('order');
const date = opt('date');
const [wishDir, id] = args;
if (!wishDir || !id) { console.error('usage: node scripts/save-example.mjs <wish dir> <example id> [--order N] [--date YYYY-MM-DD]'); process.exit(2); }
if (!/^[a-z][a-z0-9-]{0,40}$/.test(id)) { console.error('example id: lowercase letters, digits and dashes, starting with a letter'); process.exit(2); }

const wish = JSON.parse(await fs.readFile(path.join(wishDir, 'wish.json'), 'utf8'));
const v = wish.versions.find((x) => x.v === wish.current);
if (!v) { console.error(`${wish.id} has no finished version (status ${wish.status})`); process.exit(1); }
const events = (await fs.readFile(path.join(wishDir, 'events.jsonl'), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l));

// the events split into jobs at each 'wish' event (create, retry, revise); the version's job is
// the one that ended in its 'ready'
const jobs = [];
for (const e of events) { if (e.type === 'wish' || !jobs.length) jobs.push([]); jobs[jobs.length - 1].push(e); }
const job = jobs.find((j) => j.some((e) => e.type === 'ready' && e.v === v.v)) || jobs[jobs.length - 1];
const usage = (list) => list.filter((e) => e.type === 'usage');
const sum = (list) => Math.round(list.reduce((s, e) => s + (Number(e.cost) || 0), 0) * 100) / 100;
const currency = v.currency || usage(events)[0]?.currency || 'CNY';

const out = path.join(ROOT, id);
await fs.mkdir(path.join(out, 'game'), { recursive: true });
for (const f of GAME_FILES) {
  const src = path.join(wishDir, 'project', 'game', f);
  if (!existsSync(src)) { console.error(`missing ${src}`); process.exit(1); }
  await fs.copyFile(src, path.join(out, 'game', f));
}
await fs.copyFile(path.join(wishDir, 'events.jsonl'), path.join(out, 'events.jsonl'));
const example = {
  ...(order !== null ? { order: Number(order) } : {}),
  id,
  title: v.title,
  family: wish.family,
  wish: wish.text,
  // the sentences that changed it after the first version (glf wish revise), oldest first
  ...(v.v > 1 ? { revisions: wish.versions.filter((x) => x.v > 1 && x.v <= v.v).map((x) => ({ v: x.v, text: x.text })) } : {}),
  made: date || String(v.at || wish.createdAt).slice(0, 10),
  provider: 'deepseek',
  controls: v.controls,
  version: { calls: usage(job).length, seconds: v.seconds, cost: sum(usage(job)), currency },
  wishTotal: { calls: usage(events).length, cost: sum(usage(events)), currency },
  check: v.check,
};
await fs.writeFile(path.join(out, 'example.json'), `${JSON.stringify(example, null, 2)}\n`);
if (!existsSync(path.join(out, 'README.md'))) {
  await fs.writeFile(path.join(out, 'README.md'), `# 《${v.title}》\n\n> 愿望：**${wish.text}**\n\n（试玩之后写：这个世界的规则、怎么做出来的、玩起来怎么样。格式见 examples/wishes/bingchao/README.md。）\n`);
}
console.log(`${out}: 《${v.title}》, this version ${example.version.calls} calls, ${Math.round(v.seconds / 6) / 10} min, ${currency} ${example.version.cost}; the whole wish ${example.wishTotal.calls} calls, ${currency} ${example.wishTotal.cost}`);
