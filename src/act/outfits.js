// What the hero wears, piece by piece: head, body, legs, each from any set (docs/31 8.5.53). The person is one in every
// drawing (view.js), and so are the clothes: cut here once in the same stepped blocks as the person, only painted by the
// drawing. Each bone's piece takes the place of what was there, so nothing is worn over the old coat and pokes through.
// Looks only: how big the hero is, how the hero moves and what is hit never change with them.
import * as T from 'three';
import { craft } from './finery.js';

export const SLOTS = [['head', '头'], ['body', '身'], ['legs', '腿脚']];
/** The sets. `about` says what one sees; the first is what the hero always wore. */
export const OUTFITS = [
  { id: 'own', name: '旅人', about: '羽毛帽、背包', head: '羽毛帽', body: '背包', legs: '长靴' },
  { id: 'night', name: '夜行', about: '兜帽、蒙面、长斗篷', head: '兜帽', body: '斗篷', legs: '绑腿靴' },
  { id: 'archer', name: '游侠', about: '束发羽、短衣、箭袋', head: '束发羽', body: '箭袋', legs: '翻口靴' },
  { id: 'mage', name: '秘法', about: '尖顶帽、开衩长袍', head: '尖顶帽', body: '长袍', legs: '翘头靴' },
  { id: 'tamer', name: '驯兽', about: '兽耳帽、毛领皮甲', head: '兽耳帽', body: '皮甲', legs: '毛边靴' },
];
const IDS = new Set(OUTFITS.map((o) => o.id));
/** Any choice made whole: { head, body, legs }, each a set there is. */
export const tidyOutfit = (o) => Object.fromEntries(SLOTS.map(([k]) => [k, IDS.has(o?.[k]) ? o[k] : 'own']));
export const wholeOutfit = (id) => tidyOutfit(Object.fromEntries(SLOTS.map(([k]) => [k, id])));
/** How far out something slung on the back hangs, to clear what is worn there (the hero's own pack: artkit.js clearance). */
export const BACK = { night: .15, archer: .15, mage: .075, tamer: .14 };
export const outfitKey = (o) => SLOTS.map(([k]) => o[k]).join('.');

const DYE = {
  night: { coat: '#34315f', deep: '#211f42', lit: '#544d8e', trim: '#9a84e8', metal: '#d6cdf2', gem: '#c9a8ff', skin: '#ffac6d', strap: '#17152e' },
  archer: { coat: '#2f7650', deep: '#1f4a3a', lit: '#5aa868', trim: '#e8bb4c', metal: '#ffd977', gem: '#ff7a45', cloth: '#f4e6c4', strap: '#6b3f26', hide: '#96602f' },
  mage: { coat: '#5f3c9c', deep: '#371f66', lit: '#8a62c9', trim: '#7fe6ff', metal: '#ffcf5c', gem: '#7ff3ff', cloth: '#f5ecd6', strap: '#e0a53a' },
  tamer: { coat: '#8f4e2c', deep: '#5a2d1d', lit: '#bd7440', trim: '#ffb25c', metal: '#ffd58a', gem: '#ff8d4a', cloth: '#f1e2c2', strap: '#3a2118', hide: '#c9925a' },
};
const HAIR = '#783b35', LOCK = '#552247', SKIN = '#ffac6d', PI = Math.PI;

/** The hands that cut: blocks that taper, bands round a limb. s: which side, +1 left. */
function tools() {
  const c = craft();
  // a block whose foot is kx, kz times as wide and as deep as its top
  const wedge = (color, x, y, z, w, h, d, kx = 1, kz = kx, roll = 0, tilt = 0) => {
    const g = new T.BoxGeometry(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * kx, p.getY(i), p.getZ(i) * kz);
    c.part(g, color, x, y, z, w, h, d, roll, tilt);
  };
  // along an arm, from a to b out from the shoulder
  const sleeve = (color, s, a, b, ra, rb, dy = 0) => {
    const g = new T.BoxGeometry(), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 0) p.setXYZ(i, p.getX(i), p.getY(i) * rb / ra, p.getZ(i) * rb / ra);
    c.part(g, color, s * (a + b) / 2, dy, 0, b - a, ra * 2, ra * 2);
  };
  return { ...c, wedge, sleeve };
}

