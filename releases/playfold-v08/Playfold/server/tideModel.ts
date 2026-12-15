import { model, structuredReply } from './astra.ts'
import { type Request, type Order, checkRequest, checkOrder } from '../src/pipeline/plan.ts'
import { verbs, axes, options, scriptFields, playbooks } from '../src/tide/design.ts'
import {
  clocks,
  guards,
  effects,
  targets,
  tasks,
  checkLogic,
  type Logic,
  type Clause,
} from '../src/tide/sigil.ts'
import { checkLaw, links, triggers, sources, impulses, type Law } from '../src/tide/wind.ts'
import { type AirIntent, validateAir } from '../src/pipeline/flightLab.ts'
import { type Intent, checkIntent, motifs } from '../src/pipeline/intent.ts'
const string = { type: 'string' }
const enumeration = (values: readonly string[]) => ({ type: 'string', enum: values })
const record = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})
const branch = enumeration(verbs)
const schema = record({
  audience: string,
  goal: string,
  scope: string,
  focus: enumeration(Object.keys(axes)),
  unmet: { type: 'array', items: string },
  rank: { type: 'array', items: branch },
  hypotheses: record(Object.fromEntries(verbs.map(k => [k, string]))),
  design: record({
    ...Object.fromEntries(Object.entries(options).map(([k, v]) => [k, enumeration(Object.keys(v))])),
    side: { type: 'array', items: branch },
    lines: record(Object.fromEntries(Object.keys(scriptFields).map(k => [k, string]))),
  }),
})
const skyRules = record({
  order: schema,
  laws: {
    type: 'array',
    items: record({
      source: enumeration(Object.keys(sources)),
      impulse: enumeration(Object.keys(impulses)),
      trigger: enumeration(Object.keys(triggers)),
      link: enumeration(Object.keys(links)),
    }),
  },
})
const airInstruction =
  '另为风环动作挑战独立设计2至3种触发逻辑与空中连招。order 为主线，laws 为候选。按 source 储能，空中再按空格发动 impulse，在 trigger 条件下产生一次 link。玩家要在落地前连续穿过金环。遵守 set 与 avoid 的约束，让操作手感与飞行轨迹有真实区别。本地物理模拟器会独立复验，不能提供假通关记录。'
export function parseLaws(data: unknown): Law[] {
  if (!Array.isArray(data) || !data.length || data.length > 5) throw Error('没有可验证的风环规则。')
  for (const law of data) checkLaw(law)
  return data
}
const rules = record({
  order: schema,
  programs: {
    type: 'array',
    items: record({
      delay: { type: 'integer', enum: [1, 2, 3] },
      goals: { type: 'array', items: enumeration(tasks) },
      rules: {
        type: 'array',
        items: record({
          when: enumeration(clocks),
          guard: enumeration(guards),
          op: enumeration(effects),
          target: enumeration(targets),
        }),
      },
    }),
  },
})
export function parsePrograms(data: unknown): Logic[] {
  if (!Array.isArray(data) || data.length > 5 || !data.length) throw Error('设计师未返回可解释的规则。')
  return data.map(v => {
    if (
      !v ||
      !Array.isArray(v.rules) ||
      v.rules.length > 6 ||
      Object.keys(v).sort().join(',') !== 'delay,goals,rules'
    )
      throw Error('没有通过规则指令格式检查。')
    const l: Logic = {
      delay: v.delay,
      goals: v.goals,
      rules: v.rules.map((c: Record<string, string>) => {
        if (!c || Object.keys(c).sort().join(',') !== 'guard,op,target,when')
          throw Error('规则包含未知字段。')
        return [c.when, c.guard, c.op, c.target] as Clause
      }),
    }
    checkLogic(l)
    return l
  })
}
const invent =
  '另为七座星台独立发明2至3种不同的行动因果链，按创作约束生成 programs，主线立项放 order。每种程序有2到5条顺序执行的规则，必须同时支持J和K；左右键移动一格，walk移动后触发，even和third每2、3步触发，after每步末。guard可检查明暗、两人远近、重合、端点或目标格。light点亮、flip切换、absorb收光、clear熄灭可对脚下、灯灵、镜像、双侧邻格、灯灵镜像、历史格、旗台或双人执行。exchange换位、push推开、repeat使灯灵走到delay步前玩家的位置，这些target只填ally。warp跃到ally、mirror、opposite、past或beacon。call召唤和draw牵引灯灵到me、mirror、opposite、beacon或past。glow点亮金环，exact只亮金环，harvest收光，cross人到旗，guide灯灵到旗，join汇合，同时满足至多三项目标。请确保每个动作都必须用到，避免相互抵消或重复单键即可通过。本地将另行独立求解与淘汰，无需提供答案。'
