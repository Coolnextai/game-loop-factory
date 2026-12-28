// The chat box where one sentence changes the game (edit.js, plan W2.20, A14; with the model: remake.js,
// 样板关 SP.19): type a sentence, 改; what it changed (or why it did not, and what cannot be done yet)
// is said under it; every sentence kept so far is listed with what it changed, and the last one can be
// undone. The game waits while the box is open. With the model, the box first asks for the DeepSeek key,
// kept in this browser only and sent nowhere but the model's own address.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * send(text, onStep) → { said, cannot? } | { why, cannot? } (or a promise of it); undo() → { said } | { why };
 * history() → [{ text, said }]. key: { get(), set(k) } when a model reads the sentence (the box asks for it).
 * After a sentence kept or undone the page loads the game again (main.js), so the box only says it.
 */
export function createChat({ send, undo, history, key = null, hint = '比如：货郎多卖一把铁刃' }) {
  const box = document.createElement('div'); box.className = 'hud panel chat'; box.hidden = true;
  document.body.appendChild(box);
  let note = ''; let busy = false;
  const cannot = (r) => (r.cannot?.length ? `<div class="cannot">还做不出来：${r.cannot.map(esc).join('；')}</div>` : '');
  function draw() {
    const h = history();
    const needKey = key && !key.get();
    box.innerHTML = `<div class="top"><b>说一句改游戏</b><span></span><button class="x" data-x="1">关</button></div>
      ${needKey ? `<form class="say key"><input name="k" type="password" autocomplete="off" placeholder="DeepSeek 的 key（sk-…）"><button type="submit">存</button></form>
        <div class="sec">改游戏要用模型。key 只存在这台设备的浏览器里，只发给 api.deepseek.com。</div>`
        : `<form class="say"><input name="t" autocomplete="off" placeholder="${esc(hint)}"${busy ? ' disabled' : ''}><button type="submit"${busy ? ' disabled' : ''}>改</button></form>`}
      ${note ? `<div class="note">${note}</div>` : ''}
      <div class="sec">已经改过的${h.length ? '' : '：还没有'}</div>
      ${h.map((x, i) => `<div class="said"><b>“${esc(x.text)}”</b>${x.said.map((l) => `<div>${esc(l)}</div>`).join('')}${i === h.length - 1 && !busy ? '<button data-undo="1">撤销这一句</button>' : ''}</div>`).reverse().join('')}
      ${key?.get()?.desktop ? '<div class="sec">由 Codex 桌面版处理</div>' : key && !needKey ? '<button class="forget" data-forget="1">换一个 key</button>' : ''}`;
    const input = box.querySelector('input');
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      if (needKey) { const k = input.value.trim(); if (k) { key.set(k); note = 'key 存好了，说一句吧'; } draw().focus(); return; }
      const text = input.value.trim(); if (!text || busy) return;
      busy = true; note = '正在改…'; draw();
      let r;
      try { r = await send(text, (step) => { note = esc(step); const n = box.querySelector('.note'); if (n) n.innerHTML = note; }); } catch (err) { r = { why: `没改：${err.message}` }; }
      busy = false;
      note = r.why ? `${esc(r.why)}${cannot(r)}` : `改好了：${r.said.map(esc).join('；')}${cannot(r)}<br>马上重新载入…`;
      draw();
    };
    box.querySelector('[data-x]').onclick = () => close();
    const u = box.querySelector('[data-undo]');
    if (u) u.onclick = () => { const r = undo(); note = r.why ? esc(r.why) : `撤销了：${r.said.map(esc).join('；')}<br>马上重新载入…`; draw(); };
    const f = box.querySelector('[data-forget]');
    if (f) f.onclick = () => { key.set(''); note = ''; draw(); };
    return input;
  }
  function open() { note = ''; box.hidden = false; draw()?.focus(); }
  function close() { box.hidden = true; box.querySelector('input')?.blur(); }
  return { open, close, isOpen: () => !box.hidden };
}
