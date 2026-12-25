// What the studio's 底座 page shows (plan SU.5): every list of the base, read from the lists themselves
// (platform/src/base.js) with the levels that use them. scripts/platform-build.mjs writes it as studio/base.json.
//   node scripts/base-data.mjs [out.json]
import { configOf } from '../src/act/config.js';
import fs from 'node:fs';
import { BUTTONS, ACTIONS, FLAGS, checkActions } from '../src/act/actions.js';
import { BODIES, checkBodies } from '../src/act/bodies.js';
import { WEAPONS, FOES } from '../src/act/combat.js';
import { MOVES, PHASE_NAMES } from '../src/act/moves.js';
import { LOOKS, SOCKETS, checkLooks } from '../src/act/looks.js';
import { PROPS } from '../src/act/props.js';
import { MODS } from '../src/act/mods/index.js';
import { TRIES } from '../src/act/tries.js';
import { buildLevel } from '../src/act/level.js';
import { baseCatalog } from '../platform/src/base.js';

const ROOT = new URL('..', import.meta.url);
const text = (p) => fs.readFileSync(new URL(p, ROOT), 'utf8');
const read = (p) => JSON.parse(text(p));
// the files the game's screens are drawn by (SU.8 turns them into a skin)
export const UI_FILES = ['src/act/hud.js', 'src/act/ui.js', 'src/act/panel.js', 'src/act/mapview.js', 'src/act/style.css', 'src/act/skin.css'];

export function baseData() {
  const lib = read('src/act/anim/ual.json');
  const clips = Object.entries(lib.clips).map(([name, c]) => ({ name, dur: c.dur, frames: c.frames }));
  const dir = new URL('src/act/levels/', ROOT);
  const levels = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().map((f) => {
    const spec = read(`src/act/levels/${f}`);
    let built = null; try { if (spec.pieces) built = buildLevel(spec); } catch { /* a dungeon's rooms: no modules there */ }
    return { file: f, title: spec.title || spec.name || f.replace(/\.json$/, ''), spec, built };
  });
  const items = levels.flatMap((l) => l.spec.items || []);
  const code = Object.fromEntries(fs.readdirSync(new URL('src/act/', ROOT)).filter((f) => f.endsWith('.js')).map((f) => [f, text(`src/act/${f}`)]));
  const cat = baseCatalog({
    actions: ACTIONS, buttons: BUTTONS, flags: FLAGS, bodies: BODIES, weapons: WEAPONS, foes: FOES, moves: MOVES, phaseNames: PHASE_NAMES,
    looks: LOOKS, sockets: SOCKETS, props: PROPS, manifest: read('src/act/assets/manifest.json'), mods: MODS,
    clips, clipSource: lib.source, levels, code, tries: TRIES,
    ui: Object.fromEntries(UI_FILES.map((f) => [f.replace('src/act/', ''), text(f)])),
    checks: { actions: checkActions(), bodies: checkBodies(BODIES, clips.map((c) => c.name)), looks: checkLooks(items, WEAPONS) },
  });
  // what of the base's entries can be set, and their defaults, from the components' own declarations (SU.12)
  cat.config = configOf('base', null);
  return cat;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const data = baseData();
  const out = process.argv[2];
  if (out) fs.writeFileSync(out, JSON.stringify(data));
  for (const L of data.lists) console.log(`${L.name}：${L.counts.rows} 条，${L.counts.standin} 条顶替/缺，${L.counts.unused} 条没用上，${L.counts.issues} 个问题`);
}
