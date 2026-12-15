import {
  type Weave,
  checkWeave,
  weaveKey,
  clauseFor,
  clauseName,
  following,
  invertLight,
  invoke,
} from './weave.ts'
// Two linked boats. Each step consumes a real input in the same game clock as the action rooms.
// The generator and the game share transitions, but the pilot still has to issue each input.
export const currents = {
  mirror: '镜海双航',
  delay: '昨日之舟',
  relay: '双城接力',
} as const
export const maneuvers = { exchange: '交换航道', fold: '两船翻转', pivot: '右船转向' }
export type Voyage = {
  weave?: Weave
  grace?: true
  motion: keyof typeof currents
  special: keyof typeof maneuvers
  seed: number
}
export type Helms = '<' | '>' | 'J' | 'K' | 'F'
export const steer: Helms[] = ['<', '>', 'J', 'K']
const woven: Helms[] = [...steer, 'F']
export const controlsFor = (v: Voyage) => (v.weave ? woven : steer)
export type Route = {
  lanes: [number, number]
  origin?: [number, number]
  alternate?: true
  deflected?: true
  wake: number
  amber: number
  jade: number
  used: number
  keys: string
}
export type Sea = { config: Voyage; phase: number; goal: number; cells: string[]; solutions: Route[] }
export type VoyagePlay = {
  sea: Sea
  history: Route[]
  changed: number
  blocked: string
  retries: number
  won: boolean
}
export type Passage = {
  room: number
  keys: string
  reward: 'shield' | 'dust'
  amber: number
  jade: number
  used: number
  retries: number
}
const ruleText = {
  mirror: '两船反向横移',
  delay: '右船重复左船上一步',
  relay: '先左船，随后轮流操舵',
}
export const voyageText = (v: Voyage) => ruleText[v.motion] + ' · K ' + maneuvers[v.special]
export const helmKey = (c: string) => (c === '<' ? '←' : c === '>' ? '→' : c)
export const voyageKey = (v: Voyage) =>
  [v.motion, v.special, v.seed].join('/') +
  (v.grace ? '/echo-grace' : '') +
  (v.weave ? '/f1/' + weaveKey(v.weave) : '')
export const namesVoyage = (s: string) =>
  /双船|双舟|双轨|镜海双航|昨日之舟|双城接力|双航|两艘|两条船|时空协作|跨时空|平行时空|同步航行|操舵/.test(s)
export const reinvention = (s: string) =>
  /颠覆|突破性|玩法.{0,5}(?:有突破|更突破)|完全不同的(?:核心)?玩法|(?:换|重构|重做|打破)(?:一?个|一?种|一?套|掉)?(?:全新|不同)?(?:的)?核心(?:玩法|循环|机制)/.test(
    s,
  )
export const keepMechanic = (s: string) =>
  /(?:不要|不想|别|暂不|先不|不用|禁止|无需|不需要)(?:再|去)?(?:改|换|调整|重做|重构|优化|动|打破).{0,6}(?:玩法|循环|机制|双船|双航|操作|规则)/.test(
    s.replace(/\s+/g, ''),
  )
