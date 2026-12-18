// First playable tower + partner map. Raw suggestions never reach a save. Both
// the studio worker and the command-line trial use the same checks and feedback.
import { firstMap, TRIAL_NIGHTS, firstFieldWords } from './first-layout.js';
import { FIRST_EXAMPLE, FIRST_LEVEL, FIRST_WISH } from './first-example.js';
import { PLAYS, playWords } from './plays.js';
import { MOVES } from './bodies.js';
import { ask, check } from './remake.js';
import { proveNights } from './hold.js';
import { run } from './sim.js';
import { skillWords } from './crew.js';
import { SPAWN } from './spawns.js';

export function firstInstructions() {
  return `按创作者一句话做一张新的塔防和捉宠地图。只回 JSON，不要代码。以愿望为准，允许技能极强。两种玩法共用下列规则：
${[PLAYS.td, PLAYS.pets].map((p) => playWords(p)).join('\n')}
本次只生成一关，按塔防结算。人物可下场、俯视布防、开战、连守多夜，胜利留队伍和强化点，失败重试。本关能写的字段以示例为准。partial 逐项写只做了一部分的愿望，说清做到了什么和还缺什么。cannot 逐项写没做出来的愿望。完全做不了就只回 {"cannot":["具体缺口"]}。不要凭空加字段或在文字中假装实现。
字段取自实际组件：
${firstFieldWords()}
坐标 [x,z] 以地图中心为原点，北是 +z，东是 -x。terrain.size 是 [宽,长]，各 32~72 米。hills 每座写 {at:[x,z],size:[宽,长],h:高度}，size 必须是两个数的数组。高地会挡路，伙伴、塔位和入口尽量放在相通的平地或缓坡，避开孤立陡顶。
1~4 条 roads，path 从敌人入口开始，最多七个路点，自动连到守点。第${TRIAL_NIGHTS}夜来敌沿 x 正负方向交替排开，间距 ${SPAWN.spread} 米。入口左右都要留空，整排离边界至少 1 米。2~10 个 posts 彼此相隔两米以上，离守点至少 3 米。free 决定空地能不能放。wall 可省略，way 用 chew 被咬或 around 绕行。shape 选 ball/box/cone/cyl。颜色 # 加六位十六进制。
2~6 种 partners，move 可选 ${JSON.stringify(MOVES)}。第一只睡在起点，南面留 3 米平地给玩家出发。其余分区，彼此至少 3 米。hp 是入队血量，foeHp 是敌方血量，plate 每次抵挡伤害，worth 是击倒赏金。每种 2~4 招，首招双方会用且省略 cost，后续招式必须有 cost。可选效果直接写在每招上，pierce 用布尔值，slow 用百分数，seconds 是持续时间，beats 写实际存在的属性。
1~4 波，每波 budget 为 1~12 个，kinds 和 from 分别写伙伴名和路名。harder 按每夜增幅填小数，carry 为余钱保留比例。本关需能从头走到每种伙伴并守住第一夜，再模拟十夜看成长。模拟会先捉第一只、学第二招、派去首个塔位，在其余位置建塔，升级、培养和买强化。请让这些操作有机会发生，别擅自削弱创作者指定的效果。
先在 partners 定义本关全部物种。野生伙伴和每波来敌共用这张表，没有额外的敌人库。生成前逐项核对：
• waves[].kinds 每一项必须逐字等于 partners[].name；waves[].from 每一项必须逐字等于 roads[].name。需要新的来敌时，先在 partners 里完整定义它，再排入波次。
• skills[].beats 只能填目标物种的 element 原文。按属性克制，不按名字或走法判定。要克制某类来敌，给这类来敌独有的属性，安排它实际出场。没有克制就省略 beats。
• 开局就能用的效果写在第一招。核对 home、入口方位和坐标。入口可以从南北两侧进，优先把入口 x 放在地图中间一半，给两侧留出排队空间。
• partial 和 cannot 只列本次明确要求的缺口。守点用形状和颜色拼装，特殊外观、动画和未定义的规则不要假称已实现。
以下只演示格式。重新设计地形、走法和战斗，沿用愿望指定的细节：
${JSON.stringify(FIRST_EXAMPLE)}`;
}

