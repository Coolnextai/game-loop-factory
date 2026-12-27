/* grit.js: the small stuff on the ground close to the eye, as one picture that repeats every four metres. Crumbs and their
   shadows, scuffs on earth, short strokes in the turf. Worked out for every pixel of every frame these took a sixth of the
   whole picture's time. Painted once, they cost one look, and the smaller copies of the picture fade them out with distance. */
import * as T from 'three';

const lcg = s => () => (s = s * 48271 % 2147483647) / 2147483647;
export const TILE = 4, GRAIN = 1024; // metres, and dots along a side
/** red: a crumb above the middle, its shadow below it. green: how light the crumb is. blue: earth swept lighter or darker. alpha: a stroke in the turf, lighter or darker. */
export function gritPicture(n = GRAIN) {
  const out = new Uint8Array(n * n * 4).fill(128), r = lcg(41), per = n / TILE;
  // A thing `long` one way and `wide` across, turned by (c, s), at (x, y). cover(m, q): how much of the pixel there, along and
  // across it, belongs to it. Only the slanting strip it lies in is walked. What leaves on one side comes back in on the other.
  const splat = (x, y, c, s, long, wide, cover, put) => {
    const X = Math.round(x * per), Y = Math.round(y * per), dx = .5 - x * per + X, dy = .5 - y * per + Y, L = long * per + 1, D = wide * per + 1, R = Math.ceil(Math.hypot(L, D)), C = Math.abs(c) < 1e-3 ? 1e-3 : c, S = Math.abs(s) < 1e-3 ? 1e-3 : s;
    for (let j = -R; j <= R; j++) {
      const v = j + dy, a = -v * s / C, b = L / Math.abs(C), e = v * c / S, f = D / Math.abs(S), row = (Y + j + n) % n * n;
      for (let i = Math.max(-R, Math.ceil(Math.max(a - b, e - f) - dx)), to = Math.min(R, Math.max(a - b, e - f) > Math.min(a + b, e + f) ? -R - 1 : Math.floor(Math.min(a + b, e + f) - dx)); i <= to; i++) {
        const u = i + dx, k = cover((u * c + v * s) / per, (v * c - u * s) / per); if (k > 0) put((row + (X + i + n) % n) * 4, k < 1 ? k : 1);
      }
    }
  };
  const mix = (at, to, k) => { out[at] = Math.round(out[at] + (to - out[at]) * k); };
  // Scuffs run roughly one way.
  for (let i = 0; i < 46; i++) {
    const a = .55 + (r() - .5) * .8, long = .14 + .24 * r(), wide = .025 + .04 * r(), bend = (r() - .5) * 1.6, to = i % 2 ? 235 : 20;
    splat(r() * TILE, r() * TILE, Math.cos(a), Math.sin(a), long, wide + Math.abs(bend) * long * long, (m, q) => { q = (q + bend * m * m) / wide; m /= long; return (1 - m * m - q * q) * 2.4; }, (at, k) => mix(at + 2, to, k));
  }
  for (let i = 0; i < 1150; i++) {
    const a = r() * 6.28, long = .055 + .045 * r(), wide = .008 + .007 * r(), bend = (r() - .5) * 5, to = r() > .42 ? 255 : 0;
    splat(r() * TILE, r() * TILE, Math.cos(a), Math.sin(a), long, wide + Math.abs(bend) * long * long, (m, q) => { const t = m / long; return (wide * (1 - t * t) - Math.abs(q + bend * m * m)) * per + .5; }, (at, k) => mix(at + 3, to, k));
  }
  // Six-sided crumbs, mostly small, a few side by side.
  let x = 0, y = 0;
  for (let i = 0; i < 1500; i++) {
    if (r() < .45) { x += (r() - .5) * .3; y += (r() - .5) * .3; } else { x = r() * TILE; y = r() * TILE; }
    x = (x + TILE) % TILE; y = (y + TILE) % TILE;
    const R = .008 + .026 * r() ** 2.2, a = r() * 6.28, c = Math.cos(a), s = Math.sin(a), flat = 1.15 + .5 * r(), light = 90 + 130 * r();
    const side = (m, q) => { m = Math.abs(m); q = Math.abs(q) * flat; return Math.max(m * .86 + q * .5, q); };
    splat(x + R * .45, y + R * .35, c, s, R * 1.3, R * 1.1, (m, q) => (R * 1.1 - side(m, q)) * per + .5, (at, k) => { if (out[at] <= 128) mix(at, 0, k); });
    splat(x, y, c, s, R * 1.3, R, (m, q) => (R - side(m, q)) * per + .5, (at, k) => mix(at, 255, k));
    splat(x, y, c, s, R * 1.7, R * 1.4, (m, q) => R * 1.4 - side(m, q), at => { out[at + 1] = light; }); // a little past its edge, or the edge takes on another's
  }
  return out;
}

let made;
/** One for the whole game: every ground looks at the same picture. */
export function gritMap() {
  if (made) return made;
  made = new T.DataTexture(gritPicture(), GRAIN, GRAIN); made.wrapS = made.wrapT = T.RepeatWrapping; made.magFilter = T.LinearFilter; made.minFilter = T.LinearMipmapLinearFilter;
  made.generateMipmaps = true; made.needsUpdate = true; return made;
}