export const wantsVoyage = (s: string) => {
  if (
    keepMechanic(s) ||
    /(?:不要|取消|移除|去掉|不想要|不需要|不用|不做|不加|别加)\s*(?:双船|双舟|双轨|双城|双航|双线|新玩法)/.test(
      s,
    )
  )
    return false
  return namesVoyage(s) || (reinvention(s) && !/风环|空中|滑翔|跑酷|星台|灯灵|点灯/.test(s))
}
export function checkVoyage(v: Voyage) {
  if (
    !v ||
    typeof v.motion !== 'string' ||
    typeof v.special !== 'string' ||
    !Object.hasOwn(currents, v.motion) ||
    !Object.hasOwn(maneuvers, v.special) ||
    (Object.hasOwn(v, 'grace') && v.grace !== true) ||
    Object.keys(v).length !== 3 + Number(v.grace === true) + Number(Object.hasOwn(v, 'weave')) ||
    !Number.isSafeInteger(v.seed) ||
    v.seed < 0 ||
    v.seed > 0xffffffff
  )
    throw Error('双航规则不完整。')
  if (Object.hasOwn(v, 'weave')) checkWeave(v.weave!)
}
export function briefVoyage(brief: string): Voyage {
  let seed = 11717
  for (const ch of brief) seed = Math.imul(seed ^ ch.codePointAt(0)!, 16777619) >>> 0
  const motion = /昨日|记忆|重复|延时|延迟|慢一|上一步|时空/.test(brief)
    ? 'delay'
    : /接力|交替|轮流/.test(brief)
      ? 'relay'
      : 'mirror'
  const special = /转向|偏航/.test(brief)
    ? 'pivot'
    : /翻转/.test(brief)
      ? 'fold'
      : /交换|换位/.test(brief)
        ? 'exchange'
        : motion === 'mirror'
          ? 'pivot'
          : motion === 'delay'
            ? 'exchange'
            : 'fold'
  seed = seed % 4294967292
  seed = seed - (seed % 3) + Object.keys(currents).indexOf(motion)
  return { seed, motion, special }
}
export function voyageOptions(v: Voyage): Voyage[] {
  const motions = Object.keys(currents) as Voyage['motion'][]
  const first = v.seed % 3
  return [...motions.slice(first), ...motions.slice(0, first)].map(motion =>
    motion === v.motion
      ? v
      : {
          seed: v.seed,
          ...(v.grace ? { grace: true as const } : {}),
          motion,
          special: motion === 'mirror' ? 'pivot' : motion === 'delay' ? 'exchange' : 'fold',
        },
  )
}
export const initialRoute = (): Route => ({ lanes: [1, 1], wake: 0, amber: 0, jade: 0, used: 0, keys: '' })
export const payout = (r: Route) => (r.amber > r.jade ? 'dust' : 'shield')
export const fee = (phase: number) => (phase === 2 ? 2 : 1)
function hits(row: string, lanes: [number, number]) {
  return row[lanes[0]] === '#' || row[lanes[1] + 3] === '#'
}
export function reefAt(sea: Sea, r: Route, w: Weave) {
  const i = r.keys.length
  if (i >= sea.cells.length) return false
  const next = invoke(clauseFor(w, r), r, sea.cells.length - i, fee(sea.phase) - r.used)
  return typeof next !== 'string' && hits(sea.cells[i], next)
}
export function sail(sea: Sea, r: Route, key: Helms): Route | string {
  const i = r.keys.length
  if (i >= sea.cells.length) return '已抵达终点'
  const delta = key === '<' ? -1 : key === '>' ? 1 : 0
  let [x, y] = r.lanes
  const { motion, special, weave } = sea.config
  const tide = following(weave, r)
  if (tide === 'recall' && r.origin) [x, y] = r.origin
  if (tide === 'cross') [x, y] = [y, x]
  let rule = key === 'F' && weave ? clauseFor(weave, r) : undefined
  if (key === 'F') {
    if (!rule) return '本版没有联动'
    let next = invoke(rule, r, sea.cells.length - i, fee(sea.phase) - r.used)
    if (typeof next === 'string') return next
    if (weave?.reef && hits(sea.cells[i], next)) {
      const rescue = invoke(weave.reef, r, sea.cells.length - i, fee(sea.phase) - r.used)
      if (typeof rescue !== 'string' && !hits(sea.cells[i], rescue)) {
        next = rescue
        rule = weave.reef
      }
    }
    ;[x, y] = next
  } else if (key === 'K') {
    if (r.used === fee(sea.phase)) return '本段绝招已用完'
    if (special === 'exchange') [x, y] = [y, x]
    else if (special === 'fold') {
      x = 2 - x
      y = 2 - y
    } else y = (y + 1) % 3
    if (x === r.lanes[0] && y === r.lanes[1]) return '此时变轨无效，按 J 直行'
  } else if (tide === 'tow') {
    x += delta
    y += delta
  } else if (motion === 'relay') {
    if (i % 2 === 0) x += delta
    else y += delta
  } else {
    x += delta
    y += motion === 'mirror' ? -delta : r.wake
  }
  if (tide === 'orbit') {
    x = (x + 3) % 3
    y = (y + 3) % 3
  }
  if (x < 0 || x > 2 || y < 0 || y > 2) return '船将驶出航道'
  const row = sea.cells[i],
    a = tide === 'prism' ? invertLight(row[x]) : row[x],
    b = tide === 'prism' ? invertLight(row[y + 3]) : row[y + 3]
  if (tide !== 'veil' && (a === '#' || b === '#')) return (a === '#' ? '左' : '右') + '船将触礁，换一条路'
  const amber = r.amber + Number(a === 'a') + Number(b === 'a'),
    jade = r.jade + Number(a === 'j') + Number(b === 'j')
  if (i === sea.cells.length - 1 && amber + jade < sea.goal) return '灯火不够，按 L 撤回上一步'
  return {
    ...(rule?.tide === 'recall' ? { origin: r.lanes } : {}),
    ...(rule && rule === weave?.reef
      ? { deflected: true as const }
      : rule && rule === weave?.otherwise
        ? { alternate: true as const }
        : {}),
    lanes: [x, y],
    wake: delta,
    amber,
    jade,
    used: r.used + Number(key === 'K' || key === 'F'),
    keys: r.keys + key,
  }
}
function solve(sea: Sea, route: Route) {
  if (route.keys.length === sea.cells.length) {
    sea.solutions.push(route)
    return
  }
  for (const k of controlsFor(sea.config)) {
    const next = sail(sea, route, k)
    if (typeof next !== 'string') solve(sea, next)
  }
}
// Verified across every motion and maneuver. Re-solve the fallback with the same
// transitions as a generated chart so a future rule change cannot bypass checks.
export function tutorial(config: Voyage, phase: number) {
  checkVoyage(config)
  const cells = [
    ['j..aj.', '.a.a.a', '.#jaaj'],
    ['#j.j.j', 'a..aja', 'j..##j', '#aj.aj'],
    ['aaj.aj', '...jaj', '...jj.', '#a.a#j', '.j.j.a'],
  ][phase]
  if (!cells) throw Error('未知航段。')
  const map: Sea = { config, phase, cells, goal: phase + 2, solutions: [] }
  solve(map, initialRoute())
  if (!map.solutions.length) throw Error('双航没有找到可行路线。')
  return map
}
export function plainVoyage(v: Voyage): Voyage {
  if (!v.weave) return v
  const plain = { ...v }
  delete plain.weave
  return plain
}
export const isolatedWeave = (a: Voyage, b: Voyage) =>
  !!(a.weave || b.weave) &&
  voyageKey(plainVoyage(a)) === voyageKey(plainVoyage(b)) &&
  voyageKey(a) !== voyageKey(b)
