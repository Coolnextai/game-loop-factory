// The base, list by list (plan SU.5): every list the base is made of (docs/24 §2.3, the code layer: kinds,
// actions, modules each in a list of its own), shown as rows the studio's 底座 page draws with one table.
// Nothing typed in by hand: the rows, the stand-ins, the checks and who uses what are read from the lists
// themselves and from the levels. A new list is one entry in LISTS (where it is, its columns, how to read its
// rows, its check); the page then shows it with no new page code.
// Pure: the caller hands in the lists, the clip library's names, the levels and the source texts (the build in
// node, scripts/base-data.mjs; later the studio's worker, when a list is changed in the page, SU.7).
//
//   baseCatalog(ctx) -> { lists: [{ id, name, file, about, scope, cols: [{ k, name }], rows, issues, gaps,
//                                   counts: { rows, standin, unused, issues }, bench? }] }
//   ctx.levels = [{ title, spec, built? }] (built: level.js buildLevel, for the modules' uses), ctx.tries: tries.js TRIES
//   row = { id, name, cells: { [k]: text }, tag?: '顶替' | '程序' | '缺' | '没用上' | '白模' | '没声明', uses: [where], raw }

const TAGS = { 顶替: 'warn', 缺: 'bad', 程序: 'info', 没用上: 'muted', 白模: 'muted', 没声明: 'warn', 还不是清单: 'bad' };
export const tagKind = (t) => TAGS[t] || 'muted';

// the states' names in plain words (bodies.js FRAMES)
const STATE = {
  idle: '站着', walk: '走', jog: '小跑', run: '跑', crouch: '蹲着', crouchWalk: '蹲着走', jump: '跳', land: '落地', roll: '翻滚',
  climb: '攀爬', swim: '游泳', hurt: '受击', down: '倒地', guard: '格挡', swing: '挥砍', sit: '坐下', talk: '说话', carry: '搬东西',
  alert: '警觉', sniff: '嗅', bark: '叫', pounce: '扑', lie: '趴下',
};
const FRAME = { biped: '两条腿', quad: '四条腿' };
const n2 = (x) => (typeof x === 'number' ? String(Math.round(x * 100) / 100) : x ?? '');
const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => (typeof v === 'function' ? undefined : v)) ?? 'null');

/** Every string value inside a thing (a level's spec): what it names. */
function strings(x, out = new Set()) {
  if (typeof x === 'string') out.add(x);
  else if (Array.isArray(x)) for (const v of x) strings(v, out);
  else if (x && typeof x === 'object') for (const v of Object.values(x)) strings(v, out);
  return out;
}

/** Where each clip is used, by meaning: a body's state, a weapon's or a foe's blow; else the code files that name it. */
function clipUses(ctx) {
  const uses = new Map(); const add = (c, w) => { if (!c) return; if (!uses.has(c)) uses.set(c, []); if (!uses.get(c).includes(w)) uses.get(c).push(w); };
  for (const b of Object.values(ctx.bodies)) for (const [s, v] of Object.entries(b.states || {})) add(typeof v === 'string' ? v : v?.standin, `${b.name}·${STATE[s] || s}`);
  for (const w of Object.values(ctx.weapons)) (w.combo || []).forEach((c, i) => add(c.anim, `${w.name}·第 ${i + 1} 下`));
  for (const f of Object.values(ctx.foes)) (f.attacks || []).forEach((a) => add(a.anim, `${f.name}的攻击`));
  for (const name of ctx.clips.map((c) => c.name)) {
    if (uses.has(name)) continue;
    for (const [file, text] of Object.entries(ctx.code || {})) if (text.includes(`'${name}'`) || text.includes(`"${name}"`)) add(name, `代码 ${file}`);
  }
  return uses;
}

