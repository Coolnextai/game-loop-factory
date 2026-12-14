// The wish page: make a wish, watch it being built, play it, wish again to change it, and
// look at what was made: the model's design, the world from above, the process with its cost.
// Talks to the JSON API in src/web/server.js; polls while something is being built.
import { renderDesign, renderChecks } from './design.js';
import { drawMap } from './map.js';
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

// the automated checks by the name they report problems under
const CHECK_TEXT = {
  model: '模型调用', selftests: '游戏自带的测试', determinism: '同样的操作结果要一样', 'state is plain JSON': '存档格式',
  'contract: exports': '代码接口', 'contract: meta': '代码接口', 'contract: observe at start': '画面数据（开局）',
  'contract: observe during play': '画面数据（玩的时候）', 'world: big and full': '世界够大够满', 'reach: the land is open': '地走得到',
  'density: places are near': '地方够密', 'horizon: a landmark is in sight': '看得见地标', 'alive: the world runs without you': '世界自己会动',
  'messages: not a stream': '消息不刷屏', 'wanderer: places on the way': '漫游者找得到地方', 'random players: no crash': '乱按不崩',
  'no death loop': '没有死亡循环', 'skill moments': '技巧时刻', 'verbs are used': '每个动作都用得上', perf: '速度',
  'browser self-test failed': '浏览器里的自测', browser: '浏览器检查', selftest: '游戏自带的测试',
};
const STAGE_PROBLEM = { design: '设计', review: '换皮检查', world: '世界', code: '规则代码', play: '沙箱试玩', browser: '浏览器检查', generating: '游戏', change: '这句话要的改动' };
// a rules try that edits a module instead of writing a whole one (patch.js)
const MODE_TEXT = { patch: '只改规则代码里有问题的几处', change: '在现有规则代码上改' };
// what a change said it would move, by the measures' names (openworld measure.js EXPECT_MENU)
const says = (u) => u.says || u.path;
const hasHan = (t) => /^[\u4e00-\u9fff]/.test(String(t));
// "no death loop: a player ..." -> "没有死亡循环"; anything else is counted per stage
function problemNames(stage, problems) {
  const names = []; let other = 0;
  for (const p of problems || []) {
    const t = String(p);
    if (hasHan(t)) { names.push(t.split('（原始错误')[0]); continue; }
    if (/^model:.*max_tokens/.test(t)) { names.push('回答写到长度上限被截断'); continue; }
    const took = /^the change did not take(?: \((.+?)\))?:/.exec(t);
    if (took) { names.push(`没改到：${took[1] || t.split(': ')[1]}`); continue; }
    const key = Object.keys(CHECK_TEXT).sort((a, b) => b.length - a.length).find((k) => t.startsWith(`${k}:`));
    if (key) { if (!names.includes(CHECK_TEXT[key])) names.push(CHECK_TEXT[key]); } else other++;
  }
  if (other) names.push(`${STAGE_PROBLEM[stage] || ''}有 ${other} 处不合要求`);
  return names;
}
const money = (x, cur) => (cur === 'USD' ? `$${x.toFixed(3)}` : `¥${x.toFixed(2)}`);
const minutes = (s) => (s >= 90 ? `${(s / 60).toFixed(1)} 分钟` : `${Math.round(s)} 秒`);

let wishes = [];
let examples = []; // games kept in the repository, shaped like wishes
let selected = null; // wish id, or example id when selectedExample
let selectedExample = false;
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
    case 'stage': return `${MODE_TEXT[e.mode] || STAGE_TEXT[e.stage] || e.stage}${e.attempt > 1 ? `（第 ${e.attempt} 次）` : ''}`;
    case 'expect': return `验收这句话要的改动：${(e.results || []).map((r) => `${says(r)}${r.pass ? ' ✓' : ' ✗'}`).join('，')}`;
    case 'fixes': return `自动修正 ${e.fixes.length} 处：${e.fixes.join('；')}`;
    case 'problems': return `第 ${e.attempt} 次没通过（${STAGE_PROBLEM[e.stage] || STAGE_TEXT[e.stage] || e.stage}）：${problemNames(e.stage, e.problems).join('、')}`;
    case 'usage': return `模型回答：用时 ${Math.round(e.seconds || 0)} 秒，${money(e.cost || 0, e.currency)}${e.ok === false ? '（这次回答没用上）' : ''}`;
    case 'ready': return `好了：v${e.v}《${e.title}》${e.unmet?.length ? `；这几点没改到：${e.unmet.map(says).join('、')}` : ''}`;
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
    b.setAttribute('aria-current', String(!selectedExample && w.id === selected));
    b.addEventListener('click', () => select(w.id));
    return el('li', {}, b);
  }));
  $('list-empty').hidden = wishes.length > 0;
}

