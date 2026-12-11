// The equipment panel: what the hero fights with (combat.js WEAPONS / OFFHANDS).
// A button "装备" next to the feel panel's; the panel lists the main-hand weapons
// and the off hands, with what each is like in a line. A two-handed weapon greys
// the shield out. The choice is kept in the browser (localStorage) and can be
// given in the link: ?gear=sword+shield.
import { WEAPONS, OFFHANDS, gearOf } from './combat.js';

const KEY = 'glf-act-gear';
const ABOUT = {
  sword: '三连击，出手快，距离中等',
  hammer: '双手：慢，但每一下都重、够得远，打得动莽汉；举到顶会停一下，砍完收不住',
  fists: '双手：刺拳、直拳、勾拳，最快但最短，格挡最费体力',
  none: '格挡只挡近战，挡不住箭',
  shield: '举盾挡得更宽、更省体力，正面能挡箭；跑着攻击是盾冲',
};

/** The gear to start with: the link, else what was last chosen here, else the level's. */
export function startGear(params, level) {
  const want = params.get('gear') || (() => { try { return localStorage.getItem(KEY); } catch { return null; } })();
  if (want) { const [main, off] = want.split(/[+ ]/); if (WEAPONS[main]) return gearOf(main, off); }
  return gearOf(level.gear?.main, level.gear?.off);
}

export function createGearPanel({ cb, bar, onOpen, say }) {
  const btn = document.createElement('button'); btn.className = 'gear-btn'; btn.textContent = '装备';
  bar.insertBefore(btn, bar.firstChild);
  const panel = document.createElement('div'); panel.className = 'hud gear'; panel.hidden = true;
  document.body.appendChild(panel);
  const row = (title, items, kind) => `<div class="g">${title}</div><div class="row">${items.map(([id, d]) => `<button data-${kind}="${id}"><b>${d.name}</b><span>${ABOUT[id] || ''}</span></button>`).join('')}</div>`;
  panel.innerHTML = row('主手', Object.entries(WEAPONS), 'main') + row('副手', Object.entries(OFFHANDS), 'off')
    + '<div class="dim">换装备要在没出招、没格挡的时候；换了以后武器先收着。</div>';
  const sync = () => {
    const g = cb.gear;
    panel.querySelectorAll('[data-main]').forEach((b) => b.classList.toggle('on', b.dataset.main === g.main));
    panel.querySelectorAll('[data-off]').forEach((b) => {
      b.classList.toggle('on', b.dataset.off === g.off);
      b.disabled = b.dataset.off !== 'none' && WEAPONS[g.main].hands === 2;
    });
  };
  // the off hand last picked: back on when a one-handed weapon is taken up again after a two-handed one
  let wantOff = cb.gear.off;
  const choose = (main, off) => {
    const g = gearOf(main, off);
    if (!cb.equip(g.main, g.off)) { say?.('出招或格挡时不能换'); return; }
    try { localStorage.setItem(KEY, `${g.main}+${g.off}`); } catch { /* private mode */ }
    say?.(`${WEAPONS[g.main].name}${g.off !== 'none' ? ` + ${OFFHANDS[g.off].name}` : ''}`);
    sync();
  };
  panel.onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const g = cb.gear;
    if (b.dataset.main) choose(b.dataset.main, wantOff);
    if (b.dataset.off) { wantOff = b.dataset.off; choose(g.main, b.dataset.off); }
  };
  const toggle = (open = panel.hidden) => { panel.hidden = !open; btn.classList.toggle('on', open); if (open) { sync(); onOpen?.(); } };
  btn.onclick = (e) => { e.stopPropagation(); toggle(); };
  return { toggle, get open() { return !panel.hidden; }, sync };
}
