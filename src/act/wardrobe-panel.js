// The panel beside the clothes stands: the whole sets, then head, body and legs each on its own, and a picture that turns.
import { SLOTS, OUTFITS, tidyOutfit, wholeOutfit, outfitKey } from './outfits.js';

export function wardrobePanel({ get, set, draw }) {
  const root = document.createElement('aside'); root.className = 'wardrobe'; root.setAttribute('aria-label', '换衣服');
  const node = (type, cls, text, to = root) => { const n = document.createElement(type); if (cls) n.className = cls; if (text) n.textContent = text; to.append(n); return n; };
  const see = node('button', 'mirror'); see.type = 'button'; see.title = '点一下转身'; see.setAttribute('aria-label', '转身看看');
  const canvas = node('canvas', 'pack-portrait', null, see); node('small', null, '点一下转身', see);
  const rows = node('div', 'rows'), chips = [];
  const row = (title, slot) => {
    const r = node('div', 'row', null, rows); node('b', null, title, r); const list = node('div', null, null, r);
    for (const o of OUTFITS) {
      const b = node('button', null, slot ? o[slot] : o.name, list); b.type = 'button'; b.title = slot ? `${o.name}：${o[slot]}` : o.about;
      b.onclick = () => { set(slot ? { ...get(), [slot]: o.id } : wholeOutfit(o.id)); };
      chips.push([b, () => (slot ? get()[slot] === o.id : outfitKey(get()) === outfitKey(wholeOutfit(o.id)))]);
    }
  };
  row('整套'); for (const [slot, name] of SLOTS) row(name, slot);
  node('p', null, '只换样子，数值不变。换好了去别的分项打一打，衣服会一直穿着。', rows);
  let turn = 0, shown = '';
  const TURNS = [.35, 1.6, Math.PI + .3, -1.3];
  see.onclick = () => { turn = (turn + 1) % TURNS.length; shown = ''; };
  document.body.append(root);
  return {
    root,
    /** Called each frame: `now` is what the figure shows (with its drawing); a picture is taken only when that changed. */
    frame(now) {
      const key = now && now + turn;
      if (key === shown) return;
      shown = key; for (const [b, is] of chips) b.setAttribute('aria-pressed', is());
      see.hidden = !key; if (key) draw(canvas, TURNS[turn]);
    },
  };
}

/** What was put on last, for the next lesson (each opens the page anew). Only this tab, and never the saves. */
const KEY = 'glf.yard.outfit';
export const keepOutfit = (o) => { try { sessionStorage.setItem(KEY, JSON.stringify(o)); } catch { /* a private window: worn until the page goes */ } };
export const keptOutfit = () => { try { return tidyOutfit(JSON.parse(sessionStorage.getItem(KEY))); } catch { return tidyOutfit(null); } };
