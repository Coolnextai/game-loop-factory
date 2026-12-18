// First playable map, single or combined. Raw suggestions never reach a save. Both
// the studio worker and the command-line trial use the same checks and feedback.
import { firstMap, TRIAL_NIGHTS, firstFieldWords } from './first-layout.js';
import { FIRST_EXAMPLE, FIRST_LEVEL, FIRST_STARTERS } from './first-example.js';
import { PLAYS, playWords } from './plays.js';
import { MOVES } from './bodies.js';
import { ask, check } from './remake.js';
import { proveNights } from './hold.js';
import { meet, collect } from './first-journey.js';
import { FIELD } from './field-config.js';
import { MOVE } from './controller.js';
import { CATCH } from './mods/catch.js';
import { skillWords } from './crew.js';
import { SPAWN } from './spawns.js';

export function firstInstructions() {
  return `按创作者一句话做一款新游戏，只回 JSON，不要代码。先判断创作者要经历的过程。玩法、节奏、难度和强弱按愿望决定。
${[PLAYS.td, PLAYS.pets].map((p) => playWords(p)).join('\n')}
只选愿望需要的玩法，顶层 plays 必填。不要替单玩加另一种玩法。
• ["pets"] 捉宠单玩。只写通用字段和捉宠字段，pets.goal 是目标种数（不超过 partners 数），集齐并培养或学招能完成。留够钱或入队奖励。
• ["td"] 塔防单玩。只写通用字段、塔防字段和 enemies。不写 partners 和 pets。
• ["td","pets"] 融合，按塔防结算。不写 pets.goal。伙伴能驻守或跟队，共用金钱。敌人既可直接用伙伴种类，也可另写 enemies。
只生成一关。partial 列只做了部分的愿望，说清还缺什么。cannot 列没做出来的愿望。完全做不了只回 {"cannot":["具体缺口"]}。不要在文字中假装已实现。
通用字段 title、startGold、terrain，出发点由顶层 spawn:[x,z] 指定。地图中心为原点，北是 +z，东是 -x。terrain.size 为 [宽,长]，各 ${FIELD.min}~${FIELD.max} 米。hills 每座写 {at:[x,z],size:[宽,长],h:高度}，size 为两个数的数组。坐标在界内，离边至少一米，留出可走通的平地或缓坡。高地会挡路。身体 move 选 ${JSON.stringify(MOVES)}，shape 选 ball/box/cone/cyl。颜色 # 加六位色值。
组件字段，括号里是范围或选项。species 和 wild 放进 partners 的每一项，skill 和 effects 放进每招。discovery 和 collection 放在 pets 内。waves 的 gap、gold 写在顶层。
${firstFieldWords()}
捉宠字段 partners、pets。1~6 个 partners。home 写玩家看得懂的地标，核对方向和坐标，彼此至少 3 米。move 是外形走法。每只另写 behave、resting 布尔值、wildSpeed、notice、dazed 决定野外回应。hp、speed 管入队表现，foeHp 是野外和进攻时的血量。每种 2~4 招，首招双方会用且省略 cost，后续招式必须有学习费用 cost。pierce 用布尔值，slow 用百分数，seconds 是减速时间，beats 只能写 partners 里已有属性名，不需要就省略。
• 主角冲刺每秒 ${MOVE.sprint} 米，抓取距离 ${CATCH.reach} 米。睡着可直接捉，清醒要先打晕。想探索时分开出发点、栖息地和路线，按走多远布地形、遮挡和地标。让野生个体有走动或反应，基于视距 sight 和野外速度留出观察、追逐、失手机会。tracking 选 habitat，只提示栖息地，别在出生点就揭开所有位置。想速战可以场地紧凑、位置公开 tracking=exact、身边给睡着的伙伴。省略 spawn 才按第一只旁边出发。welcome 选 choose 可当场看技能并下令，brief 只提示。
塔防字段 guard、roads、posts、free、tower、可选 wall、waves、gap、gold、harder、growth。人物下场，俯视布防，手动开战，赢后保留伙伴和强化点，失败重试。1~4 条 roads，path 从入口起最多七个路点，自动连到守点。第${TRIAL_NIGHTS}夜来敌沿 x 正负交替排开，间距 ${SPAWN.spread} 米，左右留足排队空间。2~10 个 posts 彼此隔两米以上，离守点至少 3 米。free 决定空地布防。wall.way 选 chew 或 around。
• enemies 每项只写 name、move、shape、color、accent、foeHp、worth、plate。plate 每次抵挡伤害，worth 是击倒赏金。1~4 波，每波 budget 1~12，kinds 是已有种类名数组，from 是 roads 的名字数组。harder 按夜增幅填小数，carry 为余钱保留比例。试守会建塔、升级、买强化，有伙伴时先尝试捉第一只、驻守首个塔位。留出进攻入口和防守空间，十夜能成长。允许技能极强。
以下只演示融合格式，另两种玩法按上面说明删去无关字段。按愿望重新设计场地和行为：
${JSON.stringify({ ...FIRST_EXAMPLE, plays: ['td', 'pets'], pets: { ...FIRST_EXAMPLE.pets, tracking: 'habitat', sight: 10, welcome: 'choose' },
    partners: FIRST_EXAMPLE.partners.map((p, i) => ({ ...p, behave: ['fighter', 'wanderer', 'critter'][i], resting: !i, wildSpeed: 4, notice: 5, dazed: 5 })) })}`;
}

