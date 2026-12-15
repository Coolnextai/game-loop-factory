// The bar over a stage (stage.js, SU.19): which part and which kind of stage this is, what the hero is doing now
// (a watched stage), the things on it to go to, and slow, pause, again. The page (main.js) does what is pressed.
export function createStageBar(st, { onPick, onSlow, onPause, onAgain }) {
  const el = document.createElement('div'); el.className = 'stagebar-act';
  const head = document.createElement('div'); head.className = 'sb-head';
  head.innerHTML = `<b>展台 · ${st.name}</b><span>${st.kindName}</span><em></em>`;
  const now = head.querySelector('em');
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
  if (st.exhibits.length) el.append(list);
  const style = document.createElement('style');
  style.textContent = `.stagebar-act{position:fixed;top:44px;left:50%;transform:translateX(-50%);z-index:30;display:flex;flex-direction:column;gap:6px;align-items:center;max-width:min(920px,96vw);font:13px/1.4 system-ui,sans-serif;color:#1d2030;pointer-events:none}
.stagebar-act .sb-list{flex-wrap:nowrap!important;overflow-x:auto;max-width:96vw;justify-content:flex-start!important}.stagebar-act .sb-list button{white-space:nowrap}
.stagebar-act .sb-head,.stagebar-act .sb-list{pointer-events:auto;background:#ffffffe8;border-radius:12px;box-shadow:0 2px 10px #0002;padding:6px 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center}
@media (max-width:700px){.stagebar-act{top:38px;font-size:12px}.stagebar-act .sb-head{gap:6px;padding:4px 8px}}
.stagebar-act span{color:#6a6e80}.stagebar-act em{font-style:normal;color:#5b4bd1;min-width:4em}
.stagebar-act button{border:0;border-radius:8px;background:#eef0f5;padding:4px 9px;font:inherit;cursor:pointer}
.stagebar-act button.on{background:#5b4bd1;color:#fff}.stagebar-act .sb-list button.extra{background:#f4efe3}
.stagebar-act .sb-list button.at{outline:2px solid #5b4bd1}`;
  document.head.append(style); document.body.append(el);
  return {
    say(t) { now.textContent = t || ''; },
    at(i) { [...list.querySelectorAll('button')].forEach((b, j) => b.classList.toggle('at', j === i)); },
  };
}
