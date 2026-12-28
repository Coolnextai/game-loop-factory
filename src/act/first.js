// First playable map, single or combined. Raw suggestions never reach a save. Both
// the studio worker and the command line start with a playable draft.
import { createFreely } from './creation.js';
import { invent } from './invention-design.js';
import { firstMap, TRIAL_NIGHTS, firstFieldWords, firstAnimalKeys, EAST_NORTH, switchFirstAxes, firstX } from './first-layout.js';
import { FIRST_EXAMPLE, FIRST_LEVEL, FIRST_STARTERS } from './first-example.js';
import { auditGraph, inspectRoads } from './graph-review.js';
import { applyOrders, orderOptions, ordersPrompt } from './guard-orders.js';
import { reviewTactics } from './gameplay-review.js';
import { nameLeaves, formationPrompt, orderRaids, intentPrompt, guardIntent, guardPrompt, playsOfIntent, planPrompt, matchOptions, matchPlan, linkPrompt, kitsPrompt, kitOffer, chooseKits } from './gameplay-brief.js';
import { readGraph } from './region-graph.js';
import { graphInstructions } from './graph-brief.js';
import { buildGraph } from './graph-build.js';
import { missingKits } from './kits/index.js';
import { wholeKits } from './kits/catalog.js';
import { reviewWorld } from './world-review.js';
import { LAND } from './world-options.js';
import { designWorld, WORLD_PROMPT } from './world-design.js';
import { PLAYS, allExperiences, playWords } from './plays.js';
import { MOVES } from './bodies.js';
import { ask, checkDraft, checkRoutes } from './remake.js';
import { proveNights } from './hold.js';
import { meet, collect, retryEncounter } from './first-journey.js';
import { reviewExperience } from './experience.js';
import { FIELD } from './field-config.js';
import { makeTerrain, sample as heightAt, slopeAt } from './terrain.js';
import { MOVE } from './controller.js';
import { CATCH } from './mods/catch.js';
import { BEHAVES } from './behave.js';
import { skillWords } from './crew.js';
import { SPAWN } from './spawns.js';
import { directionWords } from './direction.js';

