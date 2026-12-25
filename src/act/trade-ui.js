// The pages of the soup-wife, the hawker and the tamer (rules: trades.js, mods/pets.js). One dialog, one picture in the
// game's own small pixels each: the pot and what its ladle brings up, the fire and the mark drawn over it, the animal
// itself with its traits as tags. The world waits meanwhile, as at the smith's.
const W = 200, H = 130;
const px = (g, x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
const TONE = { good: '#8fe39a', mixed: '#f3cf6a', bad: '#ff9a84' };

export function tradePage({ current, pets, preview = null, sound = () => {}, saved = () => {}, reduced = false }) {
  const dlg = document.createElement('dialog'); dlg.className = 'smithy trader'; document.body.append(dlg);
  let what = null, raf = 0, last = 0, said = '', tone = '', view = {}, busy = 0;
  const homes = () => current(), gold = () => homes().purse();
  const node = (parent, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent.append(e); return e; };
  const button = (parent, cls, text, note, act, why) => { const b = node(parent, 'button', cls); node(b, 'b', null, text); if (note || why) node(b, 'small', null, why || note); b.disabled = !!why; b.onclick = () => { if (!busy) act(); }; return b; };
  const say = (text, kind = '') => { said = text; tone = kind; };
  const clock = () => performance.now() / 1000;

  // ---- the pot
  function pot(g, now) {
    const s = homes().brew.bowl, t = view.pour != null ? now - view.pour : 9, broth = t < 1.15 ? mixed(now, reduced) : s?.color || '#c98a4a';
    px(g, 0, 0, W, H, '#1d1830'); for (let i = 0; i < 6; i++) px(g, 0, 18 * i, W, 1, '#251f3c');
    for (const [x, c] of [[14, '#5f8f56'], [26, '#b48ad8'], [38, '#5f8f56'], [164, '#e0b35a'], [178, '#5f8f56']]) { px(g, x, 0, 1, 14, '#6b4a36'); px(g, x - 3, 13, 7, 9, c); px(g, x - 1, 21, 3, 4, c); }
    px(g, 0, 112, W, 18, '#3a2a35'); px(g, 0, 112, W, 2, '#54394a');
    for (let i = 0; i < 9; i++) { const h = 5 + Math.abs(Math.sin(now * (3 + i * .7) + i * 2)) * 9; px(g, 68 + i * 7, 112 - h, 6, h, i % 2 ? '#ff7a2c' : '#ffb347'); px(g, 70 + i * 7, 112 - h / 2, 2, h / 2, '#ffe9a0'); }
    px(g, 60, 62, 80, 38, '#2b2f3f'); px(g, 56, 58, 88, 8, '#454b61'); px(g, 64, 98, 72, 6, '#20232f'); px(g, 64, 68, 5, 26, '#50576e'); px(g, 48, 66, 8, 4, '#454b61'); px(g, 144, 66, 8, 4, '#454b61');
    px(g, 60, 54, 80, 7, broth); px(g, 64, 54, 24, 2, '#ffffff55');
    if (!reduced) for (let i = 0; i < 7; i++) { const k = (now * .8 + i * .31) % 1, x = 66 + (i * 29) % 66; px(g, x, 55 - k * 3, 3, 2, '#fff6d880'); px(g, x + Math.sin(now * 2 + i) * 4, 48 - k * 34, 4 - k * 2, 4 - k * 2, `rgba(255,246,216,${.32 * (1 - k)})`); }
    if (t < 1.15) { const a = now * 7, x = 100 + Math.cos(a) * 24; px(g, x - 2, 14, 4, 44, '#a0623c'); px(g, x - 6, 52, 12, 5, '#c88850'); }
    if (s && t >= 1.15) { // the bowl, held up
      const k = Math.min(1, (t - 1.15) / .3), y = 60 - 34 * k + (reduced ? 0 : Math.sin(now * 2.2) * 1.4);
      if (t < 2.4) for (let i = 0; i < 10; i++) { const r = i * .628 + now * .5, l = 26 + 16 * Math.sin(now * 5 + i); px(g, 100 + Math.cos(r) * l, y + 6 + Math.sin(r) * l * .6, 3, 3, s.color); }
      px(g, 78, y, 44, 6, '#f3e2bd'); px(g, 82, y - 2, 36, 4, s.color); px(g, 81, y + 6, 38, 7, '#d9b98a'); px(g, 87, y + 13, 26, 4, '#b98f62'); px(g, 86, y - 2, 10, 1, '#ffffff90');
    }
  }
  const mixed = (now, still) => ['#c98a4a', '#8fbf5a', '#b48ad8', '#e0685a', '#5fb8c9'][still ? 0 : Math.floor(now * 12) % 5];

  // ---- the fire, and the mark over it
  const FIRE = { top: 14, foot: 108 }, yOf = (at) => FIRE.foot - (FIRE.foot - FIRE.top) * at;
  function blaze(g, now) {
    const w = homes().wager, bet = w.bet, at = bet ? bet.at : w.plan.marks[view.mark].at; view.shown = (view.shown ?? at) + (at - (view.shown ?? at)) * .25;
    px(g, 0, 0, W, H, '#141230'); for (let i = 0; i < 26; i++) px(g, (i * 53) % W, (i * 31) % 70, 1, 1, i % 4 ? '#8a86c8' : '#fff2c0');
    px(g, 0, 108, W, 22, '#2d3a2f'); px(g, 0, 108, W, 2, '#48604a');
    const glow = g.createRadialGradient(100, 96, 4, 100, 96, 90); glow.addColorStop(0, 'rgba(255,150,60,.5)'); glow.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    for (const [x, y, l] of [[72, 104, 56], [78, 100, 44], [84, 107, 34]]) { px(g, x, y, l, 5, '#7a4630'); px(g, x, y, 4, 5, '#c88850'); }
    const full = yOf(1);
    for (let i = 0; i < 15; i++) { const mid = 1 - Math.abs(i - 7) / 8, h = (FIRE.foot - 8 - full) * mid ** .8 * (.86 + (reduced ? 0 : .12 * Math.sin(now * (5 + i % 4) + i * 1.7))), x = 70 + i * 4; const under = Math.max(0, h); px(g, x, 100 - under, 4, under, i % 2 ? '#ff7a2c' : '#ff9a3c'); px(g, x, 100 - under * .62, 4, under * .62, '#ffc04a'); if (mid > .4) px(g, x, 100 - under * .3, 4, under * .3, '#fff0b0'); }
    // what may burn away without losing it: dimmed above the mark
    const y = yOf(view.shown); g.fillStyle = 'rgba(20,18,48,.62)'; g.fillRect(40, 0, 120, y);
    for (let x = 34; x < 166; x += 6) px(g, x, y - 1, 4, 2, '#fff2d2'); px(g, 24, y - 7, 12, 14, '#ffd65c'); px(g, 27, y - 4, 6, 8, '#241a3d'); px(g, 164, y - 7, 12, 14, '#ffd65c'); px(g, 167, y - 4, 6, 8, '#241a3d');
  }

  function loop() {
    if (!dlg.open) return; raf = requestAnimationFrame(loop);
    const now = clock(); if (now - last < 1 / 30) return; last = now;
    const c = dlg.querySelector('canvas.scene'); if (c) (what === 'brew' ? pot : blaze)(c.getContext('2d'), now);
    if (what === 'tame' && view.reel) spin(now);
  }
  function scene(host) { const c = node(host, 'canvas', 'scene'); c.width = W; c.height = H; return c; }
  const head = (name, line) => { const h = node(dlg, 'header'); node(h, 'h2', null, name); node(h, 'span', 'odds', line); node(h, 'span', 'funds', `◆ ${gold()}`); const x = node(h, 'button', 'shut', '×'); x.setAttribute('aria-label', '离开'); x.onclick = close; };
  const line = (host) => { const s = node(host, 'p', 'said' + (tone ? ' ' + tone : ''), said || ' '); s.setAttribute('role', 'status'); };

  function drawBrew() {
    const b = homes().brew, s = b.bowl, pouring = view.pour != null && clock() - view.pour < 1.5;
    head(homes().who('brew'), '喝下去，管到明早');
    const body = node(dlg, 'div', 'hearth'), left = node(body, 'div', 'stage'), side = node(body, 'div', 'side'); scene(left);
    if (s && !pouring) { const t = node(left, 'b', 'title', s.name); t.style.setProperty('--grade', s.color); node(left, 'span', 'brewed', s.about); } else node(left, 'span', 'brewed', pouring ? '搅一搅……' : '锅里翻着，不知道舀上来的是哪一碗');
    line(side);
    const p = b.price, why = b.why();
    button(side, 'forge-go', s ? '倒掉，再抽一碗' : '抽一碗汤', p === 0 ? '昨天那碗苦的，这碗不要钱' : `${p} 金${s ? ' · 换掉手上这碗' : ''}`, () => {
      const r = b.draw(); if (r.why) { say(r.why, 'bad'); draw(); return; }
      saved(); view.pour = clock(); busy = 1; sound('cast'); say(''); draw();
      setTimeout(() => { busy = 0; if (!dlg.open || what !== 'brew') return; sound(r.soup.tone === 'bad' ? 'hmm' : 'levelup'); say(r.soup.tone === 'bad' ? '啧，这碗不太行' : r.soup.tone === 'mixed' ? '有得有失' : '好汤！', r.soup.tone === 'bad' ? 'bad' : 'good'); draw(); }, reduced ? 300 : 1500);
    }, why);
    node(side, 'h3', null, '锅里可能有');
    const list = node(side, 'ul', 'pool'); for (const q of b.plan.soups) { const li = node(list, 'li', q === s && !pouring ? 'on' : ''); const dot = node(li, 'i'); dot.style.background = q.color; node(li, 'b', null, q.name); node(li, 'small', null, q.about); }
  }
  function drawWager() {
    const w = homes().wager, bet = w.bet, l = w.last;
    head(homes().who('wager'), '赌今晚营火最低掉到多少');
    const body = node(dlg, 'div', 'hearth'), left = node(body, 'div', 'stage'), side = node(body, 'div', 'side'), c = scene(left);
    if (!said && l) say(l.won ? `上回你赢了 ${l.gold} 金` : `上回我赢了，火掉到过 ${Math.round(l.low * 100)}%`, l.won ? 'good' : 'bad');
    line(side);
    if (bet) { node(left, 'b', 'title', `押了 ${bet.stake} 金`); node(side, 'h3', null, `今晚火一直不低于 ${Math.round(bet.at * 100)}%`); node(side, 'p', 'lore', `守完就给你 ${Math.round(bet.stake * bet.pays)} 金。掉到线下，当场算我的。`); return; }
    const m = w.plan.marks[view.mark]; node(left, 'span', 'brewed', '拖动火线，越高赔得越多');
    const pick = (i) => { if (i !== view.mark) { view.mark = i; sound('beat'); draw(); } };
    c.style.touchAction = 'none'; c.style.cursor = 'ns-resize';
    const aim = (e) => { const r = c.getBoundingClientRect(), y = (e.clientY - r.top) / r.height * H; let best = 0; w.plan.marks.forEach((q, i) => { if (Math.abs(yOf(q.at) - y) < Math.abs(yOf(w.plan.marks[best].at) - y)) best = i; }); pick(best); };
    c.onpointerdown = (e) => { c.setPointerCapture?.(e.pointerId); aim(e); }; c.onpointermove = (e) => { if (e.buttons) aim(e); };
    const row = node(side, 'div', 'marks'); w.plan.marks.forEach((q, i) => { const b = node(row, 'button', i === view.mark ? 'on' : ''); node(b, 'b', null, Math.round(q.at * 100) + '%'); node(b, 'small', null, '赔 ' + w.pays(q)); b.setAttribute('aria-pressed', i === view.mark); b.onclick = () => pick(i); });
    node(side, 'h3', null, m.at >= 1 ? '今晚营火一点都不能掉' : `今晚营火一直不低于 ${Math.round(m.at * 100)}%`);
    for (const s of w.plan.stakes) button(side, 'stake', `押 ${s} 金`, `守住拿回 ${Math.round(s * w.pays(m))} 金`, () => { const why = w.place(view.mark, s); if (why) say(why, 'bad'); else { saved(); sound('coin'); say('一言为定，今晚见分晓', 'good'); } draw(); }, w.why(s));
    if (w.wise) node(side, 'p', 'lore', `你最近连赢 ${w.wise} 回，我赔得少了。输一回就恢复。`);
  }
  function drawTame() {
    const all = pets().pupils();
    head(homes().who('tame'), '洗词条，教新招');
    if (!all.length) { node(dlg, 'p', 'said', '你还没有伙伴，先去野外收服一只'); return; }
    const p = all.find((q) => q.id === view.pet) || all[0]; view.pet = p.id;
    const body = node(dlg, 'div', 'hearth'), left = node(body, 'div', 'stage'), side = node(body, 'div', 'side');
    const pic = node(left, 'canvas', 'animal'); preview?.(pic, p.model, { icon: false, t: 0, yaw: .5, pulse: 0 });
    node(left, 'b', 'title', `${p.name} · ${p.lv} 级`);
    const row = node(left, 'div', 'rack'); for (const q of all) { const b = node(row, 'button', q.id === p.id ? 'on' : ''); b.setAttribute('aria-label', q.name); b.setAttribute('aria-pressed', q.id === p.id); const c = node(b, 'canvas'); preview?.(c, q.model, { icon: true, t: 0, yaw: .14, pulse: 0 }); b.onclick = () => { if (!busy) { view.pet = q.id; say(''); draw(); } }; }
    line(side); node(side, 'h3', null, '词条');
    const tag = (host, t, cls = '') => { const e = node(host, 'span', 'tag ' + cls); e.style.setProperty('--tone', TONE[t.tone]); node(e, 'b', null, t.name); node(e, 'small', null, t.about); return e; };
    p.traits.forEach((t, i) => {
      const r = node(side, 'div', 'trait'), o = p.offer?.i === i ? p.offer : null;
      if (o) {
        tag(r, o.was, 'was'); node(r, 'i', null, '→'); const now = tag(r, o.now, 'now');
        if (view.reel) { view.reel.el = now; return; }
        const pair = node(side, 'div', 'pair'); const end = (take) => { pets().settle(p.id, take); saved(); sound(take ? 'levelup' : 'beat'); say(take ? `换成了「${o.now.name}」` : `留着「${o.was.name}」`, take ? 'good' : ''); draw(); };
        button(pair, 'forge-go', `要「${o.now.name}」`, '', () => end(true)); button(pair, '', `留「${o.was.name}」`, '', () => end(false)); return;
      }
      tag(r, t); if (!p.offer) button(r, 'wash', '洗掉', `${p.price} 金`, () => {
        const got = pets().wash(p.id, i); if (got.why) { say(got.why, 'bad'); draw(); return; }
        saved(); busy = 1; view.reel = { from: clock(), next: 0, k: 0, el: null }; sound('cast'); say('换个性子试试……'); draw();
        setTimeout(() => { busy = 0; view.reel = null; if (dlg.open && what === 'tame') { sound('coin'); say('洗出来了，要新的还是留旧的？', 'good'); draw(); } }, reduced ? 200 : 1200);
      }, gold() < p.price ? `还差 ${p.price - gold()} 金` : '');
    });
    if (!p.traits.length) node(side, 'p', 'lore', '它没有词条');
    node(side, 'h3', null, '招式');
    for (const m of p.moves) if (m.known || m.taught) button(side, m.taught && !m.known ? 'grow' : 'known', (m.taught && !m.known ? '教：' : m.used ? '在用：' : '') + m.name + (m.known ? '' : `　${m.cost} 金`), m.words, () => {
      const why = m.known ? (pets().equip(p.id, m.id) ? '' : '换不了') : pets().teach(p.id, m.id); if (why) say(why, 'bad'); else { saved(); sound('levelup'); say(m.known ? `换上了「${m.name}」` : `学会了「${m.name}」，已经换上`, 'good'); } draw();
    }, m.used ? m.words : !m.known && gold() < m.cost ? `还差 ${m.cost - gold()} 金` : '');
  }
  function spin(now) { const r = view.reel; if (!r.el || now < r.next) return; r.next = now + .05 + (now - r.from) * .12; const all = pets().words(), t = all[r.k++ % all.length]; r.el.querySelector('b').textContent = t.name; r.el.querySelector('small').textContent = ' '; r.el.style.setProperty('--tone', TONE[t.tone]); }

  function draw() {
    const keep = dlg.querySelector('.side')?.scrollTop || 0; dlg.replaceChildren(); dlg.dataset.trade = what; dlg.setAttribute('aria-label', homes().who(what));
    ({ brew: drawBrew, wager: drawWager, tame: drawTame })[what](); const s = dlg.querySelector('.side'); if (s) s.scrollTop = keep;
  }
  function open(trade) { what = trade; say(''); view = { mark: 1 }; busy = 0; draw(); if (!dlg.open) dlg.showModal(); cancelAnimationFrame(raf); last = 0; loop(); }
  function close() { cancelAnimationFrame(raf); busy = 0; view = {}; if (dlg.open) dlg.close(); }
  dlg.addEventListener('keydown', (e) => e.stopPropagation()); dlg.addEventListener('close', () => { cancelAnimationFrame(raf); view = {}; busy = 0; });
  return { open, close, get visible() { return dlg.open; }, does: (t) => ['brew', 'wager', 'tame'].includes(t) };
}
