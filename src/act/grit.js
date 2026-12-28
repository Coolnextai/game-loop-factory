/* grit.js: what a ground is painted with, kept as two pictures that repeat. The small stuff close to the eye, every four metres: Crumbs and their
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

export const CLOTH = 32, WEFT = 1024; // metres, and dots along a side
const CELLS = [9, 54, 147], SEEDS = [1998, 983, 976], POOLS = 18; // how many patches lie along a side, coarse to fine; seeds that come out even; how many pools
/** The patches a ground is made of, as one picture that repeats every 32 metres: red broad stretches, green lobes, blue the fine
    ragged edge, alpha how far it is to the middle of the nearest pool, in pools. Every pixel of the ground asks for them in every
    frame, and worked out there they took most of its time. Only the soft values are kept. Where turf ends and one tone meets the
    next is still cut on the screen, so a line stays as sharp as the screen is. Comes with its smaller copies, largest first. */
export function softPicture(n = WEFT) {
  const out = new Float32Array(n * n * 4);
  CELLS.forEach((cells, c) => {
    const r = lcg(SEEDS[c]), dots = Float32Array.from({ length: cells * cells }, r), at = new Int32Array(n), next = new Int32Array(n), f = new Float32Array(n);
    for (let i = 0; i < n; i++) { const u = (i + .5) / n * cells, k = Math.floor(u), t = u - k; at[i] = k; next[i] = (k + 1) % cells; f[i] = t * t * (3 - 2 * t); }
    for (let j = 0; j < n; j++) {
      const a = at[j] * cells, b = next[j] * cells, v = f[j];
      for (let i = 0; i < n; i++) { const l = dots[a + at[i]], m = dots[a + next[i]], p = dots[b + at[i]], q = dots[b + next[i]], top = l + (m - l) * f[i]; out[(j * n + i) * 4 + c] = top + (p + (q - p) * f[i] - top) * v; }
    }
  });
  // A distance bends too little to need every dot worked out: every other one, and the middle between them.
  const r = lcg(907), mid = Float32Array.from({ length: POOLS * POOLS * 2 }, () => .5 + .72 * (r() - .5)), h = n >> 1, far = new Float32Array(h * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) {
    const x = (i + .25) / h * POOLS, y = (j + .25) / h * POOLS, a = Math.floor(x), b = Math.floor(y); let least = 9;
    for (let v = b - 1; v <= b + 1; v++) for (let u = a - 1; u <= a + 1; u++) { const o = ((v + POOLS) % POOLS * POOLS + (u + POOLS) % POOLS) * 2, dx = u + mid[o] - x, dy = v + mid[o + 1] - y, l = dx * dx + dy * dy; if (l < least) least = l; }
    far[j * h + i] = Math.sqrt(least) / 2; // never as far as two
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = i >> 1, b = (j >> 1) * h, u = i & 1 ? (a + 1) % h : a, v = j & 1 ? ((j >> 1) + 1) % h * h : b;
    out[(j * n + i) * 4 + 3] = (far[b + a] + far[b + u] + far[v + a] + far[v + u]) / 4;
  }
  const all = [out];
  for (let m = n >> 1, big = out; m; m >>= 1) {
    const small = new Float32Array(m * m * 4), w = m * 8;
    for (let j = 0; j < m; j++) for (let i = 0; i < m * 4; i++) { const k = j * 2 * w + (i >> 2) * 8 + (i & 3); small[j * m * 4 + i] = .25 * (big[k] + big[k + 4] + big[k + w] + big[k + w + 4]); }
    all.push(big = small);
  }
  return all;
}

let made, soft;
/** One for the whole game. */
export function softMap() {
  if (soft) return soft;
  const mipmaps = softPicture().map((a, k) => ({ data: Uint8Array.from(a, v => v * 255 + .5), width: WEFT >> k, height: WEFT >> k }));
  soft = new T.DataTexture(mipmaps[0].data, WEFT, WEFT); soft.mipmaps = mipmaps; soft.generateMipmaps = false;
  soft.wrapS = soft.wrapT = T.RepeatWrapping; soft.magFilter = T.LinearFilter; soft.minFilter = T.LinearMipmapNearestFilter; soft.needsUpdate = true; return soft;
}
/** One for the whole game: every ground looks at the same picture. */
export function gritMap() {
  if (made) return made;
  made = new T.DataTexture(gritPicture(), GRAIN, GRAIN); made.wrapS = made.wrapT = T.RepeatWrapping; made.magFilter = T.LinearFilter; made.minFilter = T.LinearMipmapNearestFilter;
  made.generateMipmaps = true; made.needsUpdate = true; return made;
}
