// Gameplay modules: data in a level plus a little code, hooked onto the base
// (the hero, the fight, the mechanisms) through step(dt) and their events.
// Each has its own tests and a small level that proves it (levels/mod-<id>.json);
// none is in the test field, which proves the base's atomic abilities only
// (docs/14 §8, docs/16, docs/17).
//
// A module: { id, name, level, uses(level), create({ phys, level, hero, combat, mechs }) }
// and what create returns: { step(dt), reset(), events, readout(), text() }.
import { MOD as tide } from './tide.js';

export const MODS = [tide];

/** The modules this level uses, made for this scene. */
export function createMods(ctx) {
  return MODS.filter((m) => m.uses(ctx.level)).map((m) => ({ id: m.id, name: m.name, ...m.create(ctx) }));
}
