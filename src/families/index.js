// Registry of game families. A wish is built by one family; today there is
// only 'grid'. Picking a family from the wish text is a later step
// (docs/07 section 6); for now every wish goes to the default.
import * as grid from './grid/index.js';
import { GlfError } from '../core/util.js';

const FAMILIES = { grid };
export const DEFAULT_FAMILY = 'grid';

export function getFamily(name = DEFAULT_FAMILY) {
  const f = FAMILIES[name];
  if (!f) throw new GlfError('UNKNOWN_FAMILY', `unknown game family "${name}" (known: ${Object.keys(FAMILIES).join(', ')})`);
  return f;
}

export function listFamilies() {
  return Object.values(FAMILIES).map((f) => ({ id: f.id, label: f.label, description: f.description }));
}

// (wishText) -> family id; ignores the text until there is a second family
export function pickFamily() {
  return DEFAULT_FAMILY;
}
