// Clothes stands (level.rack = [{ set, at: [x, z], yaw }]): F at one puts the whole set on, F again puts the old clothes
// back. What is on is `outfit` ({ head, body, legs }: outfits.js); the page's panel mixes the pieces. Looks only: nothing
// here is read by the fight or the body.
import { OUTFITS, tidyOutfit, wholeOutfit, outfitKey } from './outfits.js';

export const RACK = { reach: 1.7, tall: 2.15 };
const named = (id) => OUTFITS.find((o) => o.id === id);
/** What is wrong with a level's stands, in the maker's words. */
export function checkRack(list) {
  if (!Array.isArray(list)) return ['衣架要写成一排'];
  return list.flatMap((s, i) => [
    ...(named(s?.set) ? [] : [`第 ${i + 1} 个衣架：没有叫 ${s?.set} 的衣服`]),
    ...(Array.isArray(s?.at) && s.at.length === 2 && s.at.every(Number.isFinite) ? [] : [`第 ${i + 1} 个衣架没写放在哪`]),
  ]);
}

export function createRack({ level, hero }) {
  const events = [], stands = level.rack.map((s) => ({ ...s, y: level.groundAt?.(s.at[0], s.at[1]) ?? 0 }));
  let choice = tidyOutfit(null);
  const far = (s) => Math.hypot(s.at[0] - hero.feet[0], s.at[1] - hero.feet[2]);
  const near = () => { const s = stands.reduce((a, b) => (far(b) < far(a) ? b : a)); return far(s) < RACK.reach ? s : null; };
  const on = (s) => outfitKey(choice) === outfitKey(wholeOutfit(s.set));
  return {
    events, stands,
    get outfit() { return choice; },
    put(next) { choice = tidyOutfit(next); return choice; },
    step(dt, intent = {}) {
      events.length = 0;
      const s = intent.talkPressed && near();
      if (!s) return;
      const set = on(s) ? 'own' : s.set;
      choice = wholeOutfit(set); events.push({ type: 'dressed', set, text: `换上${named(set).name}这一身` });
    },
    reach() { const s = near(); return s ? far(s) : Infinity; },
    act() { const s = near(); return s && (on(s) ? '换回旅人' : `换上${named(s.set).name}`); },
    spot() { const s = near(); return s && { at: [s.at[0], s.y, s.at[1]], h: RACK.tall }; },
    text() { return ''; },
    readout() { return { ...choice }; },
    reset() {},
  };
}