function playPlan(camp) {
  const posts = camp.pieces.filter((p) => p.kind === 'post');
  const first = camp.pieces.find((p) => p.pet);
  const [tower] = camp.line.builds;
  const move = camp.pets.kinds[first.type].skills[1];
  const [boon] = camp.grow.boons;
  return {
    tree: camp.grow.tree.map((n) => n.id),
    prepare({ sc, line, partners, night, gold }) {
      if (night === 1) run(sc, 0.4, (t) => ({ talk: t > 0.1 && t < 0.2 }));
      const p = partners.readout().roster.find((r) => r.id === first.id);
      if (!p) throw new Error(night === 1 ? 'partners[0].at 起点不能直接捉住伙伴，移到平地，远离守点' : '伙伴没有留到下一夜');
      if (p.skill !== move.id && gold() >= move.cost + tower.cost) partners.equip(p.id, move.id);
      if (!line.station(p.id, posts[0].id)) throw new Error('posts[0] 不能驻守，移到空旷平地');
    },
    plan: () => posts.slice(1).map((p) => ({ post: p.id, what: tower.id })),
    spend({ line, partners, grow, t, gold, planned, night }) {
      const p = partners.readout().roster[0];
      if (p.skill !== move.id && gold() >= move.cost && line.readout().put.length) partners.equip(p.id, move.id);
      if (p.training < night && gold() >= camp.pets.cost && (planned || t >= 5)) partners.train(p.id);
      for (const b of line.readout().put) if (!b.lv && gold() >= tower.upgrades[0].cost) line.upgrade(b.id);
      if (t >= 8 && gold() >= boon.cost) grow.buy(boon.id);
    },
  };
}

// An actual run of a particular strategy, separate from the reachability proof.
// No score for balance, speed of victory or ratio between two weapons.
function trial(R, camp, onStep) {
  const rows = proveNights(R, camp, { nights: TRIAL_NIGHTS, strategy: playPlan(camp), tries: 1, secs: 120,
    onNight: (r) => onStep(`${r.held ? '已守住' : '试守到'}第 ${r.night} 夜，共 ${TRIAL_NIGHTS} 夜…`) });
  const a = rows[0]; const b = rows.at(-1);
  if (b.timedOut) throw new Error(`第 ${b.night} 夜第 ${b.wave} 波没走完，检查 roads、地形和入口。仍在路上 ${JSON.stringify(b.remaining.slice(0, 3))}`);
  if (!b.held) throw new Error(`第 ${b.night} 夜第 ${b.wave} 波守点被破。检查守点位置、入口、塔位和开局金。只试过这一种打法。`);
  const noGrowth = [b.enemy <= a.enemy && '来敌 harder', b.ours <= a.ours && '伙伴及塔 pets/growth.towerDmg',
    b.hero.power <= a.hero.power && '人物 growth.heroHp'].filter(Boolean);
  if (noGrowth.length) throw new Error('十夜首尾没有看到成长 ' + noGrowth.join('、'));
  if (!rows.some((r) => r.gold.spent.build > 0)) throw new Error('没有建成塔，检查 posts、startGold、tower.cost');
  return rows.map((r) => ({ night: r.night, held: r.held, guard: r.guard, enemy: r.enemy, ours: r.ours, hero: r.hero.power,
    gold: r.gold, pet: r.pets.roster[0].lv, skill: r.pets.roster[0].skill, hits: r.pets.roster[0].hits, put: r.put }));
}

export function firstSummary(s) {
  const wild = s.pieces.filter((p) => p.pet); const [p] = wild; const k = s.pets.kinds[p.type]; const skill = k.skills[1];
  const { guard, builds, lanes, free } = s.line;
  return [
    `守住${guard.name}。${lanes.map((l) => l.name).join('、')}会来 ${s.waves.table.length} 波敌人。`,
    wild.map(({ type }) => s.pets.kinds[type].home + '有' + s.foeKinds[type].name).join('，') + '。',
    `先捉${s.foeKinds[p.type].name}，花 ${skill.cost} 金学「${skill.name}」。${skillWords(skill)}。`,
    `${free ? '空地也能布防' : '在固定位置布防'}。${builds.map((b) => b.name + ' ' + b.cost + ' 金').join('，')}，培养一次 ${s.pets.cost} 金。`,
  ];
}

const gaps = (out) => Array.isArray(out?.cannot) ? out.cannot.filter((s) => typeof s === 'string').slice(0, 12).map((s) => s.slice(0, 180)) : [];

