// The check-up of the picture on this very machine: how many ms a picture takes, and how many of them go to the ground,
// the grass, the people, the light. What one machine is quick at another is not, so nobody can say it from elsewhere.
// The game stands still meanwhile. The same picture is drawn again and again, each time without one kind of thing, and what
// is saved is what that kind costs. Nothing in the scene is touched: a thing is left out as it is handed to the card.

import { STILL } from './shadows.js';

/** In this order on the page. 'shade' is drawing the shadows, not the things that cast them. */
export const KINDS = { ground: '地面', grass: '草', things: '房子、树和石头', people: '人和兽', sky: '天空', shade: '影子', clear: '水、火和字' };
export const TRIAL = { seconds: 18, batch: 24, most: 10, live: 2.5 }; // batch: ms one look should last at least; live: seconds of play watched first

const middle = (list) => { const a = [...list].sort((x, y) => x - y), n = a.length; return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : 0; };

/** What a thing in the picture is; null for the steps after the scene, which are never left out. */
export function kindOf(o, m, { scene, sky, people }) {
  if (o === sky) return 'sky';
  if (m?.defines?.GROUND) return 'ground';
  if (o.geometry?.attributes?.lkSeed) return 'grass';
  let top = o, body = false; for (; top; top = top.parent) { if (top.name === 'crowd' || people.has(top)) body = true; if (top === scene) break; }
  return !top ? null : m?.transparent ? 'clear' : body ? 'people' : 'things';
}

/** Leaves kinds out of what a renderer draws, until undone. The shadows come with no scene: that is how three.js draws them. */
export function leaveOut(renderer, about) {
  const own = Object.getOwnPropertyDescriptor(renderer, 'renderBufferDirect'), draw = renderer.renderBufferDirect, known = new WeakMap(); let off = new Set();
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    if (off.size) {
      let kind = 'shade'; if (scene !== null) { kind = known.get(object); if (kind === undefined) known.set(object, kind = kindOf(object, material, about())); }
      // What stands still is drawn into a map that is kept: left out there, it would have no shadow afterwards.
      if (off.has(kind) && !(kind === 'shade' && object.layers.mask & STILL)) return;
    }
    return draw.call(this, camera, scene, geometry, material, object, group);
  };
  return { set(kinds) { off = new Set(kinds); }, undo() { if (own) Object.defineProperty(renderer, 'renderBufferDirect', own); else delete renderer.renderBufferDirect; } };
}

/**
 * Measures. trial: { draw(kinds left out), wait() until the card is done, small(on) a quarter of the pixels, undo() }.
 * next: resolves when the browser is ready for another picture. say(share done).
 * Each look at a picture with something missing is followed by the whole picture, for two reasons: the two are
 * compared on a machine in the same state, and the screen is only ever shown the whole one, so nothing flashes.
 */
export async function measure(trial, { now = () => performance.now(), next, say = () => {}, cfg = TRIAL } = {}) {
  const kinds = Object.keys(KINDS), looks = [...kinds.map(id => ({ id, off: [id] })), { id: 'after', off: kinds }, { id: 'small', off: [], small: true }];
  for (const l of looks) l.saved = [];
  const all = [], game = [], beats = []; let times = 1;
  const look = (off, n) => {
    let total = 0, own = 0;
    for (let i = 0; i < n; i++) { const a = now(); trial.draw(off); const b = now(); trial.wait(); total += now() - a; own += b - a; }
    return { total: total / n, own: own / n };
  };
  try {
    // How often the screen itself asks for a picture, while nothing is being drawn.
    let was = await next(); for (let i = 0; i < 12; i++) { const t = await next(); beats.push(t - was); was = t; }
    trial.wait(); const first = look([], 2), start = now(); times = Math.max(1, Math.min(cfg.most, Math.ceil(cfg.batch / Math.max(.2, first.total))));
    for (let round = 0; !round || now() - start < cfg.seconds * 1000; round++) for (const l of looks) {
      await next();
      let one;
      if (l.small) { trial.small(true); try { look([], 1); one = look([], times); } finally { trial.small(false); } look([], 1); } else one = look(l.off, times);
      const whole = look([], times); all.push(whole.total); game.push(whole.own); l.saved.push(whole.total - one.total);
      say(Math.min(1, (now() - start) / cfg.seconds / 1000)); if (round && now() - start > cfg.seconds * 1000) break;
    }
  } finally { trial.undo(); }
  const frame = middle(all), saved = Object.fromEntries(looks.map(l => [l.id, Math.max(0, middle(l.saved))]));
  return { frame, game: Math.min(frame, middle(game)), screen: middle(beats), after: Math.max(0, frame - saved.after), small: Math.max(0, frame - saved.small), rounds: looks[0].saved.length, parts: kinds.map(id => ({ id, ms: saved[id] })) };
}