const HEAD = {
  night(k, d) {
    k.box(d.strap, 0, .195, .1, .36, .09, .17);           // the dark under the hood
    k.wedge(d.coat, 0, .27, -.04, .34, .12, .37, 1.32, 1.16);
    k.wedge(d.coat, 0, .345, -.075, .2, .06, .25, 1.6, 1.42);
    k.wedge(d.lit, 0, .285, .165, .06, .13, .07, 7, 1); k.wedge(d.lit, 0, .345, .125, .04, .07, .16, 2.2, 1); // its peak over the brow
    k.wedge(d.coat, 0, .335, -.215, .1, .2, .1, 1.9, 1.7, 0, -.95); k.wedge(d.deep, 0, .285, -.325, .035, .12, .035, 2.4, 2.4, 0, -1.5); // the tip, fallen back
    for (const s of [-1, 1]) {
      k.wedge(d.coat, s * .222, .06, -.05, .06, .34, .39, 1, 1, s * .05);
      k.wedge(d.lit, s * .222, .075, .165, .05, .29, .06, .9, 1, s * .1); k.wedge(d.lit, s * .165, -.075, .17, .12, .05, .06, .6, 1, -s * .55);
      k.wedge(d.trim, s * .193, .09, .183, .012, .23, .03, 1, 1, s * .1); k.wedge(d.trim, s * .1, .232, .19, .2, .012, .02, 1, 1, s * -.2);
    }
    k.wedge(d.coat, 0, .05, -.25, .42, .38, .05, .92); k.wedge(d.deep, 0, .05, -.278, .1, .34, .012, .6);
    k.wedge(d.deep, 0, .005, .178, .34, .115, .08, .8, .9);    // a cloth over the mouth
    k.box(d.lit, 0, .056, .2, .34, .016, .045); k.box(d.coat, .02, .015, .216, .2, .012, .012, .12);
  },
  archer(k, d) {
    hair(k);
    k.box(d.coat, 0, .196, -.03, .425, .04, .4); k.box(d.trim, 0, .218, -.03, .43, .01, .405); k.box(d.trim, 0, .174, -.03, .43, .01, .405);
    // two feathers by the ear and the band's ends behind
    k.wedge(d.cloth, .245, .3, -.08, .016, .34, .085, 1, .45, -.18, -.5); k.wedge(d.gem, .252, .395, -.135, .02, .1, .07, 1, 1, -.18, -.5);
    k.wedge(d.lit, .232, .27, -.1, .016, .24, .07, 1, .45, -.05, -.85);
    for (const s of [-1, 1]) k.wedge(d.coat, s * .05, .08, -.255, .045, .22, .018, 1.3, 1, s * .2, .25);
  },
  mage(k, d) {
    for (const s of [-1, 1]) { k.box(HAIR, s * .195, .01, .0, .05, .3, .25); k.box(LOCK, s * .2, -.06, .07, .045, .2, .09); }
    k.box(HAIR, 0, -.03, -.2, .4, .34, .06);
    k.box(d.deep, 0, .185, 0, .72, .022, .7); k.box(d.coat, 0, .206, 0, .7, .028, .68); k.box(d.trim, 0, .19, 0, .735, .012, .715);
    k.wedge(d.metal, 0, .245, 0, .42, .06, .42, 1.06); k.gem(d.gem, 0, .25, .235, .1, .12, .05); k.gem(d.metal, 0, .25, .225, .15, .17, .03);
    k.wedge(d.coat, 0, .345, -.012, .3, .16, .3, 1.38);
    k.wedge(d.lit, .008, .475, -.04, .2, .13, .2, 1.42, 1.42, 0, -.12);
    k.wedge(d.coat, .02, .58, -.085, .12, .12, .12, 1.55, 1.55, -.1, -.38);
    k.wedge(d.lit, .045, .655, -.155, .05, .13, .05, 2.1, 2.1, -.35, -.95);
    k.gem(d.metal, .075, .69, -.225, .07, .09, .07);
    k.box(d.trim, .1, .37, .165, .05, .05, .02, .78); k.box(d.trim, -.08, .33, .185, .03, .03, .02, .78);
  },
  tamer(k, d) {
    k.box(d.cloth, 0, .186, 0, .47, .075, .45); k.box(d.hide, 0, .15, -.02, .455, .03, .42);
    for (let i = -2; i <= 2; i++) k.wedge(d.cloth, i * .088, .147, .215, .07, .05, .035, .4);
    k.wedge(d.coat, 0, .265, -.01, .33, .1, .33, 1.26); k.wedge(d.lit, 0, .33, -.02, .2, .05, .22, 1.5);
    for (const s of [-1, 1]) {
      k.wedge(d.coat, s * .165, .365, -.02, .05, .2, .07, 2.6, 1.5, -s * .2); k.wedge(d.gem, s * .163, .345, .022, .024, .13, .02, 2.9, 1, -s * .2);
      k.box(d.cloth, s * .222, .06, -.04, .06, .2, .24); k.wedge(d.hide, s * .227, -.06, -.03, .05, .07, .13, .5);
      k.gem(d.metal, s * .1, .255, .2, .05, .07, .04);
    }
    k.box(d.cloth, 0, .03, -.22, .42, .26, .07); k.wedge(d.hide, 0, -.13, -.225, .3, .09, .06, .6);
  },
};
/** The top of the head, where the feather hat was cut away. */
function hair(k) {
  k.wedge(HAIR, 0, .235, -.022, .35, .075, .32, 1.16, 1.15); k.wedge(HAIR, 0, .285, -.035, .2, .05, .2, 1.6, 1.5);
  // locks that stand up and fall over the band, none like the next
  for (const [x, y, z, h, r, t, c] of [[-.13, .285, .06, .13, .5, .25, HAIR], [-.04, .31, .05, .14, .15, .3, LOCK], [.07, .3, .06, .14, -.3, .3, HAIR], [.145, .265, .02, .12, -.75, .1, LOCK], [-.1, .3, -.1, .13, .35, -.35, LOCK], [.05, .315, -.09, .14, -.1, -.45, HAIR], [.0, .25, -.2, .13, 0, -.95, LOCK], [-.12, .22, -.19, .12, .3, -1, HAIR], [.12, .22, -.19, .12, -.3, -1, HAIR]]) k.wedge(c, x, y, z, .045, h, .045, 2.3, 2.3, r, t);
  for (const [x, h, r, c] of [[-.15, .13, -.1, LOCK], [-.085, .1, -.25, HAIR], [-.02, .075, -.3, LOCK], [.055, .085, .15, HAIR], [.125, .12, .2, LOCK]]) k.wedge(c, x, .222 - h * .35, .192, .085, h, .045, .35, .8, r);
}

