import { type Mode, modes } from '../canvas/flow.ts'
import {
  type Verb,
  type Design,
  type Axis,
  verbs,
  playbooks,
  axes,
  base,
  cast,
  partner,
  checkDesign,
  axisList,
  options,
  chapterNames,
  roomVerb,
  creature,
  species,
  roleOf,
  titleOf,
  twist,
  variant,
  fingerprint,
  smithOn,
  splitRoad,
  doubleShore,
} from '../tide/design.ts'
import { episodeName } from '../tide/episode.ts'
import { currents } from '../tide/voyage.ts'
import { course } from '../tide/world.ts'

export type Mix = 'producer' | 'main' | 'all'
export type Request = {
  title: string
  brief: string
  count: number
  branches?: Verb[]
  first: Verb | 'auto'
  mix: Mix
  mode: Mode
  rounds: number
  focus: Axis | 'auto'
}
export type Connection = { from: Node; to: Node }
export type Order = {
  /** Only new commissions use staged dependencies. Saved 7.1 projects keep their original graph. */
  workflow?: 'staged'
  links?: Connection[]
  audience: string
  goal: string
  scope: string
  unmet: string[]
  rank: Verb[]
  focus: Axis
  design: Design
  hypotheses: Partial<Record<Verb, string>>
  source: 'local' | 'astra'
}
export const direction = { producer: '制作人搭配', main: '只选主玩法', all: '全部组合' }
export const defaultRequest: Request = {
  title: '渡铃 · 归潮',
  brief: '试四套云海冒险玩法。让玩家决定是否救下灯灵，再迎战沉钟鲸。',
  count: 4,
  first: 'auto',
  mix: 'producer',
  mode: 'auto',
  rounds: 5,
  focus: 'auto',
}
export const starts = [
  ['救援与抉择', defaultRequest.brief],
  ['听拍反击', '月夜让守潮人听着节奏反击，想要能练习时机的首领战。让护送和收集也能帮上忙。'],
  ['探索与经营', '给新手做一个轻松的拾星冒险，在夕阳下采集。拿战利品升级，再来一轮走断桥。'],
  ['轻解谜', '让新手先学留影解谜。给我一条高处有额外奖励的路线，再试试引灯。'],
] as const
const patterns: Record<Verb, RegExp> = {
  echo: /解谜|留影|分身|回声|铃印|双铃|拼图|echo|puzzle/i,
  counter: /反击|反震|借潮|节奏|格挡|音游|战斗|合拍|招架|打击|动作对决|counter|parry/i,
  guide: /护送|引灯|保护|救援|救下|救回|同伴|陪伴|escort/i,
  salvage: /采集|搜集|收集|拾星|撤离|背包|经营|搬运|salvage|collect/i,
}
export const causes: Record<Axis, string> = {
  depth: '同一关可以用不同操作过关，省时间和留资源各有价值。',
  loop: '玩家知道这次的收益能换什么，愿意为下一次尝试改变计划。',
  content: '玩家能从同伴、敌人的行为和结局看出自己选择的后果。',
  art: '先看清目标和危险，再感受到打中或抵达的反馈。',
  level: '玩家能安全学会动作，在捷径和高处奖励之间选路。',
}
export function checkRequest(q: Request) {
  if (
    !q ||
    !valid(q.title, 38) ||
    !valid(q.brief, 600) ||
    !Number.isInteger(q.count) ||
    q.count < 1 ||
    q.count > verbs.length ||
    !Number.isInteger(q.rounds) ||
    q.rounds < 1 ||
    q.rounds > 6 ||
    (q.branches !== undefined &&
      (!Array.isArray(q.branches) ||
        q.branches.length !== q.count ||
        new Set(q.branches).size !== q.count ||
        q.branches.some(k => !verbs.includes(k)) ||
        (q.first !== 'auto' && !q.branches.includes(q.first)))) ||
    !Object.hasOwn(direction, q.mix) ||
    !Object.hasOwn(modes, q.mode) ||
    (q.first !== 'auto' && !verbs.includes(q.first)) ||
    (q.focus !== 'auto' && !axisList.includes(q.focus))
  )
    throw new Error('请检查立项需求、分支数量与轮次。')
}
const valid = (x: unknown, n: number) => typeof x === 'string' && x.trim().length && x.length <= n
export function checkOrder(o: Order, q: Request) {
  checkRequest(q)
  if (
    !o ||
    (o.workflow !== undefined && o.workflow !== 'staged') ||
    !valid(o.audience, 120) ||
    !valid(o.goal, 240) ||
    !valid(o.scope, 180) ||
    !Array.isArray(o.unmet) ||
    o.unmet.length > 15 ||
    o.unmet.some(k => !valid(k, 180)) ||
    !['local', 'astra'].includes(o.source) ||
    !axisList.includes(o.focus) ||
    !Array.isArray(o.rank) ||
    q.count !== o.rank.length ||
    new Set(o.rank).size !== o.rank.length ||
    o.rank.some(k => !verbs.includes(k) || !valid(o.hypotheses?.[k], 180)) ||
    !o.rank.includes(o.design?.main) ||
    !o.design.side.every(k => o.rank.includes(k))
  )
    throw new Error('立项输出缺少可执行的分支、目标或范围。')
  if (
    (q.branches && q.branches.some(v => !o.rank.includes(v))) ||
    (q.first !== 'auto' && q.first !== o.design.main) ||
    (q.mix === 'main' && o.design.side.length) ||
    (q.mix === 'all' && o.design.side.length !== q.count - 1) ||
    (q.focus !== 'auto' && o.focus !== q.focus)
  )
    throw new Error('立项没有遵守明确指定的玩法或目标。')
  checkDesign(o.design)
  if (o.links !== undefined) graph(o)
}
const external: [RegExp, string][] = [
  [
    /(?:3\s*d|三维)(?![^，。！？,]{0,16}(?:道具|静态模型|摆件|引航灯|水晶|宝石|棱晶))|虚幻|Unreal|3\s*a|写实|电影级/i,
    '完整 3D 美术、骨骼与高规格引擎管线',
  ],
  [/联机|多人|双人|社交|匹配|在线对战|pvp|mmo/i, '在线服务与多人同步'],
  [/自由开放|沙盒|开放世界|无缝|大世界/, '无缝开放世界'],
  [/宇宙|太空|星球|飞船|科幻|地球/, '太空飞行操控与星际关卡，可在原工作台试太空项目'],
  [/射击|赛车|卡牌|塔防|回合制|棋牌|种田|解压|建造|养成模拟|策略经营/, '超出横版动作原型库的类型或系统'],
  [/配音|过场电影|电影叙事|对白语音/, '角色配音与过场演出'],
  [/全新角色|画一个角色|自己上传|新立绘/, '自定义角色、立绘与任意资产上传'],
  [/付费|交易|充值|广告|抽卡/, '商业化和账户系统'],
]
function mentions(t: string) {
  return verbs
    .map(k => [k, t.search(patterns[k])] as const)
    .filter(([, p]) => p >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([v]) => v)
}
// A short local grammar keeps refusals and prototype counts separate from requested mechanics.
export function briefIntent(brief: string) {
  const omit: string[] = []
  const t = brief
    .replaceAll('要不要', '是否')
    .replaceAll('能不能', '是否能')
    .replace(
      /(?:不能|不要|不需要|不用做|不考虑|去掉|排除|别做|不想要|取消)(?:(?!改成|改为|但|只想|只做|只要)[^，,。！？；;、\n])+/g,
      part => {
        omit.push(part)
        return ' '
      },
    )
  const wanted = mentions(t),
    negative = mentions(omit.join(' ')).filter(x => !wanted.includes(x))
  const m = t.match(
    /([一二两三四1-4])\s*(?:套|条|种|个|组)\s*(?:(?:不同|独立|平行|可玩)的?\s*)?(?:(?:主线|核心|经典)\s*)?(?:玩法|原型|分支)/,
  )
  const requested = m
    ? ({ 一: 1, 二: 2, 两: 2, 三: 3, 四: 4 } as Record<string, number>)[m[1]] || Number(m[1])
    : /只(?:做|要|想做|试|保留)|仅(?:做|要|保留)/.test(t) && wanted.length
      ? wanted.length
      : 0
  return { t, wanted, negative, requested }
}
export function localOrder(q: Request): Order {
  checkRequest(q)
  const { t, wanted, negative } = briefIntent(q.brief)
  const hero = /黑发|守潮|夜澜|男主/.test(t) ? 'warden' : 'courier'
  const sky = /月|黑夜|深蓝|星空|夜景/.test(t)
    ? 'lunar'
    : /落日|夕阳|傍晚|黄昏|日落|晚霞/.test(t)
      ? 'dusk'
      : 'dawn'
  const difficulty = /新手|轻松|轻度|初学|休闲|舒缓|慢一点/.test(t)
    ? 'gentle'
    : /困难|硬核|紧张|高难|高手/.test(t)
      ? 'sharp'
      : 'normal'
  const main =
    q.first === 'auto'
      ? wanted.find(v => !q.branches || q.branches.includes(v)) ||
        q.branches?.[0] ||
        verbs.find(v => !negative.includes(v)) ||
        'echo'
      : q.first
  const complement: Record<Verb, Verb[]> = {
    echo: ['counter', 'guide', 'salvage'],
    guide: ['counter', 'echo', 'salvage'],
    counter: ['guide', 'salvage', 'echo'],
    salvage: ['echo', 'guide', 'counter'],
  }
  const rank = Array.from(
    new Set([
      main,
      ...(q.branches || wanted),
      ...complement[main].filter(v => !negative.includes(v)),
      ...negative,
    ]),
  ).slice(0, q.count)
  const side = rank.slice(
    1,
    q.mix === 'main' ? 1 : q.mix === 'all' ? 5 : Math.min(4, Math.max(3, wanted.length)),
  )
  const focus =
    q.focus !== 'auto'
      ? q.focus
      : /经营|成长|循环|重玩|升级|养成|肉鸽|工坊|委托|铸铃/.test(t)
        ? 'loop'
        : /剧情|结局|故事|叙事|救援|救下|NPC/i.test(t)
          ? 'content'
          : /美术|看清|画面|可读/.test(t)
            ? 'art'
            : /关卡|路线|断桥|高台/.test(t)
              ? 'level'
              : 'depth'
  const d: Design = {
    ...base,
    main,
    side,
    sky,
    hero,
    difficulty,
    music: /钟|铃铛|音游/.test(t) ? 'bells' : 'strings',
    story: /多结局|真相|结局不同/.test(t)
      ? 'promise'
      : /救|护送|支线|NPC|同伴|剧情/i.test(t)
        ? 'aid'
        : 'letter',
    foe: /掠云|鳐/.test(t) ? 'ray' : /多种敌人|两种|多种怪物/.test(t) ? 'both' : 'moth',
    cycle: /继承|多周目|再来|局外|重玩/.test(t)
      ? 'return'
      : /升级|经济|成长|强化|铸铃|工坊|朱弦/.test(t)
        ? 'forge'
        : 'simple',
    pact: /无伤/.test(t) ? 'clean' : /工坊委托|支线委托|追光|赌注|契约/.test(t) ? 'light' : 'off',
    form: /连招|打出组合|消耗星砂|技能/.test(t) ? 'link' : 'basic',
    terrain: /断桥|跨越|浮岛/.test(t) ? 'isles' : /高台|高处|双径|上层/.test(t) ? 'terrace' : 'bank',
    signal: /描边|看清|可读/.test(t) ? 'ink' : 'plain',
    lines: {
      ...base.lines,
      sender: hero === 'courier' ? '夜澜' : '澄音',
      ...(hero === 'warden' ? { ask: '我听见阿璃在下面唱歌。桥快断了，要往下走一趟吗？' } : {}),
    },
  }
  if (main === 'counter')
    d.lines = {
      ...d.lines,
      ask: '你听见了吗？第三下沉钟里藏着灯灵的呼救。现在折回还来得及。',
      reason: '潮声一直差一拍。把这三枚星砂交给我，我能补全鲸的旧名。',
      farewell: '最后一拍落下，鲸第一次唱出了自己的名字。',
      smith: '把半拍藏进铃里，反震就有了余地。要为终幕留些星砂吗？',
    }
  if (main === 'salvage')
    d.lines = {
      ...d.lines,
      ask: '那盏灯是阿璃守了整夜的货。桥就快沉了，你愿意替我接它回来吗？',
      reason: '星砂是鲸遗落的记忆。三份就够换回它的名字。',
      farewell: '我们把最后一袋星砂送进夜色。第二天，码头多了一条鲸的航路。',
      smith: '星砂背得越多，脚步越慢。铸一只风铃，或许能省下一趟。',
    }
  if (main === 'echo')
    d.lines = {
      ...d.lines,
      ask: '桥下有两道影子，其中一道已经很久没动了。能去看看阿璃吗？',
      reason: '铃印连在一起，就拼成了鲸的名字。还差三份星砂。',
      farewell: '潮水退去，影子回到脚下。鲸沿着你点亮的铃印游回了家。',
    }
  if (/中途点灯/.test(t)) d.flame = 'beacon'
  if (/封袋|两簇/.test(t)) d.load = 'seal'
  if (/回折|折返/.test(t)) d.path = 'turn'
  if (/追逐落点/.test(t)) d.stance = 'chase'
  const letters = /双岸来信|跨局选路|跨周目|跨局故事|换岸送信/.test(t)
  const fork = letters || /二选一|双线|分岔|岔路|渡口选|星落港|星港|选玩法/.test(t)
  if (fork && side.length) d.crossing = letters ? 'letters' : 'fork'
  if (letters && side.length) {
    d.cycle = 'return'
    if (d.story === 'letter') d.story = 'aid'
  }
  const unmet = external.filter(([re]) => re.test(t)).map(([, v]) => v)
  for (const v of negative.filter(v => rank.includes(v)))
    unmet.push('按当前数量或手选要求仍包含' + playbooks[v].name + '，可在「选择玩法」中移除。')
  if (fork && !side.length) unmet.push('渡口选路需要至少一个辅玩法，请制作两套或更多原型并组合。')
  for (const w of wanted.filter(k => !rank.includes(k)))
    unmet.push(playbooks[w].name + '未排入当前原型数量，可增加分支。')
  const audience =
    difficulty === 'gentle'
      ? '第一次接触横版动作的休闲玩家'
      : difficulty === 'sharp'
        ? '愿意练习时机和路线的玩家'
        : main === 'guide'
          ? '喜欢同伴和分支剧情的玩家'
          : main === 'counter'
            ? '重视节奏和操作手感的玩家'
            : '偏爱探索和短局挑战的玩家'
  const goal = cast[hero] + '以' + playbooks[main].name + '为主。' + causes[focus]
  const o: Order = {
    audience,
    goal,
    rank,
    design: d,
    focus,
    source: 'local',
    unmet,
    scope:
      '横版动作冒险 · ' +
      q.count +
      ' 套可玩原型 · 1 条主线' +
      (d.story === 'letter' ? '' : '和救援支线') +
      ' · ' +
      (side.length ? side.length + ' 个辅玩法' : '主玩法独立成局'),
    hypotheses: Object.fromEntries(rank.map(k => [k, playbooks[k].query])),
  }
  checkOrder(o, q)
  return o
}
export type ProductionTask = 'probe' | 'refine' | 'scope' | 'code' | 'animate' | 'tech' | 'hud'
export type Node =
  | ProductionTask
  | 'producer'
  | Verb
  | 'quest'
  | 'visual'
  | 'narrative'
  | 'cast'
  | 'enemies'
  | 'sound'
  | 'mix'
  | 'map'
  | 'box'
  | 'build'
  | 'audit'
  | 'trial'
  | 'rsi'