const ms = (v) => (v < 9.95 ? v.toFixed(1) : String(Math.round(v)));

/** What it comes to, in one sentence. live: { fps } while playing. */
export function verdict(r, { live = null, card = null } = {}) {
  if (card?.none) return '没用上显卡，全靠处理器在画。到浏览器设置里打开硬件加速，会快很多。';
  const could = 1000 / r.frame, limit = r.screen ? 1000 / r.screen : 60;
  if (live?.fps && live.fps < limit * .8 && live.fps < could * .6) return `画一张只要 ${ms(r.frame)} 毫秒，玩起来却只有 ${live.fps} 帧：慢的不是画面，是游戏的计算或系统限了帧。`;
  if (could >= limit * .95) return '画面够快，跟得上屏幕。';
  if (r.game > r.frame * .6) return '慢在程序：东西的件数太多，少画几个点帮不上忙。';
  if (r.small < r.frame * .6) { const top = [...r.parts].sort((a, b) => b.ms - a.ms)[0]; return `慢在显卡要涂的点太多，最费的是${r.after > top.ms ? '光影和收尾' : KINDS[top.id]}。`; }
  return '慢在显卡，但不是点太多：是形状和件数。';
}

/** The page as rows of [name, value], and as text to copy. */
export function report(r, about) {
  const { card, live, size, dots, drawing, lit, step, device } = about;
  const rows = [
    ['画一张', `${ms(r.frame)} 毫秒（程序 ${ms(r.game)}，显卡 ${ms(r.frame - r.game)}）`],
    ...[...r.parts].sort((a, b) => b.ms - a.ms).map(p => [KINDS[p.id], ms(p.ms)]),
    ['光影、描边和收尾', ms(r.after)],
    ['点数只留四分之一', `${ms(r.small)} 毫秒`],
    ['平时玩', `${live?.fps || '—'} 帧，程序 ${ms(live?.own || 0)} 毫秒${live?.gpu != null ? `，显卡 ${ms(live.gpu)} 毫秒` : ''}`],
    ['屏幕', `最多 ${r.screen ? Math.round(1000 / r.screen) : '—'} 帧，${size.join('×')}，${dots} 倍屏${step ? `，画质降了 ${step} 档` : ''}`],
    ['显卡', card?.name || '浏览器没说'],
    ['画风', `${drawing}${lit ? '，开着光影' : '，没开光影'}`],
  ];
  const line = verdict(r, about);
  return { rows, line, text: ['画面体检', line, ...rows.map(([a, b]) => `${a}：${b}`), `量了 ${r.rounds} 轮 · ${device || ''}`].join('\n') };
}

/** The panel. It lies over a game that stands still and takes no key away from it afterwards. */
export function checkupPanel(host = document.body) {
  const box = document.createElement('section'); box.className = 'checkup'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', '画面体检');
  const add = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; box.append(e); return e; };
  add('h3', '画面体检'); const line = add('p', '', 'line'), bar = add('progress'); bar.max = 1; bar.value = 0; host.append(box);
  return {
    say(text, share) { line.textContent = text; if (share != null) bar.value = share; },
    show({ rows, line: said, text }, close) {
      bar.remove(); line.textContent = said; const list = add('dl');
      for (const [a, b] of rows) { const k = document.createElement('dt'), v = document.createElement('dd'); k.textContent = a; v.textContent = b; list.append(k, v); }
      const foot = add('div', '', 'foot'), button = (name, go) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.onclick = e => { e.stopPropagation(); go(b); }; foot.append(b); return b; };
      button('复制', async b => { try { await navigator.clipboard.writeText(text); b.textContent = '复制好了'; } catch { b.textContent = '没复制成，截图吧'; } });
      button('关闭', () => { box.remove(); close(); }).focus();
    },
    remove() { box.remove(); },
  };
}