// Solve against the exact parent chart. Rule search must never get a different board
// by changing the map generator's rejection sampling or its stopping condition.
export function withWeave(sea: Sea, w: Weave): Sea {
  checkWeave(w)
  const variant: Sea = { ...sea, config: { ...sea.config, weave: w }, solutions: [] }
  solve(variant, initialRoute())
  return variant
}
const memo = new Map<string, Sea>()
export function chart(config: Voyage, phase: number, lap = 0): Sea {
  checkVoyage(config)
  if (!Number.isInteger(phase) || phase < 0 || phase > 2) throw Error('未知航段。')
  const key = [voyageKey(config), phase, lap].join('-')
  const known = memo.get(key)
  if (known) return known
  if (config.weave) {
    const map = withWeave(chart(plainVoyage(config), phase, lap), config.weave)
    if (memo.size >= 384) memo.delete(memo.keys().next().value!)
    memo.set(key, map)
    return map
  }
  let seed =
    (config.seed +
      phase * 51551 +
      lap * 8233 +
      1021 +
      Object.keys(currents).indexOf(config.motion) * 5227) >>>
    0
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // Generate per steering law. All three specials must have meaningful choices
  // on the same geometry, so a control can isolate K without moving a light.
  const rules = Object.keys(maneuvers).map(special => ({ ...config, special: special as Voyage['special'] }))
  const count = 3 + phase
  let best: Sea[] | undefined,
    score = -1
  for (let n = 0; n < 90; n++) {
    const cells = Array.from({ length: count }, () =>
      Array.from({ length: 6 }, () => {
        const r = next()
        return r < 0.15 ? '#' : r < 0.38 ? 'a' : r < 0.61 ? 'j' : '.'
      }).join(''),
    )
    const batch: Sea[] = []
    let quality = 0
    for (const v of rules) {
      const sea: Sea = { config: v, phase, cells, goal: phase + 2, solutions: [] }
      solve(sea, initialRoute())
      const answers = sea.solutions
      if (
        !answers.length ||
        answers.some(a => new Set(a.keys).size === 1) ||
        new Set(answers.map(a => a.keys[0])).size < 2 ||
        new Set(answers.map(payout)).size !== 2 ||
        !answers.some(x => x.used) ||
        !answers.some(x => !x.used)
      )
        break
      batch.push(sea)
      quality += Number(answers.length >= 3 && answers.length < 32)
    }
    if (batch.length !== rules.length) continue
    if (quality > score) {
      best = batch
      score = quality
    }
    if (score === 3) break
  }
  for (const map of best || rules.map(v => tutorial(v, phase))) {
    if (memo.size >= 384) memo.delete(memo.keys().next().value!)
    memo.set([voyageKey(map.config), phase, lap].join('-'), map)
  }
  return memo.get(key)!
}
export function voyageStudy(v: Voyage) {
  const maps = [0, 1, 2].map(i => chart(v, i))
  let routes = 0,
    openings = 0,
    divisions = 0,
    recover = 0,
    swerves = 0,
    special = 0
  for (const sea of maps) {
    const valid = new Set(sea.solutions.map(s => s.keys))
    routes += valid.size
    openings += new Set(sea.solutions.map(s => s.keys[0])).size
    divisions += Number(new Set(sea.solutions.map(payout)).size === 2)
    special += sea.solutions.filter(s => s.used > 0).length
    const prefixes = new Set<string>()
    for (const s of sea.solutions) for (let i = 0; i <= s.keys.length; i++) prefixes.add(s.keys.slice(0, i))
    // One deliberate deviation from a known solution. Count it as recoverable
    // only when there is still a route to port without undo or reset.
    for (const s of sea.solutions)
      for (let i = 0; i < s.keys.length; i++)
        for (const k of steer) {
          if (k === s.keys[i]) continue
          swerves++
          if (prefixes.has(s.keys.slice(0, i) + k)) recover++
        }
  }
  return {
    routes,
    openings,
    divisions,
    recover,
    swerves,
    special,
    rate: Math.round((100 * recover) / swerves),
  }
}
export const sameSea = (a: Voyage, b: Voyage) =>
  [0, 1, 2].every(i => chart(a, i).cells.join('') === chart(b, i).cells.join(''))
