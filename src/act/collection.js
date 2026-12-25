// A browsable list, a live inspectable subject and the actions declared by its
// module. UI keys select rows. Only explicit commands dispatch game actions.
import { artSet } from './art-set.js';
import { exhibit } from './field-art.js';
const leaf = '<svg viewBox="0 0 40 40" width="34" height="34" fill="none" aria-hidden="true"><path d="M20 34C5 30 3 20 5 10c11 2 17 11 15 24Zm2-4C17 17 24 8 36 5c1 13-4 22-14 25Z" fill="currentColor"/><path d="M11 18l9 14 9-18" stroke="#174e4c" stroke-width="2"/></svg>';
const compass = '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="47" stroke="currentColor" fill="none" stroke-dasharray="1 4" stroke-width="4"/><path d="M15 60L50 50 60 15 70 50 105 60 70 70 60 105 50 70Z" fill="currentColor" opacity=".36"/><path d="M85 24 68 67 35 96 51 52Z" fill="currentColor"/><circle cx="60" cy="60" r="6" fill="#185953"/></svg>';
// The camp's board: who does what, each duty with its places, the free ones too. A portrait is picked, then a place.
const DUTY = { carry: '随身', patrol: '巡逻', work: '干活', rest: '窝里' };
const SHORT = [['carry', /^带上它/, '随身'], ['patrol', /^去巡逻/, '巡逻'], ['work', /^去干活/, '干活'], ['post', /^(派去驻守|更换哨位)/, '驻守'], ['rest', /^回窝休息/, '窝里']];
const TINT = { 木: '#6fc36a', 水: '#5fb4ee', 火: '#f5824e', 雷: '#f4c93f', 土: '#c79a62', 冰: '#a5e2f2', 风: '#9fe0c0' };
const ORDERS = [['等级', (a, b) => b.level - a.level], ['血量', (a, b) => a.hp / a.max - b.hp / b.max], ['属性', (a, b) => a.element.localeCompare(b.element) || b.level - a.level], ['伤害', (a, b) => b.dmg - a.dmg]];
const FILTERS = [['all', '全部', () => true], ['hurt', '要照看', (a) => a.hurt], ['pair', '能升星', (a) => a.pair]];
function board(c, book, esc, only, order) {
  const all = book.entries.map((a, i) => ({ a, i })), home = book.home;
  const pass = FILTERS.find((f) => f[0] === only)?.[2] || FILTERS[0][2];
  const rows = all.filter(({ a }) => pass(a)).sort((x, y) => ORDERS[order][1](x.a, y.a));
  const tile = ({ a, i }) => `<button class="entry tile${a.hurt ? ' hurt' : ''}" data-browse="${i}" aria-pressed="${book.index === i}" style="--tint:${TINT[a.element] || '#c9d3c4'}" aria-label="${esc(a.name)} ${a.level} 级 ${esc(a.status)}">
      <i><canvas aria-hidden="true"></canvas></i><b>${esc(a.name)}</b><em>${a.level}</em>${a.star ? '<s>' + '★'.repeat(a.star) + '</s>' : ''}
      ${a.fallen ? '<q>倒地</q>' : a.recover ? '<q>养伤</q>' : a.posted ? '<q class="on">驻守</q>' : a.pair ? '<q class="up">↑</q>' : ''}
      <u aria-hidden="true" class="party-life" style="--life:${Math.round(a.hp / a.max * 100)}%"></u></button>`;
  const at = (d) => c.options.findIndex((o) => SHORT.find((s) => s[0] === d)[1].test(o.name));
  const rooms = { carry: [home.carry, 1], patrol: home.patrol, work: home.work, rest: [all.filter(({ a }) => a.duty === 'rest').length, 0] };
  const picked = book.entries[book.index];
  const groups = Object.keys(DUTY).map((d) => {
    const mine = rows.filter(({ a }) => a.duty === d), [n, room] = rooms[d], i = at(d);
    const free = only === 'all' && room > n ? `<button class="vacant" ${i >= 0 ? `data-i="${i}"` : 'disabled'} aria-label="让${esc(picked.name)}${DUTY[d]}"><b>＋</b><small>空位</small></button>` : '';
    if (!mine.length && !free) return '';
    return `<section><h3>${DUTY[d]}<small>${room ? n + '/' + room : n}</small></h3><div>${mine.map(tile).join('')}${free}</div></section>`;
  }).join('');
  const crew = c.options.findIndex((o) => o.role === 'crew');
  return `<div class="sift">${FILTERS.map(([id, name, f]) => { const n = all.filter(({ a }) => f(a)).length;
    return n || id === 'all' || id === only ? `<button data-only="${id}" aria-pressed="${only === id}">${name} ${n}</button>` : ''; }).join('')}
      <button data-order>按${ORDERS[order][0]} ⇅</button>${crew >= 0 ? `<button class="auto" data-i="${crew}">${esc(c.options[crew].name)}</button>` : ''}</div>
    <div class="berths">${groups || '<p>没有这样的伙伴</p>'}</div>`;
}
/** Where the one looked at is, and every other place it could be: one tap each. */
function places(c, entry, esc, home) {
  const now = entry.posted ? 'post' : entry.duty;
  return `<div class="places" role="group" aria-label="安排${esc(entry.name)}">${SHORT.map(([d, re, name]) => {
    const i = c.options.findIndex((o) => re.test(o.name)), o = c.options[i];
    if (d === now && !(d === 'post' && o)) return `<span class="now"><b>${name}</b><small>现在</small></span>`;
    const why = entry.recover ? '养伤中' : entry.fallen ? '先救回' : { carry: '回营地换', patrol: '', work: '先盖工场', post: entry.duty === 'work' ? '先歇下' : home.patrol[0] >= home.patrol[1] && entry.duty === 'rest' ? '巡逻满了' : '白天才行', rest: '' }[d];
    const note = !o ? why : /^换下/.test(o.text) ? o.text.split(' · ')[0] : d === 'work' && /对口/.test(o.text) ? '对口' : (o.name.match(/\d+\/\d+/) || [''])[0];
    return o ? `<button class="cmd ${o.role}" data-i="${i}" title="${esc(o.text)}"><b>${name}</b><small>${esc(note || (d === 'post' ? '选哨位' : ' '))}</small></button>`
      : `<button class="cmd" disabled><b>${name}</b><small>${esc(why)}</small></button>`;
  }).join('')}</div>`;
}