const BODY = {
  night: {
    neck_01(k, d) {
      k.wedge(d.trim, 0, -.012, .005, .27, .1, .27, 1.2); k.wedge(d.lit, 0, -.075, .01, .36, .075, .34, 1.16); k.box(d.coat, .04, .035, .0, .25, .035, .27, .08);
      k.wedge(d.trim, .1, -.17, .2, .09, .19, .03, 1.25, 1, .16); k.wedge(d.lit, .155, -.15, .195, .07, .13, .03, 1.2, 1, .3);
    },
    spine_03(k, d) {
      k.wedge(d.deep, 0, -.1, 0, .4, .4, .27, .84, .88); k.box(d.coat, 0, .055, .01, .43, .09, .3);
      k.box(d.strap, 0, -.1, .137, .07, .46, .025, .72); k.box(d.strap, 0, -.1, .135, .07, .46, .025, -.72); k.gem(d.metal, 0, -.1, .158, .1, .1, .03);
      // the cloak's shoulders, higher on one side
      k.wedge(d.coat, 0, .09, -.03, .4, .07, .3, 1.36, 1.2); k.box(d.trim, 0, .052, -.03, .556, .018, .372);
      k.wedge(d.lit, .2, .1, -.01, .18, .09, .3, 1.3, 1.14, .12); k.gem(d.metal, .13, .07, .165, .075, .075, .035);
    },
    spine_01(k, d) {
      k.wedge(d.deep, 0, .06, 0, .34, .15, .24, 1.08); k.box(d.strap, 0, -.015, 0, .4, .065, .29); k.box(d.metal, 0, -.015, .15, .08, .055, .015);
      for (const s of [-1, 1]) { k.box(d.lit, s * .12, -.03, .155, .07, .08, .035); k.wedge(d.coat, s * .1, -.13, .1, .17, .18, .06, 1.05, 1, s * .06); k.box(d.trim, s * .106, -.215, .1, .176, .014, .064, s * .06); }
      // a pair of short knives across the small of the back
      for (const s of [-1, 1]) { k.box(d.metal, s * .1, -.03, -.165, .24, .028, .02, s * .42); k.box(d.trim, s * .235, .028, -.165, .09, .036, .03, s * .42); }
    },
    pelvis: (k, d) => { k.box(d.deep, 0, 0, .01, .33, .2, .22); },
    upperarm(k, d, s) { k.sleeve(d.coat, s, -.04, .17, .118, .1); k.sleeve(d.deep, s, .15, .3, .09, .082); k.sleeve(d.trim, s, .152, .172, .104, .102); },
    lowerarm(k, d, s) { k.sleeve(d.deep, s, -.01, .26, .08, .072); for (let i = 0; i < 4; i++) k.sleeve(i % 2 ? d.lit : d.coat, s, .06 + i * .05, .1 + i * .05, .086 - i * .002, .084 - i * .002); k.box(d.metal, s * .15, .085, 0, .15, .014, .06); },
    hand(k, d, s) { k.box(d.strap, s * .05, 0, 0, .14, .13, .115); k.box(d.trim, s * -.01, 0, 0, .025, .14, .125); },
  },
  archer: {
    neck_01(k, d) {
      k.box(SKIN, 0, .02, 0, .16, .12, .16);
      k.wedge(d.coat, 0, -.055, -.02, .3, .08, .32, 1.24); k.wedge(d.lit, 0, -.012, -.05, .27, .045, .24, 1.14); k.wedge(d.coat, 0, -.09, -.18, .26, .16, .09, .6, .8); // the hood, down
      k.box(d.trim, 0, -.1, .0, .36, .016, .385); k.gem(d.gem, -.06, -.085, .195, .06, .07, .03);
    },
    spine_03(k, d) {
      k.wedge(d.coat, 0, -.1, 0, .4, .4, .28, .82, .9);
      k.wedge(d.cloth, 0, .02, .135, .16, .17, .03, .35); k.box(d.trim, .056, .0, .148, .02, .2, .02, -.32); k.box(d.trim, -.056, .0, .148, .02, .2, .02, .32);
      for (let i = 0; i < 3; i++) k.box(d.metal, 0, -.13 - i * .06, .142, .06, .018, .015);
      k.box(d.strap, 0, -.09, .152, .062, .5, .022, -.7); k.box(d.metal, -.05, -.05, .168, .06, .06, .014, -.7);
      // the quiver, slung the other way from the sword
      k.wedge(d.hide, .1, -.03, -.205, .15, .42, .12, .74, .8, -.5); k.box(d.strap, .19, .135, -.205, .165, .05, .135, -.5); k.box(d.trim, .035, -.15, -.205, .13, .03, .125, -.5);
      for (const [x, z, h] of [[-.045, -.03, .16], [0, .025, .2], [.045, -.02, .13], [.01, -.045, .1]]) {
        const a = -.5, r = .235 + h / 2, X = .1 + x * Math.cos(a) - Math.sin(a) * r, Y = -.03 + x * Math.sin(a) + Math.cos(a) * r;
        k.box(d.strap, X, Y, -.205 + z, .014, h, .014, a); k.box(z > 0 ? d.gem : d.cloth, X - Math.sin(a) * h * .4, Y + Math.cos(a) * h * .4, -.205 + z, .05, .09, .012, a);
      }
    },
    spine_01(k, d) {
      k.wedge(d.coat, 0, .05, 0, .335, .17, .25, 1.06); k.box(d.strap, 0, -.02, 0, .4, .07, .3); k.box(d.metal, 0, -.02, .156, .085, .065, .016);
      k.wedge(d.coat, 0, -.095, .0, .37, .1, .27, 1.16, 1.12); k.box(d.trim, 0, -.148, 0, .436, .018, .31);  // short: it stops at the hip
      k.box(d.hide, -.205, -.07, .05, .08, .13, .13); k.box(d.strap, -.21, -.02, .05, .085, .04, .14); k.gem(d.metal, -.25, -.055, .05, .02, .04, .04);
    },
    pelvis: (k, d) => { k.box(d.strap, 0, 0, .01, .33, .2, .23); },
    upperarm(k, d, s) {
      if (s > 0) { k.sleeve(d.coat, s, -.04, .2, .115, .108); k.wedge(d.hide, s * .06, .085, 0, .2, .07, .23, 1.25, 1.12); k.wedge(d.lit, s * .13, .065, 0, .15, .05, .21, 1.2, 1.1, -.2); k.gem(d.metal, s * .05, .13, 0, .05, .03, .05); k.sleeve(d.trim, s, .19, .215, .114, .112); k.sleeve(d.cloth, s, .2, .3, .09, .085); }
      else { k.sleeve(d.coat, s, -.04, .14, .115, .11); k.sleeve(d.trim, s, .125, .15, .116, .116); k.sleeve(d.cloth, s, .14, .3, .1, .09); }
    },
    lowerarm(k, d, s) {
      k.sleeve(d.cloth, s, -.01, .11, .086, .08);
      k.sleeve(d.hide, s, .08, .255, .083, .075); k.sleeve(d.strap, s, .1, .125, .087, .086); k.sleeve(d.strap, s, .2, .225, .082, .081); k.box(d.metal, s * .165, .088, 0, .1, .012, .05);
    },
    hand(k, d, s) { k.box(SKIN, s * .06, 0, 0, .13, .12, .1); k.box(d.strap, s * .015, 0, 0, .07, .135, .115); },
  },
  mage: {
    neck_01(k, d) {
      k.box(SKIN, 0, .02, 0, .16, .12, .16);
      k.wedge(d.coat, 0, .01, -.045, .37, .13, .24, .8, .9); k.box(d.trim, 0, .077, -.045, .378, .016, .248); k.wedge(d.metal, 0, -.085, .0, .33, .055, .33, 1.24);
      k.gem(d.gem, 0, -.12, .195, .085, .11, .045); k.gem(d.metal, 0, -.12, .188, .12, .15, .03);
    },
    spine_03(k, d) {
      k.wedge(d.coat, 0, -.1, 0, .41, .4, .28, .82, .9); k.wedge(d.lit, 0, .06, -.005, .44, .07, .32, 1.05);
      k.wedge(d.cloth, 0, -.12, .135, .15, .36, .025, .7); for (const s of [-1, 1]) k.box(d.metal, s * .082, -.12, .142, .022, .37, .022, s * .06);
      for (let i = 0; i < 3; i++) k.box(d.trim, 0, -.08 - i * .075, .152, .034, .034, .012, .78);
      // stars down the back
      k.box(d.metal, 0, -.06, -.143, .13, .13, .014, .78); k.box(d.trim, 0, -.06, -.15, .07, .07, .014); k.box(d.trim, .1, -.2, -.132, .035, .035, .014, .78); k.box(d.trim, -.08, -.17, -.134, .05, .05, .014, .78);
    },
    spine_01(k, d) {
      k.wedge(d.coat, 0, .05, 0, .335, .17, .25, 1.06); k.box(d.strap, 0, -.02, 0, .39, .1, .29); k.box(d.metal, 0, .02, 0, .4, .02, .3); k.box(d.metal, 0, -.06, 0, .4, .02, .3); k.gem(d.gem, 0, -.02, .165, .11, .1, .05);
      k.wedge(d.coat, 0, -.15, 0, .385, .2, .29, 1.2, 1.2);
      k.wedge(d.cloth, 0, -.33, .185, .13, .58, .02, 1.25, 1, 0, -.05); k.box(d.metal, 0, -.6, .2, .168, .03, .024); k.box(d.trim, 0, -.48, .2, .06, .06, .014, .78); k.box(d.trim, 0, -.34, .195, .035, .035, .014, .78);
      k.wedge(d.lit, 0, -.32, -.185, .16, .5, .02, 1.3, 1, 0, .05); k.box(d.trim, 0, -.57, -.198, .212, .022, .022);
    },
    pelvis: (k, d) => { k.box(d.deep, 0, 0, .01, .33, .2, .23); },
    upperarm(k, d, s) { k.sleeve(d.lit, s, -.05, .1, .132, .125); k.sleeve(d.trim, s, .09, .112, .132, .132); k.sleeve(d.coat, s, .1, .3, .102, .108); },
    // sleeves that open toward the hand and hang below it
    lowerarm(k, d, s) { k.sleeve(d.coat, s, -.02, .2, .1, .148); k.sleeve(d.deep, s, .195, .212, .13, .13); k.sleeve(d.metal, s, .175, .2, .156, .158); k.wedge(d.coat, s * .12, -.165, 0, .17, .12, .12, .5, .7); k.box(d.trim, s * .13, -.222, 0, .1, .016, .09); k.sleeve(d.cloth, s, .19, .262, .073, .07); },
    hand(k, d, s) { k.box(SKIN, s * .06, 0, 0, .13, .12, .1); k.box(d.metal, s * .035, 0, 0, .02, .13, .11); },
    // the skirt goes with the legs, a half on each: open down the front, and no knee comes through it
    thigh(k, d, s) {
      k.wedge(d.coat, s * .035, -.235, -.005, .2, .52, .28, 1.16, 1.22); k.wedge(d.lit, s * .142, -.235, -.005, .02, .5, .2, 1, 1.35, s * .05);
      k.box(d.metal, s * .035, -.485, -.005, .238, .036, .348); k.box(d.trim, s * .035, -.45, -.005, .234, .014, .342);
    },
    calf(k, d, s) { k.wedge(d.deep, s * .03, -.095, 0, .2, .2, .25, 1.06, 1.08); },
  },
  tamer: {
    neck_01(k, d) {
      k.box(SKIN, 0, .02, 0, .16, .12, .16);
      k.wedge(d.cloth, 0, -.05, -.02, .37, .1, .36, 1.2, 1.12); k.wedge(d.hide, 0, .005, -.04, .3, .05, .28, 1.12);
      for (let i = -3; i <= 3; i++) k.wedge(i % 2 ? d.cloth : d.hide, i * .06, -.115, .195 - Math.abs(i) * .008, .07, .075, .04, .45);
      for (let i = -3; i <= 3; i++) k.wedge(i % 2 ? d.hide : d.cloth, i * .062, -.12, -.215, .075, .1, .04, .45);
      for (const x of [-.09, -.045, 0, .045, .09]) k.wedge('#fff3d6', x, -.185 + Math.abs(x) * .45, .182, .026, x ? .065 : .095, .025, .2); // claws on a cord
    },
    spine_03(k, d) {
      k.wedge(d.deep, 0, -.1, 0, .4, .4, .27, .84, .9);
      for (const [y, w, c] of [[-.03, .4, d.coat], [-.13, .375, d.lit], [-.225, .35, d.coat]]) { k.wedge(c, 0, y, .012, w, .11, .3, .95, .96); k.box(d.strap, 0, y - .052, .012, w * .955, .012, .29); }
      for (const s of [-1, 1]) { k.box(d.strap, s * .12, -.1, .165, .045, .3, .018); k.box(d.metal, s * .12, -.08, .176, .05, .035, .012); for (const y of [-.03, -.13, -.225]) k.gem(d.metal, s * .165, y, .16, .028, .028, .02); }
      // a rolled hide on the back
      k.box(d.hide, 0, -.17, -.2, .46, .125, .125); for (const s of [-1, 1]) { k.box(d.cloth, s * .235, -.17, -.2, .02, .09, .09); k.box(d.strap, s * .13, -.17, -.2, .035, .14, .14); }
    },
    spine_01(k, d) {
      k.wedge(d.deep, 0, .06, 0, .335, .15, .25, 1.08); k.box(d.strap, 0, -.015, 0, .41, .085, .305); k.wedge(d.metal, 0, -.015, .16, .11, .09, .02, .6); k.gem(d.gem, 0, -.01, .172, .045, .05, .02);
      // plates of hide round the hips, fur along their feet
      for (const [x, z, w, dd] of [[-.115, .13, .17, .035], [.115, .13, .17, .035], [-.115, -.13, .17, .035], [.115, -.13, .17, .035]]) { k.wedge(d.coat, x, -.135, z, w, .19, dd, 1.12, 1, Math.sign(x) * .05, -Math.sign(z) * .1); k.box(d.cloth, x * 1.06, -.232, z * 1.1, w * 1.14, .036, dd * 1.5, Math.sign(x) * .05); k.gem(d.metal, x, -.09, z * 1.16, .035, .035, .02); }
      for (const s of [-1, 1]) { k.wedge(d.lit, s * .205, -.13, 0, .035, .19, .19, 1, 1.15, s * .1); k.box(d.cloth, s * .222, -.225, 0, .055, .036, .22, s * .1); }
      // the whip, coiled at the belt
      for (let i = 0; i < 8; i++) { const a = i * PI / 4; k.box(i % 2 ? d.strap : d.hide, -.245, -.1 + Math.sin(a) * .07, .075 + Math.cos(a) * .07, .03, .032, .06, 0, -a - PI / 2); }
    },
    pelvis: (k, d) => { k.box(d.deep, 0, 0, .01, .33, .2, .23); },
    upperarm(k, d, s) {
      k.sleeve(SKIN, s, .1, .3, .086, .08);
      k.wedge(d.hide, s * .05, .02, 0, .2, .22, .25, 1.12, 1.05); k.wedge(d.cloth, s * .055, .105, 0, .19, .075, .27, 1.2, 1.06); k.wedge(d.cloth, s * .16, .0, 0, .06, .2, .24, .7, .8, s * .1);
      for (const z of [-.08, 0, .08]) k.wedge(d.cloth, s * .13, -.115, z, .1, .07, .07, .35);
      k.sleeve(d.strap, s, .2, .225, .09, .09);
    },
    lowerarm(k, d, s) { k.sleeve(SKIN, s, -.01, .07, .08, .078); k.sleeve(d.coat, s, .05, .25, .096, .08); k.sleeve(d.cloth, s, .035, .07, .103, .1); for (const x of [.11, .16, .21]) k.gem(d.metal, s * x, .09 - x * .03, 0, .03, .03, .03); k.sleeve(d.strap, s, .225, .25, .085, .085); },
    hand(k, d, s) { k.box(SKIN, s * .06, 0, 0, .13, .12, .1); k.box(d.strap, s * .02, 0, 0, .08, .135, .12); },
  },
};

