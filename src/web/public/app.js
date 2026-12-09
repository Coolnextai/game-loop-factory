// The wish page: make a wish, watch it being built, play it, wish again to change it.
// Talks to the JSON API in src/web/server.js; polls while something is being built.
const $ = (id) => document.getElementById(id);
const BUSY = new Set(['queued', 'working']);
const STATUS_TEXT = { queued: '排队中', working: '生成中', ready: '可以玩', failed: '没做出来' };
const STAGE_TEXT = {
  queued: '排队中，前面还有游戏在做',
  generating: '正在写游戏',
  files: '整理文件',
  build: '构建并跑游戏自带的测试',
  structure: '检查关卡能不能走通',
  evaluate: '让机器人试玩，看会不会卡死、挂机能不能赢',
  browser: '在浏览器里打开检查',
  design: '设计这个世界自己的规则，以及靠它运转的玩法',
  review: '换皮检查：把题材换掉，玩法还成立吗？',
  world: '搭建世界：地形、物件、区域',
  code: '写规则代码',
  play: '在沙箱里试玩：自测、随机乱按、移动能力、目标够不够得着',
};

let wishes = [];
let selected = null; // wish id
let shownVersion = null; // version number in the frame
let lastCurrent = null;
let events = [];
let next = 0;
let timer = null;

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json' } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `${r.status} ${r.statusText}`);
  return j;
}

function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const c of [].concat(children)) n.append(c);
  return n;
}

function stageText(job) {
  if (!job) return '';
  const s = STAGE_TEXT[job.stage] || job.stage;
  const what = job.kind === 'revise' ? `按“${job.text}”修改：` : '';
  return job.attempt > 1 ? `${what}${s}（第 ${job.attempt} 次尝试）` : `${what}${s}`;
}

function eventText(e) {
  switch (e.type) {
    case 'wish': return e.kind === 'revise' ? `再许愿：${e.text}` : e.retry ? '再试一次' : `许愿：${e.text}`;
    case 'stage': return `${STAGE_TEXT[e.stage] || e.stage}${e.attempt > 1 ? `（第 ${e.attempt} 次）` : ''}`;
    case 'fixes': return `自动修正 ${e.fixes.length} 处：${e.fixes.join('；')}`;
    case 'problems': return `第 ${e.attempt} 次没通过（${STAGE_TEXT[e.stage] || e.stage}）：${e.problems.slice(0, 2).join('；')}`;
    case 'ready': return `好了：v${e.v}《${e.title}》`;
    case 'failed': return e.kind === 'revise' ? '这次没改成，游戏保持原样' : '没做出来';
    default: return e.type;
  }
}

function renderList() {
  const ul = $('wish-list');
  ul.replaceChildren(...wishes.map((w) => {
    const b = el('button', { type: 'button' }, [
      el('span', { className: 't' }, [
        el('span', { textContent: w.title || (w.status === 'failed' ? '（没做出来）' : '（生成中）') }),
        el('span', { className: `chip ${w.status}`, textContent: STATUS_TEXT[w.status] || w.status }),
      ]),
      el('span', { className: 's', textContent: w.text }),
    ]);
    b.setAttribute('aria-current', String(w.id === selected));
    b.addEventListener('click', () => select(w.id));
    return el('li', {}, b);
  }));
  $('list-empty').hidden = wishes.length > 0;
}

function renderDetail(w) {
  $('empty').hidden = true;
  $('game').hidden = false;
  $('g-title').textContent = w.title || (w.status === 'failed' ? '没做出来' : '正在做…');
  const chip = $('g-status');
  chip.className = `chip ${w.status}`;
  chip.textContent = STATUS_TEXT[w.status] || w.status;
  $('g-text').textContent = `愿望：${w.text}`;

  const busy = BUSY.has(w.status);
  $('g-progress').hidden = !busy;
  $('g-stage').textContent = stageText(w.job);

  $('g-error').hidden = !w.error || busy;
  if (w.error) {
    $('g-error-text').textContent = w.error.kind === 'revise'
      ? `“${w.error.text}”这次没改成，游戏保持上一个版本。可以换个说法再许一次。`
      : '这个愿望这次没做出来。可以再试一次，或者换个说法重新许愿。';
    $('g-error-list').replaceChildren(...(w.error.problems || []).map((p) => el('li', { textContent: p })));
  }
  $('g-retry').hidden = !(w.status === 'failed' && !w.current);

  // follow the newest version when it appears, unless the player picked an older one
  if (w.current && (shownVersion === null || shownVersion === lastCurrent)) shownVersion = w.current;
  lastCurrent = w.current;
  const ver = w.versions.find((v) => v.v === shownVersion);
  const frame = $('g-frame');
  const src = ver ? ver.play : 'about:blank';
  if (frame.getAttribute('src') !== src) frame.setAttribute('src', src);
  $('g-frame-empty').hidden = Boolean(ver);
  $('g-controls').textContent = ver ? `${ver.controls} · 点一下画面再用键盘` : '';

  $('g-versions').replaceChildren(...w.versions.map((v) => {
    const b = el('button', { type: 'button', textContent: `v${v.v} ${v.kind === 'revise' ? v.text : '最初的愿望'}`, title: v.text });
    b.setAttribute('aria-pressed', String(v.v === shownVersion));
    b.addEventListener('click', () => { shownVersion = v.v; renderDetail(w); });
    return b;
  }));

  const canRevise = Boolean(w.current) && !busy;
  $('revise-text').disabled = !canRevise;
  $('revise-submit').disabled = !canRevise;
  $('revise-text').placeholder = canRevise ? '再许一个愿来改它：比如“敌人慢一点”“加一扇要钥匙的门”' : busy ? '等这一轮做完再改' : '先要有一个能玩的版本';

  $('g-log').replaceChildren(...events.map((e) => el('li', {}, [
    el('time', { textContent: new Date(e.t).toLocaleTimeString('zh-CN', { hour12: false }) }),
    eventText(e),
  ])));
}

