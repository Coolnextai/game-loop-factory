// Lighting is a layer over any drawing (direction.js), not a drawing of its own.
// A drawing keeps its models, brushwork, outlines, palette and pixel size. The
// layer adds sun and shadow, sky, air, water, lens and focus between the two
// steps every drawing already has: paint the scene, then finish it by hand.
//
// AIR    the same day for every drawing. [colour, strength] for each light
// HANDS  how each drawing wants to be lit. Every field is optional, and a drawing
//        that is not listed is lit with BASE, so new ones work before anyone tunes them.
//
// lens.blur softens what is far behind the fight. No drawing uses it: the player reads the distance to choose where to go
// and to see who is coming. Air and colour set the distance back instead.
const BASE = {
  edge: [-.22, .85, .8], // where light turns to shade: a tight pair paints flat tones; how much of it is drawn
  crisp: 0,              // 1 cuts cast shadows out like paper
  cell: 0,               // painted cells per metre: shadows lock onto them, and the picture stays unsmoothed
  cloud: .2,             // 1 paints clouds in flat tones
  rim: .35, gloss: .1, leaf: .5, fill: .3,
  lens: { sat: 1.05, contrast: 1.06, bloom: .4, rays: .6, ao: .8, blur: 0, vignette: .13, split: .35, grain: .004 },
  tint: {},              // multiplies a light of the hour: { zenith: [r, g, b] }
};
export const HANDS = {
  original: {},
  cel: { edge: [-.03, .05, 1], crisp: .85, cloud: .85, gloss: 0, rim: .5, leaf: .4,
    lens: { sat: 1.16, contrast: 1.09, bloom: .4, ao: .65 }, tint: { sun: [.79, .79, .81] } },
  ink: { edge: [-.12, .16, .9], crisp: .55, cloud: .6, gloss: 0, rim: .2, leaf: .3,
    lens: { sat: 1, contrast: 1.08, bloom: .26, rays: .4, ao: .7, split: .2 },
    tint: { zenith: [2.2, 1.3, 1.02], horizon: [1.06, 1, .92], fog: [1.14, 1.06, .98] } },
  pixel: { edge: [-.1, .5, .8], crisp: .7, cell: 10, cloud: .6, gloss: 0, rim: .3, leaf: .45,
    lens: { sat: 1.1, bloom: .6, rays: .7, ao: .7, grain: .022 } },
  retro: { edge: [-.04, .1, .9], crisp: .9, cell: 6, cloud: .9, gloss: 0, rim: .3, leaf: .35,
    lens: { sat: 1.14, contrast: 1.04, bloom: .45, rays: .5, ao: .5, split: .2, grain: .025 },
    tint: { zenith: [.45, 1.5, .98], horizon: [.92, 1.04, 1.04], fog: [.72, 1.1, 1.12] } },
  badlands: { edge: [.0, .07, 1], crisp: .9, cloud: .9, gloss: 0, rim: .6, leaf: .2,
    lens: { sat: 1.08, contrast: 1.1, bloom: .35, ao: .5 },
    tint: { zenith: [.55, 1.12, .82], horizon: [1.16, 1., .74], fog: [1.18, 1., .82], sun: [1.05, .98, .84] } },
};

// Strengths are display-linear: a white board in full sun comes out near 1.
export const AIR = {
  hours: [
    { dir: [.68, .46, .58], sun: ['#ffedcc', 1.3], sky: ['#a2bff2', .44], bounce: ['#b8b48a', .2], zenith: ['#2670dc', .92], mid: ['#69b0f0', 1], horizon: ['#cfe8f4', .95],
      cloud: ['#fffaee', .92], shade: ['#8fb4e4', .84], orb: ['#ffe79a', 1.02], fog: ['#86c2ee', 1], glow: ['#ffdf9e', .36], haze: .0125, fall: .06, lift: 1 },
    { dir: [.74, .27, .62], sun: ['#ffb772', 1.5], sky: ['#8f98d8', .42], bounce: ['#a07c68', .2], zenith: ['#3f4fa6', .9], mid: ['#c87bb0', .95], horizon: ['#ffb482', 1],
      cloud: ['#ffae96', .82], shade: ['#93609f', .84], orb: ['#ffdf74', 1.02], fog: ['#b08fa2', .85], glow: ['#ff9448', .6], haze: .0125, fall: .065, lift: 1 },
    { dir: [-.5, .5, .55], sun: ['#a8c2ff', .52], sky: ['#5f7ec8', .27], bounce: ['#31466e', .16], zenith: ['#0e1846', .95], mid: ['#22367e', .95], horizon: ['#3a5a9c', .8],
      cloud: ['#4c62ac', .8], shade: ['#1e2c68', .85], orb: ['#f2f5ff', 1], fog: ['#2b467c', .7], glow: ['#86a8ff', .22], haze: .0125, fall: .07, lift: 1.12 },
  ],
  // A theme may tint the air, or say that its day never gets lighter than an hour.
  places: {
    coast: { tint: { zenith: [.7, 1.12, 1.06], horizon: [1.02, 1.02, .96], fog: [.86, 1.06, 1.02] } },
    lunar: { least: 1.72, tint: { zenith: [1.7, .9, 1.25], horizon: [1.9, .95, 1.25], fog: [1.45, .95, 1.2], sky: [1.12, .95, 1.1] } },
    snow: { least: 1.3, tint: { horizon: [1, .95, 1.1] } },
  },
};

const merge = (a, b) => ({ ...a, ...b, lens: { ...a.lens, ...b?.lens }, tint: { ...a.tint, ...b?.tint } });
export const handOf = (id, own) => merge(merge(BASE, HANDS[id]), own);

const LIGHTS = ['sun', 'sky', 'bounce', 'zenith', 'mid', 'horizon', 'cloud', 'shade', 'orb', 'fog', 'glow'];
const number = v => Number.isFinite(v) && v >= 0;
/** What is wrong with a hand, in words. Empty when it can be used. */
export function checkHand(own = {}) {
  const bad = [], h = merge(BASE, own);
  for (const k of Object.keys(own)) if (!(k in BASE)) bad.push('没有 ' + k + ' 这一项');
  for (const k of Object.keys(own.lens || {})) if (!(k in BASE.lens)) bad.push('没有 lens.' + k + ' 这一项');
  for (const k of ['crisp', 'cell', 'cloud', 'rim', 'gloss', 'leaf', 'fill']) if (!number(h[k])) bad.push(k + ' 要是数字');
  for (const k of Object.keys(BASE.lens)) if (!number(h.lens[k])) bad.push('lens.' + k + ' 要是数字');
  if (h.edge?.length !== 3 || !(h.edge[0] < h.edge[1])) bad.push('edge 要从小到大');
  for (const [k, v] of Object.entries(h.tint)) if (!LIGHTS.includes(k) || v?.length !== 3 || !v.every(number)) bad.push('tint.' + k + ' 要写已有的光和三个倍数');
  return bad;
}
