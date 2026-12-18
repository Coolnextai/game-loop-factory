// Gameplay modules: data in a level plus a little code, hooked onto the base
// (the hero, the fight, the mechanisms) through step(dt) and their events.
// Each has its own tests and a section of the test field that proves it there,
// next to the base's atomic abilities and with them (docs/14 §8, docs/17): the
// hook is the hero's from the start there (level give), the tide pool is one
// more pool, the people's yard has a gate only its keeper's key opens.
// intent.point: a place pointed at from above (modes.js), { mod, id }. intent.talkPressed: the talk button (F), for the people module; powerPressed / slowPressed (U / O): the
// hero's great powers (powers.js).
//
// A module: { id, name, uses(level), create({ phys, level, hero, combat, mechs, tune }), config? } (config: what a
// game can set of it, config.js: { about, defaults, fields }, read as tune over the defaults)
// and what create returns: { step(dt, intent), reset(), events, readout(), text(), shapes()?, reach()?, join(mods)? }
// (reach: a module that F works on; stepMods; spot(): where that thing is, { at, h }: the chip floats h over at).
// intent: the buttons a module may use (hook held, hookPressed, hookReleased) and aim ({ from, dir }:
// the line through the crosshair) or aimAt (a point, for the headless player).
// shapes(): what the view draws for it (modview.js): rings, the crosshair's mark, a rope.
import { MOD as tide } from './tide.js';
import { MOD as hook } from './hook.js';
import { MOD as people } from './people.js';
import { MOD as cards } from './cards.js';
import { MOD as things } from './things.js';
import { MOD as raid } from './raid.js';
import { MOD as town } from './town.js';
import { MOD as tricks } from './tricks.js';
import { MOD as storm } from './storm.js';
import { MOD as powers } from './powers.js';
import { MOD as waves } from './waves.js';
import { MOD as catcher } from './catch.js';
import { MOD as life } from './life.js';
import { MOD as line } from './line.js';
import { MOD as grow } from './grow.js';
import { MOD as pets } from './pets.js';
import { createReact } from '../react.js';
import { pointAt } from '../modes.js';

export const MODS = [tide, hook, people, cards, things, raid, town, tricks, storm, powers, waves, catcher, life, pets, line, grow];

/**
 * Steps the modules. F (talkPressed) goes to one module only: the one whose thing is nearest (its
 * reach(): 0 while it has something open, Infinity when nothing of it is in reach), so a merchant by
 * a board, or a chest by an altar, does not open both.
 */
export function stepMods(mods, dt, intent) {
  const to = intent.talkPressed ? fTarget(mods) : null;
  for (const m of mods) m.step(dt, m === to || !intent.talkPressed ? intent : { ...intent, talkPressed: false });
  // a place pointed at from above (modes.js): { mod, id }; after the step, so what it says is heard this step
  if (intent.point) pointAt(mods, intent.point);
}

/** Where the thing F would work on now is, for the key chip over it (ui.js, SQ.1): { at, h } or null. */
export function fSpot(mods) { const m = fTarget(mods); return m?.spot?.() || null; }

/** The module F would go to now (the nearest thing in reach), or null: nothing. */
export function fTarget(mods) {
  let to = null; let best = Infinity;
  for (const m of mods) { const d = m.reach ? m.reach() : Infinity; if (d < best) { best = d; to = m; } }
  return to;
}

/**
 * What F would do now, in a word for the touch button (each module's act(): 开箱, 说话, 买卖…),
 * or null: nothing in reach, so the button hides. The phone and the keyboard reach the same thing.
 */
export function fAction(mods) {
  const m = fTarget(mods);
  return m ? (m.act?.() || '互动') : null;
}

/** The modules this level uses, made for this scene. */
export function createMods(ctx) {
  // the properties and reactions (react.js, SB.1): one per scene, made first and handed to every module, stepped
  // like one (its kegs drawn, its words heard); mods.react reaches it
  const react = ctx.react || createReact({ ...ctx, tune: ctx.tune?.react || {} });
  // a game's own numbers for a module (level.tune[id], config.js) over the module's defaults: its create reads tune
  // Spreading an instance reads its getters just once, freezing e.g. "held" at
  // the start of the night. Keep live state when adding the module's identity.
  const named = (id, name, instance) => Object.defineProperties({ id, name }, Object.getOwnPropertyDescriptors(instance));
  const list = [named('react', '性质和反应', react), ...MODS.filter((m) => m.uses(ctx.level)).map((m) =>
    named(m.id, m.name, m.create({ ...ctx, react, tune: { ...(ctx.level.tune?.[m.id] || {}), ...(ctx.tune?.[m.id] || {}) } })))];
  list.react = react;
  for (const m of list) m.join?.(list); // a module that works with another (mods/grow.js calls the waves early) is handed the scene's
  ctx.world?.provide?.({ blast: (o) => !!react.bomb(o) }); // a consumable's { blast } (rules.js)
  ctx.combat?.syncPoses?.(); // modules may reserve companions at spawn, or bring them back from a save
  return list;
}
