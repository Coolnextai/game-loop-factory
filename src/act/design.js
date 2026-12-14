// A game's design skeleton as data (docs/24 §2.1, plan SC.5): what the player wants to be, the three loops
// (seconds, a run, the long line), the acts, the resources (where each comes from and goes), the lines the
// hero grows along and how the foes grow with it, the interlocks between loops and resources, the pacing,
// the player's script (P1…), and every part the game is made of (the base's systems and the gameplay
// modules) with where it hangs: which loop, what choice it adds, what it costs, how the foes or the world
// answer it, which growth line, which resources, which script lines; and the four checks of docs/24
// (useful, does not crush another choice, has a cost, is answered), each 好 / 缺 / 待定.
//
//   checkDesign(d, { mods })  -> { bad: [...], loose: [...], issues: [...] }
//       bad: the data is wrong (a missing field, an id twice, a reference to nothing, a module or a
//            script line that hangs nowhere); loose: parts in no loop; issues: parts with a check not 好
//   designPage(d)             -> the checkup as a page for the user (docs/25, scripts/design.mjs)
//
// The design is the skeleton new ideas hang on (docs/24 §3): a new module or rule gets a part here, and
// the check fails until it says where it hangs.

export const CHECKS = { useful: '有用', fair: '不碾压', cost: '有代价', answer: '有回应' };
export const MARKS = ['好', '缺', '待定'];
const LOOPS = ['moment', 'night', 'long'];
// What a part that fails a check says about the base (docs/24, CLAUDE.md §2): the sample level is a probe, so a
// failed check is first read as a gap in the base, and says which plan item closes it. Only 'sample' is the
// sample level's own business, and its numbers are not put to the user.
export const GAPS = {
  rule: ['规则层还没做到只认性质', 'SC.6~SC.8 的性质表'],
  check: ['策划层少一项检查', 'SC.12'],
  answer: ['对手和世界怎么回应，没有通用的规则', 'SC.13'],
  hang: ['模块和内容没声明能挂在骨架哪里', 'SC.14，我提的，等用户同意'],
  sample: ['不是底座的缺口，是样板自己的事', '不拿去问用户'],
};

const ids = (xs = []) => xs.map((x) => x.id);
const twice = (xs) => xs.filter((x, i) => xs.indexOf(x) !== i);

export function checkDesign(d, { mods = [] } = {}) {
  const bad = [];
  for (const k of ['game', 'name', 'fantasy', 'loops', 'acts', 'resources', 'growth', 'interlocks', 'pacing', 'script', 'parts']) {
    if (d?.[k] === undefined || (Array.isArray(d[k]) && !d[k].length)) bad.push(`缺 ${k}`);
  }
  if (bad.length) return { bad, loose: [], issues: [] };
  const loops = ids(d.loops); const res = ids(d.resources); const growth = ids(d.growth); const script = ids(d.script); const parts = ids(d.parts);
  if (loops.join() !== LOOPS.join()) bad.push(`循环要三层：${LOOPS.join('、')}（现在是 ${loops.join('、')}）`);
  for (const [what, xs] of [['循环', loops], ['资源', res], ['变强的线', growth], ['咬合', ids(d.interlocks)], ['玩家脚本', script], ['部件', parts], ['幕', ids(d.acts)]]) {
    for (const x of twice(xs)) bad.push(`${what} ${x} 写了两次`);
  }
  for (const g of d.growth) if (!g.hero || !g.foe) bad.push(`变强的线 ${g.id}：要写玩家怎么变强（hero）和对手怎么跟着变（foe）`);
  const known = new Set([...loops, ...res, ...growth, ...parts]);
  for (const k of d.interlocks) {
    if ((k.links || []).length < 2) bad.push(`咬合 ${k.id}：至少连两样`);
    for (const l of k.links || []) if (!known.has(l)) bad.push(`咬合 ${k.id} 连到 ${l}：没有这个循环、资源、线或部件`);
  }
  for (const p of d.parts) {
    const at = `部件 ${p.id}`;
    if (p.loop !== null && !loops.includes(p.loop)) bad.push(`${at}：循环 ${p.loop} 不存在（不在循环里写 null）`);
    if (p.growth !== null && p.growth !== undefined && !growth.includes(p.growth)) bad.push(`${at}：变强的线 ${p.growth} 不存在`);
    for (const r of p.resources || []) if (!res.includes(r)) bad.push(`${at}：资源 ${r} 不存在`);
    for (const s of p.script || []) if (!script.includes(s)) bad.push(`${at}：玩家脚本 ${s} 不存在`);
    for (const c of Object.keys(CHECKS)) {
      const m = p.checks?.[c];
      if (!MARKS.includes(m)) bad.push(`${at}：${CHECKS[c]}要写 ${MARKS.join(' / ')}`);
    }
    const fails = Object.values(p.checks || {}).some((m) => m !== '好');
    if (fails && !p.note) bad.push(`${at}：有没过的关，要在 note 里说为什么`);
    if (fails && !(p.gaps || []).length) bad.push(`${at}：有没过的关，要在 gaps 里写它是底座缺哪一项（${Object.keys(GAPS).join(' / ')}）`);
    for (const g of p.gaps || []) if (!GAPS[g]) bad.push(`${at}：缺口 ${g} 不认识（${Object.keys(GAPS).join(' / ')}）`);
  }
  // every gameplay module hangs somewhere, and every line of the player's script is served by a part
  for (const m of mods) if (!d.parts.some((p) => p.kind === 'mod' && p.id === m.id)) bad.push(`玩法模块 ${m.id}（${m.name}）没挂在骨架上：给它写一个部件`);
  for (const p of d.parts) if (p.kind === 'mod' && mods.length && !mods.some((m) => m.id === p.id)) bad.push(`部件 ${p.id} 说是玩法模块，可没有这个模块`);
  for (const s of script) if (!d.parts.some((p) => (p.script || []).includes(s))) bad.push(`玩家脚本 ${s} 没有部件负责`);
  const loose = d.parts.filter((p) => p.loop === null).map((p) => p.id);
  const issues = d.parts.filter((p) => Object.values(p.checks).some((m) => m !== '好')).map((p) => ({
    id: p.id, name: p.name, fails: Object.keys(CHECKS).filter((c) => p.checks[c] !== '好').map((c) => `${CHECKS[c]}${p.checks[c]}`), note: p.note, gaps: p.gaps || [],
  }));
  return { bad, loose, issues };
}