const hexes = (text) => (text.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(/g) || []).length;
const sizes = (text) => (text.match(/font(?:-size)?\s*[:=]\s*['"]?[^;'"]*\d+px/g) || []).length;

/**
 * The lists. Each: { id, name, file, about, cols, rows(ctx, at), check?(ctx), gaps?(ctx, rows), bench?(row) }.
 * `at` is where things are used: at(id) -> the places (levels) whose data names it.
 */
export const LISTS = [
  {
    id: 'keys', name: '按键', file: 'src/act/actions.js',
    about: '每个动作在哪个键上、什么时候能用。一个键按情况做不同的事（docs/24 代码层）；手机按钮跟着当下能做的事变。',
    cols: [{ k: 'name', name: '动作' }, { k: 'key', name: '键盘' }, { k: 'pad', name: '手柄' }, { k: 'touch', name: '手机' }, { k: 'when', name: '什么时候' }],
    rows: (c) => c.actions.map((a, i) => {
      const b = c.buttons[a.button] || {};
      const when = [...(a.when || []).map((f) => c.flags[f] || f), ...(a.not || []).map((f) => `不是“${c.flags[f] || f}”`)].join('；');
      return { id: `${a.id}#${i}`, name: a.name, cells: { name: a.name, key: b.show || '', pad: b.padShow || '', touch: b.touch || '', when: when || '一直' }, raw: { ...a, button: { id: a.button, ...b } } };
    }),
    check: (c) => c.checks.actions,
  },
  {
    id: 'bodies', name: '人物种类', file: 'src/act/bodies.js',
    about: '人和动物的身体：两条腿还是四条腿、碰撞体多大、每件事怎么显示（动作表）、用什么模型。加一种动物只加一条。',
    cols: [{ k: 'name', name: '种类' }, { k: 'frame', name: '骨架' }, { k: 'size', name: '碰撞体' }, { k: 'states', name: '动作表' }, { k: 'model', name: '模型' }],
    rows: (c, at) => Object.entries(c.bodies).map(([id, b]) => {
      const st = Object.values(b.states || {});
      const stand = st.filter((v) => typeof v === 'object').length; const proc = st.filter((v) => v === 'proc').length;
      const foes = Object.values(c.foes).filter((f) => (f.body || 'man') === id).map((f) => f.name);
      return {
        id, name: b.name, tag: b.model ? null : '白模',
        cells: { name: b.name, frame: FRAME[b.frame] || b.frame, size: `半径 ${n2(b.collider?.radius)} · 高 ${n2(b.collider?.height)} 米`, states: `${st.length} 件事${stand ? `，${stand} 件顶替` : ''}${proc ? `，${proc} 件程序摆` : ''}`, model: b.model || '白模（方块）' },
        uses: foes.length ? [`敌人：${foes.join('、')}`] : at(id), raw: b,
      };
    }),
    check: (c) => c.checks.bodies,
  },
  {
    id: 'states', name: '动作表', file: 'src/act/bodies.js',
    about: '每种人物的每件事用哪段动作片段。片段从动作片段库里挑；库里没有的先拿别的顶替，并写明缺什么。',
    cols: [{ k: 'body', name: '人物' }, { k: 'state', name: '这件事' }, { k: 'clip', name: '用的片段' }, { k: 'from', name: '来源' }],
    rows: (c) => Object.entries(c.bodies).flatMap(([id, b]) => Object.entries(b.states || {}).map(([s, v]) => {
      const clip = typeof v === 'string' ? v : v?.standin;
      const has = c.clips.some((x) => x.name === clip);
      const tag = v === 'proc' ? '程序' : typeof v === 'object' ? '顶替' : has ? null : '缺';
      const from = v === 'proc' ? '程序摆（四条腿不用片段）' : typeof v === 'object' ? `顶替，缺：${v.want}` : has ? '片段库' : '片段库里没有';
      return { id: `${id}.${s}`, name: `${b.name}·${STATE[s] || s}`, tag, cells: { body: b.name, state: STATE[s] ? `${STATE[s]}（${s}）` : s, clip: v === 'proc' ? '—' : clip, from }, raw: { body: id, state: s, value: v } };
    })),
  },
  {
    id: 'clips', name: '动作片段库', file: 'src/act/anim/ual.json',
    about: '人物动起来用的真人动作片段（免费动作库，CC0）。表里写着每段用在哪；没用上的是挑进来备用的。',
    cols: [{ k: 'name', name: '片段' }, { k: 'dur', name: '时长' }, { k: 'used', name: '用在' }],
    rows: (c) => { const u = clipUses(c); return c.clips.map((x) => ({ id: x.name, name: x.name, tag: u.has(x.name) ? null : '没用上', cells: { name: x.name, dur: `${n2(x.dur)} 秒`, used: (u.get(x.name) || []).join('、') || '—' }, raw: x })); },
    gaps: (c) => [`来源：${c.clipSource}`],
  },
  {
    id: 'moves', name: '招式', file: 'src/act/moves.js',
    about: '动作台里一招一招的动作：游戏里怎么动，这里就怎么动。点一招可以去动作台慢放、分解着看。',
    cols: [{ k: 'group', name: '一组' }, { k: 'name', name: '招式' }, { k: 'dur', name: '时长' }, { k: 'phases', name: '分段' }],
    rows: (c) => c.moves.map((m) => ({ id: m.id, name: m.name, cells: { group: m.group, name: m.name, dur: `${n2(m.dur)} 秒${m.loop ? '，循环' : ''}`, phases: (m.phases || []).map((p) => c.phaseNames[p[2]] || p[2]).join(' → ') || '—' }, raw: m })),
    bench: (row) => `act/?moves=${encodeURIComponent(row.id)}`,
  },
  {
    id: 'weapons', name: '武器', file: 'src/act/combat.js',
    about: '每把武器够多远、几下连击、每下多疼、用哪段片段、能不能扔或瞄准；样子在“装备样子”里，没有的先用刀的样子顶替。',
    cols: [{ k: 'name', name: '武器' }, { k: 'reach', name: '够多远' }, { k: 'combo', name: '连击' }, { k: 'special', name: '特别的' }, { k: 'look', name: '样子' }],
    rows: (c, at) => Object.entries(c.weapons).map(([id, w]) => {
      const look = id === 'fists' ? '空手' : c.looks[id] ? c.looks[id].name : '顶替（刀的样子）';
      const special = [w.throw && '能扔', w.aim && `能瞄准（${w.aim.range} 米）`, w.reload && `装弹 ${n2(w.reload)} 秒`].filter(Boolean).join('，');
      return { id, name: w.name, tag: id !== 'fists' && !c.looks[id] ? '顶替' : null, cells: { name: w.name, reach: `${n2(w.reach)} 米`, combo: `${(w.combo || []).length} 下：${(w.combo || []).map((x) => x.shot?.dmg ?? x.dmg).join(' / ')} 点`, special: special || '—', look }, uses: at(id), raw: w };
    }),
  },
  {
    id: 'looks', name: '装备样子', file: 'src/act/looks.js',
    about: '武器和装备穿在身上的样子：挂在哪个挂点、收起时挂哪、由几块方块拼成。换成模型也只改这里。',
    cols: [{ k: 'name', name: '名字' }, { k: 'socket', name: '拿在' }, { k: 'sheath', name: '收起' }, { k: 'parts', name: '方块' }],
    rows: (c, at) => Object.entries(c.looks).map(([id, l]) => {
      const bone = (s) => (s ? `${s}（${c.sockets.biped[s] || '没有这个挂点'}）` : '—');
      return { id, name: l.name, cells: { name: l.name, socket: bone(l.socket), sheath: bone(l.sheath), parts: `${(l.parts || []).length} 块` }, uses: at(id), raw: l };
    }),
    check: (c) => c.checks.looks,
    gaps: (c) => [`挂点（两条腿）：${Object.entries(c.sockets.biped).map(([k, v]) => `${k} → ${v}`).join('，')}`],
  },
  {
    id: 'foes', name: '敌人种类', file: 'src/act/combat.js',
    about: '每种敌人多少血、多快、多远看得见你、怎么打；身体从“人物种类”里拿。',
    cols: [{ k: 'name', name: '敌人' }, { k: 'hp', name: '血' }, { k: 'speed', name: '速度' }, { k: 'notice', name: '看得见' }, { k: 'how', name: '怎么打' }, { k: 'body', name: '身体' }],
    rows: (c, at) => Object.entries(c.foes).map(([id, f]) => {
      const how = [f.attacks && `近身 ${f.attacks.length} 招`, f.shot && `远射（${f.shot.form === 'pistol' ? '手枪' : f.shot.form || '箭'}）`, f.shield && '举盾', f.phases && `${f.phases.length} 个阶段`, f.boss && '头目'].filter(Boolean).join('，');
      return { id, name: f.name, cells: { name: f.name, hp: n2(f.hp), speed: f.speed ? `${n2(f.speed)} 米/秒` : '不动', notice: f.notice ? `${n2(f.notice)} 米` : '—', how: how || '—', body: c.bodies[f.body || 'man']?.name || f.body }, uses: at(id), raw: f };
    }),
  },
  {
    id: 'props', name: '摆设和素材', file: 'src/act/props.js · src/act/assets/manifest.json',
    about: '房子、树、木箱这些摆设的种类：真实尺寸、能不能钩、能不能藏；用哪个模型文件写在素材清单里，没写的用白模方块。',
    cols: [{ k: 'name', name: '摆设' }, { k: 'size', name: '尺寸（米）' }, { k: 'tags', name: '性质' }, { k: 'model', name: '模型' }],
    rows: (c, at) => Object.entries(c.props).map(([id, p]) => {
      const m = c.manifest[id];
      return { id, name: p.name, tag: m ? null : '白模', cells: { name: p.name, size: (p.size || []).map(n2).join(' × '), tags: (p.tags || []).join('、') || '—', model: m ? m.model : '白模（方块）' }, uses: at(id), raw: { ...p, asset: m || null } };
    }),
  },
  {
    id: 'mods', name: '玩法模块', file: 'src/act/mods/',
    about: '一个玩法 = 关卡里的一份数据 + 一小段代码，挂在底座上。哪张图开了哪个玩法，由图里的数据决定。',
    cols: [{ k: 'name', name: '玩法' }, { k: 'id', name: '编号' }, { k: 'hang', name: '挂在骨架哪里' }],
    rows: (c) => c.mods.map((m) => {
      const on = c.levels.filter((l) => { try { return !!l.built && m.uses(l.built); } catch { return false; } }).map((l) => l.title);
      const tries = (c.tries || []).filter((t) => t.mod === m.id).map((t) => `单独玩「${t.name}」`);
      const all = [...on, ...tries];
      return { id: m.id, name: m.name, tag: '没声明', cells: { name: m.name, id: m.id, hang: '还没声明（SC.14）' }, uses: all, raw: { id: m.id, name: m.name } };
    }),
    gaps: () => ['模块还没在代码里声明自己挂在骨架哪一层、让哪些资源涨落（计划 SC.14）；现在策划骨架里的部件是手写的。'],
  },
  {
    id: 'ui', name: '界面', file: 'src/act/hud.js · ui.js · style.css …',
    about: '血条、提示、背包、面板这些界面的样子。现在还不是清单：颜色、字号写死在代码和样式表里，改样子要改代码（计划 SU.8 把它抽成一份界面皮肤）。',
    cols: [{ k: 'file', name: '文件' }, { k: 'colors', name: '写死的颜色' }, { k: 'fonts', name: '写死的字号' }],
    rows: (c) => Object.entries(c.ui).filter(([, text]) => hexes(text) + sizes(text) > 0).map(([file, text]) => ({ id: file, name: file, tag: '还不是清单', cells: { file, colors: `${hexes(text)} 处`, fonts: `${sizes(text)} 处` }, raw: { file } })),
    gaps: (c) => ['界面不是数据：这是底座的缺口，不只是页面的事（SU.8）。', `血条、提示、背包、面板（${Object.keys(c.ui).filter((f) => f.endsWith('.js')).join('、')}）的样子都靠 style.css 里的写死值。`],
  },
];

/** The catalog the 底座 page draws. */
export function baseCatalog(ctx) {
  const places = ctx.levels.map((l) => ({ title: l.title, names: strings(l.spec) }));
  const at = (id) => places.filter((p) => p.names.has(id)).map((p) => p.title);
  return {
    lists: LISTS.map((L) => {
      const rows = L.rows(ctx, at).map((r) => ({ uses: [], ...r, raw: plain(r.raw) }));
      const issues = L.check ? L.check(ctx) : [];
      const gaps = L.gaps ? L.gaps(ctx, rows) : [];
      const bench = L.bench ? Object.fromEntries(rows.map((r) => [r.id, L.bench(r)])) : null;
      return {
        id: L.id, name: L.name, file: L.file, about: L.about, scope: '底座：所有游戏都用', cols: L.cols, rows, issues, gaps, bench,
        counts: { rows: rows.length, standin: rows.filter((r) => ['顶替', '缺', '没声明', '还不是清单'].includes(r.tag)).length, unused: rows.filter((r) => r.tag === '没用上').length, issues: issues.length },
      };
    }),
  };
}
