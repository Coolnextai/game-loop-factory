// The bar over a stage (stage.js, SU.19): which part and which kind of stage this is, what the hero is doing now
// (a watched stage), the things on it to go to, and slow, pause, again. The page (main.js) does what is pressed.
// SU.23 (the user, 12-15: the stage was buried and said nothing of how to use it): it says how this stage is used —
// the keys the part is tried with, from its own declaration (show.keys, the buttons of actions.js), or that it plays
// itself, or that it turns round by itself — and the whole game's screen (bars, money, the task, the menu) is hidden.
import { BUTTONS } from './actions.js';

const coarse = () => matchMedia('(pointer: coarse)').matches;

/** How a stage is used, in words: the keys of a stage that is tried, what a watched or walked-round one does. */
export function howTo(st, { touch = false } = {}) {
  if (st.kind === 'watch') return '自动演示：上面能慢放、暂停、重来';
  if (st.kind === 'look') return touch ? '自己会转着看；点上面的名字去看那一样，手指拖动能转' : '自己会转着看；点上面的名字去看那一样，拖动鼠标能转';
  const keys = (st.keys || []).filter((k) => BUTTONS[k]);
  const name = (k) => st.keyNames?.[k] || BUTTONS[k].touch;
  if (touch) return keys.length ? `用屏上的按钮：${keys.map(name).filter(Boolean).join('、')}` : '用屏上的摇杆走';
  return ['WASD 走', '鼠标 转镜头', ...keys.map((k) => `${BUTTONS[k].show} ${name(k) || k}`)].join(' · ');
}

// the touch buttons a stage keeps: those of the keys it is tried with (a 'use' is the 互动 button); none on a stage
// that plays itself or turns round by itself (on a phone they covered the stage, SU.23)
const TOUCH_CLASS = { use: 'talk' };
export const touchKeep = (st) => (st.kind === 'try' ? (st.keys || []).filter((k) => BUTTONS[k]?.touch).map((k) => TOUCH_CLASS[k] || k) : []);

export function createStageBar(st, { onPick, onSlow, onPause, onAgain, onMap }) {
  document.body.classList.add('staged');
  const el = document.createElement('div'); el.className = 'stagebar-act';
  el.dataset.kind = st.kind || '';
  const head = document.createElement('div'); head.className = 'sb-head';
  const title = document.createElement('b'); title.textContent = st.name;
  const kind = document.createElement('span'); kind.textContent = st.kindName;
  const now = document.createElement('em');
  head.append(title, kind);
  if (st.maps?.length > 1) {
    const select = document.createElement('select');
    select.setAttribute('aria-label', '展台地图');
    for (const x of st.maps) select.add(new Option(x.name, x.id));
    select.value = st.map;
    select.onchange = () => onMap(select.value);
    head.append(select);
  }
  head.append(now);
  const btns = document.createElement('div'); btns.className = 'sb-btns';
  const btn = (text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.onclick = () => { fn(b); }; btns.append(b); return b; };
  btn('慢放', (b) => b.classList.toggle('on', onSlow()));
  btn('暂停', (b) => b.classList.toggle('on', onPause()));
  btn('重来', () => onAgain());
  head.append(btns);
  el.append(head);
  const list = document.createElement('div'); list.className = 'sb-list';
  st.exhibits.forEach((x, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = x.n > 1 ? `${x.name}×${x.n}` : x.name;
    if (x.extra) b.classList.add('extra');
    b.onclick = () => onPick(i, true);
    list.append(b);
  });
  if (st.more) { const s = document.createElement('span'); s.textContent = `还有 ${st.more} 样没摆出来`; list.append(s); }
  if (st.exhibits.length > 1) el.append(list);
  if (st.kind) { const how = document.createElement('div'); how.className = 'sb-how'; how.textContent = howTo(st, { touch: coarse() }); el.append(how); }
  const style = document.createElement('style');
  style.textContent = `.stagebar-act{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:30;display:flex;flex-direction:column;gap:6px;align-items:center;max-width:min(920px,96vw);font:13px/1.4 system-ui,sans-serif;color:#1d2030;pointer-events:none}
.stagebar-act .sb-list{flex-wrap:nowrap!important;overflow-x:auto;max-width:96vw;justify-content:flex-start!important}.stagebar-act .sb-list button{white-space:nowrap}
.stagebar-act .sb-head,.stagebar-act .sb-list{pointer-events:auto;background:#ffffffe8;border-radius:12px;box-shadow:0 2px 10px #0002;padding:6px 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center}
.stagebar-act .sb-how{background:#1d2030cc;color:#fff;border-radius:999px;padding:4px 12px;font-size:12px}
@media (max-width:700px){.stagebar-act{top:6px;font-size:12px}.stagebar-act .sb-head{gap:6px;padding:4px 8px}}
.stagebar-act span{color:#6a6e80}.stagebar-act em{font-style:normal;color:#5b4bd1;min-width:4em}
.stagebar-act select{font:inherit;max-width:min(38vw,16em);padding:4px;color:inherit;background:#eef0f5;border:0;border-radius:8px}
.stagebar-act button{border:0;border-radius:8px;background:#eef0f5;padding:4px 9px;font:inherit;cursor:pointer}
.stagebar-act button.on{background:#5b4bd1;color:#fff}.stagebar-act .sb-list button.extra{background:#f4efe3}
.stagebar-act .sb-list button.at{outline:2px solid #5b4bd1}
body.staged .hud.status,body.staged .hud.task,body.staged .hud.views{display:none!important}
body.staged:has(.stagebar-act[data-kind="watch"]) .modebar{display:none}
body.staged .touch-btn${touchKeep(st).map((c) => `:not(.${c})`).join('')}{display:none!important}
@media (pointer:coarse) and (max-height:420px){body.staged .touch-btn.hook,body.staged .touch-btn.power{left:auto;right:20px;bottom:110px;top:auto}body.staged .touch-btn.lock{right:110px;bottom:100px}}
@media (pointer:coarse) and (max-width:600px){.stagebar-act{left:8px;transform:none;align-items:flex-start;max-width:calc(100vw - 96px)}.stagebar-act .sb-list{max-width:calc(100vw - 96px)}}`;
  document.head.append(style); document.body.append(el);
  return {
    say(t) { now.textContent = t || ''; },
    at(i) { [...list.querySelectorAll('button')].forEach((b, j) => b.classList.toggle('at', j === i)); },
  };
}