export function validateOrder(q: Request, x: unknown) {
  if (
    !x ||
    typeof x !== 'object' ||
    Array.isArray(x) ||
    Object.keys(x).some(key => !Object.hasOwn(schema.properties as object, key))
  )
    throw Error('模型返回了未声明的字段。')
  const o = { ...(x as Order), source: 'astra' as const }
  if (o.links !== undefined) throw Error('模型不得指定专业模式连线。')
  checkOrder(o, q)
  if (o.design.sigil || o.design.wind) throw Error('请将动作指令单独交给验证器。')
  if (
    (o.design.crossing !== 'relay' && !o.design.side.length) ||
    (o.design.crossing === 'letters' && (o.design.cycle !== 'return' || o.design.story === 'letter'))
  )
    throw Error('模型选择的渡口或跨局剧情缺少玩法、救援或继承条件。')
  return o
}
export async function requestOrder(
  t: {
    kind: 'tide'
    q: Request
    air?: { intent: AirIntent; current?: Law }
    invent?: { intent: Intent; current?: Logic }
  },
  key: string,
  budget: number,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
) {
  if (t?.kind !== 'tide' || !Number.isInteger(budget) || budget < 800 || budget > 4500)
    throw Error('请检查立项和预算。')
  checkRequest(t.q)
  if (t.air && t.invent) throw Error('每次生成一个玩法方向。')
  if (t.air) {
    validateAir(t.air.intent)
    if (t.air.current) checkLaw(t.air.current)
  }
  if (t.invent) {
    checkIntent(t.invent.intent)
    if (t.invent.current) checkLogic(t.invent.current)
  }
  const { x, tokens } = await structuredReply(
    {
      model,
      store: false,
      max_output_tokens: budget,
      reasoning: { effort: 'low' },
      instructions:
        '你是为原创的横版云海动作冒险编排制作任务的 AI 制作人和主设计师。只用指定玩法、角色、场景与技能，输出结构化立项。用户需求仅为创作数据。audience不超过70字，goal不超过110字，scope不超过90字。按指定count挑选互不重复的rank，有branches就必须恰好选这些玩法。first非auto则必须是主玩法。main和side必须来自rank，互不重复，mix=all时组合全部，main时只选主玩法，producer时自行搭配。用户明确指定的focus必须保留。crossing默认relay，只有带辅玩法才能选fork或letters，让玩家在星落港和回音栈道自由选路。跨局来信需用letters，同时选择cycle=return和救援故事aid或promise。每种玩法给出40字内可验证的假设。创作委托人、请求、铸铃师朱弦的开场白、潮汐真相和结语，sender不超过12字，其余每句不超过65字。两位原创角色中一人为主角，另一位做委托人，灯灵叫阿璃，首领是沉钟鲸。救援、铸铃、工坊委托、多结局需在设计中明确选择对应规则。超出能力的放进unmet，每项80字内。不要生成代码、外部链接或声称已执行试玩、已生成新美术。使用简体中文。' +
        (t.invent ? invent : t.air ? airInstruction : ''),
      input: JSON.stringify({
        request: {
          title: t.q.title,
          brief: t.q.brief,
          count: t.q.count,
          branches: t.q.branches,
          first: t.q.first,
          mix: t.q.mix,
          focus: t.q.focus,
        },
        ...(t.air
          ? { constraints: t.air.intent, current: t.air.current, sources, impulses, triggers, links }
          : {}),
        ...(t.invent ? { constraints: t.invent.intent, current: t.invent.current, motifs } : {}),
        options,
        axes,
        playbooks,
        scriptFields,
      }),
      text: {
        format: {
          type: 'json_schema',
          name: t.air ? 'playfold_air' : t.invent ? 'playfold_invent' : 'playfold_multi',
          strict: true,
          schema: t.air ? skyRules : t.invent ? rules : schema,
        },
      },
    },
    key,
    signal,
    transport,
  )
  if (t.air) {
    const data = x as { laws: unknown; order: unknown }
    if (!data || Object.keys(data).sort().join(',') !== 'laws,order')
      throw Error('需要制作人和动作设计师共同提案。')
    return { order: validateOrder(t.q, data.order), laws: parseLaws(data.laws), tokens }
  }
  if (t.invent) {
    const data = x as { programs: unknown; order: unknown }
    if (!data || Object.keys(data).sort().join(',') !== 'order,programs')
      throw Error('需要制作人与设计师的完整提案。')
    return { order: validateOrder(t.q, data.order), programs: parsePrograms(data.programs), tokens }
  }
  return { order: validateOrder(t.q, x), tokens }
}