function playPlan(camp, journey) {
  const posts = camp.pieces.filter((p) => p.kind === 'post');
  const first = camp.pieces.find((p) => p.pet);
  const [tower] = camp.line.builds;
  const move = first && camp.pets.kinds[first.type].skills[1];
  const [boon] = camp.grow.boons;
  return {
    tree: camp.grow.tree.map((n) => n.id),
    prepare({ sc, line, partners, night, gold }) {
      if (!first) return;
      if (night === 1) {
        // A free starter says nothing about the experience of tracking a wild
        // companion. In a search game also try one outside the opening view.
        const seek = first.resting && camp.pets.tracking === 'habitat';
        Object.assign(journey, meet(sc, partners, { first: first.id, count: seek ? 2 : 1, seek }));
      }
      const p = partners.readout().roster.find((r) => r.id === first.id);
      if (!p && !journey.caught) return;
      if (!p) throw new Error('伙伴没有留到下一夜');
      if (p.skill !== move.id && gold() >= move.cost + tower.cost) partners.equip(p.id, move.id);
      if (!line.station(p.id, posts[0].id)) throw new Error('posts[0] 不能驻守，移到空旷平地');
    },
    plan: (_, { partners }) => posts.slice(partners?.readout().roster[0]?.post ? 1 : 0).map((p) => ({ post: p.id, what: tower.id })),
    spend({ line, partners, grow, t, gold, planned, night }) {
      const p = partners?.readout().roster[0];
      if (p && p.skill !== move.id && gold() >= move.cost && line.readout().put.length) partners.equip(p.id, move.id);
      if (p && p.training < night && gold() >= camp.pets.cost && (planned || t >= 5)) partners.train(p.id);
      for (const b of line.readout().put) if (!b.lv && gold() >= tower.upgrades[0].cost) line.upgrade(b.id);
      if (t >= 8 && gold() >= boon.cost) grow.buy(boon.id);
    },
  };
}

// An actual run of a particular strategy, separate from the reachability proof.
// No score for balance, speed of victory or ratio between two weapons.
function trial(R, camp, onStep, journey) {
  const rows = proveNights(R, camp, { nights: TRIAL_NIGHTS, strategy: playPlan(camp, journey), tries: 1, secs: 120,
    onNight: (r) => onStep(`${r.held ? '已守住' : '试守到'}第 ${r.night} 夜，共 ${TRIAL_NIGHTS} 夜…`) });
  const a = rows[0]; const b = rows.at(-1);
  if (b.timedOut) throw new Error(`第 ${b.night} 夜第 ${b.wave} 波没走完，检查 roads、地形和入口。仍在路上 ${JSON.stringify(b.remaining.slice(0, 3))}`);
  if (!b.held) throw new Error(`第 ${b.night} 夜第 ${b.wave} 波守点被破。检查守点位置、入口、塔位和开局金。只试过这一种打法。`);
  const noGrowth = [b.enemy <= a.enemy && '来敌 harder', b.ours <= a.ours && '布防 growth.towerDmg',
    b.hero.power <= a.hero.power && '人物 growth.heroHp'].filter(Boolean);
  if (noGrowth.length) throw new Error('十夜首尾没有看到成长 ' + noGrowth.join('、'));
  if (!rows.some((r) => r.gold.spent.build > 0)) throw new Error('没有建成塔，检查 posts、startGold、tower.cost');
  return rows.map((r) => ({ night: r.night, held: r.held, guard: r.guard, enemy: r.enemy, ours: r.ours, hero: r.hero.power,
    gold: r.gold, ...(r.pets?.roster.length ? { pet: r.pets.roster[0].lv, skill: r.pets.roster[0].skill, hits: r.pets.roster[0].hits } : {}), put: r.put }));
}

