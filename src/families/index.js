// Registry of game families. A wish is built by one family:
//   adventure3d  3D action-adventure, a new system per wish (the default)
//   grid         small top-down grid games (the phase-0 family)
// Picking a family from the wish text is a later step (docs/07 section 6);
// a wish goes to the family it names or to the default.
import * as grid from './grid/index.js';
import * as adventure3d from './adventure3d/index.js';
import { GlfError } from '../core/util.js';

const FAMILIES = { adventure3d, grid };
export const DEFAULT_FAMILY = 'adventure3d';

export function getFamily(name = DEFAULT_FAMILY) {
  const f = FAMILIES[name];
  if (!f) throw new GlfError('UNKNOWN_FAMILY', `unknown game family "${name}" (known: ${Object.keys(FAMILIES).join(', ')})`);
  return f;
}

export function listFamilies() {
  return Object.values(FAMILIES).map((f) => ({ id: f.id, label: f.label, description: f.description }));
}

// (wishText, asked) -> family id: the one asked for, else the default
export function pickFamily(text, asked) {
  if (asked) return getFamily(asked).id;
  return DEFAULT_FAMILY;
}