const BY_TEXT = { deepseek: 'DeepSeek 做的', anthropic: 'Claude 做的', hand: '手写' };
function renderExamples() {
  $('example-head').hidden = examples.length === 0;
  $('example-list').replaceChildren(...examples.map((x) => {
    const b = el('button', { type: 'button' }, [
      el('span', { className: 't' }, [
        el('span', { textContent: x.title }),
        el('span', { className: `chip ${x.by === 'hand' ? 'hand' : 'made'}`, textContent: BY_TEXT[x.by] || '模型做的' }),
      ]),
      el('span', { className: 's', textContent: x.text }),
    ]);
    b.setAttribute('aria-current', String(selectedExample && x.id === selected));
    b.addEventListener('click', () => select(x.id, true));
    return el('li', {}, b);
  }));
}

function renderDetail(w) {
  lastWish = w;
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
    const names = problemNames('', w.error.problems);
    if (names.length) $('g-error-text').textContent += ` 卡在：${names.join('、')}。`;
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

  // an example is played and read, not changed: wish your own to change one
  $('revise-form').hidden = Boolean(w.example);
  $('g-versions').hidden = Boolean(w.example);
  $('g-example-note').hidden = !w.example;
  if (w.example) {
    $('g-example-note').textContent = w.by === 'hand'
      ? '手写的范例：不是模型做的。生成规则代码时，它是给模型看的格式参考（提示里写明不许照搬）。'
      : `仓库里的范例：${w.made || ''} 用这一句话许愿，模型（${BY_TEXT[w.by] || '模型做的'}）写出设计、世界和全部规则代码，过了自动检查。现在用最新的引擎和画面重新构建。“过程”里是当时的每一步。想改它，把这句话复制到左边自己许一次。`;
  }
  const canRevise = Boolean(w.current) && !busy;
  $('revise-text').disabled = !canRevise;
  $('revise-submit').disabled = !canRevise;
  $('revise-text').placeholder = canRevise ? '再许一个愿来改它：比如“敌人慢一点”“加一扇要钥匙的门”' : busy ? '等这一轮做完再改' : '先要有一个能玩的版本';

  // what this version cost, and the whole wish with the tries that failed
  const spent = events.filter((e) => e.type === 'usage').reduce((a, e) => a + (e.cost || 0), 0);
  const cur = (events.find((e) => e.type === 'usage' && e.currency) || {}).currency || ver?.currency;
  const parts = [];
  if (ver && ver.attempts != null) parts.push(`v${ver.v}：调用模型 ${ver.attempts} 次 · ${minutes(ver.seconds || 0)} · ${money(ver.cost || 0, ver.currency)}`);
  if (spent > 0 && (!ver || Math.abs(spent - (ver.cost || 0)) > 0.005)) parts.push(`这个愿望一共花了 ${money(spent, cur)}（含没做成的尝试）`);
  if (w.example && w.by === 'hand') parts.push('没有调用模型');
  $('g-summary').textContent = parts.join('　');

  // the process: a model answer joins the line of the step that asked for it
  const rows = [];
  for (const e of events) {
    const time = new Date(e.t).toLocaleTimeString('zh-CN', { hour12: false });
    if (e.type === 'usage' && rows.length && rows[rows.length - 1].e.type === 'stage' && rows[rows.length - 1].e.stage === e.stage) {
      rows[rows.length - 1].extra = `模型用时 ${Math.round(e.seconds || 0)} 秒 · ${money(e.cost || 0, e.currency)}${e.ok === false ? ' · 这次回答没用上' : ''}`;
      continue;
    }
    rows.push({ e, time });
  }
  $('g-log').replaceChildren(...rows.map(({ e, time, extra }) => {
    const li = el('li', { className: e.type === 'problems' ? 'bad' : e.type === 'ready' ? 'good' : '' }, [el('time', { textContent: time }), eventText(e)]);
    if (extra) li.append(el('span', { className: 'extra', textContent: `　${extra}` }));
    if (e.type === 'problems' && (e.problems || []).length) {
      const d = el('details', {}, [el('summary', { textContent: '原文' }), el('ul', {}, e.problems.map((p) => el('li', { textContent: p })))]);
      li.append(d);
    }
    return li;
  }));

  showTab(tab, w, ver);
}