const LEGS = {
  night: {
    thigh(k, d, s) { k.wedge(d.deep, 0, -.18, 0, .178, .46, .2, .92); k.box(d.strap, 0, -.16, 0, .19, .045, .212); k.box(d.metal, s * .095, -.2, .02, .016, .13, .04); },
    calf(k, d) { k.wedge(d.deep, 0, -.2, 0, .168, .42, .19, .86); for (let i = 0; i < 5; i++) k.box(i % 2 ? d.lit : d.coat, 0, -.09 - i * .062, 0, .18 - i * .004, .036, .204 - i * .005, .09 * (i % 2 ? 1 : -1)); k.wedge(d.coat, 0, -.01, .07, .13, .12, .08, .8); },
    foot(k, d) { k.box(d.strap, 0, -.045, .02, .165, .13, .24); k.box(d.trim, 0, .018, -.005, .175, .02, .2); },
    ball(k, d) { k.box(d.strap, 0, .01, .04, .165, .06, .12); k.box(d.coat, 0, .02, .1, .02, .05, .02); },
  },
  archer: {
    thigh(k, d, s) { k.wedge(d.hide, 0, -.18, 0, .178, .46, .2, .94); k.box(d.strap, s * .06, -.12, .085, .07, .1, .04); },
    calf(k, d) { k.wedge(d.strap, 0, -.24, 0, .17, .36, .19, .9); k.wedge(d.hide, 0, -.055, 0, .22, .11, .24, .86); k.box(d.trim, 0, -.004, 0, .226, .018, .246); for (const y of [-.2, -.3]) { k.box(d.hide, 0, y, 0, .176, .03, .2); k.box(d.metal, 0, y, .102, .045, .034, .012); } },
    foot(k, d) { k.box(d.strap, 0, -.04, .02, .175, .13, .25); k.box(d.deep, 0, -.1, .02, .185, .025, .26); },
    ball(k, d) { k.box(d.strap, 0, .018, .045, .175, .07, .13); k.box(d.deep, 0, -.014, .045, .185, .022, .14); },
  },
  mage: {
    thigh(k, d) { k.wedge(d.deep, 0, -.18, 0, .172, .46, .195, .92); },
    calf(k, d) { k.wedge(d.deep, 0, -.14, 0, .165, .3, .185, .95); k.wedge(d.coat, 0, -.32, 0, .16, .18, .18, .96); k.box(d.metal, 0, -.235, 0, .18, .026, .2); k.gem(d.gem, 0, -.235, .104, .05, .06, .025); },
    foot(k, d) { k.box(d.coat, 0, -.04, .02, .16, .12, .24); k.box(d.metal, 0, -.1, .02, .17, .022, .25); },
    ball(k, d) { k.wedge(d.coat, 0, .02, .045, .13, .075, .11, 1.2, 1.1); k.wedge(d.lit, 0, .055, .125, .05, .1, .05, 1.7, 1.4, 0, .5); k.gem(d.metal, 0, .115, .155, .045, .045, .045); k.box(d.metal, 0, -.014, .045, .168, .022, .13); },
  },
  tamer: {
    thigh(k, d) { k.wedge(d.deep, 0, -.18, 0, .182, .46, .205, .95); k.box(d.strap, 0, -.25, 0, .186, .03, .21); },
    calf(k, d) {
      k.wedge(d.coat, 0, -.25, 0, .175, .34, .2, .92); k.wedge(d.cloth, 0, -.09, 0, .21, .09, .235, 1.1); for (const x of [-.06, 0, .06]) k.wedge(d.cloth, x, -.15, .11, .06, .06, .03, .35);
      k.wedge(d.lit, 0, .02, .085, .14, .13, .07, .8); k.gem(d.metal, 0, .02, .125, .05, .06, .03); k.box(d.strap, 0, -.25, 0, .182, .025, .205, .2); k.box(d.strap, 0, -.31, 0, .18, .025, .2, -.2);
    },
    foot(k, d) { k.box(d.coat, 0, -.04, .02, .18, .13, .25); k.box(d.strap, 0, -.1, .02, .19, .025, .26); k.box(d.cloth, 0, .03, -.01, .19, .035, .21); },
    ball(k, d) { k.box(d.coat, 0, .018, .045, .18, .07, .13); k.box(d.strap, 0, -.014, .045, .19, .022, .14); for (const x of [-.055, 0, .055]) k.wedge('#fff3d6', x, .012, .118, .03, .035, .035, .5); },
  },
};

