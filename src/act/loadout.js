// A pack is a view into the current body, equipment slots and bag. It
// keeps no second inventory. The same symbols work for unknown item ids.
const outlines = {
  weapon: 'M8 24 23 4l6-1-1 7-18 16zm-3-7 10 10M9 24l-5 5',
  body: 'M11 4 4 8 2 15l6 2v11h16V17l6-2-2-7-7-4q-5 9-10 0ZM8 21h16',
  charm: 'M5 4q1 10 11 12Q26 14 27 4M16 13l6 8-6 8-6-8z',
  consumable: 'M12 5V3h8v3h-8zm1 2v5Q0 21 11 28h10q11-7-2-16V7M7 19h18',
  material: 'm3 21 2-10 8-6 10 2 6 11-7 8-13 1zm2-10 8 5 10-9m-10 9-4 11m4-11 9 10',
  quest: 'M3 7h26v19H3zM3 8l13 10L29 8M3 26l10-10m6 0 10 10',
  relic: 'M16 3 30 16 16 29 2 16zm0 5 7 8-7 8-7-8z',
};
const tone = { weapon:'#ffc876',body:'#62dfc5',charm:'#ffcf70',consumable:'#ffa594',material:'#80d6ff',quest:'#ffe3a2',relic:'#deb3ff' };
export function itemIcon(item) {
  const kind = item?.slot || item?.kind;
  const color = /^#[0-9a-f]{6}$/i.test(item?.look?.color) ? item.look.color : tone[kind] || '#a6e7db';
  return `<svg class="pack-icon" viewBox="0 0 32 32" stroke="${color}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" fill="${color}" fill-opacity=".27" aria-hidden="true"><path d="${outlines[kind] || outlines.material}"/></svg>`;
}
export const reading = (now,max) => Math.max(0, Math.ceil(now)) + ' / ' + Math.ceil(max);
export function personSheet(hero, worn, escape, portrait) {
  const row = (label,value) => `<div><span>${label}</span><strong>${value}</strong></div>`;
  return `${portrait ? '<canvas class="pack-portrait" role="img" aria-label="当前穿戴"></canvas>' : ''}<div class="pack-stats"><b>人物</b>
    ${row('生命',reading(hero.hp,hero.hpMax))}${row('体力',reading(hero.stamina,hero.staminaMax))}
    ${hero.ch?.T?.run ? row('跑速', Number(hero.ch.T.run.toFixed(1)) + ' 米/秒') : ''}</div>
    <div class="pack-gear"><b>已穿戴</b>${Object.entries(worn).map(([slot,d]) => `<div>${itemIcon(d || {slot})}<span>${escape(d?.name || '未装备')}</span></div>`).join('')}</div>`;
}
