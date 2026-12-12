// The platform's home page (docs/18): the action base and the gameplay modules to try, one sentence to a
// whitebox game made right here (DeepSeek with your own key; the spec checked, solved and built in this
// browser, act/specgen.js), and the recorded generations with every step. A static site: no server,
// and the key goes nowhere but api.deepseek.com.
import { specSystem, SPEC_SCHEMA, firstPrompt, fixPrompt, judgeSpec } from './act/specgen.js';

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

// ---- the base and the modules (the test field's spots: src/act/levels/gym.json views)
const BASE_SPOTS = [['start', '地形'], ['water', '水'], ['movers', '移动平台'], ['fight', '战斗']];
const MODULES = [
  { name: '机关与地牢', img: 'img/dungeon-overview.jpg', text: '门、钥匙、开关、压板、推箱、可破坏的墙、存档点。一座地牢写成一份说明，程序证明每道锁都绕不过去、能通关，再搭出来。', play: [['机关区', 'act/?view=mechs'], ['地牢', 'act/?level=dungeons']] },
  { name: '潮水涨落', img: 'img/tide.jpg', text: '水面按时间或水闸涨落：满潮时游上够不着的高台，低潮时露出被淹的路，也能潜过淹没的洞。', play: [['试玩', 'act/?view=tide']] },
  { name: '钩索', img: 'img/hook.jpg', text: '什么都能钩：按住瞄准、松开射出。拉的途中随时松手，速度留着，能接跳、空中劈、再钩下一处。', play: [['试玩', 'act/?view=hook']] },
  { name: '人物与文字', img: 'img/people.jpg', text: '人物会说几句话、给你东西、记住你做过的一件事；碑文走近、面朝它就读。', play: [['试玩', 'act/?view=people']] },
];
const PLANNED = [
  ['首领战', '多阶段的大首领，以后可以几个人一起打。'],
  ['搜打撤', '进图搜刮、打怪，带着东西活着撤出去。'],
  ['捉精灵', '削弱、投掷、收进图鉴，带着它们一起打。'],
  ['肉鸽选卡', '每过一关三选一，强化叠起来，越打越强。'],
  ['建造与塔防', '建自己的家，摆防御塔，守住一波波怪。'],
];

$('#baseCard').append(
  h('img', { src: 'img/fight.jpg', alt: '白模底座：战斗' }),
  h('div', { class: 'body' },
    h('h4', {}, '白模动作冒险底座'),
    h('p', {}, '走、跑、冲刺、跳、蹲、攀爬、游泳和潜水、滑行；轻重连击、翻滚、格挡弹开、锁定，四种敌人。能力表写明跳多高、多远，生成关卡时拿它证明走得通。'),
    BASE_SPOTS.map(([v, n]) => h('a', { class: 'btn', href: `act/?view=${v}` }, n)),
    h('a', { class: 'btn primary', href: 'act/' }, '全部'),
  ),
);
$('#modGrid').append(...MODULES.map((m) => h('div', { class: 'card' },
  h('img', { src: m.img, alt: m.name, loading: 'lazy' }),
  h('div', { class: 'body' }, h('h4', {}, m.name), h('p', {}, m.text), m.play.map(([n, u]) => h('a', { class: 'btn', href: u }, n))),
)));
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
    const marks = [(r.items || []).some((i) => i.kind === 'key') && '钥', (r.items || []).some((i) => i.kind === 'switch') && '关', r.foes?.length && `敌${r.foes.length}`].filter(Boolean).join(' ');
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
    steps.append(h('li', { class: 'ok' }, h('b', {}, '搭成关卡'), h('br'), h('small', {}, `${rec.dungeon.rooms.length} 个房间、${rec.dungeon.links.length} 道连接`)));
  }
  const map = mapSvg(rec.dungeon);
  box.append(h('div', { class: 'card' },
    h('h2', {}, rec.dungeon?.name ? `《${rec.dungeon.name}》` : '生成中'),
    h('p', { class: 'lead' }, `愿望：${rec.wish}`),
    h('div', { class: 'proc' },
      h('div', {}, h('h4', {}, '过程'), steps,
        rec.ok ? h('a', { class: 'btn primary', href: playHref(rec.dungeon) }, '开始玩') : null),
      h('div', {},
        map ? [h('h4', {}, '地图'), map, h('div', { class: 'legend' }, '蓝：起点　绿：终点　圆点：房间之间的口（红圈是锁）　钥：钥匙　关：开关　敌n：敌人数')] : null,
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
  const example = await (await fetch('act/levels/dungeon-1.json')).json();
  const system = `${specSystem(example)}\n\nOutput format: reply with one JSON object only (no prose, no code fences). It must conform to this JSON Schema:\n${JSON.stringify(SPEC_SCHEMA)}`;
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
    h('span', { class: 'tag' }, `${rec.rounds.reduce((a, r) => a + (r.secs || 0), 0).toFixed(0)} 秒`))));
}).catch(() => { $('#madeGrid').append(h('p', { class: 'note' }, '生成记录没加载出来。')); });
