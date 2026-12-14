// Registry of game families. A wish is built by one family:
//   openworld    a big 3D world to live in, no task list (the default)
//   adventure3d  a small 3D action-adventure with objectives, a new system per wish
//   grid         small top-down grid games (the phase-0 family)
// Picking a family from the wish text is a later step (docs/07 section 6);
// a wish goes to the family it names or to the default.
import * as grid from './grid/index.js';
import * as adventure3d from './adventure3d/index.js';
import * as openworld from './openworld/index.js';
import { GlfError } from '../core/util.js';

const FAMILIES = { openworld, adventure3d, grid };
export const DEFAULT_FAMILY = 'openworld';

export function getFamily(name = DEFAULT_FAMILY) {
  const f = FAMILIES[name];
  if (!f) throw new GlfError('UNKNOWN_FAMILY', `unknown game family "${name}" (known: ${Object.keys(FAMILIES).join(', ')})`);
  return f;
}

/** For people: id, label, description and example wishes ({ label?, text }) of every family, default first. */
export function listFamilies() {
  const all = Object.values(FAMILIES).map((f) => ({ id: f.id, label: f.label, description: f.description, examples: f.examples || [], default: f.id === DEFAULT_FAMILY }));
  return all.sort((a, b) => Number(b.default) - Number(a.default));
}

// (wishText, asked) -> family id: the one asked for, else the default
export function pickFamily(text, asked) {
  if (asked) return getFamily(asked).id;
  return DEFAULT_FAMILY;
}
