// The human tester's entry, inside the game page `glf play` serves: when a
// game ends, the questionnaire from rating.json pops up; answers are written
// to .glf/ratings.jsonl as rater.kind "human", the same record the AI panel
// writes (docs/contracts.md §9). The game's own files are not touched: the
// server injects one <script> tag into the page.
import { newId } from '../core/util.js';
import { validateRating, appendRatings, readRatings } from './records.js';

export const PANEL_TAG = '<script type="module" src="/__glf/panel.js"></script>';

export function playRoutes({ project, candidate, version = null, questionnaire: q }) {
  const forPage = {
    version: q.version,
    scale: q.scale,
    questions: q.questions.map(({ id, short, text, low, high }) => ({ id, short, text, low, high })),
    notes: q.notes || null,
    build: candidate.id,
    label: version || '当前版本',
  };
  const count = async () => (await readRatings(project)).filter((r) => r.rater.kind === 'human' && r.candidate.key === candidate.key).length;
  return {
    'GET /__glf/panel.js': async () => ({ type: 'text/javascript; charset=utf-8', text: PANEL_JS }),
    'GET /__glf/questionnaire': async () => ({ json: { ...forPage, rated: await count() } }),
    'POST /__glf/rate': async ({ body }) => {
      if (!body || typeof body !== 'object') return { status: 400, json: { problems: ['expected a JSON object'] } };
      const rater = String(body.rater || '').trim().slice(0, 40) || 'tester';
      const play = body.play && typeof body.play === 'object' ? body.play : {};
      const rec = {
        id: newId('rate'),
        createdAt: new Date().toISOString(),
        questionnaire: q.version,
        candidate: { id: candidate.id, key: candidate.key, ...(version ? { version: Number(version.split('/v')[1]) } : {}) },
        rater: { kind: 'human', id: rater },
        source: { kind: 'play', plays: [{ result: ['won', 'lost', 'running'].includes(play.result) ? play.result : 'unknown', seconds: Number.isFinite(play.seconds) ? Math.round(play.seconds) : null }] },
        answers: body.answers,
        ...(typeof body.notes === 'string' && body.notes.trim() ? { notes: body.notes.trim().slice(0, 2000) } : {}),
      };
      const problems = validateRating(rec, q);
      if (problems.length) return { status: 400, json: { problems } };
      await appendRatings(project, [rec]);
      return { json: { ok: true, rated: await count() } };
    },
  };
}

// Runs in the game page. Reads window.__game.status() and observe() (contract §3).
const PANEL_JS = String.raw`
const q = await (await fetch('/__glf/questionnaire')).json();
const css = document.createElement('style');
css.textContent = ${'`'}
#glf-rate-btn { position:fixed; right:16px; bottom:16px; z-index:50; font:14px system-ui,"PingFang SC","Microsoft YaHei",sans-serif; background:#2b3245; color:#f2f4f8; border:1px solid #4a5268; border-radius:8px; padding:8px 12px; cursor:pointer; }
#glf-rate { position:fixed; right:16px; bottom:16px; z-index:51; width:min(440px, calc(100vw - 32px)); max-height:calc(100vh - 32px); overflow:auto; font:14px/1.5 system-ui,"PingFang SC","Microsoft YaHei",sans-serif; background:#151925; color:#e8ebf2; border:1px solid #3a4258; border-radius:12px; padding:14px 16px; box-shadow:0 8px 30px rgba(0,0,0,.45); display:none; }
#glf-rate h3 { margin:0 0 2px; font-size:16px; } #glf-rate .sub { color:#9aa3b8; font-size:12px; margin-bottom:10px; }
#glf-rate .q { margin:10px 0; } #glf-rate .ends { display:flex; justify-content:space-between; color:#9aa3b8; font-size:12px; }
#glf-rate .opts { display:flex; gap:6px; margin-top:4px; }
#glf-rate .opts button { flex:1; padding:6px 0; background:#232a3b; color:#e8ebf2; border:1px solid #3a4258; border-radius:6px; cursor:pointer; font:inherit; }
#glf-rate .opts button.on { background:#f4a259; color:#151925; border-color:#f4a259; font-weight:600; }
#glf-rate textarea, #glf-rate input { width:100%; box-sizing:border-box; background:#0f131c; color:#e8ebf2; border:1px solid #3a4258; border-radius:6px; padding:6px 8px; font:inherit; }
#glf-rate .row { display:flex; gap:8px; margin-top:12px; } #glf-rate .row button { flex:1; padding:8px; border-radius:8px; border:1px solid #3a4258; font:inherit; cursor:pointer; }
#glf-rate .send { background:#55e39b; color:#0f131c; border-color:#55e39b; font-weight:600; } #glf-rate .skip { background:transparent; color:#c9cfdc; }
#glf-rate .msg { margin-top:8px; font-size:12px; color:#f4a259; min-height:1em; }
${'`'};
document.head.append(css);

