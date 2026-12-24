// A finish is the last step of a drawing: how light, air, ground and lens treat
// one of the existing kits. It is data only. The models, HUD, sounds and rules
// all come from `kit`, so a new finish is a new entry here and nothing else.
//
// kit      the drawing (direction.js) that supplies models, HUD and sounds
// surface  grain, gloss, rim, leaf (light through leaves), fill (reflector at the lens),
//          edge [from, to, drawn] of the shaded side: a tight pair paints flat bands,
//          settle: how much loud paint is calmed
// lens     sat, contrast, bloom, rays, ao, vignette, split (cool shade, warm light)
// paint    two-tone grass / soil / rock, and turf [height, half width] in metres
// hours    day, dusk, night. [colour, strength] for each light; haze and fall for the air
// places   optional changes of paint for a theme edition or a winter level
export const FINISHES = [
  { id: 'cinema', name: '电影质感', kit: 'cel',
    surface: { grain: .5, gloss: .28, rim: .42, leaf: .72, fill: .3, edge: [-.22, .88, .8], settle: .22 },
    lens: { sat: 1.04, contrast: 1.1, bloom: .42, rays: .5, ao: 1, vignette: .26, split: .5 },
    paint: { grass: ['#2f5828', '#8c9c43'], soil: ['#5d4a3a', '#ab9070'], rock: ['#4a515b', '#98948c'], turf: [.44, .017] },
    hours: [
      { dir: [.68, .46, .58], sun: ['#ffdfae', 2.95], sky: ['#84aee2', .64], bounce: ['#9c8a52', .3], zenith: ['#2a6fc6', .95], horizon: ['#cdd8d8', .92],
        fog: ['#a9bccb', .68], glow: ['#ffcb80', .5], haze: .0088, fall: .08, lift: 1.02 },
      { dir: [.74, .25, .62], sun: ['#ffbd7c', 3.05], sky: ['#7d9ccb', .66], bounce: ['#8a6d52', .3], zenith: ['#33568f', .8], horizon: ['#e9bb8c', .98],
        fog: ['#8d939f', .6], glow: ['#ff9448', .85], haze: .0128, fall: .085, lift: 1.04 },
      { dir: [-.5, .5, .55], sun: ['#a8c2ff', 1.4], sky: ['#4d6cba', .6], bounce: ['#2e4064', .34], zenith: ['#081232', .95], horizon: ['#2e4a80', .7],
        fog: ['#213a68', .56], glow: ['#86a8ff', .42], haze: .0138, fall: .09, lift: 1.26 },
    ],
    places: {
      snow: { grass: ['#8fa6bd', '#e4edf4'], soil: ['#6b7788', '#b4c4d2'] },
      coast: { grass: ['#2c6a3c', '#a3b452'], soil: ['#9c7f5c', '#dcc59a'] },
      lunar: { grass: ['#1d3a4e', '#4c8f86'], soil: ['#4a405c', '#9a7f86'] },
    } },
];
export const finishOf = id => FINISHES.find(f => f.id === id) || null;

const hex = c => /^#[\da-f]{6}$/i.test(c), number = v => Number.isFinite(v) && v >= 0;
const LIGHTS = ['sun', 'sky', 'bounce', 'zenith', 'horizon', 'fog', 'glow'];
/** What is missing from a finish, in words. Empty when it can be drawn. */
export function checkFinish(f, kits) {
  const bad = [];
  if (!f?.id || !f.name) bad.push('缺少标识或名字');
  if (!kits.includes(f?.kit)) bad.push('kit 要写一套已有的画风');
  for (const k of ['grain', 'gloss', 'rim', 'leaf', 'fill', 'settle']) if (!number(f?.surface?.[k])) bad.push('surface.' + k + ' 要是数字');
  if (f?.surface?.edge?.length !== 3 || !(f.surface.edge[0] < f.surface.edge[1])) bad.push('surface.edge 要从小到大');
  for (const k of ['sat', 'contrast', 'bloom', 'rays', 'ao', 'vignette', 'split']) if (!number(f?.lens?.[k])) bad.push('lens.' + k + ' 要是数字');
  for (const [where, p] of [['paint', f?.paint], ...Object.entries(f?.places || {}).map(([k, p]) => ['places.' + k, { ...f.paint, ...p }])])
    for (const k of ['grass', 'soil', 'rock']) if (p?.[k]?.length !== 2 || !p[k].every(hex)) bad.push(where + '.' + k + ' 要两种颜色');
  if (f?.paint?.turf?.length !== 2 || !f.paint.turf.every(number)) bad.push('paint.turf 要写草高和半宽');
  if (f?.hours?.length !== 3) bad.push('hours 要有白天、黄昏、夜里');
  else f.hours.forEach((h, i) => {
    for (const k of LIGHTS) if (!hex(h[k]?.[0]) || !number(h[k]?.[1])) bad.push('hours[' + i + '].' + k + ' 要写颜色和强度');
    if (h.dir?.length !== 3 || !(h.dir[1] > 0)) bad.push('hours[' + i + '].dir 光要从上方来');
    for (const k of ['haze', 'fall', 'lift']) if (!number(h[k])) bad.push('hours[' + i + '].' + k + ' 要是数字');
  });
  return bad;
}
