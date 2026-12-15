import { currents, briefVoyage, voyageText, voyageOptions, wantsVoyage } from '../tide/voyage.ts'
import { scriptFor, excludesEpisode } from '../tide/episode.ts'
import { withVoyage } from '../tide/design.ts'
import { type AirLab, airReport, airLabel, flightPrompt, actionRequest } from './flightLab.ts'
import { offersOf, installLab, letter, nextGeneration, oldLogic } from './concepts.ts'
import { levelLanes, levelText, levelKey } from './levels.ts'
import { windText } from '../tide/wind.ts'
import type { Mode } from '../canvas/flow.ts'
import { type Axis, verbs, playbooks, plain, withSigil, withWind } from '../tide/design.ts'
import { type Sigil, type Logic, describe, signature, goalText } from '../tide/sigil.ts'
import { type Request, type Order, briefIntent, checkRequest, defaultRequest, localOrder } from './plan.ts'
import { type Line, type Message, start, createLine, writeEvent } from './line.ts'
import { type Lab, type Ask, search, reason } from './synthesize.ts'
import { type Intent, constraints, indexNum, motifs, recognize } from './intent.ts'
import { type TestPair } from '../tide/survey.ts'
import {
  pairReviews,
  judge,
  synopsis,
  learn,
  verified,
  designs,
  minDirect,
  minAgain,
  minOrder,
} from './enjoy.ts'
import { practice } from './practice.ts'
import { experienceGoal } from './prototype.ts'