const cell = (s) => String(s ?? '').replace(/\|/g, '／').replace(/\n/g, ' ') || '—';

/** The skeleton and the checkup as a page (docs/25). */
export function designPage(d, { mods = [] } = {}) {
  const r = checkDesign(d, { mods });
  const loopName = Object.fromEntries(d.loops.map((l) => [l.id, l.name.split('：')[0]]));
  const growthName = Object.fromEntries(d.growth.map((g) => [g.id, g.name]));
  const resName = Object.fromEntries(d.resources.map((x) => [x.id, x.name]));
  const mark = (p) => Object.keys(CHECKS).map((c) => (p.checks[c] === '好' ? '' : `${CHECKS[c]}${p.checks[c]}`)).filter(Boolean).join('、') || '四关都过';
  const L = [
    `# 25 ${d.name}：策划骨架和体检`, '',
    `> 由 \`node scripts/design.mjs --write\` 从 \`src/act/design/${d.game}.json\` 生成，别手改；改骨架改那份数据。做法见 docs/24 第 2.1 节，计划 SC.5。`,
    `> 来源：${d.source}`, '',
    '## 玩家想当什么', '', d.fantasy, '',
    '## 三层循环', '', '| 层 | 在做什么 | 玩家在权衡什么 |', '|---|---|---|',
    ...d.loops.map((l) => `| ${cell(l.name)} | ${cell(l.what)} | ${cell((l.choices || []).join('；'))} |`), '',
    '## 三幕', '', '| 幕 | 地方 | 头目 | 打完开了什么 |', '|---|---|---|---|',
    ...d.acts.map((a) => `| ${cell(a.name)} | ${cell(a.levels.join('、'))} | ${cell(a.boss)} | ${cell(a.opens)} |`), '',
    '## 资源：从哪来，到哪去', '', '| 资源 | 从哪来 | 到哪去 |', '|---|---|---|',
    ...d.resources.map((x) => `| ${cell(x.name)} | ${cell(x.from.join('；'))} | ${cell(x.to.join('；'))} |`), '',
    '## 变强的线（玩家怎么变强，对手怎么跟着变）', '', '| 线 | 玩家 | 对手 |', '|---|---|---|',
    ...d.growth.map((g) => `| ${cell(g.name)}${g.restored ? '（还原的）' : ''} | ${cell(g.hero)} | ${cell(g.foe)} |`), '',
    `对手整体：${d.foeGrowth || '—'}`, '',
    '## 咬合（循环和资源怎么互相喂）', '',
    ...d.interlocks.map((k, i) => `${i + 1}. ${k.what}${k.restored ? '（还原的）' : ''}`), '',
    '## 节奏和教学', '', ...d.pacing.map((p) => `- ${p}`), '',
    '## 体检：每个部件挂在哪，过没过四关', '',
    '四关（docs/24）：有用（多了选择）、不碾压（别的选择没变得没必要）、有代价、有回应（对手或世界会反应）。"好"是我的判断；"缺""待定"是没过，没过的先读作底座缺哪一项（下一节）。', '',
    '| 部件 | 挂在哪层 | 多了什么选择 | 代价 | 对手怎么回应 | 变强的线 | 资源 | 玩家脚本 | 四关 |', '|---|---|---|---|---|---|---|---|---|',
    ...d.parts.map((p) => `| ${cell(p.name)}${p.kind === 'mod' ? '（玩法模块）' : ''} | ${cell(p.loop ? loopName[p.loop] : '不在循环里')} | ${cell(p.choice)} | ${cell(p.cost)} | ${cell(p.answer)} | ${cell(p.growth ? growthName[p.growth] : '')} | ${cell((p.resources || []).map((x) => resName[x]).join('、'))} | ${cell((p.script || []).join(' '))} | ${cell(mark(p))} |`), '',
    '## 体检出来的：底座缺哪一项', '',
    '海盗岛是探针：没过关的地方先问底座缺什么，不拿样板自己的数值去问用户（CLAUDE.md 第 2 节）。', '',
    ...(r.issues.length ? Object.entries(GAPS).flatMap(([g, [name, fix]]) => {
      const xs = r.issues.filter((x) => x.gaps.includes(g));
      return xs.length ? [`### ${name}（${fix}）`, '', ...xs.map((x) => `- **${x.name}**（${x.fails.join('、')}）：${x.note}`), ''] : [];
    }) : ['没有没过关的。', '']),
    `不在循环里的（是地基或入口，不是玩法）：${r.loose.length ? r.loose.map((id) => d.parts.find((p) => p.id === id).name).join('、') : '没有'}`, '',
    '## 还原的部分', '',
    '写着"还原的"的变强的线和咬合，是我从 docs/22 推出来的：docs/22 说用户定稿里有"六条变强的线""六条咬合"，但没写是哪六条。用户的原文在的话，照原文改 `src/act/design/harbor.json`。', '',
  ];
  if (r.bad.length) L.push('## 数据有错', '', ...r.bad.map((b) => `- ${b}`), '');
  return L.join('\n');
}