// ---- tabs: play, design, map, log
let tab = 'play';
const loaded = { design: null, map: null }; // which build each tab shows
function showTab(name, w, ver) {
  tab = name;
  for (const b of document.querySelectorAll('.tabs [role=tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const t of ['play', 'design', 'map', 'log']) $(`tab-${t}`).hidden = t !== name;
  if (!ver) return;
  const base = ver.play.replace(/index\.html$/, '');
  if (name === 'design' && loaded.design !== base) {
    loaded.design = base;
    fetch(`${base}design.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
      if (loaded.design !== base) return;
      const ok = renderDesign($('design'), d);
      renderChecks($('design'), ver.check, d);
      $('design-empty').hidden = ok || Boolean(ver.check);
      if (!ok && !ver.check) $('design-empty').textContent = '这种游戏没有单独的设计文件。';
    });
  }
  if (name === 'map' && loaded.map !== base) {
    loaded.map = base;
    $('map-note').textContent = '正在展开世界…';
    $('map').hidden = true;
    fetch(`${base}design.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((design) => drawMap($('map'), $('map-legend'), { base, design }))
      .then((note) => { if (loaded.map === base) { $('map-note').textContent = note; $('map').hidden = false; } })
      .catch(() => { if (loaded.map === base) { $('map-note').textContent = '这种游戏没有大地图。'; $('map-legend').replaceChildren(); } });
  }
}
let lastWish = null;
for (const b of document.querySelectorAll('.tabs [role=tab]')) {
  b.addEventListener('click', () => {
    if (!lastWish) return;
    const ver = lastWish.versions.find((v) => v.v === shownVersion);
    showTab(b.dataset.tab, lastWish, ver);
  });
}

async function refreshList() {
  wishes = (await api('/api/wishes')).wishes;
  renderList();
}

async function refreshSelected() {
  if (!selected) return;
  if (selectedExample) {
    // an example never changes: read it once
    if (events.length || lastWish?.id === selected) return;
    const r = await api(`/api/examples/${selected}`);
    events = r.events;
    renderDetail(r.wish);
    return;
  }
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

async function select(id, example = false) {
  selected = id;
  selectedExample = example;
  lastWish = null;
  loaded.design = null; loaded.map = null;
  $('design').replaceChildren(); $('map-legend').replaceChildren(); $('map').hidden = true;
  $('design-empty').hidden = false; $('design-empty').textContent = '游戏做好后，这里是模型写的设计和自动检查的结果。';
  $('map-note').textContent = '游戏做好后，这里是整个世界的俯视图。';
  shownVersion = null;
  lastCurrent = null;
  events = [];
  next = 0;
  const hash = example ? `example/${id}` : id;
  if (location.hash.slice(1) !== hash) history.replaceState(null, '', `#${hash}`);
  renderList();
  renderExamples();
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

// a link to #<wish id> or #example/<id> opens that game, also when the page is already open
function fromHash() {
  const h = location.hash.slice(1);
  if (h.startsWith('example/')) {
    const x = examples.find((e) => e.id === h.slice(8));
    return x ? { id: x.id, example: true } : null;
  }
  const w = wishes.find((e) => e.id === h);
  return w ? { id: w.id, example: false } : null;
}
window.addEventListener('hashchange', () => {
  const t = fromHash();
  if (t && (t.id !== selected || t.example !== selectedExample)) select(t.id, t.example);
});

(async () => {
  await Promise.all([
    refreshList().catch(() => {}),
    api('/api/examples').then((r) => { examples = r.examples || []; renderExamples(); }).catch(() => {}),
  ]);
  const t = fromHash();
  if (t) await select(t.id, t.example);
  schedule();
})();