export function firstInstructions() {
  return `按创作者一句话做一款新游戏，只回 JSON，不要代码。先判断创作者要经历的过程。玩法、节奏、难度和强弱按愿望决定。
${[PLAYS.td, PLAYS.pets].map((p) => playWords(p)).join('\n')}
${WORLD_PROMPT}
下面是详细格式的说明。紧凑格式由工坊按玩法规划地形与物种，不另填坐标。
只选愿望需要的玩法，顶层 plays 必填。不要替单玩加另一种玩法。
• ["pets"] 捉宠单玩。只写通用字段和捉宠字段，pets.goal 是目标种数（不超过 partners 数），集齐并培养或学招能完成。留够钱或入队奖励。
• ["td"] 塔防单玩。只写通用字段、塔防字段和 enemies。不写 partners 和 pets。
• ["td","pets"] 融合，按塔防结算。不写 pets.goal。伙伴能驻守或跟队，共用金钱。敌人既可直接用伙伴种类，也可另写 enemies。
可选的顶层 parts 对象，按用户要求选下面的字段，只写对应的英文选项。未指定的沿用默认风铃山谷、镜头近战、开启演出和立体图鉴。artStyle 选择画法，worldStyle 选择场景主题，改一项保留另一项。写实和暗黑写实目前未提供，不得拿月夜主题代替。白模用 worldStyle=plain，切换画面保留打击反馈。只要战斗演出用 feedback=combat，明确要求关闭演出才用 feedback=off。
${directionWords}
只生成一关。对照创作者实际提到的要求，partial 列只做了部分的愿望，说清还缺什么。cannot 列没做出来的愿望。完全做不了只回 {"cannot":["具体缺口"]}。只列愿望中缺失的部分，完全做到就写空数组，不要推测其他操作、道具或动画。
通用字段 title、startGold、terrain、coordinates。顶层必须写 "coordinates":"${EAST_NORTH}"，全图所有坐标写 [向东,向北] 的米数。地图中心为原点，东正西负，北正南负。例如 [-6,9] 在西北，[6,9] 在东北。顶层 spawn:[x,z] 是出发点。terrain.size 为 [宽,长]，各 ${FIELD.min}~${FIELD.max} 米。hills 每座写 {at:[x,z],size:[宽,长],h:高度}，size 为两个数的数组。坐标在界内，离边至少一米，留出可走通的平地或缓坡。高地要落在地面范围内。高地会挡路。把出发点、守点、野兽放在能相互走通的平地，避开高地底面和陡边，留出山间通道。身体 move 选 ${JSON.stringify(MOVES)}，shape 选 ball/box/cone/cyl。颜色 # 加六位色值。
下面按 JSON 实际路径列出可调项，[] 表示数组的每一项，括号里是范围或选项。不要额外套一层对象。gap、gold 是顶层字段。
${firstFieldWords()}
捉宠字段 partners、pets。pets 只写一层。单独捉宠时示例为 ${JSON.stringify({ ...FIRST_EXAMPLE.pets, sight: 10, tracking: 'habitat', welcome: 'choose', orders: 'field', goal: 3 })}，融合时去掉 goal。
• partners 有 1~6 项。每项都要写 ${firstAnimalKeys(true)}。各自的 at:[x,z] 彼此至少 3 米。home 只说实际地形线索，方位由游戏按玩家位置实时给出，别虚构没放置的地标。每只另写 behave、resting 布尔值、wildSpeed、notice、dazed 决定野外回应。想让失手后重新交战，可写 wakeHpPct，取 0 到 100 的百分数，省略或 0 保留余血，100 醒来时回满。hp、speed 管入队表现，foeHp 是野外和进攻时的血量。每种 2~4 招，首招双方会用且省略 cost，后续招式必须有学习费用 cost。pierce 用布尔值，slow 用百分数，seconds 是减速时间，beats 只能写 partners 里已有属性名，不需要就省略。
• 主角冲刺每秒 ${MOVE.sprint} 米，抓取距离 ${CATCH.reach} 米。睡着可直接捉，清醒要先打晕。玩家必须在醒来前靠近，按 F 或点「捉住」才入队。想探索时分开出发点、栖息地和路线，按走多远布地形、遮挡和地标。地图不显示标记时，远处的身体仍然看得到。用山脊遮住初始视线，在旁边留可绕行的路。让野生个体有走动或反应，基于视距 sight 和野外速度留出观察、追逐、失手机会。tracking 选 habitat，只提示栖息地，别在出生点就揭开所有位置。想速战可以场地紧凑、位置公开 tracking=exact、身边给睡着的伙伴。省略 spawn 才按第一只旁边出发。welcome 选 choose 可当场看技能并下令，brief 只提示。
塔防字段 guard、roads、posts、free、tower、可选 wall、waves、gap、gold、harder、growth。人物下场，俯视布防，手动开战，赢后保留伙伴和强化点，失败重试。1~4 条 roads，path 从入口起最多七个路点，自动连到守点。把入口和道路放在高地以外的平地，沿陡坡侧面绕。入口离守点至少 8 米，第${TRIAL_NIGHTS}夜每波约 budget × (1 + ${TRIAL_NIGHTS - 1} × harder.more) 个敌人，分摊到 from 各路，沿 x 正负交替排开，间距 ${SPAWN.spread} 米。窄场地可从南北两侧进场，给队伍左右留空间。2~10 个 posts 彼此隔两米以上，离守点至少 3 米。free 决定空地布防。wall.way 选 chew 或 around。tower.upgrade 要写 name、cost、dmg、pierce 四个字段。
• enemies 每项只写 ${firstAnimalKeys(false)}。plate 每次抵挡伤害，worth 是击倒赏金。1~4 波，每波 budget 1~12，kinds 是已有种类名数组，from 是 roads 的名字数组。harder 按夜增幅填小数，carry 为余钱保留比例。试守会建塔、升级、买强化，有伙伴时先尝试捉第一只、驻守首个塔位。留出进攻入口和防守空间，十夜能成长。允许技能极强。
以下是融合格式的完整例子，另两种玩法按上面说明删去无关字段。按愿望重新设计场地和行为。
${JSON.stringify(switchFirstAxes({ ...FIRST_EXAMPLE, plays: ['td', 'pets'], pets: { ...FIRST_EXAMPLE.pets, tracking: 'habitat', sight: 10, welcome: 'choose' },
    partners: FIRST_EXAMPLE.partners.map((p, i) => ({ ...p, behave: ['fighter', 'wanderer', 'critter'][i], resting: !i, wildSpeed: 4, notice: 5, dazed: 5 })) }))}`;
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
        Object.assign(journey, meet(sc, partners, { first: first.id, count: seek ? 2 : 1, seek, inspect: true }));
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
function trial(R, camp, onStep, journey, coordinates) {
  const rows = proveNights(R, camp, { nights: TRIAL_NIGHTS, strategy: playPlan(camp, journey), tries: 1, secs: 120,
    onNight: (r) => onStep(`${r.held ? '已守住' : '试守到'}第 ${r.night} 夜，共 ${TRIAL_NIGHTS} 夜…`) });
  const a = rows[0]; const b = rows.at(-1);
  if (b.timedOut) {
    const point = describeGround(camp, coordinates);
    const sections = new Map();
    for (const f of b.remaining) {
      const lane = camp.line.lanes.find((l) => l.id === f.lane);
      const key = `${lane?.name || f.lane} 第 ${f.waypoint + 1} 个路点`;
      if (sections.has(key)) continue;
      const next = lane?.path[f.waypoint] || camp.line.guard.at;
      sections.set(key, `${key}，敌人在 ${point([f.at[0], f.at[2]])}，要去 ${point(next)}`);
      if (sections.size === 3) break;
    }
    throw new Error(`第 ${b.night} 夜第 ${b.wave} 波没走完，核对 roads 入口、沿路高地和排队位置。${[...sections.values()].join('；')}`);
  }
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
  const field = s.pieces.find((p) => p.kind === 'terrain');
  const lines = [`场地东西宽 ${field.size[0]} 米，南北长 ${field.size[1]} 米。`];
  if (s.worldPlan?.version===2) {
    const g=s.worldPlan.request.graph;
    lines.push('从'+g.start+'出发 · '+g.zones.map(z=>z[0]).join('、'));
    if (s.worldPlan.adjustments?.length) lines.push('为避开重叠、留够路程自动调整 · '+s.worldPlan.adjustments.map(
      a=>a.name+' 偏转 '+a.turn+'°，路程 '+a.metres+' 米').join('，'));
    if(g.paths?.length) lines.push('可走的路 · '+g.paths.map(p=>p.join(' → ')).join('，'));
    if(g.bridges?.length) lines.push('桥 · '+g.bridges.map(p=>p.join(' ↔ ')).join('，'));
    if(g.supplies?.length && s.pieces.some(p=>p.kind==='chest')) lines.push('补给 · '+g.supplies.map(([id,gold])=>id+' '+gold+' 金').join('，'));
    if(s.worldPlan.request.kits?.length) lines.push('装上了 · '+wholeKits(s.worldPlan.request.kits).map(k=>k.name+'（'+k.about+'）').join('；'));
    if(g.cycle==='watch') lines.push(s.waves?.watch?.clock?'白天有时限，天黑敌人自己会来。':'黄昏会提醒你回防。点开战才入夜。');
  } else if (s.worldPlan) {
    const w=s.worldPlan.request.world;
    lines.push(LAND[w.landform] + ' · ' + (w.pace==='short'?'紧凑':'远行') + ' · 地图种子 ' + w.seed +
      (w.cycle==='watch'?'。白天探索，黄昏预警，点开战入夜。':'。'));
  }
  if (s.line) {
    const { guard, builds, lanes, free } = s.line;
    lines.push(`守住${guard.name}。${lanes.map((l) => l.name).join('、')}会来 ${s.waves.table.length} 波敌人。`,
      `${free ? '空地也能布防' : '在固定位置布防'}。${builds.map((b) => b.name + ' ' + b.cost + ' 金').join('，')}。`);
  }
  if (s.pets) {
    const first = wild[0]; const kind = s.pets.kinds[first.type]; const skill = kind.skills[1];
    if (!s.line) lines.push(s.pets.collectOnly ? `集齐 ${s.pets.goal} 种伙伴，培养和学招自选。` : `收集 ${s.pets.goal || 1} 种伙伴，再培养或学招。`);
    lines.push(s.pets.tracking === 'habitat' ? '从伙伴图鉴看栖息地方向，靠近观察。' : '打开图鉴可以给伙伴指路。',
      ...wild.map((p) => {
        const k = s.foeKinds[p.type];
        const response = BEHAVES[p.behave ?? k.behave ?? 'fighter'].about;
        const how = p.resting ? '开场睡着，靠近可直接捉' : `${response}。打晕后 ${p.dazed ?? k.dazed} 秒内可捉`;
        const wake = p.wakeHpPct ? `错过收服，醒来时至少有 ${p.wakeHpPct}% 生命。` : '';
        return `${k.name} · ${s.pets.kinds[p.type].home}。${how}。${wake}`;
      }),
      `${s.foeKinds[first.type].name}${first.resting ? '在睡觉' : '需要先打晕'}，靠近按 F 或点「捉住」入队。花 ${skill.cost} 金学「${skill.name}」。${skillWords(skill)}。培养一次 ${s.pets.cost} 金。`);
  }
  return lines;
}

const gaps = (out) => Array.isArray(out?.cannot) ? out.cannot.filter((s) => typeof s === 'string').slice(0, 12).map((s) => s.slice(0, 180)) : [];

// Only provider-reported counts enter the trial record. There is no inferred
// dollar price, and a local example never opens a network connection.
export async function makeFirst(R, { text, key, sample = false, plan, inventRules = false, graphOnly = false, directed = false, diagnose = false, onStep, onTrace, expected = [], fetchImpl = globalThis.fetch }) {
  if (inventRules && (sample || plan || directed || graphOnly || expected.length)) return { why:'自由创作不使用预选玩法和蓝图。',calls:0,cannot:[] };
  if (sample && plan) return { why: '已有点子和新世界只能选一个起点。', calls:0, cannot:[] };
  if (!sample && !plan && !key) return { why: '先填调用密钥，或直接试玩现成点子。', cannot: [], calls: 0 };
  if (!sample && !text?.trim()) return { why: '请先说说你想玩的游戏。', cannot: [], calls: 0 };
  const usage = [];
  const connection=key?.desktop && inventRules ? {...key,series:true}:key;
  const activity=[],start=Date.now();
  const record=key?.desktop && !plan && !sample ? event=>{
    if(event.command==='item/agentMessage/delta' && activity.at(-1)?.command===event.command)activity.pop();
    activity.push({ms:Date.now()-start,command:event.command,detail:event.detail,...(event.threadId?{threadId:event.threadId,model:event.model,effort:event.effort}:{})});
    onTrace?.(event);
  }:onTrace;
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
  const local = plan || preset?.data;
  const r = await firstGeneration(R, preset?.text || text, { onStep, onTrace:record, expected, diagnose, inventRules, graphOnly, directed, kits: directed, rounds: local ? 0 : 2,
    answer: local ? async () => structuredClone(local) : (msgs) => ask(connection, msgs, { fetchImpl: key?.desktop ? fetchImpl : metered, onTrace:record }) });
  const report = { ...(!local&&key?.desktop?{provider:'desktop',activity}:{}), ...(r.design?{origin:'online-creation',design:r.design,trace:r.trace,consulted:r.consulted}:inventRules?{origin:'online-invention'}:{}), ...(r.tactics?{tactics:r.tactics}:{}), checks: r.checks, issue: r.issue, nights: r.nights, journey: r.journey, experience: r.experience, expected, rejected: r.rejected, calls: local ? 0 : r.calls, ms: r.ms, usage, cost: local ? 0 : null,
    ...(r.game?.camp.worldPlan ? { origin:r.game.camp.worldPlan.version===2?(plan?'authored-graph':'online-graph'):(plan?'planned':'online-plan'), world:r.game.camp.worldPlan.request } : {}) };
  return { ...r, calls: report.calls, report };
}

function describeGround(camp, coordinates) {
  const ground = makeTerrain(camp.pieces.find((p) => p.kind === 'terrain'));
  return ([x, z]) => `[${firstX(x, coordinates)},${z}]（高 ${+heightAt(ground, x, z).toFixed(1)} 米，坡度 ${Math.round(slopeAt(ground, x, z))}°）`;
}

// Failed paths share a starting point. Report both ends and the terrain
// actually sampled there, without deciding which end an author should move.
function routeProblem(camp, solved, bad, coordinates) {
  const other = bad.slice(0, 3).join('，');
  if (!solved) return other;
  const missed = [];
  if (camp.line && !solved.held.has(camp.name)) missed.push(['guard.at', camp.line.guard.at]);
  camp.pieces.filter((p) => p.pet).forEach((p, i) => {
    if (!solved.caught.has(`${camp.name}|${p.id}`)) {
      missed.push([`partners[${i}].at ${camp.foeKinds[p.type].name}`, [p.at[0], p.at[2]]]);
    }
  });
  if (!missed.length) return other;
  const point = describeGround(camp, coordinates);
  return `从 spawn ${point([camp.spawn[0], camp.spawn[2]])} 走不到 `
    + missed.map(([name, xy]) => name + ' ' + point(xy)).join('、')
    + '。核对起点、目标和山脊之间的通道，保留愿望中的路程。' + bad[0];
}

// Diagnostics run only on request. A failed route never re-enters generation.
function diagnoseDraft(R, game, added, out, onStep, expected, partial) {
  const { camp } = game;
  const seen = {};
  let stage = '通路';
  try {
    onStep('正在检查通路…');
    const bad = checkRoutes(R, FIRST_LEVEL, game, added, seen);
    if (bad.length) throw new Error(routeProblem(camp, seen.solved, bad, out.coordinates));
    stage = camp.line ? '守夜' : '收集';
    onStep(camp.line ? '正在布防，试守第一夜…' : '正在寻找、收服并培养伙伴…');
    const journey = camp.pets ? {} : null;
    const nights = camp.line ? trial(R, camp, onStep, journey, out.coordinates) : [];
    if (!camp.line) Object.assign(journey, collect(R, camp));
    // The solver checked reachability and available resources. Missing a
    // moving target on this one route does not warrant lowering difficulty.
    const missed = journey?.timeline.find((s) => s.stop);
    if (missed) partial.push(`试找${missed.name}时，${missed.stop}。${camp.line ? '守夜按实际到队的伙伴试过。' : '这次没验证到完成收集。'}`);
    else if (journey?.complete === false) partial.push('这次的路线没能完成收集和培养，试试其他顺序或留钱学招。');
    if (camp.pets?.tracking === 'habitat' && journey.seen === journey.wild) partial.push('开场已能看到全部野生伙伴。想保留寻找过程，可以把栖息地移远或缩短观察距离。');
    // This diagnostic must never spend an extra model call or weaken a
    // design to make an observational check pass.
    let retry;
    if (camp.pets && (camp.pets.tracking === 'habitat' || expected.includes('capture')) && camp.pieces.some((p) => p.pet && !p.resting)) {
      onStep('正在试失手后的追赶和入队后的查看…');
      try { retry = retryEncounter(R, camp); }
      catch { partial.push('没有完成失手后的试跑。'); }
    }
    return { solved: seen.solved, nights, journey, retry };
  } catch (e) {
    return { solved: seen.solved, nights: [], journey: null, issue: { stage, reason: e.message.slice(0, 460) } };
  }
}

// kits: ask, once the map is planned, which kits it is to be made with (left out of recorded runs, which answer step by step).
export async function firstGeneration(R, text, { answer, inventRules = false, directed = false, kits: withKits = false, graphOnly = false, diagnose = false, rounds = 2, onStep = () => {}, onTrace, expected = [],
  presentationDefaults = { worldStyle: 'valley', feedback: 'on' } } = {}) {
  if (inventRules) {
    if (directed || graphOnly || withKits || expected.length) throw Error('自由创作不使用预选玩法和蓝图。');
    const generate=inventRules==='v1'?invent:createFreely;
    const result=await generate(text,{answer, rounds, onStep, onTrace, check:game=>checkDraft(R,FIRST_LEVEL,game)});
    if (result.game) result.experience=reviewExperience(result.game.camp);
    return result;
  }
  const goals = allExperiences().filter((m) => expected.includes(m.id));
  if (goals.length !== new Set(expected).size) throw new Error('选定的经历中有无法识别的项目');
  const focus = goals.length ? '\n创作者特别希望保留' + goals.map((m) => m.name).join('、') + '。做不到的部分写明原因。' : '';

  const started = Date.now(); const rejected = [];
  let calls = 0; let before;
  const report = () => ({ calls, rejected, ms: Date.now() - started });
  let intent;
  const askFor=(system,content)=>[{role:'system',content:system},{role:'user',content}];
  if(directed) {
    onStep('正在核对目标与出发地…');
    try {
      calls++;
      intent=await answer(askFor(intentPrompt+focus,text),{step:'intent'});
      if(!['是','否'].includes(intent?.收服)||!['是','否'].includes(intent?.守卫)) throw new Error('玩法策划 tactics 需要先核对收服与守卫');
      if(!['群岛','陆地'].includes(intent.地貌)) throw new Error('未选择地貌');
      intent={...intent,ground:intent.地貌==='群岛'?'water':'land'};
      if(intent.守卫==='是') {
        onStep('正在分别安排来路和波次…');
        calls++;
        const defence=guardIntent(await answer(askFor(guardPrompt,text),{step:'defence'}));
        intent={...intent,defence};
      }
      if(!playsOfIntent(intent).length) return {why:'当前自由规划支持捉宠和守城。',cannot:['未选到支持的玩法'],...report()};
    } catch(e) {return {why:e.message,cannot:[],...report()};}
  }
  const messages=askFor((directed?planPrompt(intent):graphOnly?graphInstructions():firstInstructions())+focus,text);
  for (let i = 0; i <= rounds; i++) {
    const named=[];
    let out; let candidate; let stage = '格式'; let truncated = false;
    onStep(i ? '正在修正没通过的地方…' : '正在设计地图与玩法…');
    try {
      calls++;
      out = await answer(messages,{step:'plan',intent});
    } catch (e) {
      if (!(e instanceof SyntaxError)) return { why: e.message, ...report(), cannot: [] };
      truncated = e.code === 'OUTPUT_LIMIT';
    }
    const cannot = gaps(out);
    if (cannot.length && Object.keys(out).length === 1) return { why: '这次的想法还做不出来', cannot, ...report() };
    try {
      if (!out) throw new Error(truncated ? '输出达到长度上限，请精简后返回完整 JSON' : '没有收到完整 JSON');
      if (directed && !out.tactics) throw new Error('请先填写 tactics 玩法策划');
      if ((graphOnly || directed) && !out.graph) throw new Error('自由设计需要 graph 区域和路线，请直接规划，不使用地形预设');
      if(directed) {
        const cards=playsOfIntent(intent);
        if(!Array.isArray(out.plays)||out.plays.length!==cards.length||!cards.every(id=>out.plays.includes(id))) throw new Error('缺少选定玩法 '+cards.join('、'));
        if(out.graph.ground!==intent.ground||out.graph.origin?.[1]!==intent.cover) throw new Error('请保留起点环境与地表');
        const defence=intent.defence;
        if(defence && (out.graph.entrances?.length!==defence.lanes||out.tactics.sorties?.length!==defence.waves||
            out.graph.cycle!==defence.cycle||out.tactics.funds!==defence.funds)) throw new Error('入口数、波数、时序和开局金应为 '+JSON.stringify(defence));
        if(defence && (defence.lanes>1 || new Set(out.tactics.army?.map(a=>a[0])).size!==2)) {
          stage='波次安排';
          const deployment={entrances:out.graph.entrances.map(r=>r[0]),army:out.tactics.army.map(([,element,role])=>({属性:element,战法:role})),waves:defence.waves};
          onStep('正在安排每一波来路…');
          calls++;
          const request=askFor(formationPrompt,text+'\n'+JSON.stringify(deployment));
          out=orderRaids(out,await answer(request,{step:'formation',lanes:defence.lanes,waves:defence.waves}));
        }
        if(defence) {
          stage='备战与来敌';
          onStep('正在核对开战前的选择和实际出兵…');
          const rules=orderOptions(out,text);
          const request=askFor(ordersPrompt,text+'\n'+JSON.stringify(rules));
          calls++;
          out=applyOrders(out,await answer(request,{step:'orders',...rules}),text);
        }
        stage='地图';
        out=nameLeaves(out,named);
        readGraph(out);
        const options=matchOptions(out);
        if(options.length) {
          stage='伙伴配合';
          onStep('正在核对伙伴能帮上哪一场…');
          calls++;
          const choice=await answer(askFor(linkPrompt,text+'\n'+JSON.stringify(options)),{step:'match',options});
          out=matchPlan(out,options,choice);
        }
        const offer=withKits && kitOffer(out);
        if(offer) {
          stage='成套内容';
          onStep('正在挑这一版装上哪些内容…');
          calls++;
          out=chooseKits(out,offer,await answer(askFor(kitsPrompt,text+'\n'+JSON.stringify(offer)),{step:'kits',offer}));
          readGraph(out);
        }
      }
      const source = out.world || out.graph ? out : null;
      const design = out.graph ? buildGraph(out) : out.world ? designWorld(out) : null;
      const game = { camp: design?.camp || firstMap(out), dungeons: {} };
      if (source?.graph) game.camp.worldPlan.wish = text;
      // Keep out in the planner’s language for corrective turns.
      const data = design?.data ?? out;
      // Explicit wishes win. Historical generation replays use their own defaults.
      if (presentationDefaults) game.camp.parts = { ...presentationDefaults, ...game.camp.parts };
      candidate = game.camp;
      const added = { foes: [], waves: game.camp.line ? [FIRST_LEVEL] : [], critters: game.camp.pieces.filter((p) => p.pet).map((p) => ({ lv: FIRST_LEVEL, id: p.id })) };
      if (source?.graph) {
        stage = '地图';
        const roads = inspectRoads(game.camp,readGraph(source));
        if (roads.length) throw new Error(roads.slice(0,3).join('，'));
      }
      stage = '启动'; onStep('正在检查场景和操作…');
      const bad = checkDraft(R, FIRST_LEVEL, game);
      if (bad.length) throw new Error(bad.slice(0, 3).join('，'));
      const { camp } = game;
      const partial = [...(data.partial || [])];
      // Hills may deliberately straddle the edge. Report only those whose
      // entire footprint misses the ground. Keep the author's layout intact.
      const outside = data.terrain.hills.flatMap(({ at, size }, k) =>
        at.some((v, i) => 2 * Math.abs(v) >= data.terrain.size[i] + size[i]) ? [k + 1] : []);
      if (outside.length) partial.push(`第 ${outside.join('、')} 处高地完全在地图外，场上看不到。可以扩大地面或重新安排地形。`);
      if (diagnose && source) partial.push(...(source.graph ? auditGraph : reviewWorld)(camp, source).issues);
      const evidence = diagnose ? diagnoseDraft(R, game, added, data, onStep, expected, partial) : { nights: [], journey: null };
      const experience = reviewExperience(camp, evidence, { expected, before });
      // What the plan says of its foes and waves is checked on the map as planned: kits add to that and are checked by what they add.
      const {kits,words,...bare}=out;
      const tactics=out.tactics && reviewTactics(kits?.length||words?.length?buildGraph(bare).camp:camp,bare,{expected});
      const lost=missingKits(camp,out);
      if(lost.length) partial.push(...lost.map(k=>k+'没有放上去'));
      if(tactics?.issues.length) throw new Error(tactics.issues.join('，'));
      return { game, ...(tactics?{tactics,design:source}:{}), added, said: [...named,...firstSummary(camp)], partial, cannot, checks: diagnose ? 'diagnostic' : 'basic',
        nights: evidence.nights, journey: evidence.journey, solved: evidence.solved, issue: evidence.issue, experience, ...report() };
    } catch (e) {
      const reason = e.message.slice(0, 460);
      rejected.push({ stage, reason });
      before ??= candidate;
      if (i >= rounds) return { why: `${stage}没通过，${reason}`, cannot, ...report() };
      onStep('需要再改一次，' + reason);
      if (out && (!directed || !messages.some(m=>m.role==='assistant' && m.content===JSON.stringify(out)))) messages.push({ role: 'assistant', content: JSON.stringify(out).slice(0, 26000) });
      messages.push({ role: 'user', content: (directed?`原始愿望「${text}」\n`:'')+`${stage}检查没通过，${reason}。保留原愿望和已实现的部分，只修相关字段，保持其余数据及数组格式，返回完整 JSON。` });
    }
  }
}
