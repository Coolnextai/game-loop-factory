// The platform's home page (docs/18): the action base and the gameplay modules to try, one sentence to a
// whitebox game made right here (DeepSeek with your own key; the spec checked, solved and built in this
// browser, act/specgen.js), and the recorded generations with every step. A static site: no server,
// and the key goes nowhere but api.deepseek.com.
import { specSystem, SPEC_SCHEMA, firstPrompt, fixPrompt, judgeSpec } from './act/specgen.js';
import { TRIES } from './act/tries.js';

const $ = (s) => document.querySelector(s);
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
};
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* a sandbox */ } } };

// ---- the base (what every game stands on; a game turns on what it needs) and the gameplay on top
const BASE_SPOTS = [['start', '地形'], ['water', '水'], ['movers', '移动平台'], ['fight', '战斗'], ['mechs', '机关'], ['hook', '钩索'], ['people', '人物']];
// every gameplay to play on its own (act/tries.js, SC.9): the page opens it at its place, on a save of its own;
// then what else there is to play (the lock-and-key dungeons are the base's mechanisms, not a module)
const MORE = [{ name: '机关地牢', text: '门、钥匙、开关、压板、推箱、可破坏的墙。一座地牢写成一份说明，程序证明每道锁都绕不过去、能通关，再搭出来。', href: 'act/?level=dungeons', tag: '底座的机关' }];
const PLANNED = [
  ['首领战', '第一个首领在肉鸽地牢的尽头（半血发怒）；以后更多阶段和招式，几个人一起打。'],
  ['建造与塔防', '建自己的家，摆防御塔，守住一波波怪。'],
];

$('#baseCard').append(
  h('img', { src: 'img/fight.jpg', alt: '白模底座：战斗' }),
  h('div', { class: 'body' },
    h('h4', {}, '白模动作冒险底座'),
    h('p', {}, '走、跑、冲刺、跳、蹲、攀爬、游泳潜水、滑行、钩索；轻重连击、翻滚、格挡弹开、锁定，四种敌人和首领；机关、水、会说话的人物。每个游戏按需要开哪些，能力表写明跳多高、多远，生成时拿它证明走得通。'),
    BASE_SPOTS.map(([v, n]) => h('a', { class: 'btn', href: `act/?view=${v}` }, n)),
    h('a', { class: 'btn primary', href: 'act/' }, '全部'),
  ),
);
const tryCard = (name, tag, text, href) => h('a', { class: 'card try', href }, h('div', { class: 'body' }, h('h4', {}, name, ' ', tag ? h('span', { class: 'tag' }, tag) : null), h('p', {}, text), h('span', { class: 'btn primary' }, '玩')));
$('#tryGrid').append(
  ...TRIES.map((t) => tryCard(t.name, t.changes ? '一句话加的' : t.level === 'harbor' ? '海盗岛里的' : '', t.text, `act/?level=${t.level}&try=${t.id}`)),
  ...MORE.map((m) => tryCard(m.name, m.tag, m.text, m.href)),
);
$('#planGrid').append(...PLANNED.map(([n, t]) => h('div', { class: 'card' }, h('h4', {}, n), h('p', {}, t))));

// ---- the process of one generation: rounds, checks, the solver's proof, the map, what the wish became
const VIA = { open: '通道', key: '钥匙门', switch: '开关门', plate: '压板门', breakable: '碎墙', gap: '沟', ledge: '台', crateLedge: '垫箱上台', drop: '跳下', hook: '钩索' };
const LOCKED = new Set(['key', 'switch', 'plate', 'breakable', 'crateLedge', 'hook']);