export type Card = { id: Node; name: string; owner: string; needs: Node[]; purpose: string }
export const arity = (x: Node): x is Verb => verbs.includes(x as Verb)
export function baseGraph(o: Order) {
  const items: Card[] = []
  const add = (id: Node, name: string, owner: string, needs: Node[], purpose: string) =>
    items.push({ id, name, owner, needs, purpose })
  add('producer', '制作人立项', 'AI 制作人', [], '确定受众、优先体验、范围和验收条件，分派任务。')
  for (const k of o.rank) add(k, playbooks[k].name, '玩法设计师', ['producer'], o.hypotheses[k]!)
  if (o.workflow === 'staged') {
    add('box', '分支白模', '关卡设计师', [...o.rank], '逐条生成关卡白模，用真实输入检查规则、重试与可达性。')
    add('probe', '平行试玩', '行为验证', ['box'], '分开验证可达性、无答案探索与真人反馈。')
    add('refine', '玩法进化', 'AI 游戏设计师', ['probe'], '比较候选，按同一场景复验取舍，锁定创作要求。')
    add('mix', '核心玩法确认', 'AI 制作人', ['refine'], '确定进入切片的核心规则与尚待真人验证的假设。')
    add('scope', '切片目标', 'AI 制作人', ['mix'], '选定代表关卡、体验标准、目标设备和成本上限。')
    add('narrative', '剧情与任务', '叙事策划', ['scope'], '将目标、角色选择、结果和再次挑战连成短流程。')
    add('map', '策划与关卡', '关卡设计师', ['scope'], '设置引导、分岔、危险与奖励的位置。')
    add('code', '程序与系统', '玩法程序', ['scope'], '复验输入、状态、失败重试与关卡切换。')
    add('visual', '场景美术', '美术指导', ['scope'], '设定构图、景深、焦点与危险信号。')
    add('animate', '动作与动画', '动作设计师', ['scope'], '对齐转向、起跳、落地和触发时机。')
    add('tech', '技术美术', '技术美术', ['scope'], '配置材质、灯光、特效层次与预警对比度。')
    add('hud', '界面与交互', '交互设计师', ['scope'], '核对目标、资源、操作提示与重试反馈。')
    add('sound', '音乐与音效', '音频设计师', ['scope'], '组织环境音乐、预警、动作音效和对白。')
    add('quest', '工坊与成长', '系统设计师', ['code', 'narrative'], '将本段收益带到下一次选择。')
    add('cast', '主角与 NPC', '角色美术', ['visual', 'narrative'], '绑定主角、委托人和跟随者。')
    add('enemies', '小怪与首领', '战斗设计师', ['map', 'visual'], '安排攻击前兆与可读的反制窗口。')
    add(
      'build',
      '实机合成',
      '运行时与渲染',
      ['box', 'cast', 'enemies', 'quest', 'animate', 'tech', 'hud', 'sound'],
      '按相同规则合并完整关卡、界面与视听资源。',
    )
    add(
      'audit',
      'Game Quality Bench',
      '体验评审',
      ['build'],
      '在同一版本检查乐趣、玩法、画面、声音、工程和生产，标记待验证项目。',
    )
    add('trial', '整段复测', '独立试玩', ['audit'], '用同一组场景复验规则与行为，保留目标设备待测项。')
    add(
      'rsi',
      '内容与体验进化',
      'AI 制作人',
      ['trial'],
      '按 Bench 记录派回对应工种，候选需保留既有通路并在独立样本复现收益。',
    )
    return items
  }
  add('visual', '场景美术', '美术指导', ['producer'], '设定环境层次、视线焦点与危险信号。')
  add('narrative', '剧情与任务', '叙事设计师', ['producer'], '编排救援、角色关系、道具去向和结局条件。')
  add('cast', '主角与 NPC', '角色美术', ['visual', 'narrative'], '指定可控角色、委托人和跟随者。')
  add('enemies', '小怪与首领', '战斗设计师', ['visual'], '设定攻击前兆、反制和登场顺序。')
  add('sound', '音乐与音效', '音频设计师', ['visual'], '准备分层的和弦、预警与命中提示。')
  add('mix', '玩法组合', '主游戏设计师', [...o.rank], '选择主循环，安排辅玩法和跨关资源。')
  add(
    'quest',
    '工坊与成长',
    '系统设计师',
    ['mix', 'visual', 'narrative'],
    '安排星砂去向、铸铃、工坊委托与继承再战。',
  )
  add(
    'map',
    '关卡编排',
    '关卡设计师',
    ['mix', 'narrative', 'enemies', 'quest'],
    '为各套玩法配置路线、机关和目标，按选中方案编排教学、分岔和终幕。',
  )
  add(
    'box',
    '白模验收',
    '独立试玩',
    ['map'],
    '用实际按键检查主线白模的可达性、失败代价和单键反例。通过后再进入实机合成。',
  )
  add(
    'build',
    '实机合成',
    '引擎与演出',
    ['box', 'cast', 'sound'],
    '在通过验收的白模上装配场景、角色、动作、预警、音效和剧本，保留碰撞和操作时序。',
  )
  add('audit', '实机验收', '体验评审', ['build'], '核对信号可读性、结局和战斗压力，保留待真人确认的感受。')
  add('trial', '平行推演', '独立试玩', ['audit'], '使用同一组场景种子核对策略、收益和剧情走向。')
  add(
    'rsi',
    '自动进化',
    'AI 制作人 · 主设计师',
    ['trial'],
    '定位薄弱环节，派回设计或美术，复验后选择是否合入。',
  )
  return items
}
// The scheduler, editor, invalidation and import checks all use this topological order.
// Built-in proof dependencies are immutable. Additional waits can point across departments.
export function graph(o: Order): Card[] {
  const items = baseGraph(o)
  if (o.links === undefined) return items
  if (!Array.isArray(o.links) || o.links.length > 36) throw Error('最多可加 36 条制作连线。')
  const byID = new Map(items.map(t => [t.id, t]))
  for (const edge of o.links) {
    const task = byID.get(edge?.to)
    if (!task || !byID.has(edge?.from) || Object.keys(edge).length !== 2)
      throw Error('请连接当前项目中的两个任务。')
    if (edge.from === edge.to) throw Error('同一个任务无法连接自己。')
    if (task.needs.includes(edge.from)) throw Error('这两个任务已经连接。')
    task.needs.push(edge.from)
  }
  const order: Card[] = []
  const seen = new Set<Node>()
  while (order.length < items.length) {
    const next = items.find(t => !seen.has(t.id) && t.needs.every(n => seen.has(n)))
    if (!next) throw Error('这条连线会形成循环，两个任务将互相等待。')
    seen.add(next.id)
    order.push(next)
  }
  return order
}
export function connectionError(o: Order, from: Node, to: Node) {
  try {
    const after = { ...o, links: [...(o.links || []), { from, to }] }
    graph(after)
    const upstream = new Set<Node>([from])
    for (const node of graph(o)) if (node.needs.some(n => upstream.has(n))) upstream.add(node.id)
    if (upstream.has(to)) return '已经存在上游路径，无需重复连接。'
  } catch (e) {
    return (e as Error).message
  }
}
export const description = (d: Design, k: Node, o: Order) => {
  if (arity(k)) return roleOf(d, k) + ' · ' + playbooks[k].loop.join(' → ') + ' · ' + titleOf(d, twist[k])
  switch (k) {
    case 'producer':
      return o.audience + ' · 优先' + axes[o.focus]
    case 'visual':
      return (
        (d.materials?.scene ? '自定义场景' : options.sky[d.sky]) +
        ' · ' +
        options.signal[d.signal] +
        (d.materials?.prop ? ' · 3D 道具' : '') +
        (d.materials?.motion ? ' · 自定义动作' : '') +
        (d.materials?.fx ? ' · 自定义特效' : '')
      )
    case 'narrative':
      return (
        (d.episode ? episodeName(d.episode) + ' · ' : '') +
        options.story[d.story] +
        ' · ' +
        (d.story === 'promise' ? '3 个结局' : d.story === 'aid' ? '2 个结局' : '1 个结局') +
        (doubleShore(d) ? ' · 再战可送信' : '')
      )
    case 'quest':
      return smithOn(d)
        ? '朱弦 · ' + options.cycle[d.cycle] + ' · ' + options.pact[d.pact]
        : '单局过关 · 未开启工坊'
    case 'cast':
      return (
        cast[d.hero] +
        ' · ' +
        d.lines.sender +
        (d.story === 'letter' ? '' : ' · 阿璃') +
        (smithOn(d) ? ' · 朱弦' : '')
      )
    case 'enemies':
      return (d.foe === 'both' ? '烬羽蛾、掠云鳐' : options.foe[d.foe]) + ' · 沉钟鲸'
    case 'sound':
      return (
        (d.materials?.music ? '自定义配乐' : options.music[d.music]) +
        (d.materials?.sfx ? ' · 自定义交互音效' : '') +
        (d.materials?.voice ? ' · 对白配音' : '') +
        ' · 预警与反震提示音'
      )
    case 'mix':
      return (
        (d.voyage ? currents[d.voyage.motion] + ' · ' : '') +
        [d.main, ...d.side].map(k => playbooks[k].short).join(' + ') +
        ' · ' +
        options.cycle[d.cycle] +
        (splitRoad(d) ? ' · 渡口选路' : '')
      )
    case 'map':
      return (
        (d.story === 'letter' ? 5 : 6) +
        Number(splitRoad(d)) +
        ' 段 · ' +
        options.terrain[d.terrain] +
        (d.form === 'bond' && d.side.length ? ' · 双阶段终幕' : '')
      )
    case 'build':
      return '可玩构建 · ' + fingerprint(d).toUpperCase()
    default:
      return graph(o).find(x => x.id === k)!.purpose
  }
}
export const roomsFor = (d: Design) =>
  chapterNames.flatMap((name, i) => {
    if (i === 2 && d.story === 'letter') return []
    const v = roomVerb(d, i),
      enemy = creature(d, i),
      s = course(d, i)
    return [
      {
        name,
        i,
        v,
        enemy,
        goal: playbooks[v].win,
        motion: species[enemy].move,
        platforms: s.tiles.length,
        kind: i === 0 ? '教学' : i === 2 ? '支线' : i === 5 ? '首领' : '主线',
      },
    ]
  })
export const roles = [
  { name: 'AI 制作人', duty: '判断做什么、做给谁、什么情况下应停或返工。' },
  { name: '主游戏设计师', duty: '决定核心循环。让多个玩法通过资源、角色或关卡互相影响。' },
  { name: '独立试玩', duty: '用共用和留出场景验证，寻找单键通关、卡点和体验退步。' },
]
export function defaultExtras(d: Design) {
  return {
    npc: cast[partner(d)],
    patterns: [d.main, ...d.side].map(v => ({ v, advanced: d[twist[v]] === variant[twist[v]] })),
  }
}
