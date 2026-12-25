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
// Authored colour still comes from the item. A second silhouette lets an
// open pack change weapons and insignia without replacing any focused control.
const etched = {
  blade: ['M3 25l3-3 4 4-3 3zM7 17l9 9-3 2-8-8z','M10 18L24 4l6-2-2 7-14 13z'],
  cutlass: ['M4 24l4-4 4 4-5 5zM6 14Q1 30 18 26L6 14z','M9 16Q23 14 28 2Q30 17 15 22z'],
  spear: ['M4 26L22 8l2 2L6 29zM13 14l4 3-7 3z','M16 10L30 2l-7 14-6-1z'],
  crossbow: ['M13 4h6v24h-6zM3 14L16 6l13 8v4l-13-7-13 7z','M15 2h2v22h-2zM3 16l13 6 13-6-13 9z'],
  bow: ['M6 3Q28 4 29 26l-3.500-.5Q24 9 6.500 6.500z','M6 4.500 27.500 26M4 28 19 13M17 10l6-1-1 6z'],
  shield: ['M4 5l12-3 12 3v11Q27 25 16 30 5 25 4 16z','M14 4h4v23l-2 1-2-1zM6 12h20v4H6z'],
  pistol: ['M3 12l7-3 5 5-4 13-6-2 3-9z','M6 8h22v7H7zM21 5h4v3h-4z'],
  staff: ['M5 26L20 11l3 3L8 29zM17 6l4 4 4-1 1 6 4-9-6-4z','M23 2l5 5-5 5-5-5z'],
  charm: ['M3 3l13 10L29 3l-4 11-9 5-9-5z','M16 11l8 8-8 11-8-11z'],
  body: ['M10 4L3 8v9l5 2v9h16v-9l5-2V8l-7-4-6 5z','M8 11l8 4 8-4v5l-8 5-8-5z'],
  consumable: ['M10 3h12v5H10zM12 9h8v4l6 6v7l-4 3H10l-4-3v-7l6-6z','M10 20h12v5H10zM14 16h4v11h-4z'],
  material: ['M4 19l4-10 9-5 9 4 3 12-10 9-9-2z','M8 10l9-6 6 4-9 7zM14 17l14-5-11 14z'],
  quest: ['M3 6h26v21H3z','M3 7l13 10 13-10v5L16 22 3 12z'],
  relic: ['M16 2L30 16 16 30 2 16z','M16 8l5 8-5 8-5-8z'],
};
// Only built-in glyphs can be selected by a work. Never insert a user
// string or a user supplied SVG into these buttons.
const stock = {
  berries: '<path fill="#259f70" d="M16 12Q6 12 5 3Q14 2 16 10Q18 1 28 4Q26 12 16 12Z"/><path d="M10 6l6 7 7-6" stroke="#baf181" fill="none"/><circle cx="9" cy="17" r="6" fill="#fd7571"/><circle cx="22" cy="16" r="7" fill="#e84458"/><circle cx="16" cy="23" r="7" fill="#cc3154"/><path d="M7 15l2-1m10 0 2-2m-8 10 2-2" stroke="#ffe0c0" stroke-width="2"/>',
  crystal: '<path fill="#dc7040" d="m2 20 2-9 8 3 4-12 8 7-1 9 7-2-3 9-11 5-10-3z"/><path fill="#ffb638" d="m16 2 4 8-4 20-6-17z"/><path fill="#ffe98e" d="m10 13 6-11 4 8zm6 17 7-12 7-2zM2 20l2-9 4 9z"/><path d="m10 13 6-11 4 8" stroke="#fff5b3" fill="none"/>',
  writ: '<path fill="#a97037" d="M5 5h22v21H6z"/><path fill="#ffdc91" d="M7 4h19l-3 22H4z"/><path fill="#fff4c0" d="M4 3h22q4 0 2 5H8Q8 1 4 3zm-1 20h19q3 2 1 5H5q-3 0-2-5Z"/><path fill="none" stroke="#315660" stroke-width="1.8" d="M9 18l10-8m-8 1q8 0 5 8"/><path fill="#db464b" d="m20 19-2 11 5-3 4 3-1-11z"/><circle cx="23" cy="18" r="5" fill="#f45b42"/><circle cx="23" cy="18" r="2" fill="#fff0b3"/>',
  honey: '<path fill="#90d9d9" d="M11 5h10v6q13 10 1 18H10Q-2 21 11 11z"/><path fill="#ef772f" d="M7 18Q12 15 17 18T25 17Q27 24 21 27H11Q6 24 7 18Z"/><path fill="#ffd971" d="M11 2h10v5H11zM9 9h14v3H9z"/><path d="M10 17l2-2" stroke="#ffffeb" stroke-width="2.8"/><path fill="#fff5b7" d="m16 17 4 4-4 4-4-4z"/>',
};


export function itemIcon(item) {
  if(typeof item?.emblem==='string' && Object.hasOwn(stock,item.emblem)){
    return `<svg class="pack-icon" viewBox="0 0 32 32" stroke="#27384a" stroke-width="1" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><g>${stock[item.emblem]}</g></svg>`;
  }
  const kind = item?.slot || item?.kind;
  const own = item?.look?.tint?.[1] || item?.look?.color; // a set's piece wears its set's colour
  const color = /^#[0-9a-f]{6}$/i.test(own) ? own : tone[kind] || '#a6e7db';
  const model = typeof item?.look==='string'?item.look:item?.look?.base || item?.fight?.weapon;
  const [frame,inlay]=kind==='weapon' ? (Object.hasOwn(etched,model)?etched[model]:etched.blade) :
    Object.hasOwn(etched,kind)?etched[kind]:etched.material;
  return `<svg class="pack-icon" viewBox="0 0 32 32" stroke="${color}" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" fill="${color}" fill-opacity=".27" aria-hidden="true"><path d="${outlines[kind] || outlines.material}"/><g class="etch" display="none" stroke-width="1.3" fill-opacity="1"><path fill="var(--metal)" stroke="var(--etched-edge)" d="${frame}"/><path fill="${color}" stroke="var(--etched-edge)" d="${inlay}"/></g></svg>`;
}
export const reading = (now,max) => Math.max(0, Math.ceil(now)) + ' / ' + Math.ceil(max);
export function personSheet(hero, worn, escape, portrait, progress) {
  const row = (label,value) => `<div><span>${label}</span><strong>${value}</strong></div>`;
  return `${portrait ? '<canvas class="pack-portrait" role="img" aria-label="当前穿戴"></canvas>' : ''}<div class="pack-stats"><b>人物${progress?' · '+progress.lv+' 级':''}</b>
    ${progress ? '<div class="career" title="击倒或参与击倒敌人可得经验，跨夜保留"><span>参战经验</span><strong>'+
      (progress.need ? reading(progress.xp,progress.need) : '满级')+'</strong></div>'+
      (progress.next?'<small>'+progress.next.at+' 级 · '+escape(progress.next.name+' '+(progress.next.about||''))+'</small>':'') : ''}
    ${row('生命',reading(hero.hp,hero.hpMax))}${row('体力',reading(hero.stamina,hero.staminaMax))}
    ${hero.ch?.T?.run ? row('跑速', Number(hero.ch.T.run.toFixed(1)) + ' 米/秒') : ''}</div>
    <div class="pack-gear"><b>已穿戴</b>${Object.entries(worn).map(([slot,d]) => `<div>${itemIcon(d || {slot})}<span>${escape(d?.name || '未装备')}</span></div>`).join('')}</div>`;
}