// In what order it sees to things at home (jobs.js): press one to put it first.
function firsts(c, esc) {
  const rows = c.options.map((o, i) => ({ o, i })).filter(({ o }) => o.role === 'first');
  return rows.length ? `<div class="firsts" role="group" aria-label="在营地先做什么">${rows.map(({ o, i }, n) =>
    `<button class="cmd first" data-i="${i}" title="${esc(o.text)}" ${n ? '' : 'aria-current="true"'}><i>${n + 1}</i>${esc(o.name)}</button>`).join('')}</div>` : '';
}

export function createCollection(root, { esc, preview, onBrowse, onCollect, reduced }) {
  // How the camp's board is looked at: which of them, in what order. Of the screen alone, kept while the page is open.
  let only = 'all', order = 0, scrolled = 0;
  let key, previousFeedback, canvas, yaw, start, last, touched, drag, focus;
  root.addEventListener('click', e => {
    const section = e.target.closest('[data-page]');
    if (section) { onBrowse(section.dataset.page); return; }
    const zoom = e.target.closest('[data-zoom]');
    if (zoom && canvas) {
      const enabled = zoom.getAttribute('aria-pressed') !== 'true';
      zoom.setAttribute('aria-pressed', String(enabled));
      zoom.textContent = enabled ? '全身' : '近看';
      canvas.classList.toggle('closeup', enabled);
    }
    const sift = e.target.closest('[data-only]');
    if (sift) { only = sift.dataset.only; scrolled = 0; key = ''; return; }
    if (e.target.closest('[data-order]')) { order = (order + 1) % ORDERS.length; key = ''; return; }
    const row = e.target.closest('[data-browse]');
    if (row) onBrowse(+row.dataset.browse);
    const spin = e.target.closest('[data-spin]');
    if (spin) { yaw += Number(spin.dataset.spin); last = 0; }
  });

  function install(c, book, entry) {
    const { entries, index, feedback } = book, ranch = !!book.home && !book.book;
    root.classList.toggle('ranch', ranch);
    const header = `<header>${leaf}<button class="chapter" data-page="bag" aria-pressed="${!book.book}">${book.home?'营地伙伴 · '+book.count+'/'+book.home.beds:'宠物背包 · '+book.count}</button>
      <button class="chapter" data-page="book" aria-pressed="${book.book}">图鉴 · ${book.owned}/${book.total}</button>
      ${book.home && !book.book?`<small class="duties">随身 ${book.home.carry}/1 · 巡逻 ${book.home.patrol.join('/')} · 干活 ${book.home.work.join('/')}</small>`:''}
      <strong>◆　${esc(book.gold)} 金</strong><button class="skip" data-skip aria-label="继续游戏">×</button></header>`;
    if (!entry) {
      canvas = null;
      root.innerHTML = `${header}<div class="empty-party"><div>${compass}<h2>还没有伙伴</h2>
        <p>在图鉴里寻找栖息地，打晕野兽后靠近${book.timed?'，在亮区按准互动键':''}收服。${book.canBuy ? '也可以进镇购买伙伴。' : ''}</p>
        <button class="chapter" data-page="book">查看图鉴　→</button></div></div>
        <footer><button class="leave" data-skip>继续探索　→</button></footer>`;
      return;
    }
    const drawing=document.body.dataset.drawn, set=artSet(drawing);
    const backdrop=set?'<canvas class="landscape" aria-hidden="true"></canvas>':'<div class="halo"></div><div class="plinth"></div>';
    const number=set ? '<div class="folio-numeral" aria-hidden="true">'+String(index+1).padStart(2,'0')+'</div>' : '';
    const tabs = entries.map((a, i) => `<button class="entry" data-browse="${i}" aria-pressed="${index === i}">
      <i>${a.model ? '<canvas aria-hidden="true"></canvas>' : compass}</i>
      <span><b>${esc(a.name)}${a.star?' '+'★'.repeat(a.star):''}</b><small>${esc(a.element)}系 · ${esc(a.status)}</small></span>
      ${a.level?'<em>Lv. '+esc(a.level)+'</em>':''}
      ${a.max?'<u aria-hidden="true" class="party-life" style="--life:'+Math.round(a.hp/a.max*100)+'%"></u>':''}</button>`).join('');
    const bar = (label, n, max, cls) => `<section class="meter ${cls}"><div>${label}<strong>${esc(n)} / ${esc(max)}</strong></div>
      <div class="rail"><i style="width:${Math.min(100, Math.max(0, n / max * 100 || 0))}%"></i></div></section>`;
    const actions = c.options.map((o, i) => `<button data-i="${i}" class="cmd ${o.role || 'order'}">
      <b>${esc(o.name)}</b><span>${esc(o.text)}</span></button>`);
    const facts = entry.level ? `${bar('生命', entry.hp, entry.max, 'health')}${entry.top ? '<section class="meter xp"><div>经验<strong>'+esc(entry.top)+'</strong></div></section>' : bar('经验', entry.xp, entry.step, 'xp')}
      <div class="skillinfo"><b>✧　${esc(entry.skill)}</b><p>${esc(entry.description)}</p></div>` :
      `<div class="skillinfo"><b>栖息地 · ${esc(entry.home)}</b><p>${esc(entry.note || entry.description)}</p></div>
        ${entry.skills ? '<div class="field-skills">'+entry.skills.map(s=>`
          <div class="${s.equipped?'using':''}">
            <b>${esc(s.name)}</b><small>${esc(s.effect)}</small>
            <span>${s.equipped?'当前招式':s.learned?'已学会':'可学习'}</span>
          </div>`).join('')+'</div>':''}`;
    const gain = feedback?.ok && feedback.before.max < entry.max ? '　生命上限 +' + (entry.max - feedback.before.max) : '';
    const taken = (o) => ranch && (o.role === 'crew' || o.role === 'first' || SHORT.some((s) => s[1].test(o.name)));
    const selected = actions.filter((_, i) => ['train', 'skill','care','part'].includes(c.options[i].role));
    const orders=actions.flatMap((button,i)=>['train','skill','care','part'].includes(c.options[i].role)||taken(c.options[i])?[]:[{button,role:c.options[i].role}])
      .sort((a,b)=>Number(b.role==='summon')-Number(a.role==='summon')).map(o=>o.button);
    const interactive = entry.model ? `<canvas class="subject" tabindex="0" aria-label="拖动旋转，轻触互动，也可以按方向键"></canvas>
      <button data-zoom aria-pressed="false" class="zoom">近看</button>
      <div class="orbit"><button data-spin="-.6" aria-label="向左旋转">‹</button><span>拖动旋转 · 轻触互动</span><button data-spin=".6" aria-label="向右旋转">›</button></div>` :
      `<div class="compass">${compass}<b>去${esc(entry.home)}寻找</b></div>`;
    root.innerHTML = `${header}
      <div class="folio">
        <nav aria-label="选择伙伴">${ranch ? board(c, book, esc, only, order) : tabs}</nav>
        <div class="exhibit">${backdrop}${number}${interactive}</div>
        <div class="details" role="region" aria-label="${esc(c.about || entry.name)}">
          <div class="species">${entry.quality?'<em>'+esc(entry.quality)+'</em> ':''}${esc(entry.element)}系　✦　${esc(entry.status)}</div>
          <div class="title">${esc(entry.name)} ${entry.star ? '<i class="stars">' + '★'.repeat(entry.star) + '</i> ' : ''}${entry.level ? '<em>Lv. ' + entry.level + '</em>' : ''}</div>
          ${ranch ? places(c, entry, esc, book.home) + firsts(c, esc) : ''}
          ${entry.hits?'<small>打晕后在亮区收紧 '+entry.hits+' 次</small>':''}
          ${entry.fallen?'<small>靠近倒地的伙伴，按互动收回救治</small>':entry.recover?'<small>'+(book.home?'正在养伤，好了自己会回去':'正在背包休养，醒来后可放出')+'</small>':entry.stored?'<small>'+(book.home?'白天和波间慢慢回血':'白天和波间在背包里缓慢回血')+'</small>':''}
          ${entry.traits?.length?'<ul class="traits">'+entry.traits.map(t=>`<li class="${t.tone}"><b>${esc(t.name)}</b>${esc(t.about)}</li>`).join('')+'</ul>':''}
          ${facts}
          ${feedback ? '<output role="status">' + esc(feedback.message) + esc(gain) + '</output>' : ''}
          <div class="development">${selected.join('')}</div>
        </div>
      </div>
      <footer class="${book.timed?'field-orders':''}">${orders.join('')}<button class="leave" data-skip>继续游戏 <span>→</span></button></footer>`;
    if(set) exhibit(root.querySelector('.landscape'), drawing);
    for (const img of root.querySelectorAll('.entry canvas')) {
      const id = entries[Number(img.closest('button').dataset.browse)].model;
      preview(img, id, { icon: true, t: 0, yaw: 0.14, pulse: 0 });
    }
    const berths = root.querySelector('.berths');
    if (berths) { berths.scrollTop = scrolled; berths.onscroll = () => { scrolled = berths.scrollTop; }; }
    canvas = root.querySelector('.subject');
    start = performance.now(); last = 0; drag = null; yaw = 0.18;
    const signal=feedback && JSON.stringify([index,feedback,book.gold,entry.level]);
    const fresh=signal && signal!==previousFeedback;
    previousFeedback=signal;
    if(fresh)onCollect(!!feedback.ok);
    touched = fresh && feedback.ok ? start : -Infinity;
    root.querySelector('.entry[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!canvas) return;
    canvas.onpointerdown = e => {
      e.stopPropagation(); canvas.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, yaw };
    };
    canvas.onpointermove = e => {
      if (!drag) return;
      yaw = drag.yaw + (e.clientX - drag.x) * 0.019; last = 0;
    };
    canvas.onpointerup = e => {
      if (drag && Math.abs(e.clientX - drag.x) < 5) {
        touched = performance.now(); last = 0; onCollect(true);
        canvas.classList.remove('greet'); void canvas.offsetWidth; canvas.classList.add('greet');
      }
      drag = null;
    };
    canvas.onpointercancel = () => { drag = null; };
    canvas.onkeydown = e => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); e.stopPropagation(); yaw += e.key === 'ArrowRight' ? 0.35 : -0.35; last = 0;
      }
    };
  }

  return c => {
    const b = c?.collection;
    if (!b && !key) return false;
    root.classList.toggle('collection', !!b);
    if (!b) { previousFeedback=null; key = null; canvas = null; root.innerHTML = ''; root.hidden = true; return false; }
    const entry = b.entries[b.index];
    // The preview clones the live mesh. Redraw both thumbnails and model after a wardrobe change, even in reduced motion.
    const stamp = JSON.stringify([only, order, b, c.options, document.body.dataset.petLook, document.body.dataset.drawn, document.body.dataset.edition]);
    if (stamp !== key) {
      focus = root.contains(document.activeElement);
      root.hidden = false; install(c, b, entry); key = stamp;
      if (focus) root.querySelector('.entry[aria-pressed=true]')?.focus({ preventScroll: true });
    }
    const now = performance.now(), t = (now - start) / 1000;
    if (canvas && (!last || (!reduced && now - last > 42))) {
      const pulse = reduced ? 0 : Math.sin(Math.min(1, (now - touched) / 530) * Math.PI);
      preview(canvas, entry.model, { t: reduced ? 0 : t, yaw, pulse });
      last = now;
    }
    return true;
  };
}