export function firstSummary(s) {
  const wild = s.pieces.filter((p) => p.pet);
  const lines = [];
  if (s.line) {
    const { guard, builds, lanes, free } = s.line;
    lines.push(`守住${guard.name}。${lanes.map((l) => l.name).join('、')}会来 ${s.waves.table.length} 波敌人。`,
      `${free ? '空地也能布防' : '在固定位置布防'}。${builds.map((b) => b.name + ' ' + b.cost + ' 金').join('，')}。`);
  }
  if (s.pets) {
    const first = wild[0]; const kind = s.pets.kinds[first.type]; const skill = kind.skills[1];
    if (!s.line) lines.push(`收集 ${s.pets.goal || 1} 种伙伴，再培养或学招。`);
    lines.push(s.pets.tracking === 'habitat' ? '从伙伴图鉴看栖息地方向，靠近观察。' : '打开图鉴可以给伙伴指路。',
      wild.map(({ type }) => s.pets.kinds[type].home + '有' + s.foeKinds[type].name).join('，') + '。',
      `${first.resting ? '靠近捉住' : '打晕再捉'}${s.foeKinds[first.type].name}，花 ${skill.cost} 金学「${skill.name}」。${skillWords(skill)}。培养一次 ${s.pets.cost} 金。`);
  }
  return lines;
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
  const preset = sample === true ? FIRST_STARTERS[0] : FIRST_STARTERS.find((p) => p.data.title === sample);
  if (sample && !preset) return { why: '没有这个点子，请刷新后再试。', calls: 0, cannot: [] };
  const r = await firstGeneration(R, preset?.text || text, { onStep, rounds: sample ? 0 : 2,
    answer: preset ? async () => structuredClone(preset.data) : (msgs) => ask(key, msgs, { fetchImpl: metered }) });
  const report = { nights: r.nights, journey: r.journey, rejected: r.rejected, calls: sample ? 0 : r.calls, ms: r.ms, usage, cost: sample ? 0 : null };
  return { ...r, calls: report.calls, report };
}

export async function firstGeneration(R, text, { answer, rounds = 2, onStep = () => {} } = {}) {
  const messages = [{ role: 'system', content: firstInstructions() }, { role: 'user', content: text }];
  const started = Date.now(); const rejected = [];
  let calls = 0;
  const report = () => ({ calls, rejected, ms: Date.now() - started });
  for (let i = 0; i <= rounds; i++) {
    let out; let stage = '格式'; let truncated = false;
    onStep(i ? '正在修正没通过的地方…' : '正在设计地图与玩法…');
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
      const added = { foes: [], waves: game.camp.line ? [FIRST_LEVEL] : [], critters: game.camp.pieces.filter((p) => p.pet).map((p) => ({ lv: FIRST_LEVEL, id: p.id })) };
      stage = '通路'; onStep('正在确认所选玩法的通路…');
      const seen = {}; const bad = check(R, FIRST_LEVEL, game, added, seen);
      if (bad.length) {
        const blocked = added.critters.flatMap(({ id }, i) => {
          if (!seen.solved || seen.solved.caught.has(`${FIRST_LEVEL}|${id}`)) return [];
          const p = out.partners[i];
          return [`partners[${i}].at ${p.name} [${p.at}] 走不到，捉不着。移到能从起点走到的平地`];
        });
        throw new Error((blocked.length ? blocked : bad).slice(0, 3).join('，'));
      }
      const { camp } = game; const partial = [...(out.partial || [])];
      stage = camp.line ? '守夜' : '收集';
      onStep(camp.line ? '正在布防，试守第一夜…' : '正在寻找、收服并培养伙伴…');
      const journey = camp.pets ? {} : null;
      const nights = camp.line ? trial(R, camp, onStep, journey) : [];
      if (!camp.line) Object.assign(journey, collect(R, camp));
      // The solver checked reachability and available resources. Missing a
      // moving target on this one route does not warrant lowering difficulty.
      const missed = journey?.timeline.find((s) => s.stop);
      if (missed) partial.push(`试找${missed.name}时，${missed.stop}。${camp.line ? '守夜按实际到队的伙伴试过。' : '这次没验证到完成收集。'}`);
      else if (journey?.complete === false) partial.push('这次的路线没能完成收集和培养，试试其他顺序或留钱学招。');
      if (camp.pets?.tracking === 'habitat' && journey.seen === journey.wild) partial.push('开场已能看到全部野生伙伴。想保留寻找过程，可以把栖息地移远或缩短观察距离。');
      return { game, solved: seen.solved, added, said: firstSummary(camp), partial, cannot, nights, journey, ...report() };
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
