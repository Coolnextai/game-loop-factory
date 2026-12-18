// Observe published works and hand-built controls under the same inputs.
// Developer evidence only. Never score a wish or reject a work by these numbers.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import R from '@dimforge/rapier3d-compat';
import { blindGame, readBlind } from '../platform/src/versions.js';
import { parseWork } from '../platform/src/works.js';
import { configOf, COMPONENTS } from '../src/act/config.js';
import { FIRST_EXAMPLE } from '../src/act/first-example.js';
import { firstMap, firstUses } from '../src/act/first-layout.js';
import { partsOf, withParts } from '../src/act/parts.js';
import { stageOf } from '../src/act/stage.js';
import { apply } from '../src/act/remake.js';
import { actorsForMap, MAP_RADIUS } from '../src/act/mapview.js';
import { PETS } from '../src/act/crew.js';
import { CATCH } from '../src/act/mods/catch.js';
import { makeScene, run } from '../src/act/sim.js';

const round = (n) => +n.toFixed(2);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const press = (sc) => run(sc, 0.2, (t) => ({ talk: t > 0.04 && t < 0.08 }));
const events = (trace) => trace.flatMap((frame) => frame.mods || []);
export const sample = (name) => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + name + '.json', import.meta.url)));

export async function windVersions() {
  // No copied fixture. Verify both stamps and replay each real edit in order.
  const doc = fs.readFileSync(new URL('../docs/18-玩法工坊.md', import.meta.url), 'utf8');
  const link = doc.match(/^\[三丘盲测\]: (https:.+)$/mu)?.[1];
  const body = await readBlind(new URL(link).hash);
  if (body.why) throw new Error(body.why);
  const first = await blindGame(body, 'a'); const last = await blindGame(body, 'b');
  if (first.why || last.why) throw new Error(first.why || last.why);
  const games = [first.game];
  for (const changes of body.b) {
    const next = apply(first.game.camp.name, games.at(-1), changes);
    if (next.why) throw new Error(next.why);
    games.push(next.game);
  }
  if (JSON.stringify(last.game) !== JSON.stringify(games.at(-1))) throw new Error('逐次追改和盲测终版不一致');
  return games;
}

// Distinguish "shares this validator" from "can be authored some other way".
// The latter requires an actual write/read probe. A stage existing proves no behaviour.
export function inventory(game) {
  const name = game.camp.name;
  const editable = configOf(name, game);
  const parts = partsOf(name, game).map(({ id, state, components, stage }) => {
    const show = stage && stageOf(id, [game.camp, ...Object.values(game.dungeons || {})]);
    return { id, state, components, stage, opened: !!show?.spec, why: show?.none,
      wild: show?.spec?.pieces.filter((x) => x.pet).length };
  });
  const fields = COMPONENTS.flatMap((c) => {
    const entries = editable.find((x) => x.id === c.id)?.entries || [];
    const owners = parts.filter((p) => p.components.includes(c.id)).map((p) => p.id);
    return c.fields.map((f) => ({ field: c.id + '.' + f.k, owners, sharedWithFirst: firstUses(f),
      editable: entries.filter((e) => e.fields.includes(f.k)).map((e) => e.id) }));
  });
  return { parts, fields };
}

export function firstProbes() {
  const probe = (write, read) => {
    const draft = structuredClone(FIRST_EXAMPLE);
    write(draft);
    try { return { value: read(firstMap(draft)) }; } catch (e) { return { why: e.message }; }
  };
  return {
    terrain: probe((x) => { x.terrain.size = [74, 78]; }, (s) => s.pieces.find((p) => p.kind === 'terrain').size),
    behave: probe((x) => { x.partners[1].behave = 'wanderer'; }, (s) => s.pieces.find((p) => p.id === 'wild-kind2').behave),
    sight: probe((x) => { x.pets.sight = 7; }, (s) => s.pets.sight),
    speed: probe((x) => { x.partners[1].speed = 6; }, (s) => s.pets.kinds.kind2.speed),
    damage: probe((x) => { x.partners[0].skills[0].dmg = 5; }, (s) => s.pets.kinds.kind1.skills[0].dmg),
    gap: probe((x) => { x.gap = 12; }, (s) => s.waves.gap),
  };
}

function trial(spec, observe, options) {
  const sc = makeScene(R, spec, { combat: true, ...options });
  try { return observe(sc); } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
}

// Measure horizontal travel, not animation. A straight sprint is a lower bound
// on distance/time on level ground. It says nothing about path accessibility.
export function opening(spec, seconds = 12) {
  return trial(spec, (sc) => {
    const crew = mod(sc, 'pets'); const wild = sc.cb.foes.filter((f) => f.pet && !f.gone);
    const intro = run(sc, 0.1);
    const hero = sc.ch.feet;
    const map = actorsForMap(sc.cb, hero);
    const start = wild.map((f) => ({ id: f.id, name: f.name, asleep: !!f.asleep,
      metres: round(distance(hero, f.ch.feet)), sprintSeconds: round(distance(hero, f.ch.feet) / sc.ch.T.sprint),
      marked: map.some((m) => m.wild && m.at === f.ch.feet), travelled: 0 }));
    const out = { title: spec.title, plays: spec.plays, terrain: spec.pieces.find((p) => p.kind === 'terrain')?.size,
      sprint: sc.ch.T.sprint, mapRadius: MAP_RADIUS, seconds, wild: start, next: events(intro).map((e) => e.text).filter(Boolean) };
    if (crew) {
      out.sight = spec.pets.sight ?? PETS.sight; out.reach = CATCH.reach;
      out.seen = crew.readout().seen;
      crew.open(); out.book = crew.choice()?.options.map(({ name, text }) => ({ name, text })); crew.cancel();
    }
    for (let i = 0; i < seconds * 2; i++) {
      const from = wild.map((f) => [...f.ch.feet]);
      run(sc, 0.5);
      wild.forEach((f, j) => { start[j].travelled += distance(from[j], f.ch.feet); });
    }
    for (const f of start) f.travelled = round(f.travelled);
    return out;
  });
}