const btn = Object.assign(document.createElement('button'), { id: 'glf-rate-btn' });
const box = Object.assign(document.createElement('div'), { id: 'glf-rate' });
document.body.append(btn, box);
// keys typed in the form must not reach the game (R restarts, WASD moves)
for (const ev of ['keydown', 'keyup', 'keypress']) box.addEventListener(ev, (e) => e.stopPropagation());

let rated = q.rated;
const label = () => { btn.textContent = '给这个版本打分' + (rated ? '（已有 ' + rated + ' 份）' : ''); };
label();

const answers = {};
let lastPlay = { result: 'running', seconds: null };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const [lo, hi] = q.scale;

function open(reason) {
  const head = reason === 'won' ? '这一局：得手 / 胜利' : reason === 'lost' ? '这一局：失败' : '给 ' + q.label + ' 打分';
  box.innerHTML = '<h3>' + esc(head) + (lastPlay.seconds ? '，用时 ' + lastPlay.seconds + ' 秒' : '') + '</h3>'
    + '<div class="sub">' + esc(q.label) + '（构建 ' + esc(q.build) + '）· 问卷 v' + q.version + ' · 记作真人评分，和 AI 评分员的答案放在一起比</div>'
    + q.questions.map((x) => '<div class="q" data-id="' + x.id + '"><div>' + esc(x.text) + '</div><div class="opts">'
      + Array.from({ length: hi - lo + 1 }, (_, i) => '<button type="button" data-v="' + (lo + i) + '"' + (answers[x.id] === lo + i ? ' class="on"' : '') + '>' + (lo + i) + '</button>').join('')
      + '</div><div class="ends"><span>' + esc(x.low || '') + '</span><span>' + esc(x.high || '') + '</span></div></div>').join('')
    + (q.notes ? '<div class="q"><div>' + esc(q.notes) + '</div><textarea rows="2" id="glf-notes"></textarea></div>' : '')
    + '<div class="q"><div>你的名字（可选，会记住）</div><input id="glf-name" value="' + esc(localStorage.getItem('glf-rater') || '') + '"></div>'
    + '<div class="row"><button class="skip" type="button">这局不评</button><button class="send" type="button">提交</button></div><div class="msg"></div>';
  box.style.display = 'block';
  btn.style.display = 'none';
  for (const b of box.querySelectorAll('.opts button')) b.onclick = () => {
    const id = b.closest('.q').dataset.id;
    answers[id] = Number(b.dataset.v);
    for (const o of b.parentElement.children) o.classList.toggle('on', o === b);
    box.querySelector('.msg').textContent = '';
  };
  box.querySelector('.skip').onclick = close;
  box.querySelector('.send').onclick = send;
}

function close() { box.style.display = 'none'; btn.style.display = 'block'; }

async function send() {
  const msg = box.querySelector('.msg');
  const missing = q.questions.map((x, i) => (answers[x.id] ? null : x.short || '第 ' + (i + 1) + ' 题')).filter(Boolean);
  if (missing.length) { msg.textContent = '还没选：' + missing.join('、'); return; }
  const name = box.querySelector('#glf-name').value.trim();
  localStorage.setItem('glf-rater', name);
  const res = await fetch('/__glf/rate', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answers, notes: box.querySelector('#glf-notes')?.value || '', rater: name, play: lastPlay }) });
  const out = await res.json();
  if (!res.ok) { msg.textContent = '没记上：' + (out.problems || []).join('；'); return; }
  rated = out.rated;
  for (const k of Object.keys(answers)) delete answers[k];
  label();
  close();
  btn.textContent = '已记录，谢谢！按 R 再来一局 · ' + btn.textContent;
}

btn.onclick = () => open('manual');

// open the form when a game ends; R (restart) starts a new one
let prev = null;
let startedAt = performance.now();
setInterval(() => {
  const st = window.__game?.status?.();
  if (!st) return;
  if (st === 'running' && prev !== 'running') startedAt = performance.now();
  if (st !== 'running' && prev === 'running') {
    // game time (ticks / tickRate) when the game exposes it: a paused tab or a
    // scripted run would make wall-clock time wrong
    const o = window.__game.observe?.();
    const secs = o && o.tickRate ? o.tick / o.tickRate : (performance.now() - startedAt) / 1000;
    lastPlay = { result: st, seconds: Math.round(secs) };
    open(st);
  }
  prev = st;
}, 250);
`;