const library = new Map();
const keep = (key, make) => { if (!library.has(key)) library.set(key, make()); return library.get(key); };
const side = (bone) => (bone.endsWith('_l') ? 1 : -1), limb = (bone) => bone.replace(/_[lr]$/, '');
function sewn(key, ...jobs) { return keep(key, () => { const k = tools(); for (const [draw, dye, s] of jobs) draw(k, dye, s); return k.finish(); }); }

/** A piece of the person as plain triangles about its joint. (The file packs its numbers small: they cannot be moved in place.) */
function plainOf({ geometry: g, matrixWorld }) {
  const n = g.index?.count ?? g.attributes.position.count, P = [], C = [], v = new T.Vector3();
  for (let i = 0; i < n; i++) {
    const k = g.index ? g.index.getX(i) : i, c = g.attributes.color;
    v.fromBufferAttribute(g.attributes.position, k).applyMatrix4(matrixWorld);
    P.push(v.x, v.y, v.z); C.push(c.getX(k), c.getY(k), c.getZ(k));
  }
  const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(P, 3)); out.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  out.computeVertexNormals(); return out;
}

/** The person's own head without the feather hat: every block that starts above the brow goes. */
export function bareHead(part) {
  return keep('bare:' + part.geometry.uuid, () => {
    const g = plainOf(part);
    const p = g.attributes.position, c = g.attributes.color, up = [...Array(p.count).keys()], at = new Map();
    const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < p.count; i++) {
      if (i % 3) up[root(i)] = root(i - i % 3);
      const id = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(4)).join();
      if (at.has(id)) up[root(i)] = root(at.get(id)); else at.set(id, i);
    }
    const foot = new Map();
    for (let i = 0; i < p.count; i++) { const r = root(i); foot.set(r, Math.min(foot.get(r) ?? 9, p.getY(i))); }
    const P = [], C = [];
    for (let i = 0; i < p.count; i++) if (foot.get(root(i)) < .15) { P.push(p.getX(i), p.getY(i), p.getZ(i)); C.push(c.getX(i), c.getY(i), c.getZ(i)); }
    const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(P, 3)); out.setAttribute('color', new T.Float32BufferAttribute(C, 3));
    out.computeVertexNormals(); g.dispose(); return out;
  });
}
function joined(key, a, b) {
  return keep(key, () => {
    const g = new T.BufferGeometry();
    for (const n of ['position', 'color', 'normal']) g.setAttribute(n, new T.Float32BufferAttribute([...a.attributes[n].array, ...b.attributes[n].array], 3));
    return g;
  });
}