export const spots = ['第一关', '第二关', '第三关']
export { letter }
import { planOf } from './replication.ts'
import { evaluating, askedTest } from './experiments.ts'
import { hypothesis } from './hypothesis.ts'
import { aimFor, explainAim, askedAim, suggest } from './experience.ts'
export const prompts = [
  '做一款云海冒险，灯灵慢我两步，按 K 换位，点亮金环。要有可选的救援支线。',
  flightPrompt,
  '做一个双船冒险。右船重复左船上一步，航线决定后面是拿星砂还是护幕。',
  '不用我指定操作。想让玩家能自己找到两种解法，走错一步也能补救。',
]
export const selection = (s: string) => {
  const key =
    s.match(
      /(?:方案|规则|版本|玩法|选|用(?!一(?:个|种|条|套|组))|接入|看|试试|采纳|第)\s*([a-cA-C一二三123])(?=版|个|案|套|种|条|组|，|。|$|\s)/i,
    )?.[1] || s.match(/\b([ABC])\b/i)?.[1]
  return key ? Math.max(indexNum(key) - 1, 'ABC'.indexOf(key.toUpperCase())) : -1
}
export function preferredMode(s: string): Mode | undefined {
  return /专业模式|专业创作/.test(s)
    ? 'pro'
    : /导演模式|导演审核/.test(s)
      ? 'director'
      : /全自动|自动模式|不用我管/.test(s)
        ? 'auto'
        : undefined
}
export function priority(s: string): Axis | undefined {
  if (/画面|视觉|美术|预警|看不清|看清/.test(s)) return 'art'
  if (/剧情|故事|角色|叙事|对白|内容|小怪|NPC/i.test(s)) return 'content'
  if (/关卡|地图|路线|白模|白膜/.test(s)) return 'level'
  if (/循环|局外|再玩|养成|成长|资源/.test(s)) return 'loop'
  if (/核心|深度|策略|玩法|机制|解谜/.test(s)) return 'depth'
}
export function requestFrom(s: string, preset?: Partial<Request>, chosenMode?: Mode): Request {
  const brief = s.trim().slice(0, 600)
  const intent = briefIntent(brief)
  const story =
    brief.match(/《([^》]+)》/)?.[1] ||
    brief.match(/(?:名字叫|游戏叫|取名|名为|题为|命名为)\s*([^，,。！!？?\s]{2,22})/)?.[1]
  const mainLabel = wantsVoyage(brief)
    ? currents[briefVoyage(brief).motion]
    : actionRequest(brief)
      ? '追风信使'
      : /收光|能量|收集/.test(brief)
        ? '拾光列岛'
        : /影子|慢.步|回声|延迟/.test(brief)
          ? '迟影渡口'
          : /换位|镜像|对称/.test(brief)
            ? '镜海来信'
            : /救援|护送|灯灵/.test(brief)
              ? '引灯之旅'
              : /反击|格挡|战斗/.test(brief)
                ? '逆潮战记'
                : '云上星途'
  const title = (story || preset?.title || mainLabel).trim().slice(0, 38)
  const first =
    intent.wanted.at(0) ||
    (preset?.first && !intent.negative.includes(preset.first as (typeof verbs)[number])
      ? preset.first
      : 'auto')
  const mode = chosenMode || preferredMode(intent.t) || preset?.mode || 'auto'
  const set = verbs.filter(k => !intent.negative.includes(k))
  if (!set.length) throw Error('主线至少需要一种横版动作。可以选留影、拾星、引灯、反击中的一种和新规则组合。')
  const count = Math.min(
    set.length,
    intent.requested || preset?.count || Math.max(2, intent.wanted.length, 3),
  )
  const branches =
    intent.negative.length || intent.requested
      ? [...new Set([...intent.wanted, ...(first !== 'auto' ? [first] : []), ...set])].slice(0, count)
      : preset?.branches?.length === count
        ? preset.branches
        : undefined
  const rounds = indexNum(s.match(/([一二两三四五六1-6])\s*轮/)?.[1] || '') || preset?.rounds || 3
  const mix = /仅主|只用主玩法|只做一个|只做一套/.test(intent.t)
    ? 'main'
    : /全部组合|全部接入|都加入/.test(intent.t)
      ? 'all'
      : preset?.mix || 'producer'
  const q: Request = {
    ...defaultRequest,
    brief,
    title,
    mode,
    count,
    first,
    mix,
    rounds,
    focus: priority(intent.t) || preset?.focus || 'auto',
    ...(branches ? { branches } : {}),
  }
  checkRequest(q)
  return q
}
export function contextOf(brief: string, before?: Intent) {
  const i = constraints(
    brief,
    /从头|重新想|清空限制|完全不同|自由发挥|不保留|另起/.test(brief) ? undefined : before,
  )
  if (
    /(?:跟随|延迟|慢|迟|落后|回溯)(?:改成|改为|我|玩家)?\s*[四五六七八九十4-9]|(?:跟随|延迟|慢|落后)\s*\d{2,}/.test(
      brief,
    )
  )
    throw Error('灯灵只能记住前 1 到 3 步。可以说「改成慢三步」或「去掉跟随」。')
  if (/每[隔逢]?\s*[四五六七八九十4-9]\s*(?:步|拍|回合)/.test(brief))
    throw Error('周期事件支持每 2 或 3 步触发。可以改成每三步，或把效果绑到移动。')
  return i
}
export function explicitLimits(s: string) {
  const t = briefIntent(s).t
  if (/空战|飞行射击|无限飞|飞行模拟/.test(t))
    return '可以制作空中动作与穿环挑战。当前还没有独立的飞行模拟系统。'
  if (/无限|自定义|沙盒|多个/.test(t) && /星台数量|格子数量/.test(t))
    return '目前星台使用七格，支持两项自定义动作。'
  if (
    /(?:多人联机|联机|多人对战|竞速赛车|赛车游戏|回合制卡牌|塔防游戏|建造游戏|开放世界|实时对战|射击游戏|第一人称|经营游戏|打麻将|围棋|种田游戏|模拟飞行|棋牌|实时语音|恐怖逃生|3d游戏|3D 游戏)/i.test(
      t,
    )
  )
    return '当前可交付双船航行、星台解谜、空中动作和云海横版冒险。这个类型需要新的运行环境。可以继续说「换成云海解谜，保留策略选择」。'
}
export const useClassic = (s: string) =>
  /(?:只用|只做|仅用)(?:经典|原有|现有|原来|已有|旧)|(?:不要|不用|关闭|去掉|移除)(?:新规则|原创玩法|星台|原创星台|解谜星台)/.test(
    s,
  )
