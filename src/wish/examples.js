// The games kept in the repository to show what a wish makes, playable without a key:
// the ones a model made from one sentence (examples/wishes/<id>/, each with the wish,
// what it cost, the checks and the log of how it was made) and the hand-written
// open-world example the prompts use as a format reference.
//   listExamples()            [{ id, title, family, wish, by, made, controls, version, wishTotal, check }]
//   readExample(id)           that entry plus { dir, events } (dir holds the game's source files)
//   exampleBuild(id, outRoot) a build of it with today's engine and shell (content-addressed, cached)
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, SOURCE_FILES } from '../families/adventure3d/build.js';
import { controlsLine } from '../families/adventure3d/files.js';

const ROOT = fileURLToPath(new URL('../../examples/wishes/', import.meta.url));
const HAND = fileURLToPath(new URL('../families/openworld/example/', import.meta.url));
const ID = /^[a-z][a-z0-9-]{0,40}$/;

async function readJson(file) { return JSON.parse(await fs.readFile(file, 'utf8')); }

async function hand() {
  const d = await readJson(path.join(HAND, 'design.json'));
  return {
    id: 'liaoyuan', title: d.title, family: 'openworld', wish: d.pitch, by: 'hand', made: null,
    controls: controlsLine(d), version: null, wishTotal: null, check: null, dir: HAND, eventsFile: null,
  };
}

async function all() {
  const list = [];
  const names = existsSync(ROOT) ? (await fs.readdir(ROOT)).filter((n) => ID.test(n)).sort() : [];
  for (const n of names) {
    const file = path.join(ROOT, n, 'example.json');
    if (!existsSync(file)) continue;
    const m = await readJson(file);
    list.push({ ...m, id: n, by: m.provider || 'model', dir: path.join(ROOT, n, 'game'), eventsFile: path.join(ROOT, n, 'events.jsonl') });
  }
  // in the order example.json gives (open-world first); the hand-written one last
  list.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id));
  list.push(await hand());
  return list;
}

const strip = ({ dir, eventsFile, order, ...rest }) => rest;

export async function listExamples() {
  return (await all()).map(strip);
}

export async function readExample(id) {
  if (!ID.test(String(id))) return null;
  const e = (await all()).find((x) => x.id === id);
  if (!e) return null;
  let events = [];
  if (e.eventsFile && existsSync(e.eventsFile)) {
    events = (await fs.readFile(e.eventsFile, 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
  }
  return { ...strip(e), dir: e.dir, events };
}

const building = new Map(); // `${outRoot}|${id}` -> Promise<build>
/** Build example id into outRoot/<buildId>/ (once per process; the build itself is content-addressed). */
export function exampleBuild(id, outRoot) {
  const key = `${outRoot}|${id}`;
  if (!building.has(key)) {
    const p = (async () => {
      const e = await readExample(id);
      if (!e) return null;
      const sources = Object.fromEntries(await Promise.all(SOURCE_FILES.map(async (f) => [f, await fs.readFile(path.join(e.dir, f), 'utf8')])));
      return buildGame({ sources, outRoot, origin: { by: e.by, note: `example ${id}` } });
    })();
    p.catch(() => building.delete(key));
    building.set(key, p);
  }
  return building.get(key);
}
