import {
  type Design,
  type Axis,
  type Verb,
  axes,
  options,
  playbooks,
  twist,
  cast,
  difference,
  checkDesign,
  fingerprint,
  withVoyage,
  withWind,
  withSigil,
} from '../tide/design.ts'
import { mediaKinds, slots, type Medium } from '../tide/media.ts'
import { type Approach, approaches } from '../tide/pilot.ts'
import { briefVoyage, currents, maneuvers } from '../tide/voyage.ts'
import { scriptFor } from '../tide/episode.ts'
import { type Line, revise, start, gate, writeEvent } from './line.ts'
import {
  type Node,
  type ProductionTask,
  type Order,
  checkOrder,
  arity,
  description,
  localOrder,
} from './plan.ts'
import { directPatch, optimizeCount } from './conversation.ts'
import { priority, proposalInput, generateLab } from './producer.ts'
import { type AirLab, generateAir, airRevision } from './flightLab.ts'
import { type Lab } from './synthesize.ts'
import { oldWings, installLab, shelveLab, nextGeneration } from './concepts.ts'

export type ModuleKey = Exclude<Node, 'visual' | 'sound' | ProductionTask> | 'code' | 'hud' | Medium
export const moduleNames: Record<ModuleKey, string> = {
  producer: '制作人分派',
  code: '程序与操作响应',
  hud: 'UI 与操作提示',
  mix: '玩法设计',
  box: '关卡白模',
  map: '关卡编排',
  ...slots,
  cast: '主角与 NPC',
  enemies: '小怪与首领',
  narrative: '剧情分支',
  quest: '工坊与成长',
  build: '实机合成',
  audit: '画面验收',
  trial: '平行推演',
  rsi: '持续优化',
  echo: playbooks.echo.name,
  guide: playbooks.guide.name,
  counter: playbooks.counter.name,
  salvage: playbooks.salvage.name,
}
export const isModule = (s: unknown): s is ModuleKey => typeof s === 'string' && Object.hasOwn(moduleNames, s)
export const isMedium = (key: ModuleKey): key is Medium => mediaKinds.includes(key as Medium)
const productionModules: Record<ProductionTask, ModuleKey> = {
  probe: 'trial',
  refine: 'mix',
  scope: 'map',
  code: 'code',
  animate: 'motion',
  tech: 'fx',
  hud: 'hud',
}
export const moduleFor = (k: Node): ModuleKey =>
  k === 'visual'
    ? 'scene'
    : k === 'sound'
      ? 'music'
      : Object.hasOwn(productionModules, k)
        ? productionModules[k as ProductionTask]
        : (k as ModuleKey)
export const nodeFor = (k: ModuleKey): Node =>
  k === 'code'
    ? 'map'
    : k === 'hud'
      ? 'audit'
      : isMedium(k)
        ? k === 'music' || k === 'sfx' || k === 'voice'
          ? 'sound'
          : 'visual'
        : k