/**
 * What a bone wears in this choice, about the joint as it stands at rest, or null for the hero's own (artkit.js
 * costume). part: the person's own piece there. stand: on a clothes stand, a wooden block for a face.
 */
export function cutOf(choice, bone, part, stand = false) {
  const { head, body, legs } = choice, s = side(bone), name = limb(bone);
  if (bone === 'Head') {
    if (head === 'own' && !stand) return null;
    const hat = head === 'own' ? null : sewn('head:' + head, [HEAD[head], DYE[head]]);
    const face = stand ? sewn('block', [(k) => { k.box('#d9a66a', 0, .09, -.01, .34, .27, .34); k.box('#b57f45', 0, -.045, -.01, .2, .03, .2); k.box('#b57f45', 0, .09, .163, .02, .2, .012); k.box('#b57f45', 0, .12, .163, .2, .02, .012); }]) : bareHead(part);
    return hat ? joined(`Head:${head}:${stand}:${stand ? '' : part.geometry.uuid}`, face, hat) : face;
  }
  if (name === 'hand' && stand) return sewn('peg' + s, [(k) => k.box('#d9a66a', s * .05, 0, 0, .13, .1, .1)]);
  const over = BODY[body]?.[name], leg = LEGS[legs]?.[name];
  // Skirts of a long coat hang over whatever the legs wear, so both are drawn: the coat's half and the leg's own.
  if (/^(thigh|calf|foot|ball)$/.test(name)) {
    const own = leg ? sewn(`legs:${legs}:${bone}`, [leg, DYE[legs], s]) : null;
    if (!over) return own;
    const skirt = sewn(`skirt:${body}:${bone}`, [over, DYE[body], s]);
    return joined(`${body}+${legs}:${bone}:${own ? '' : part.geometry.uuid}`, own || keep('own:' + part.geometry.uuid, () => plainOf(part)), skirt);
  }
  return over ? sewn(`body:${body}:${bone}`, [over, DYE[body], s]) : null;
}