// Only provider-reported counts enter the trial record. There is no inferred
// dollar price, and a local example never opens a network connection.
export async function makeFirst(R, { text, key, sample = false, onStep, fetchImpl = globalThis.fetch }) {
  if (!sample && !key) return { why: '先填调用密钥，或直接试玩现成点子。', cannot: [], calls: 0 };
  if (!sample && !text?.trim()) return { why: '请先说说你想玩的游戏。', cannot: [], calls: 0 };
  const usage = [];
  const metered = async (...args) => {
    const response = await fetchImpl(...args);
    if (response.ok) {
      const u = (await response.clone().json().catch(() => null))?.usage;
      if (u) usage.push(Object.fromEntries(['prompt_tokens', 'completion_tokens', 'total_tokens', 'prompt_cache_hit_tokens']
        .filter((k) => Number.isSafeInteger(u[k]) && u[k] >= 0).map((k) => [k, u[k]])));
    }
    return response;
  };
  const r = await firstGeneration(R, sample ? FIRST_WISH : text, { onStep, rounds: sample ? 0 : 2,
    answer: sample ? async () => FIRST_EXAMPLE : (msgs) => ask(key, msgs, { fetchImpl: metered }) });
  const report = { nights: r.nights, rejected: r.rejected, calls: sample ? 0 : r.calls, ms: r.ms, usage, cost: sample ? 0 : null };
  return { ...r, calls: report.calls, report };
}

export async function firstGeneration(R, text, { answer, rounds = 2, onStep = () => {} } = {}) {
  const messages = [{ role: 'system', content: firstInstructions() }, { role: 'user', content: text }];
  const started = Date.now(); const rejected = [];
  let calls = 0;
  const report = () => ({ calls, rejected, ms: Date.now() - started });
  for (let i = 0; i <= rounds; i++) {
    let out; let stage = '格式'; let truncated = false;
    onStep(i ? '正在修正没通过的地方…' : '正在设计地图与伙伴…');
    try {
      calls++;
      out = await answer(messages);
    } catch (e) {
      if (!(e instanceof SyntaxError)) return { why: e.message, ...report(), cannot: [] };
      truncated = e.code === 'OUTPUT_LIMIT';
    }
    const cannot = gaps(out);
    if (cannot.length && Object.keys(out).length === 1) return { why: '这次的想法还做不出来', cannot, ...report() };
    try {
      if (!out) throw new Error(truncated ? '输出达到长度上限，请精简后返回完整 JSON' : '没有收到完整 JSON');
      const game = { camp: firstMap(out), dungeons: {} };
      const added = { foes: [], waves: [FIRST_LEVEL], critters: game.camp.pieces.filter((p) => p.pet).map((p) => ({ lv: FIRST_LEVEL, id: p.id })) };
      stage = '通路'; onStep('正在确认每只伙伴都能找到、守点能到达…');
      const seen = {}; const bad = check(R, FIRST_LEVEL, game, added, seen);
      if (bad.length) {
        const blocked = added.critters.flatMap(({ id }, i) => {
          if (!seen.solved || seen.solved.caught.has(`${FIRST_LEVEL}|${id}`)) return [];
          const p = out.partners[i];
          return [`partners[${i}].at ${p.name} [${p.at}] 走不到，捉不着。移到能从起点走到的平地`];
        });
        throw new Error((blocked.length ? blocked : bad).slice(0, 3).join('，'));
      }
      stage = '守夜'; onStep('正在捉伙伴、布防，试守第一夜…');
      const nights = trial(R, game.camp, onStep);
      return { game, solved: seen.solved, added, said: firstSummary(game.camp), partial: out.partial || [], cannot, nights, ...report() };
    } catch (e) {
      const reason = e.message.slice(0, 460);
      rejected.push({ stage, reason });
      if (i >= rounds) return { why: `${stage}没通过，${reason}`, cannot, ...report() };
      onStep('需要再改一次，' + reason);
      if (out) messages.push({ role: 'assistant', content: JSON.stringify(out).slice(0, 26000) });
      messages.push({ role: 'user', content: `${stage}检查没通过，${reason}。保留原愿望和已实现的部分，只修相关字段，保持其余数据及数组格式，返回完整 JSON。` });
    }
  }
}