export const moduleGroups = {
  设计: ['producer', 'mix', 'box', 'map', 'code', 'hud'],
  美术与动作: ['scene', 'prop', 'cast', 'enemies', 'motion', 'fx'],
  剧情与声音: ['narrative', 'quest', 'music', 'sfx', 'voice'],
  实机与验证: ['build', 'audit', 'trial', 'rsi'],
} satisfies Record<string, ModuleKey[]>
export type NodeKey = Exclude<ModuleKey, Medium>
export type ModeOption = { id: string; label: string; hint: string }
const choice = (id: string, label: string, hint: string) => ({ id, label, hint })
const focusOptions = [
  choice('depth', '玩法深度', '增加需要取舍的策略，让同一关有多种解法'),
  choice('content', '剧情与生态', '丰富支线委托，让 NPC 回应玩家的选择'),
  choice('level', '关卡路线', '增加另一条路线，让关卡有探索空间'),
  choice('loop', '游戏循环', '强化通关后的继承与成长'),
  choice('art', '视觉反馈', '让危险提示和关键交互更容易看清'),
]
const visualChoices = [
  choice('stage', '聚光与预演', '让目标发光，提前显示危险范围'),
  choice('ink', '描边与拍点', '加强角色轮廓和时机提示'),
  choice('plain', '原色合成', '保留原色，简化高亮效果'),
]
const terrainChoices = [
  choice('terrace', '双层路线', '增加高低双径，照顾新手'),
  choice('isles', '断桥浮岛', '用断桥浮岛加大跳跃难度'),
  choice('bank', '平岸通路', '改成平岸，让起步更轻松'),
]
const local: Record<Exclude<NodeKey, Verb>, ModeOption[]> = {
  producer: [choice('auto', '本地制作人', '优先打磨探索路线，面向第一次玩的玩家'), ...focusOptions],
  mix: [
    choice('voyage', '双船编排', '两船反向移动，允许一次交换航道'),
    choice('wind', '风环动作搜索', '助跑储风，在空中冲刺穿过风环'),
    choice('sigil', '星台规则搜索', '用两个石台合作解谜，允许失误补救'),
  ],
  code: [
    choice('gentle', '宽松响应', '给新手更长的判定窗口和更早的预警'),
    choice('normal', '标准节奏', '恢复标准输入时机、受击与节奏'),
    choice('sharp', '严格判定', '缩短判定窗口，压紧敌人行动间隔'),
  ],
  hud: [
    choice('stage', '重点提示', '聚光强调交互目标和危险区域'),
    choice('ink', '高对比描边', '突出轮廓与操作拍点'),
    choice('plain', '精简提示', '减少额外高亮，保留基础提示'),
  ],
  map: terrainChoices,
  box: terrainChoices,
  cast: [
    choice('courier', '信使 · 澄音', '主角换成白发信使，委托人叫星遥'),
    choice('warden', '守潮人 · 夜澜', '主角改成黑发守潮人，委托人叫青禾'),
  ],
  enemies: [
    choice('both', '双敌交替', '飞蛾与云鳐在不同房间交替出现'),
    choice('ray', '掠云鳐', '让云鳐单独登场'),
    choice('moth', '烬羽蛾', '只保留飞蛾作为小怪'),
  ],
  narrative: [
    choice('sequel', '重逢支线', '加入摆渡人支线，让玩家在渡口再次遇见他'),
    choice('promise', '多结局叙事', '加入约定与多结局，求救对白改成「灯还亮着，你能回来吗？」'),
    choice('aid', '救援支线', '增加救援，求救对白改成「桥下还有人，快来帮忙！」'),
  ],
  quest: [
    choice('return', '继承与再挑战', '开启跨局继承，完成无伤委托'),
    choice('forge', '铸铃与留存', '用工坊和追光委托形成成长循环'),
    choice('simple', '单局过关', '改为单局过关，取消工坊和委托'),
  ],
  build: visualChoices,
  audit: visualChoices,
  trial: [
    choice('rookie', '新手与熟练玩家', '让新手和熟练玩家用同一关卡对照试玩'),
    choice('rush', '冒进与稳健', '对比冒进和稳健玩家的表现'),
    choice('spam', '单键通关检查', '测试只按 J 能否过关'),
  ],
  rsi: [choice('auto', '根据描述选择', '优先验证支线是否更丰富，优化一轮'), ...focusOptions],
}
export function nodeOptions(key: NodeKey): ModeOption[] {
  if (arity(key)) {
    const table = options[twist[key]]
    return Object.entries(table).map(([id, label]) => choice(id, label, '调整为' + label))
  }
  return local[key]
}
export function defaultOption(key: NodeKey, d: Design) {
  const all = nodeOptions(key)
  const first =
    key === 'mix'
      ? d.wind
        ? 'wind'
        : d.sigil
          ? 'sigil'
          : 'voyage'
      : key === 'cast'
        ? d.hero === 'warden'
          ? 'courier'
          : 'warden'
        : key === 'map' || key === 'box'
          ? d.terrain === 'terrace'
            ? 'isles'
            : 'terrace'
          : key === 'enemies' && d.foe === 'both'
            ? 'ray'
            : key === 'quest' && d.cycle === 'return'
              ? 'forge'
              : (key === 'build' || key === 'audit' || key === 'hud') && d.signal === 'stage'
                ? 'ink'
                : arity(key)
                  ? all.find(opt => opt.id !== d[twist[key]])?.id
                  : undefined
  return all.find(opt => opt.id === first) || all[0]
}
export type NodeCandidate = {
  key: NodeKey
  base: string
  d: Design
  title: string
  detail: string
  lab?: AirLab | Lab
  order?: Order
  pin?: Axis
  limit?: number
  strategy?: Approach
}
export function snapshot(p: Line) {
  return p.id + '-' + fingerprint(p.d) + '-' + p.versions.length + '-' + p.events[0]?.time
}
const alias = (text: string) =>
  text.match(
    /(?:委托人|NPC|联系人|发信人|来信人|寄信人)(?:改名为?|叫做?|名字叫|名为|改为|换成|改成|叫|是)\s*[「“"]?([\u4e00-\u9fffA-Za-z0-9]{1,10})/i,
  )?.[1]
const quote = (text: string) =>
  text.match(/(?:对白|台词|求救|委托|结语|告别)[^「“"]{0,8}[「“"]([^「」“”"]{1,92})[」”"]/)?.[1]
function describe(d: Design, key: NodeKey) {
  if (key === 'mix')
    return d.voyage
      ? currents[d.voyage.motion] + ' · ' + maneuvers[d.voyage.special]
      : d.wind?.name || d.sigil?.name || playbooks[d.main].name
  if (key === 'cast') return cast[d.hero] + ' · ' + d.lines.sender
  if (key === 'narrative') return d.episode?.title || options.story[d.story]
  if (key === 'enemies') return options.foe[d.foe]
  if (key === 'quest') return options.cycle[d.cycle] + ' · ' + options.pact[d.pact]
  if (key === 'box' || key === 'map')
    return options.terrain[d.terrain] + ' · ' + options.difficulty[d.difficulty]
  if (key === 'code') return options.difficulty[d.difficulty] + ' · 操作与判定'
  if (key === 'audit' || key === 'build' || key === 'hud') return options.signal[d.signal]
  return moduleNames[key]
}

export function onlineRequest(p: Line, key: NodeKey, text: string) {
  const brief = (moduleNames[key] + '。' + text).slice(0, 600)
  return { ...p.q, brief, focus: 'auto' as const }
}
export const supportsProducer = (k: NodeKey) => !['mix', 'rsi', 'trial'].includes(k)
export async function nodeCandidate(
  p: Line,
  key: NodeKey,
  mode: string,
  text: string,
  signal: AbortSignal,
  online?: Order,
): Promise<NodeCandidate> {
  signal.throwIfAborted()
  const base = snapshot(p)
  const draft = { ...p.d }
  const s = text.trim()
  if (!s || s.length > 600) throw Error('请用 1 至 600 字描述想改的地方。')
  const result = (title: string, detail: string): NodeCandidate => ({ base, key, d: draft, title, detail })
  if (online) {
    if (mode !== 'online' || !supportsProducer(key)) throw Error('当前节点不能使用该模型。')
    checkOrder(online, onlineRequest(p, key, s))
  } else if (!nodeOptions(key).some(o => o.id === mode)) throw Error('请选择当前模块的生成方式。')
  if (key === 'producer') {
    const order = online || localOrder(onlineRequest(p, key, s))
    const focus = online ? order.focus : mode === 'auto' ? priority(s) || order.focus : (mode as Axis)
    const goal = online ? order.goal : s.slice(0, 240)
    return {
      ...result(order.audience + ' · ' + axes[focus], goal),
      order: { ...p.order, focus, goal, audience: order.audience },
    }
  }
  if (key === 'rsi') {
    const pin =
        mode === 'auto'
          ? priority(s) || (/支线|委托|生态/.test(s) ? 'content' : p.order.focus)
          : (mode as Axis),
      limit = p.q.mode === 'auto' ? optimizeCount(s) : 1
    return {
      ...result(axes[pin] + ' · ' + limit + ' 轮', '每轮比较候选与原版，未通过复验则保留原版。'),
      pin,
      limit,
    }
  }
  if (key === 'trial') {
    const strategy: Approach = /单键|只按/.test(s)
      ? 'spam'
      : /冒进/.test(s)
        ? 'rush'
        : /新手|慢反应/.test(s)
          ? 'rookie'
          : /直达|速通/.test(s)
            ? 'sprinter'
            : (mode as Approach)
    return {
      ...result(approaches[strategy] + ' × ' + approaches.keeper, '同一关卡，固定种子，双路脚本试玩。'),
      strategy,
    }
  }
  const seed = briefVoyage(s + '-' + nextGeneration(p) + '-' + p.versions.length).seed
  let lab: AirLab | Lab | undefined
  let d = draft
  if (key === 'mix') {
    if (mode === 'voyage') d = withVoyage(d, briefVoyage(s))
    if (mode === 'wind') {
      const parent = p.d.wind
      const group = await generateAir(
        {
          aim: [],
          brief: s,
          seed,
          generation: nextGeneration(p),
          intent: airRevision(s, p.air?.intent, parent),
          parent,
          exclude: oldWings(p),
          same: false,
        },
        signal,
      )
      lab = group
      d = withWind(d, group.options[0])
    }
    if (mode === 'sigil') {
      const group = await generateLab(proposalInput(s, seed, p, p.d.sigil), p, signal)
      lab = group
      d = withSigil(d, group.options[0])
    }
  } else if (arity(key)) {
    const field = twist[key]
    Object.assign(d, { [field]: online?.design[field] ?? mode })
  } else if (key === 'code') {
    d.difficulty =
      online?.design.difficulty ??
      (/新手|宽松|放慢|更长/.test(s)
        ? 'gentle'
        : /严格|加快|缩短|压紧/.test(s)
          ? 'sharp'
          : /标准/.test(s)
            ? 'normal'
            : (mode as Design['difficulty']))
  } else if (key === 'box' || key === 'map') {
    const simple = directPatch(p, '改成' + s)
    d.terrain =
      online?.design.terrain ??
      (/浮岛|断桥/.test(s)
        ? 'isles'
        : /双径|双层|高低|高台/.test(s)
          ? 'terrace'
          : /平岸|平路/.test(s)
            ? 'bank'
            : (mode as Design['terrain']))
    d.difficulty =
      online?.design.difficulty ??
      (/降低|放慢|轻松|新手|容易|简单/.test(s)
        ? 'gentle'
        : /困难|硬核|增加难度|加大|提高|紧张/.test(s)
          ? 'sharp'
          : /标准|正常/.test(s)
            ? 'normal'
            : (simple?.d.difficulty ?? d.difficulty))
    // The twin-boat course is generated from this seed. Its maneuver rules stay fixed.
    if (d.voyage && /航道|双船|灯位|水道|船道|海图/.test(s)) d.voyage = { ...d.voyage, seed }
  } else if (key === 'cast') {
    d.hero =
      online?.design.hero ??
      (/男主|守潮|黑发/.test(s) ? 'warden' : /女主|信使|白发/.test(s) ? 'courier' : (mode as Design['hero']))
    if (!online && /只改|只换|仅改|保留主角/.test(s) && alias(s)) d.hero = p.d.hero
    d.lines = { ...d.lines, sender: online?.design.lines.sender ?? alias(s) ?? d.lines.sender }
  } else if (key === 'enemies') {
    d.foe =
      online?.design.foe ??
      (/交替|都要|两种/.test(s)
        ? 'both'
        : /云鳐/.test(s)
          ? 'ray'
          : /蛾/.test(s)
            ? 'moth'
            : (mode as Design['foe']))
  } else if (key === 'quest') {
    d.cycle =
      online?.design.cycle ??
      (/继承|再挑战|跨局/.test(s)
        ? 'return'
        : /单局过关|去掉工坊/.test(s)
          ? 'simple'
          : (mode as Design['cycle']))
    d.pact =
      online?.design.pact ??
      (d.cycle === 'simple' || /取消委托|关闭委托/.test(s) ? 'off' : /无伤/.test(s) ? 'clean' : 'light')
  } else if (key === 'narrative') {
    const line = quote(s)
    const scripted = scriptFor(d, s)
    d.story = online?.design.story ?? (mode === 'promise' || /多结局/.test(s) ? 'promise' : 'aid')
    d.lines = online
      ? { ...online.design.lines, sender: d.lines.sender }
      : { ...scripted.lines, ...(line ? (/告别|结语/.test(s) ? { farewell: line } : { ask: line }) : {}) }
    if (mode === 'sequel') {
      d.episode = {
        ...scripted.episode,
        sequel: true,
        ...(alias(s) ? { npc: alias(s)! } : {}),
        ...(line ? { ask: line } : {}),
      }
    } else if (/移除支线|去掉支线/.test(s)) delete d.episode
  } else {
    d.signal =
      online?.design.signal ??
      (/描边|拍点|高对比/.test(s)
        ? 'ink'
        : /原色|本色|精简|减少额外/.test(s)
          ? 'plain'
          : /聚光|发光|预警/.test(s)
            ? 'stage'
            : (mode as Design['signal']))
  }
  signal.throwIfAborted()
  checkDesign(d)
  const changes = difference(p.d, d)
  if (!changes.length) throw Error('和当前方案一致。可以换一种生成方式或修改描述。')
  if (changes.some(x => p.locks.includes(x.key))) throw Error('改动包含已锁定的设计，请先在详细编辑中解锁。')
  const detail =
    key === 'narrative'
      ? mode === 'sequel'
        ? d.episode?.ask
        : /告别|结语/.test(s)
          ? d.lines.farewell
          : d.lines.ask
      : key === 'mix' && lab
        ? '已验证 ' + lab.options.length + ' 套方案，应用后可在玩法设计中切换。'
        : changes.map(x => x.label + '　' + x.from + ' → ' + x.to).join(' · ')
  return { base, key, d, title: describe(d, key), detail: detail || description(d, key, p.order), lab }
}
export function commitCandidate(p: Line, c: NodeCandidate) {
  if (snapshot(p) !== c.base) throw Error('项目已更新，请重新生成预览。')
  if (p.job) throw Error('制作中，请稍后再应用。')
  if (c.pin) return start(p, { kind: 'study', limit: c.limit, pin: c.pin })
  if (c.order) {
    const q = { ...p.q, focus: c.order.focus }
    checkOrder(c.order, q)
    const deliveries = { ...p.deliveries }
    if (deliveries.producer)
      deliveries.producer = {
        ...deliveries.producer,
        text: description(p.d, 'producer', c.order),
        at: Date.now(),
      }
    return writeEvent({ ...p, q, order: c.order, deliveries }, ['producer'], '调整制作目标', c.title)
  }
  if (c.strategy) return p
  const line = revise(p, c.d)
  const revised = c.lab ? installLab(line, c.lab) : c.key === 'mix' ? shelveLab(line) : line
  return p.q.mode === 'pro' || gate(revised)
    ? revised
    : start(revised, { kind: 'produce', limit: 1, buildOnly: true })
}
