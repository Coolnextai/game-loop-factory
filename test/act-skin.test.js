// skin.css: one look for every panel, one table a drawing. A drawing without its table would open grey panels, and a
// table with a weak pair of colours would hide words in all of them at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { DRAWINGS } from '../src/act/direction.js';

const css = fs.readFileSync('src/act/skin.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const table = (body) => Object.fromEntries([...body.matchAll(/(--k-[a-z0-9-]+):([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const base = table(/(?:^|\n)body \{([^}]*)\}/.exec(css)[1]);
const own = (id) => { const m = new RegExp(`body\\[data-drawn=${id}\\] \\{([^}]*)\\}`).exec(css); return m && table(m[1]); };
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('every drawing fills in the whole table, so a new one cannot be left with another\'s panels', () => {
  assert.ok(DRAWINGS.length >= 6);
  for (const { id } of DRAWINGS.filter((d) => d.id !== 'original')) {
    const t = own(id);
    assert.ok(t, `${id}: skin.css has no body[data-drawn=${id}] block`);
    const left = Object.keys(base).filter((k) => !(k in t) && k !== '--k-tool');
    assert.deepEqual(left, [], `${id}: not said`);
  }
});

test('words can be read on everything they stand on, in every drawing', () => {
  const pairs = [['--k-text', ['page', 'pane', 'well']], ['--k-dim', ['page', 'pane', 'well']], ['--k-head', ['page', 'pane', 'well']],
    ['--k-good', ['page', 'well']], ['--k-bad', ['page', 'well']], ['--k-go-ink', ['go']], ['--k-good-ink', ['good']]];
  for (const { id } of DRAWINGS) {
    const t = { ...base, ...own(id) };
    for (const [ink, grounds] of pairs) for (const g of grounds) {
      const c = contrast(t[ink], t[`--k-${g}`]);
      assert.ok(c >= 4.5, `${id}: ${ink} on --k-${g} is ${c.toFixed(1)}, under 4.5`);
    }
  }
});

test('the page loads the look after the layout, and a built game carries it', () => {
  const html = fs.readFileSync('src/act/index.html', 'utf8');
  assert.ok(html.indexOf('skin.css') > html.indexOf('style.css') && html.indexOf('style.css') > 0);
  assert.match(fs.readFileSync('scripts/act-bundle.mjs', 'utf8'), /'skin\.css'/);
});

test('the built page loads both sheets in order, each with the build on it, so a new look is never an old one from the cache', async () => {
  const added = [], el = () => ({}), document = { currentScript: { src: 'http://x/act/launch.js', dataset: { entry: 'main.js', style: 'style.css skin.css' } }, baseURI: 'http://x/act/', createElement: el, head: { append: (e) => added.push(e) }, querySelector: () => ({}) };
  vm.runInNewContext(fs.readFileSync('platform/src/launch.js', 'utf8'), { document, URL, fetch: async () => ({ ok: true, json: async () => ({ commit: 'abc', built: '1' }) }) });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(added.map((l) => l.href), ['http://x/act/style.css?v=abc-1', 'http://x/act/skin.css?v=abc-1']);
  assert.match(fs.readFileSync('scripts/platform-build.mjs', 'utf8'), /styles\.map\(\(s\) => s\[1\]\)\.join\(' '\)/);
});

test('the rules name colours by their part, never by a value of their own', () => {
  const rules = css.slice(css.indexOf(':is(.hud.panel'));
  const loose = [...rules.matchAll(/#[0-9a-f]{3,8}\b/gi)].map((m) => m[0]);
  // shades of black under things, and the alarm that is red in every drawing
  assert.deepEqual(loose.filter((c) => !['#070b16b8', '#0006', '#8f2a24ee', '#ffb39a', '#fff4e6'].includes(c)), []);
});