export function launch(v: Voyage, phase: number, t: number, lap = 0): VoyagePlay {
  return {
    sea: chart(v, phase, lap),
    changed: t,
    history: [initialRoute()],
    blocked: '',
    retries: 0,
    won: false,
  }
}
export const bow = (p: VoyagePlay) => p.history[p.history.length - 1]
export const courseHint = (p: VoyagePlay) =>
  p.sea.solutions.find(s => s.keys.startsWith(bow(p).keys))?.keys[bow(p).keys.length]
export function helm(p: VoyagePlay, key: Helms | 'undo' | 'reset', t: number) {
  if (p.won) return
  if (key === 'undo' || key === 'reset') {
    p.history.length = key === 'reset' ? 1 : Math.max(1, p.history.length - 1)
    p.blocked = ''
    p.retries++
  } else {
    const r = sail(p.sea, bow(p), key)
    if (typeof r === 'string') {
      p.blocked = r
      p.retries++
      p.changed = t
      return
    }
    p.history.push(r)
    p.won = r.keys.length === p.sea.cells.length
    p.blocked = !p.won && !courseHint(p) ? '此路无法集齐灯火，按 L 撤回' : ''
  }
  p.changed = t
}
export function passage(p: VoyagePlay): Passage {
  const { keys, jade, amber, used } = bow(p)
  return { room: p.sea.phase, keys, jade, amber, used, retries: p.retries, reward: payout(bow(p)) }
}
export function steerPlan(p: VoyagePlay, gold: boolean) {
  const list = p.sea.solutions
  const options = list.filter(s => payout(s) === (gold ? 'dust' : 'shield'))
  const selected = options.length ? options : list
  return selected.reduce((a, b) => ((gold ? a.amber < b.amber : a.jade < b.jade) ? b : a))
}
export function voyageTip(p: VoyagePlay, t: number, independent = false) {
  const r = bow(p),
    next = independent ? undefined : courseHint(p)
  if (p.won)
    return payout(r) === 'dust'
      ? '金灯占优 · 获得星砂'
      : p.sea.phase === 0 && p.sea.config.grace
        ? '青灯守护 · 首印超时可续 2 秒'
        : '青灯守护 · 获得护幕'
  if (p.blocked && t - p.changed < 120) return p.blocked
  if (!independent && !next) return '按 L 撤回，寻找另一条航线'
  if (next && (t - p.changed > 300 || p.retries >= 3))
    return '可按 ' + helmKey(next) + ' 继续。按 L 撤回，空格重置'
  if (p.sea.phase === 0 && p.sea.config.grace)
    return '避开红礁，收集 ' + p.sea.goal + ' 盏灯。金多得星砂，否则首印可续 2 秒'
  return '避开红礁，收集 ' + p.sea.goal + ' 盏灯。金多得星砂，否则获护幕'
}
export function weaveHint(p: VoyagePlay) {
  const w = p.sea.config.weave
  if (!w || p.won) return ''
  const r = bow(p)
  const tide = following(w, r)
  if (tide !== 'calm')
    return {
      prism: '金青已互换',
      tow: '方向键同向操舵',
      veil: '本步可穿礁',
      orbit: '本步出界绕回',
      recall: '回原道再操舵',
      cross: '先互换两船航道',
    }[tide]
  const move = sail(p.sea, r, 'F')
  if (typeof move !== 'string' && move.deflected) return 'F 自动避礁 · 可发动'
  return (
    'F ' + clauseName(!r.keys ? w : clauseFor(w, r)) + ' · ' + (typeof move === 'string' ? move : '可发动')
  )
}
export const seaStatus = (p: VoyagePlay) =>
  '灯火 ' + (bow(p).amber + bow(p).jade) + ' / ' + p.sea.goal + ' · 变轨 ' + (fee(p.sea.phase) - bow(p).used)