function mapSvg(d) {
  const rooms = d?.rooms || [];
  if (!rooms.length) return null;
  const C = 56; const P = 14;
  const xs = rooms.flatMap((r) => [r.at[0], r.at[0] + (r.size?.[0] || 1)]); const zs = rooms.flatMap((r) => [r.at[1], r.at[1] + (r.size?.[1] || 1)]);
  const x0 = Math.min(...xs); const z0 = Math.min(...zs); const W = (Math.max(...xs) - x0) * C + 2 * P; const H = (Math.max(...zs) - z0) * C + 2 * P;
  const X = (gx) => P + (gx - x0) * C; const Z = (gz) => P + (gz - z0) * C;
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const ns = 'http://www.w3.org/2000/svg';
  const s = (tag, a, text) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (text) e.textContent = text; return e; };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'map' });
  for (const r of rooms) {
    const w = (r.size?.[0] || 1) * C; const hh = (r.size?.[1] || 1) * C;
    const fill = r.id === d.start ? '#e6f0ff' : r.id === d.goal ? '#e6f5ec' : '#fff';
    svg.append(s('rect', { x: X(r.at[0]) + 3, y: Z(r.at[1]) + 3, width: w - 6, height: hh - 6, rx: 6, fill, stroke: '#9aa1ad' }));
    svg.append(s('text', { x: X(r.at[0]) + w / 2, y: Z(r.at[1]) + hh / 2 + 4, 'text-anchor': 'middle', 'font-size': 12, fill: '#16181d' }, r.name || r.id));
    const it = r.items || []; const boss = (r.foes || []).includes('boss'); const others = (r.foes || []).length - (boss ? 1 : 0);
    const marks = [it.some((i) => i.kind === 'key') && '钥', it.some((i) => i.kind === 'switch') && '关', it.some((i) => i.kind === 'hook') && '索', it.some((i) => i.kind === 'person') && '人', boss && '首领', others && `敌${others}`, r.reward === 'card' && '卡'].filter(Boolean).join(' ');
    if (marks) svg.append(s('text', { x: X(r.at[0]) + w / 2, y: Z(r.at[1]) + hh / 2 + 19, 'text-anchor': 'middle', 'font-size': 10, fill: '#646b78' }, marks));
  }
  for (const l of d.links || []) {
    const a = byId.get(l.a); const b = byId.get(l.b);
    if (!a || !b) continue;
    const ca = [X(a.at[0]) + (a.size?.[0] || 1) * C / 2, Z(a.at[1]) + (a.size?.[1] || 1) * C / 2];
    const cb = [X(b.at[0]) + (b.size?.[0] || 1) * C / 2, Z(b.at[1]) + (b.size?.[1] || 1) * C / 2];
    const m = [(ca[0] + cb[0]) / 2, (ca[1] + cb[1]) / 2];
    svg.append(s('circle', { cx: m[0], cy: m[1], r: 9, fill: LOCKED.has(l.via) ? '#fdeee6' : '#eef1f6', stroke: LOCKED.has(l.via) ? '#c2410c' : '#9aa1ad' }));
    svg.append(s('text', { x: m[0], y: m[1] + 4, 'text-anchor': 'middle', 'font-size': 10, fill: '#16181d' }, (VIA[l.via] || l.via)[0]));
  }
  return svg;
}