/** The night cloak: four lengths of cloth, each hung from the last, that lag behind whoever wears them. */
export const CAPE = { y: .06, z: -.17, step: .27, n: 4 };
export function capeOf(body) {
  if (body !== 'night') return null;
  const d = DYE.night;
  return Array.from({ length: CAPE.n }, (_, i) => sewn('cape' + i, [(k) => {
    const w = .5 + i * .05, h = CAPE.step, end = i === CAPE.n - 1;
    if (!end) k.wedge(i % 2 ? d.coat : d.coat, 0, -h / 2 - .005, 0, w, h + .03, .03, (w + .05) / w);
    else for (const [x, n] of [[-.27, 1], [-.135, .72], [0, 1.08], [.135, .78], [.27, .95]]) { k.wedge(d.coat, x, -h * n / 2, 0, .14, h * n, .028, .72); k.box(d.trim, x, -h * n, 0, .098, .016, .034); }
    for (const s of [-1, 1]) if (!end) k.box(d.lit, s * (w / 2 - .012), -h / 2, .002, .035, h + .02, .04, s * .09);
    if (!i) { k.box(d.trim, 0, -.02, -.006, w * .96, .02, .036); k.box(d.trim, 0, -.17, -.018, .1, .1, .012, .78); k.box(d.coat, 0, -.17, -.02, .055, .055, .014, .78); }
    // the lining, seen when it lifts
    if (!end) k.wedge(d.trim, 0, -h / 2, .016, w * .86, h, .006, (w + .05) / w);
  }]));
}
