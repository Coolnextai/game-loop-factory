// The chat box where one sentence changes the game (edit.js, plan W2.20, A14): type a sentence, 改;
// what it changed (or why it did not) is said under it; every sentence kept so far is listed with
// what it changed, and the last one can be undone. The game waits while the box is open.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * send(text) → { said } | { why }; undo() → { said } | { why }; history() → [{ text, said }].
 * After a sentence kept or undone the page loads the game again (main.js), so the box only says it.
 */
export function createChat({ send, undo, history }) {
  const box = document.createElement('div'); box.className = 'hud panel chat'; box.hidden = true;
  document.body.appendChild(box);
  let note = '';
  function draw() {
    const h = history();
    box.innerHTML = `<div class="top"><b>说一句改游戏</b><span></span><button class="x" data-x="1">关</button></div>
      <form class="say"><input name="t" autocomplete="off" placeholder="比如：货郎多卖一把铁刃"><button type="submit">改</button></form>
      ${note ? `<div class="note">${note}</div>` : ''}
      <div class="sec">已经改过的${h.length ? '' : '：还没有'}</div>
      ${h.map((x, i) => `<div class="said"><b>“${esc(x.text)}”</b>${x.said.map((l) => `<div>${esc(l)}</div>`).join('')}${i === h.length - 1 ? '<button data-undo="1">撤销这一句</button>' : ''}</div>`).reverse().join('')}`;
    const input = box.querySelector('input');
    box.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const r = send(input.value);
      note = r.why ? esc(r.why) : `改好了：${r.said.map(esc).join('；')}<br>马上重新载入…`;
      draw();
    };
    box.querySelector('[data-x]').onclick = () => close();
    const u = box.querySelector('[data-undo]');
    if (u) u.onclick = () => { const r = undo(); note = r.why ? esc(r.why) : `撤销了：${r.said.map(esc).join('；')}<br>马上重新载入…`; draw(); };
    return input;
  }
  function open() { note = ''; box.hidden = false; draw().focus(); }
  function close() { box.hidden = true; box.querySelector('input')?.blur(); }
  return { open, close, isOpen: () => !box.hidden };
}