export const inventRequest = (s: string) =>
  !!askedAim(s).length ||
  actionRequest(s) ||
  /放开连招|发力|后翻|回旋|前冲|松开|顶点|最高点|冲刺|跳两次|风力|地面|不变|随机|动作|穿环|腾跃|蓄风/.test(
    s,
  ) ||
  !!recognize(s).length ||
  /新玩法|新规则|玩法|机制|再来|再发明|换一批|想点新的|简单|太难|难度|更难|创意|难点|烧脑|更好玩|不一样|下一批|不满意|换一组|从头|做一个|做个|设计|三步|两步|改成|方案|自主|自由发挥|探索|星台|走一步|点一下|挪动|随便来/.test(
    s,
  )
export function intention(i: Intent) {
  const yes = i.want.map(x =>
    x === 'follow'
      ? '慢 ' + i.delay + ' 步跟随'
      : x === 'pulse'
        ? '每 ' + (i.period || 2) + ' 步触发'
        : x === 'exchange' && i.key
          ? i.key + ' 换位'
          : motifs[x],
  )
  const no = i.avoid.map(x => '不要' + motifs[x])
  return (
    [...yes, ...no, ...(i.pace === 'normal' ? [] : [i.pace === 'gentle' ? '更轻松' : '更烧脑'])].join('、') ||
    '自主探索'
  )
}
export const labIndex = (p: Line, s = p.d.sigil) =>
  s ? (p.lab?.options.findIndex(o => signature(o) === signature(s)) ?? -1) : -1