// the spec handed to the runtime in the link (act/main.js reads #spec=)
function playHref(spec) {
  let bin = ''; for (const c of new TextEncoder().encode(JSON.stringify(spec))) bin += String.fromCharCode(c);
  return `act/#spec=${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

const STAGE = { check: '格式检查没过', solve: '求解没过：走不到终点', bypassed: '有锁能绕过去', build: '搭不出来', ok: '检查、求解、搭建都通过', error: '出错' };
let tick = null;
function showProcess(rec) {
  const box = $('#process'); box.hidden = false; box.replaceChildren();
  clearInterval(tick);
  const steps = h('ol', { class: 'steps' });
  rec.rounds.forEach((r, i) => {
    const ok = r.stage === 'ok';
    steps.append(h('li', { class: ok ? 'ok' : 'bad' },
      h('b', {}, i === 0 ? '模型写地牢说明' : `第 ${i + 1} 轮：带着问题重写`), ' ',
      h('small', {}, [r.secs != null && `${r.secs.toFixed(1)} 秒`, r.cost != null && `¥${r.cost.toFixed(3)}`].filter(Boolean).join(' · ')), h('br'),
      h('span', { class: ok ? '' : 'err' }, r.error || STAGE[r.stage] || r.stage),
      r.problems?.length ? h('ul', {}, r.problems.slice(0, 6).map((p) => h('li', {}, p))) : null));
  });
  if (rec.pending) {
    const li = h('li', { class: 'run' }, h('b', {}, rec.rounds.length ? '带着问题重写…' : '模型在写地牢说明…'), ' ', h('small', { id: 'elapsed' }, '0 秒'));
    steps.append(li);
    tick = setInterval(() => { const e = $('#elapsed'); if (e) e.textContent = `${Math.round((Date.now() - rec.pending) / 1000)} 秒`; }, 500);
  }
  if (rec.ok) {
    steps.append(h('li', { class: 'ok' }, h('b', {}, '求解：证明能通关'), h('br'), h('small', {}, `从起点 ${rec.plan} 步走到终点，搜过 ${rec.states} 个状态；每道锁都挡在路上`)));
    const d = rec.dungeon; const rooms = d.rooms || [];
    const rewards = rooms.filter((r) => r.reward === 'card').length; const boss = rooms.some((r) => (r.foes || []).includes('boss'));
    const extras = [rewards ? `${rewards} 个奖励房` : '', d.cards?.length ? `自带 ${d.cards.length} 张卡` : '', boss ? '有首领' : '', rooms.some((r) => (r.items || []).some((i) => i.kind === 'hook')) ? '有钩索' : '', rooms.some((r) => (r.items || []).some((i) => i.kind === 'person')) ? '有人物' : ''].filter(Boolean);
    steps.append(h('li', { class: 'ok' }, h('b', {}, '搭成关卡'), h('br'), h('small', {}, `${rooms.length} 个房间、${d.links.length} 道连接${extras.length ? `；${extras.join('、')}` : ''}`)));
    if (d.cards?.length) steps.append(h('li', { class: 'ok' }, h('b', {}, '这座地牢的卡'), h('ul', { class: 'cards' }, d.cards.map((c) => h('li', {}, h('b', {}, c.name), '：', c.text)))));
  }
  const map = mapSvg(rec.dungeon);
  box.append(h('div', { class: 'card' },
    h('h2', {}, rec.dungeon?.name ? `《${rec.dungeon.name}》` : '生成中'),
    h('p', { class: 'lead' }, `愿望：${rec.wish}`),
    h('div', { class: 'proc' },
      h('div', {}, h('h4', {}, '过程'), steps,
        rec.ok ? h('a', { class: 'btn primary', href: playHref(rec.dungeon) }, '开始玩') : null),
      h('div', {},
        map ? [h('h4', {}, '地图'), map, h('div', { class: 'legend' }, '蓝：起点　绿：终点　圆点：房间之间的口（红圈是锁）　钥：钥匙　关：开关　索：钩索　人：会说话的人　敌n：敌人数　卡：奖励房')] : null,
        rec.expressed?.length ? [h('h4', { style: 'margin-top:16px' }, '愿望变成了什么'), h('ul', { class: 'says' }, rec.expressed.map((t) => h('li', {}, t)))] : null,
        rec.unexpressed?.length ? [h('h4', {}, '这个格式还做不出来的'), h('ul', { class: 'says' }, rec.unexpressed.map((t) => h('li', {}, t)))] : null)),
  ));
}

// ---- generating here: DeepSeek writes the spec, judged in this browser, the problems sent back up to twice
const PRICE = { hit: 0.04, miss: 2, out: 8 }; // CNY per million tokens (src/providers/deepseek.js, deepseek-flash)
async function ask(key, system, prompt) {
  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: 'deepseek-flash', stream: false, response_format: { type: 'json_object' }, max_tokens: 32000, reasoning_effort: 'high',
      messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
    }),
  });
  if (!r.ok) throw new Error(`DeepSeek 返回 ${r.status}：${(await r.text()).slice(0, 160)}`);
  const j = await r.json();
  const u = j.usage || {};
  const hit = u.prompt_cache_hit_tokens || 0;
  const cost = (hit * PRICE.hit + ((u.prompt_tokens || 0) - hit) * PRICE.miss + (u.completion_tokens || 0) * PRICE.out) / 1e6;
  return { data: JSON.parse(j.choices[0].message.content), cost };
}

async function generate(wish, key) {
  const id = `w${Date.now().toString(36)}`;
  const examples = await Promise.all(['dungeon-1', 'rogue-1'].map(async (n) => (await fetch(`act/levels/${n}.json`)).json()));
  const system = `${specSystem(examples)}\n\nOutput format: reply with one JSON object only (no prose, no code fences). It must conform to this JSON Schema:\n${JSON.stringify(SPEC_SCHEMA)}`;
  const rec = { wish, rounds: [] };
  let prompt = firstPrompt(wish, id);
  try {
    for (let round = 0; round <= 2; round++) {
      rec.pending = Date.now(); showProcess(rec);
      const t0 = Date.now();
      const { data, cost } = await ask(key, system, prompt);
      const j = data?.dungeon ? judgeSpec(data.dungeon) : { stage: 'check', problems: ['the answer has no dungeon'] };
      rec.rounds.push({ secs: (Date.now() - t0) / 1000, cost, stage: j.stage, problems: j.problems });
      Object.assign(rec, { dungeon: data?.dungeon, expressed: data?.expressed, unexpressed: data?.unexpressed });
      if (j.stage === 'ok') { Object.assign(rec, { ok: true, plan: j.plan.length, states: j.states }); break; }
      prompt = fixPrompt(wish, data, j.problems);
    }
  } catch (e) {
    rec.rounds.push({ stage: 'error', error: e.message });
  }
  delete rec.pending; showProcess(rec);
}

$('#key').value = store.get('glf-deepseek-key');
$('#makeForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const wish = $('#wish').value.trim(); const key = $('#key').value.trim();
  if (!wish || !key) return;
  store.set('glf-deepseek-key', key);
  $('#go').disabled = true;
  $('#process').scrollIntoView({ behavior: 'smooth' });
  await generate(wish, key);
  $('#go').disabled = false;
});

// ---- the recorded generations (docs/data/d0/run2, gathered by scripts/platform-build.mjs)
fetch('gen/examples.json').then((r) => r.json()).then((list) => {
  $('#madeGrid').append(...list.map((rec) => h('div', { class: 'card made', onclick: () => { showProcess(rec); $('#process').scrollIntoView({ behavior: 'smooth' }); } },
    h('p', { class: 'wish' }, rec.wish),
    h('span', { class: `tag ${rec.ok ? 'ok' : 'bad'}` }, rec.ok ? '能通关' : '没做成'),
    h('span', { class: 'tag' }, `《${rec.dungeon?.name || rec.id}》`),
    h('span', { class: 'tag' }, `${rec.dungeon?.rooms?.length || 0} 个房间`),
    rec.dungeon?.cards?.length ? h('span', { class: 'tag' }, `${rec.dungeon.cards.length} 张卡`) : null,
    h('span', { class: 'tag' }, `${rec.rounds.reduce((a, r) => a + (r.secs || 0), 0).toFixed(0)} 秒`))));
}).catch(() => { $('#madeGrid').append(h('p', { class: 'note' }, '生成记录没加载出来。')); });