// Reproduce one strategy. No teleportation, scripted damage or edited state.
// Record the distinction between feedback on the spot and a description several clicks away.
export function recruitTrial(spec, targetId, { waitOut = false, seconds = 30 } = {}) {
  return trial(spec, (sc) => {
    const crew = mod(sc, 'pets'); const roster = () => crew.readout().roster;
    const caught = (r) => events(r).find((e) => e.type === 'caught')?.text;
    const out = { first: caught(press(sc)), atSpawn: roster().length, targets: crew.targets().map((x) => x.id) };
    const r = roster()[0];
    if (r) {
      out.immediate = crew.choice()?.title || null;
      crew.open();
      const i = crew.choice().options.findIndex((o) => o.name.startsWith(r.name));
      if (i >= 0) {
        crew.choose(i); const info = crew.choice();
        out.details = { title: info.title, choices: info.options.map((o) => [o.name, o.text]) };
      }
      crew.cancel();
    }
    const f = sc.cb.foes.find((a) => a.pet && !a.gone && a.id === targetId);
    if (!f) return out;
    if (r) out.focus = crew.focus(r.id, f.id);
    let hit = 0;
    for (let i = 0; i < seconds * 4 && !f.gone; i++) {
      const tr = run(sc, 0.25, (t, ch) => {
        const x = f.ch.feet[0] - ch.feet[0]; const z = f.ch.feet[2] - ch.feet[2]; const d = Math.hypot(x, z);
        const ready = f.dazed > 0 || f.asleep;
        return { move: d > 1.15 ? [x / d, z / d] : [0, 0], sprint: true, camYaw: Math.atan2(x, z),
          talk: !waitOut && ready && d < CATCH.reach - 0.2 && t < 0.1, attack: !ready && d < 1.9 && t < 0.1 };
      });
      hit += events(tr).filter((e) => e.type === 'skill' && e.to === f.id && e.dmg > 0).length;
      if (f.dazed > 0 && !out.dazedAt) out.dazedAt = round(sc.cb.time);
      if (waitOut && out.dazedAt) {
        run(sc, f.dazed + 0.2); out.recovered = !f.gone && f.dazed <= 0 && f.hp > 0;
        break;
      }
      if (caught(tr)) out.joined = caught(tr);
    }
    return { ...out, hit, seconds: round(sc.cb.time), roster: roster().map((a) => a.name) };
  });
}

export function earlyAttempt(spec, id) {
  // Isolate the interaction from the trip and say so. Same level, awake animal.
  const [x, y, z] = spec.pieces.find((p) => p.id === id).at;
  return trial(spec, (sc) => events(press(sc)).find((e) => e.mod === 'catch'), { at: [x, y, z - 1.3] });
}

export function guardTrial(spec, strategy) {
  const s = ['alone', 'towers'].includes(strategy) ? withParts(spec, { pets: false }) : spec;
  return trial(s, (sc) => {
    const pets = mod(sc, 'pets'); const waves = mod(sc, 'waves'); const line = mod(sc, 'line');
    if (pets) {
      press(sc);
      if (!pets.equip('bank', 'snow') || !line.station('bank', 'east')) throw new Error('驻守未生效');
      if (strategy === 'recall' && !pets.recall('bank')) throw new Error('召回失败');
    } else run(sc, 0.2);
    if (['both', 'towers'].includes(strategy) && (!line.build('west', 'reed') || !line.build('home', 'reed'))) throw new Error('建塔失败');
    if (!waves.call()) throw new Error('无法开战');
    const result = { strategy, spent: spec.start.gold - sc.world.state.wallet.gold };
    for (let i = 1; i <= 80 && !line.lost && !waves.held; i++) {
      const tr = run(sc, 1);
      if (!result.firstHit && events(tr).some((e) => e.by === 'ally:bank' && e.dmg > 0)) result.firstHit = i;
      if (i === 20) result.guardAt20 = line.readout().guard.hp;
      result.seconds = i;
    }
    return { ...result, guard: line.readout().guard.hp, held: waves.held, lost: line.lost, saved: sc.plays.canSave };
  });
}

export async function audit() {
  const games = await windVersions(); const original = games[0];
  const edit = apply(original.camp.name, original, [{ op: 'set', of: 'foe', id: 'kind2', k: 'behave', v: 'wanderer' }]);
  if (edit.why) throw new Error(edit.why);
  return { inventory: inventory(original), first: firstProbes(),
    versions: games.map(({ camp }) => ({ opening: opening(camp), recruit: recruitTrial(camp, 'wild-kind2') })),
    changed: opening(edit.game.camp), early: earlyAttempt(original.camp, 'wild-kind2'),
    missed: recruitTrial(original.camp, 'wild-kind2', { waitOut: true }),
    solo: ['grove', 'snowpost'].map((id) => opening(sample(id))),
    fusion: ['alone', 'station', 'recall', 'both', 'towers'].map((strategy) => guardTrial(sample('beacon'), strategy)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await R.init();
  const work = process.argv[2];
  if (work) {
    const { game, why } = parseWork(fs.readFileSync(work, 'utf8'));
    if (why) throw new Error(why);
    console.log(JSON.stringify({ inventory: inventory(game), opening: opening(game.camp) }, null, 2));
  } else console.log(JSON.stringify(await audit(), null, 2));
}