export function labPair(p: Line): TestPair | undefined {
  const [a, b] = offersOf(p)
  if (a && b) return { a: a.d, b: b.d }
  if (a) return { a: plain(p.d), b: a.d }
  const r = p.rounds.find(x => x.candidates.length > 1)
  if (r) return { a: r.candidates[0].d, b: r.candidates[r.best || 1].d }
  if (p.versions.length >= 2) return { a: p.versions[1].d, b: p.versions[0].d }
}
export function dialogue(
  p: Line,
  text: string,
  reply: string,
  to?: Message['to'],
  at = Date.now(),
  review?: Message['review'],
): Line {
  const pair: Message[] = [
    { from: 'user', text, at },
    { from: 'producer', text: reply, at: at + 1, ...(to ? { to } : {}), ...(review ? { review } : {}) },
  ]
  return { ...p, dialogue: [...(p.dialogue || []), ...pair].slice(-80) }
}
export function labReport(b: Lab, newLine = false, index = 0) {
  const s = b.options[index]
  if (newLine)
    return (
      '比较过 ' +
      b.stats.examined +
      ' 套规则，' +
      b.stats.admitted +
      ' 套通过三关复验，留下 ' +
      b.options.length +
      ' 套。主线先用 ' +
      letter(index) +
      '。' +
      (s.logic.rules.some(c => c[2] === 'repeat')
        ? '要预判灯灵下一步停在哪里。'
        : '第一关要' + goalText(s.logic, s.rooms[0]) + '。') +
      explainAim(s, b.aim, letter(index))
    )
  return (
    '我按「' +
    intention(b.intent) +
    '」试了 ' +
    b.stats.examined +
    ' 组规则，留下 ' +
    b.options.length +
    ' 套。每套有三关，已逐步验证。\n' +
    '先试 A，确认后可接入主线。' +
    '目标是' +
    goalText(s.logic, s.rooms[0]) +
    '。' +
    (s.logic.rules.length < 5 ? '\n' + describe(s.logic).slice(0, 3).join('。') + '。' : '') +
    explainAim(s, b.aim)
  )
}
// Local planning and commit must bind the exact same candidate to the production order.
export function selectOrder(o: Order, lab?: Lab | AirLab, index = 0, brief = ''): Order {
  const selected = rulesOrder(o, lab, index, brief)
  const { t } = briefIntent(brief)
  if (
    !/(?:NPC|角色|人物).{0,5}(?:故事|剧情|支线|委托|回访)|分岔剧情|重逢|故事支线|剧情支线|摆渡人/i.test(t) ||
    excludesEpisode(brief)
  )
    return selected
  const { lines, episode } = scriptFor(selected.design, t)
  const sequel = /重逢|回访|再次遇见|多阶段/.test(t)
  return {
    ...selected,
    design: {
      ...selected.design,
      ...(o.source === 'local' ? { lines } : {}),
      episode: { ...episode, sequel },
    },
  }
}
function rulesOrder(o: Order, lab?: Lab | AirLab, index = 0, brief = ''): Order {
  if (!lab && wantsVoyage(brief)) {
    const choice = voyageOptions(briefVoyage(brief))[index]
    if (!choice) throw Error('请选择一条双航规则。')
    return {
      ...o,
      goal: o.source === 'local' ? '双船收灯，让航线选择改变靠岸后的挑战' : o.goal,
      design: withVoyage(o.design, choice),
      scope: o.scope.slice(0, 140) + ' · 双船航线与跨关收益',
    }
  }
  if (lab && !lab.options[index]) throw Error('还没有可接入的原创方案。')
  return lab
    ? {
        ...o,
        goal:
          o.source !== 'local'
            ? o.goal
            : 'stats' in lab
              ? '让玩家自己发现协作规则，换一种解法也能点亮星台'
              : '让玩家掌握起跳、发力与落点，跨越三段风环',
        design:
          'stats' in lab ? withSigil(o.design, lab.options[index]) : withWind(o.design, lab.options[index]),
        scope: o.scope.slice(0, 146) + ('stats' in lab ? ' · 三段原创星台' : ' · 三段风环及全程动作'),
      }
    : o
}
export function commissioned(
  q: Request,
  lab?: Lab | AirLab,
  o = localOrder(q),
  id?: string,
  time = Date.now(),
  index = 0,
) {
  const order = { ...selectOrder(o, lab, index, q.brief), workflow: 'staged' as const }
  let p = createLine(q, order, id, time)
  const plan =
    (order.design.voyage
      ? '我选了「' +
        currents[order.design.voyage.motion] +
        '」。' +
        voyageText(order.design.voyage) +
        '。三段航行会改变后续的星砂和护幕。\n'
      : '') +
    '想验证的是，' +
    experienceGoal(p).hypothesis +
    '\n' +
    '先用独立白模比较玩法，确认主线后再分派切片。' +
    (q.mode === 'auto'
      ? '合成后自动复验，最多 ' + q.rounds + ' 轮。'
      : q.mode === 'director'
        ? '到核心玩法和切片复测时等你确认。'
        : '你可以逐个节点执行。')
  p = dialogue(
    p,
    q.brief,
    plan +
      (order.design.episode
        ? '\n我会让' +
          order.design.episode.npc +
          '在首段结束时出场。借出或保留' +
          order.design.episode.keepsake +
          '会影响补给。'
        : '') +
      (o.unmet.length ? '\n尚未覆盖 ' + o.unmet.join('、').slice(0, 380) + '。' : '') +
      (lab ? '\n' + ('stats' in lab ? labReport(lab, true, index) : airReport(lab, true, index)) : ''),
    lab || order.design.voyage ? 'lab' : 'canvas',
    time,
  )
  if (lab)
    p = writeEvent(
      installLab(p, lab),
      ['producer', 'mix'],
      '制作人交付原创玩法',
      ('stats' in lab ? intention(lab.intent) : airLabel(lab.intent)) +
        ' · ' +
        lab.options.length +
        ' 套完成三段解法验证',
      time,
    )
  if (order.design.voyage)
    p = writeEvent(p, ['producer', 'mix'], '生成双船航线', voyageText(order.design.voyage), time)
  return start(p)
}
export function proposalInput(s: string, seed: number, p?: Line, chosen?: Sigil, programs?: Logic[]): Ask {
  const prior = chosen || p?.d.sigil || p?.lab?.options[0]
  const external = programs?.slice(0, 5)
  const exclude = p ? oldLogic(p) : undefined
  const generation = nextGeneration(p)
  const intent = contextOf(s, p?.lab?.intent)
  const aim = aimFor(s, p?.lab?.aim)
  if (prior && !aim.length && /更好玩|自动探索|再好玩|自主进化|找个问题/.test(s)) aim.push(suggest(prior))
  return { intent, seed, generation, brief: s, prior, exclude, external, aim }
}
export async function generateLab(
  a: Ask,
  p?: Line,
  signal?: AbortSignal,
  progress?: (checked: number) => void,
) {
  const gen = search(a)
  let mark = performance.now(),
    next = gen.next()
  while (!next.done) {
    if (signal?.aborted) throw Error('已停止本次推演。')
    if (performance.now() - mark > 12) {
      progress?.(next.value.examined)
      await new Promise(resolve => setTimeout(resolve, 0))
      mark = performance.now()
    }
    next = gen.next()
  }
  const lab = next.value
  if (!lab.options.length) throw Error(reason(a.intent))
  if (p && verified(p).length >= 24) {
    const model = learn(verified(p), designs(p))
    if (model.active)
      lab.options.sort(
        (x, y) =>
          (model.estimate(p.d, withSigil(p.d, y)) ?? 0.5) - (model.estimate(p.d, withSigil(p.d, x)) ?? 0.5),
      )
  }
  return lab
}
export function question(
  p: Line,
  s: string,
  index = 0,
  active?: Message['review'],
): { reply: string; to?: Message['to']; review?: Message['review'] } | undefined {
  if (/白[模膜]/.test(s) && /是不是|是否|为什[么麽]|怎么|区别|如何|一样|对应|哪些|哪[里个]|[?？吗]/.test(s)) {
    const lanes = levelLanes(p, p.d)
    const common = lanes.length > 1 && new Set(lanes.map(x => levelKey(x, 1))).size === 1
    const why = common
      ? '这组共用进阶关布局，便于对照操作。每套仍有自己的通关输入。'
      : lanes[0].verb
        ? '每个原型单独试跑，核对不同机关和过关条件，组合后再验收主线。'
        : '每套玩法都有入门、进阶和终幕三段白模。平行推演时可以固定地图和按键。'
    return {
      reply:
        why +
        '\n' +
        lanes
          .map(l => l.code + ' · ' + l.name + '　' + levelText(l, 1).title + '，' + levelText(l, 1).detail)
          .join('\n') +
        '\n先试跑路线和目标。主线白模通过后，再合成场景、角色和声音。',
      to: 'canvas',
    }
  }
  const transfer =
    /迁移|能带到下一关|学习曲线|越玩越熟|越练越好|能学会|练习效果|练过.{0,6}用|练了.{0,6}用|练习.{0,4}有用[？?吗]/.test(
      s,
    )
  if (evaluating(s) || transfer) {
    const { l, r, pair, focus, bound } = askedTest(p, s, index, active)
    if (!pair || !r || !l)
      return { reply: '先给我一个玩法想法，我能做出两套能玩的规则，再做盲测。', to: 'lab' }
    const result = judge(pairReviews(p, pair))
    const idea = hypothesis(pair, result)
    const what = l.title + ' 和 ' + r.title + (bound ? '（固定左版地图）' : '')
    if (transfer) {
      const before = practice(pair.a),
        after = practice(pair.b)
      if (before && after) {
        const row = (z: typeof before) => z.before + ' → ' + z.after + ' / 18。' + z.text
        return {
          reply:
            what +
            '\n每次用两关选打法，再拿没练过的一关测试。\n左版 ' +
            row(before) +
            '\n右版 ' +
            row(after) +
            '\n这是机器迁移测试。是否享受练习过程，要看盲测和自愿加玩。',
          to: 'fun',
          review: focus,
        }
      }
    }
    const plan = planOf(p, pair)
    if (plan && !result.replication)
      return {
        reply:
          what +
          '。已约定分批复验，每批 ' +
          plan.size +
          ' 份。' +
          (plan.groups ? '尚需原始答卷复核。' : '收齐两批后一起核验。在此之前暂不判断。'),
        to: 'fun',
        review: focus,
      }
    const gate = /怎么|如何|标准|依据|怎么算|多少人|判定|凭什么|判断|要多少/.test(s)
      ? '\n先看两边的操作是否真的触发差异。至少 ' +
        minDirect +
        ' 份明确偏好，每种顺序至少 ' +
        minOrder +
        ' 份，另需 ' +
        minAgain +
        ' 份明确再玩意愿和 ' +
        minAgain +
        ' 次实际加玩。三者方向要一致，还要排除顺序、卡关和样本不确定性。'
      : ''
    const detail = result.returned
      ? '共 ' +
        result.returned +
        ' 份答卷，其中 ' +
        result.n +
        ' 份触发两版差异，' +
        result.again.valid +
        ' 次自愿加玩。'
      : ''
    const verdict =
      synopsis(result, l.title, r.title) +
      '。' +
      (result.replication ? '两批各 ' + result.replication.size + ' 份。' : '') +
      (result.reasons[0] || '交换顺序后，玩家偏好和自愿加玩都指向同一版。')
    return {
      reply: what + '\n' + verdict + detail + gate + (idea ? '\n' + idea.signal + '\n' + idea.question : ''),
      to: 'fun',
      review: focus,
    }
  }
  if (/现在.*进度|做到哪|完成了吗|进展|进度|状态|谁负责/.test(s))
    return {
      reply:
        '制作人安排目标和范围，游戏设计师负责核心规则与可验证假设。已交付 ' +
        Object.keys(p.deliveries).length +
        ' 个节点，保留 ' +
        p.versions.length +
        ' 个主线版本。' +
        (p.job ? '正在制作。' : p.stopped || ''),
      to: 'canvas',
    }
  if (p.d.voyage && /怎么玩|规则是什么|怎么过|如何过关|有什么不同|差异|区别|如何操舵/.test(s)) {
    return {
      reply:
        voyageOptions(p.d.voyage)
          .map((v, i) => letter(i) + ' · ' + currents[v.motion] + '　' + voyageText(v))
          .join('\n') +
        '\n每次操作两船都向前走一行。左右转向，J 直行，L 撤回。金灯更多时得到星砂，其余路线获得护幕。',
      to: 'lab',
    }
  }
  if (p.air && /为什么|什么区别|差异|有何不同|哪里不同|怎么做的|设计思路|区别在哪/.test(s)) {
    return {
      reply:
        p.air.options.map((w, i) => letter(i) + '　' + windText(w.law).join('，') + '。').join('\n') +
        (p.air.courses
          ? '\n各套动作都有专属白模。在平行推演中可用同图同按键对照。'
          : '\n在同一组风环里发力，看看哪条路线更适合你。'),
      to: 'lab',
    }
  }
  if (/为什么|什么区别|差异|有何不同|哪里不同|怎么做的|设计思路|区别在哪/.test(s) && p.lab) {
    const choices = p.lab.options.map(
      (o, i) =>
        letter(i) +
        '　' +
        goalText(o.logic) +
        '，J ' +
        describe(o.logic)
          .find(r => r.startsWith('J'))
          ?.slice(2) +
        '。',
    )
    return { reply: choices.join('\n') + '\n我会在相同的起点上重复输入，排除行为没有变化的方案。', to: 'lab' }
  }
  if (/怎么玩|规则是什么|怎么过|如何过关/.test(s)) {
    const w = p.air?.options[selection(s) < 0 ? index : selection(s)] || (!p.lab ? p.d.wind : undefined)
    if (w)
      return {
        reply: windText(w.law).join('。') + '。按 J 看参考航线，按 L 回起点。穿过所有金环前不能落地。',
        to: 'lab',
      }
    const o = p.lab?.options[selection(s) < 0 ? index : selection(s)] || p.d.sigil
    if (o)
      return {
        reply:
          goalText(o.logic, o.rooms[0]) +
          '。左右键移动。\n' +
          describe(o.logic).join('。') +
          '。\n遇到困难，可以撤回一步或查看提示。',
        to: 'lab',
      }
    return { reply: playbooks[p.d.main].rule, to: 'canvas' }
  }
  if (/能做什么|支持什么|如何开始|你好|你是谁|你会什么|谁是制作人|帮助/.test(s) && s.length < 30)
    return {
      reply:
        '我是这款游戏的制作人。你说想让玩家做什么，我会安排主线和玩法实验。试试「灯灵慢两步跟随，去掉换位」，或问我「哪一版更好玩？」。',
      to: 'lab',
    }
}