async function refreshList() {
  wishes = (await api('/api/wishes')).wishes;
  renderList();
}

async function refreshSelected() {
  if (!selected) return;
  const r = await api(`/api/wishes/${selected}?after=${next}`);
  events.push(...r.events);
  next = r.next;
  renderDetail(r.wish);
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(tick, wishes.some((w) => BUSY.has(w.status)) ? 1500 : 8000);
}

async function tick() {
  try {
    await refreshList();
    await refreshSelected();
  } catch (e) {
    $('wish-hint').textContent = `连不上服务：${e.message}`;
  } finally {
    schedule();
  }
}

async function select(id) {
  selected = id;
  shownVersion = null;
  lastCurrent = null;
  events = [];
  next = 0;
  if (location.hash.slice(1) !== id) history.replaceState(null, '', `#${id}`);
  renderList();
  await refreshSelected().catch((e) => { $('wish-hint').textContent = e.message; });
}

$('wish-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('wish-text').value.trim();
  if (!text) { $('wish-text').focus(); return; }
  $('wish-submit').disabled = true;
  $('wish-hint').textContent = '';
  try {
    const { wish } = await api('/api/wishes', { method: 'POST', body: JSON.stringify({ text, family }) });
    $('wish-text').value = '';
    $('wish-hint').textContent = '收到，开始做了';
    await refreshList();
    await select(wish.id);
    schedule();
  } catch (err) {
    $('wish-hint').textContent = err.message;
  } finally {
    $('wish-submit').disabled = false;
  }
});

$('revise-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = $('revise-text').value.trim();
  if (!text || !selected) return;
  try {
    await api(`/api/wishes/${selected}/revise`, { method: 'POST', body: JSON.stringify({ text }) });
    $('revise-text').value = '';
    await tick();
  } catch (err) {
    $('wish-hint').textContent = err.message;
  }
});

$('g-retry').addEventListener('click', async () => {
  try {
    await api(`/api/wishes/${selected}/retry`, { method: 'POST', body: '{}' });
    await tick();
  } catch (err) {
    $('wish-hint').textContent = err.message;
  }
});

// the kinds of game this server makes; their example wishes become chips
let families = [];
let family = null;
function renderFamilies() {
  const box = $('family');
  box.replaceChildren();
  box.hidden = families.length < 2;
  for (const f of families) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = f.label;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(f.id === family));
    b.addEventListener('click', () => { family = f.id; renderFamilies(); });
    box.append(b);
  }
  const f = families.find((x) => x.id === family);
  $('family-desc').textContent = f ? f.description : '';
  const ex = $('examples');
  ex.replaceChildren();
  for (const e of f?.examples || []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e.text;
    if (e.label) b.title = e.label;
    b.addEventListener('click', () => { $('wish-text').value = e.text; $('wish-text').focus(); });
    ex.append(b);
  }
}
api('/api/health').then((h) => {
  families = h.families || [];
  family = (families.find((f) => f.default) || families[0])?.id || null;
  renderFamilies();
}).catch(() => {});

// a freshly loaded game takes the keyboard, unless the player is typing somewhere
$('g-frame').addEventListener('load', () => {
  if ($('g-frame').getAttribute('src') !== 'about:blank' && document.activeElement === document.body) $('g-frame').focus();
});

(async () => {
  await refreshList().catch(() => {});
  const fromHash = location.hash.slice(1);
  const first = wishes.find((w) => w.id === fromHash) || null;
  if (first) await select(first.id);
  schedule();
})();
