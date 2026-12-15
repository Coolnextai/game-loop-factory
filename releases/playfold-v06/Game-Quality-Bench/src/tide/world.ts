import { episodeReply, epilogue } from './episode.ts'
import { type VoyagePlay, type Passage, launch, helm, passage, seaStatus, voyageTip } from './voyage.ts'
import {
  creature,
  roomVerb,
  playbooks,
  roomName,
  splitRoad,
  doubleShore,
  species,
  requestText,
  type Design,
  type Enemy,
  type Verb,
} from './design.ts'
import type { Platform } from '../bell/rules.ts'

// All decisions, including a conversation or an upgrade, consume real inputs on the same clock.
import {
  type Wing,
  type Flight,
  type FlightRecord,
  openWing,
  startFlight,
  windPlay,
  recordFlight,
  flying,
  advanceWing,
  touchGround,
  windForces,
  flightHint,
  windStatus,
  impulses,
} from './wind.ts'
import {
  type Tally,
  type BoardPlay,
  startBoard,
  playStep,
  recordBoard,
  directions,
  outcome,
  arena,
} from './sigilPlay.ts'
export const LEFT = 1,
  RIGHT = 2,
  JUMP = 4,
  J = 8,
  K = 16,
  L = 32,
  F = 64
export const tickRate = 60,
  lastRoom = 5,
  maxTime = 60 * 360
export type Screen =
  | 'play'
  | 'ask'
  | 'encounter'
  | 'reunion'
  | 'forge'
  | 'contract'
  | 'route'
  | 'post'
  | 'duet'
  | 'vow'
  | 'won'
  | 'lost'
export type Gift = 'none' | 'feather' | 'tide' | 'double'
export type EventKind =
  | 'begin'
  | 'jump'
  | 'pick'
  | 'chain'
  | 'guard'
  | 'miss'
  | 'help'
  | 'power'
  | 'bell'
  | 'harm'
  | 'save'
  | 'clear'
  | 'lost'
  | 'won'
  | 'skill'
  | 'warn'
  | 'strike'
  | 'bonus'
  | 'choice'
export type Stamp = { at: number; i: number; kind: EventKind; note: string; x: number; y: number }
export type Stage = {
  i: number
  verb: Verb
  enemy: Enemy
  tiles: Platform[]
  height: number
  marks: number[]
  required: number
  prize: number
  direction: number
  interval: number
  warn: number
  window: number
  duration: number
  step: number
  split: boolean
  deep: boolean
}
export type Game = {
  d: Design
  seed: number
  port: boolean
  shore?: Shore
  carryMail: boolean
  lap: number
  gift: Gift
  solo: boolean
  lent?: boolean
  reunited?: boolean
  helped?: boolean
  voyage?: VoyagePlay
  passages: Passage[]
  board?: BoardPlay
  sigils: Tally[]
  flight?: Flight
  flights: FlightRecord[]
  wing?: Wing
  screen: Screen
  t: number
  local: number
  prior: number
  stage: Stage
  x: number
  y: number
  vx: number
  vy: number
  face: number
  floor: boolean
  coyote: number
  jump: number
  health: number
  maxhp: number
  invincible: number
  cast: number
  recover: number
  echoGrace?: boolean
  ward: number
  cool: number
  dust: number
  saved: boolean
  ally: boolean
  beacon: boolean
  duet: boolean
  alternate: boolean
  upgrade: boolean
  vow: boolean
  inherit: number
  contract: 'none' | 'active' | 'complete' | 'failed' | 'declined'
  stakeAt: number
  seals: number
  wave: number
  impact: number
  center: number
  kind: 'sweep' | 'spot'
  parried: boolean
  step: number
  until: number
  hold: number
  carry: number
  collect: number
  prize: boolean
  follow: boolean
  bird: number
  flame: number
  stun: number
  lock: number
  finish: number
  logs: Stamp[]
  verbs: Verb[]
  closed: number[]
  flows: string[]
  visited: string[]
  damage: number
  misses: number
  falls: number
  special: number
  assists: number
  gifts: number
  deflects: number
  safe: number
  air: number
  reason: string
  result: string
}
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(n, high))
export function spin(seed: number, salt: number) {
  let n = Math.imul(seed ^ Math.imul(salt, 0x5bd1e995), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export type Shore = 'port' | 'bridge'
export type Entry = {
  shore?: Shore
  room?: number
  solo?: boolean
  lap?: number
  gift?: Gift
  seals?: number
}
export function course(
  d: Design,
  i: number,
  seed = 17,
  boost = false,
  vow = false,
  lap = 0,
  port = false,
): Stage {
  const v = roomVerb(d, i, port),
    boss = i === 5,
    h = 558
  const pace = d.difficulty === 'gentle' ? -1 : d.difficulty === 'sharp' ? 1 : 0
  const off = Math.round(spin(seed, i + 37) * 42 - 21)
  const split = d.terrain === 'isles' && i > 0,
    deep = d.terrain !== 'bank' || (port && i === 4)
  const tiles: Platform[] = split
    ? [
        { left: -10, right: 319, y: h },
        { left: 398, right: 806, y: h },
        { left: 882, right: 1290, y: h },
      ]
    : [{ left: -10, right: 1290, y: h }]
  if (deep) {
    const a = d.terrain === 'terrace' ? 310 : 265
    tiles.push({ left: a, right: 571, y: 437 }, { left: 711, right: 978, y: 411 })
  }
  const price = boss && vow ? 1 : 0
  const goal = i === 0 ? 2 : boss ? 4 - price : 3
  const marks =
    v === 'echo'
      ? goal === 2
        ? [221, 903 + off]
        : goal === 3
          ? [211, 570 + off, 995]
          : [210, 493 + off, 746, 1020]
      : v === 'salvage'
        ? [228, 484 + off, 712, 959, 1091]
        : v === 'guide'
          ? [186, 1034]
          : [330, 965]
  if (v === 'echo' && goal >= 3 && d.path === 'turn') {
    const x = marks[1]
    marks[1] = marks[2]
    marks[2] = x
  }
  const beat = Math.max(
    93,
    150 - pace * 18 - (boss ? 18 : 0) - Math.min(2, lap) * 5 + Math.round(spin(seed, 31 + i) * 16) - 8,
  )
  const warn = Math.min(beat - 10, 74 - 8 * pace + (boost ? 9 : 0))
  const window = 25 - pace * 6 + (boost ? 6 : 0) - (boss ? 3 : 0) - Math.min(lap, 2) * 2
  return {
    i,
    verb: v,
    enemy: creature(d, i, port),
    tiles,
    height: h,
    marks,
    required: v === 'guide' ? 1 : goal,
    prize: deep ? 490 + off : 672 + off,
    direction: i === 4 ? -1 : 1,
    interval: beat,
    warn,
    window,
    duration: Math.round(
      (i === 0 ? 362 : 291) +
        (d.path === 'turn' && goal >= 3 ? 125 : 0) -
        pace * 47 +
        (boost ? 56 : 0) -
        (boss ? 28 : 0),
    ),
    step: boost ? 4.7 : 3.48 - pace * 0.23,
    split,
    deep,
  }
}
export const inherited = (g: Game, v: Verb) => g.d.form === 'bond' && g.verbs.includes(v)
function emit(g: Game, kind: EventKind, note: string, x = g.x, y = g.y - 110) {
  g.logs.push({ i: g.stage.i, at: g.t, kind, note, x, y })
}
// Each successful counter hands the next beat to a different position.
export function catchAt(g: Game) {
  const x = g.stage.direction > 0 ? [206, 565, 953, 596] : [1074, 715, 327, 684]
  const target = x[g.step % 4]
  return target + (g.d.stance === 'chase' && g.stage.i > 0 ? ((g.wave + g.step) % 2 ? -1 : 1) * 62 : 0)
}
export const inBeat = (g: Game) => Math.abs(g.x - g.center) < 124
function wave(g: Game) {
  const s = g.stage
  g.kind = s.enemy === 'ray' || (s.enemy === 'whale' && g.wave % 2 === 1) ? 'sweep' : 'spot'
  g.parried = false
  g.center = s.verb === 'counter' ? catchAt(g) : g.x
  g.impact += s.interval
}
export function mailVerb(g: Game) {
  const last = roomVerb(g.d, 4, g.shore === 'port')
  return last === g.d.main ? g.d.side[0] || last : last
}
function enter(g: Game, i: number) {
  const main = g.duet
    ? g.alternate
      ? g.d.side[0]
      : g.d.main
    : g.carryMail && i === 5
      ? mailVerb(g)
      : g.d.main
  const target = main === g.d.main ? g.d : { ...g.d, main }
  const s = course(target, i, g.seed, g.upgrade, g.vow, g.lap, g.port)
  if (g.duet) {
    s.direction = -1
    s.interval = Math.max(91, s.interval - 15)
    s.warn = Math.min(s.warn, s.interval - 5)
  }
  const reverse = s.direction < 0
  g.stage = s
  if (inherited(g, 'echo')) s.duration += 80
  if (reverse && (s.verb === 'echo' || s.verb === 'salvage' || s.verb === 'guide'))
    s.marks = s.marks.map(x => 1280 - x)
  const x = reverse ? 1160 : 120
  Object.assign(g, {
    screen: 'play',
    local: 0,
    x,
    y: s.height,
    vx: 0,
    vy: 0,
    face: s.direction,
    floor: true,
    coyote: 5,
    jump: 0,
    invincible: 0,
    cast: 0,
    recover: 0,
    echoGrace: false,
    ward: 0,
    cool: 0,
    wave: 0,
    impact: 0,
    step: 0,
    until: 0,
    hold: 0,
    carry: 0,
    collect: 0,
    prize: false,
    beacon: s.verb === 'guide' && g.d.flame === 'beacon' && i !== 0,
    follow: false,
    bird: s.marks[0],
    flame: 3 + (g.vow ? 1 : 0),
    stun: 0,
    lock: 0,
    finish: 0,
  })
  wave(g)
  if (i === 5 && !g.duet && splitRoad(g.d) && !g.port) {
    g.ward = 200
    g.flows.push('栈道护幕')
  }
  if (inherited(g, 'guide') && i !== 0) {
    g.ward = Math.max(g.ward, 88)
    g.gifts++
  }
  if (i === 4 && g.reunited && !g.helped) g.ward += 210
  if (g.saved && i === 3) g.ally = true
  const index = [0, 3, lastRoom].indexOf(i)
  if (g.d.voyage && index >= 0 && !g.solo && !g.duet && !g.passages.some(x => x.room === index)) {
    const config = g.d.voyage
    g.voyage = launch(
      config.grace && s.verb !== 'echo'
        ? {
            motion: config.motion,
            special: config.special,
            seed: config.seed,
            ...(config.weave ? { weave: config.weave } : {}),
          }
        : config,
      index,
      g.t,
      g.lap,
    )
    g.visited.push('voyage-' + index)
  }
  if (g.d.wind) {
    g.wing = openWing(g.x)
    if (index >= 0 && !g.solo && !g.duet && !g.flights.some(f => f.room === index)) {
      g.flight = startFlight(g.d.wind, index)
      g.visited.push('wind-' + index)
    }
  }
  if (g.d.sigil && index >= 0 && !g.solo && !g.duet && !g.sigils.some(s => s.room === index)) {
    g.board = startBoard(g.d.sigil, index, g.t)
    g.visited.push('sigil-' + index)
  }
  g.visited.push('room' + i, 'verb-' + s.verb)
  if (s.enemy !== 'none') g.visited.push(s.enemy)
  emit(g, 'begin', (g.duet ? '归潮回程' : roomName(i, g.port)) + ' · ' + playbooks[s.verb].name)
}
export function create(d: Design, seed = 17, entry: Entry = {}): Game {
  const gift = entry.gift ?? 'none'
  const seals = gift === 'none' ? 0 : clamp(entry.seals || 1, 1, 4)
  const maxhp =
    (d.difficulty === 'gentle' ? 8 : d.difficulty === 'normal' ? 6 : 5) +
    (gift === 'feather' || gift === 'double' ? 2 : 0)
  const shore = gift !== 'none' && entry.lap && doubleShore(d) ? entry.shore : undefined
  const g = {
    d,
    seed,
    port: false,
    shore,
    carryMail: false,
    gift,
    lap: entry.lap || 0,
    solo: !!entry.solo,
    sigils: [],
    passages: [],
    flights: [],
    t: 0,
    prior: 0,
    logs: [],
    verbs: [],
    closed: [],
    flows: [],
    visited: [],
    health: maxhp,
    maxhp,
    seals,
    stakeAt: 0,
    contract: 'none',
    dust: Math.min(6, (gift === 'tide' || gift === 'double' ? 3 : 1) + seals),
    saved: false,
    ally: false,
    beacon: false,
    duet: false,
    alternate: false,
    upgrade: false,
    vow: false,
    inherit: 0,
    damage: 0,
    misses: 0,
    falls: 0,
    special: 0,
    assists: 0,
    gifts: 0,
    deflects: 0,
    safe: 0,
    air: 0,
    reason: '',
    result: '',
  } as unknown as Game
  enter(g, entry.room ?? 0)
  if (gift !== 'none') g.flows.push('继承')
  return g
}
export function inheritedEntry(g: Game, gift: Exclude<Gift, 'none'>): Entry | undefined {
  if (g.screen !== 'won' || g.d.cycle !== 'return' || g.solo || g.inherit < 1) return
  if (gift === 'double' && g.contract !== 'complete') return
  return {
    gift,
    lap: g.lap + 1,
    seals: g.inherit,
    ...(doubleShore(g.d) && g.visited.includes('route')
      ? { shore: g.port ? ('port' as const) : ('bridge' as const) }
      : {}),
  }
}
export const nextHit = (g: Game) => g.impact - g.local
export const inDanger = (g: Game) =>
  g.stage.enemy !== 'none' && !g.finish && !g.parried && nextHit(g) <= g.stage.warn
export const covered = (g: Game, x: number) => g.kind === 'sweep' || Math.abs(x - g.center) < 133
export const sweet = (g: Game) =>
  inDanger(g) && nextHit(g) <= g.stage.window && (g.stage.verb === 'counter' ? inBeat(g) : covered(g, g.x))
export const east = (g: Game) => g.stage.direction > 0
export const exitAt = (g: Game) => (east(g) ? 1178 : 102)
export const atExit = (g: Game) => Math.abs(g.x - exitAt(g)) < 67
export const vault = (g: Game) => g.x <= 157 || g.x >= 1123
export const rewardY = (s: Stage) => (s.deep ? 376 : 449)
export const linked = (g: Game) => g.d.form !== 'basic'
export const skillCost = (g: Game) => (g.upgrade ? 1 : 2)
export const closeTo = (g: Game, x: number) =>
  Math.abs(g.x - x) < (g.upgrade ? 94 : 75) && g.y > 373 && g.y < 636
export function canSkill(g: Game) {
  if (g.board || g.flight) return false
  if (!linked(g) || g.dust < skillCost(g) || g.finish || g.recover || g.screen !== 'play') return false
  switch (g.stage.verb) {
    case 'echo':
      return !!g.step && Math.abs(g.x - g.stage.marks[g.step]) < 400
    case 'guide':
      return g.follow && Math.abs(g.x - g.bird) > 118
    case 'counter':
      return g.hold > 0 && g.step > 0
    case 'salvage':
      return g.carry > 0 && !vault(g)
  }
}
export const hasNext = (g: Game) => g.step >= g.stage.required
function failure(g: Game, why: string) {
  if (g.screen !== 'play') return
  g.screen = 'lost'
  g.reason = why
  emit(g, 'lost', why)
}
function success(g: Game) {
  g.screen = 'won'
  g.result = g.solo
    ? '原型达成'
    : g.carryMail
      ? '双岸来信'
      : g.vow
        ? '鲸鸣归海'
        : g.saved
          ? '灯火相随'
          : g.d.story === 'letter'
            ? '第一封回信'
            : '独行过海'
  g.inherit =
    !g.solo && g.d.cycle === 'return'
      ? Math.max(1, Math.floor(g.dust / 3)) + (g.vow ? 1 : 0) + Number(g.contract === 'complete')
      : 0
  if (g.inherit) g.flows.push('留种')
  g.visited.push('ending-' + g.result)
  emit(g, 'won', g.result)
}
function leave(g: Game) {
  const s = g.stage
  if (!g.verbs.includes(s.verb)) g.verbs.push(s.verb)
  g.closed.push(s.i)
  if (!g.solo && s.i === lastRoom && g.d.form === 'bond' && g.d.side.length && !g.duet) {
    g.screen = 'duet'
    g.visited.push('duet')
    return
  }
  if (g.solo || s.i === lastRoom) {
    success(g)
    return
  }
  g.health = Math.min(g.maxhp, g.health + 1)
  switch (s.i) {
    case 0:
      if (g.d.episode) {
        g.screen = 'encounter'
        g.visited.push('encounter')
        return
      }
      enter(g, 1)
      break
    case 1:
      if (g.d.story === 'letter') enter(g, 3)
      else {
        g.screen = 'ask'
        g.visited.push('ask')
      }
      break
    case 2:
      g.saved = true
      g.ally = true
      g.visited.push('companion')
      emit(g, 'save', '灯灵阿璃加入队伍')
      enter(g, 3)
      break
    case 3:
      if (g.d.episode?.sequel && g.lent !== undefined) {
        g.screen = 'reunion'
        g.visited.push('reunion')
        return
      }
      workshop(g)
      break
    case 4:
      if (g.port && g.prize) {
        const before = g.dust
        reward(g, 2)
        if (g.dust > before) {
          g.flows.push('星港加赠')
          emit(g, 'bonus', '星港加赠 ' + (g.dust - before) + ' 星砂')
        }
      }
      if (g.contract === 'active') {
        const met = g.d.pact === 'light' ? g.prize : g.damage === g.stakeAt
        g.contract = met ? 'complete' : 'failed'
        g.flows.push(met ? '完成委托' : '委托失败')
        if (met) {
          reward(g, 3)
          g.health = Math.min(g.maxhp, g.health + 1)
        }
        emit(g, met ? 'bonus' : 'miss', met ? '完成委托' : '未达成委托')
      }
      if (g.shore && g.saved && g.port !== (g.shore === 'port')) {
        g.screen = 'post'
        g.visited.push('post')
        return
      }
      beforeFinal(g)
  }
}
function workshop(g: Game) {
  if (g.d.cycle === 'simple') offer(g)
  else {
    g.screen = 'forge'
    g.visited.push('forge')
  }
}
function beforeFinal(g: Game) {
  if (g.saved && g.d.story === 'promise' && !g.carryMail) {
    g.screen = 'vow'
    g.visited.push('vow')
  } else enter(g, 5)
}
function chooseRoad(g: Game) {
  if (splitRoad(g.d)) {
    g.screen = 'route'
    g.visited.push('route')
  } else enter(g, 4)
}
function offer(g: Game) {
  if (g.d.pact === 'off') chooseRoad(g)
  else {
    g.screen = 'contract'
    g.visited.push('contract')
  }
}
export function dialogue(g: Game) {
  if ((g.screen === 'encounter' || g.screen === 'reunion') && g.d.episode)
    return episodeReply(g.d.episode, !!g.lent, g.screen === 'reunion')
  if (g.screen === 'post') {
    const book = playbooks[mailVerb(g)]
    return {
      name: '阿璃',
      text: '这封信漂了两个潮季。你走过两岸，终于把两半的邮戳拼好了。替我把它送到鲸的背上，好吗？',
      yes: '接信 · ' + book.short,
      a: '用' + book.name + '迎战首领，放弃归还名字的减弱效果。送达可看「双岸来信」。',
      no: '留在渡口',
      b:
        '沿用' +
        playbooks[g.d.main].name +
        '。' +
        (g.d.story === 'promise' ? '仍可用 3 星砂归还名字。' : '照原计划带阿璃回家。'),
      cost: 0,
    }
  }
  if (g.screen === 'route') {
    const a = playbooks[roomVerb(g.d, 4, true)],
      b = playbooks[roomVerb(g.d, 4)]
    return {
      name: g.d.lines.sender,
      text:
        g.shore && g.saved
          ? '上次走的是' + roomName(4, g.shore === 'port') + '。阿璃的半封信还在对岸，换一条路就可以取回。'
          : '回去有两条路。星港的渡船正在收帆，栈道的守灯人还等着我们。你想走哪条？',
      yes: '星落港 · ' + a.short,
      a: a.win + '。取得高台金砂可额外带走 2 星砂，最多持有 6 份。',
      no: '回音栈道 · ' + b.short,
      b: b.win + '。进入终幕时获得约 3.3 秒护幕。',
      cost: 0,
    }
  }
  if (g.screen === 'contract')
    return {
      name: '铸铃师 · 朱弦',
      text: requestText(g.d) + '。押一份星砂，做到了我就还你三份。',
      yes: '接下委托',
      a:
        '先交 1 星砂。达成后收回 3 星砂，恢复 1 点心火。' +
        (g.d.cycle === 'return' ? '再战可同时带两种加护。' : ''),
      no: '稳妥赶路',
      b: '保留手上的星砂，委托不影响主线。',
      cost: 1,
    }
  if (g.screen === 'ask')
    return {
      name: g.d.lines.sender,
      text: g.d.lines.ask,
      yes: '下桥救援',
      a: '进入沉灯小径，成功后阿璃能挡潮一次。',
      no: '赶往渡口',
      b: '跳过支线，拿两份星砂独自前行。',
      cost: 0,
    }
  if (g.screen === 'duet')
    return {
      name: g.d.lines.sender,
      text: '最后一阵回潮朝反方向涌来。要让同伴接过这一拍吗？',
      yes: '交给' + playbooks[g.d.side[0] || g.d.main].short,
      a: g.saved ? '阿璃为你引路，改用辅玩法回到起点。' : '花 2 星砂调换玩法，反向过桥。',
      no: '坚持' + playbooks[g.d.main].short,
      b: '沿用主玩法，星砂留给自己。',
      cost: g.saved ? 0 : 2,
    }
  if (g.screen === 'forge')
    return {
      name: '铸铃师 · 朱弦',
      text: g.d.lines.smith,
      yes: '铸造风铃',
      a: '消耗 2 星砂，强化动作和预警，恢复 2 点心火。',
      no: '带走星砂',
      b:
        g.d.story === 'promise' && g.saved
          ? '留 3 星砂给阿璃，可唤回鲸的名字。'
          : '把星砂带去终幕，留给连技或结算。',
      cost: 2,
    }
  return {
    name: '阿璃',
    text: g.d.lines.reason,
    yes: '归还名字',
    a:
      (g.contract === 'complete' ? '委托达成。' : g.contract === 'failed' ? '委托未完成。' : '') +
      '消耗 3 星砂。削弱首领，开启约定结局。',
    no: '留下名字',
    b: '保留星砂，承受完整潮势，带阿璃离开。',
    cost: 3,
  }
}
function answer(g: Game, yes: boolean) {
  const q = dialogue(g)
  if (yes && g.dust < q.cost) return
  emit(g, 'choice', yes ? q.yes : q.no)
  if (yes) g.dust -= q.cost
  if (g.screen === 'encounter') {
    g.lent = yes
    enter(g, 1)
    if (yes) g.ward += 180
    else reward(g, 2)
    g.flows.push(yes ? '借出信物' : '带走信物')
  } else if (g.screen === 'reunion') {
    g.reunited = true
    g.helped = yes
    if (yes && g.lent) reward(g, 2)
    if (yes && !g.lent) g.health = Math.min(g.maxhp, g.health + 2)
    g.flows.push(yes ? (g.lent ? '领取回礼' : '补给同伴') : '带路护航')
    workshop(g)
  } else if (g.screen === 'post') {
    g.carryMail = yes
    g.flows.push(yes ? '接信' : '留信')
    beforeFinal(g)
  } else if (g.screen === 'duet') {
    g.duet = true
    g.alternate = yes
    g.flows.push(yes ? '接力' : '独奏')
    enter(g, 5)
  } else if (g.screen === 'ask') {
    if (!yes) {
      reward(g, 2)
      g.flows.push('赶路')
    }
    enter(g, yes ? 2 : 3)
  } else if (g.screen === 'forge') {
    if (yes) {
      g.upgrade = true
      g.health = Math.min(g.health + 2, g.maxhp)
    }
    g.flows.push(yes ? '铸铃' : '留存')
    offer(g)
  } else if (g.screen === 'contract') {
    g.contract = yes ? 'active' : 'declined'
    g.stakeAt = g.damage
    g.flows.push(yes ? '接下委托' : '谢绝委托')
    chooseRoad(g)
  } else if (g.screen === 'route') {
    g.port = yes
    g.flows.push(yes ? '星落港' : '回音栈道')
    enter(g, 4)
  } else {
    g.vow = yes
    g.flows.push(yes ? '归还' : '带走')
    enter(g, 5)
  }
}

function hurt(g: Game, fall = false) {
  if (g.invincible && !fall) return
  if (!fall && g.ward) {
    g.safe++
    emit(g, 'guard', '护幕挡下潮汐')
    return
  }
  if (g.ally && !fall) {
    g.ally = false
    g.assists++
    emit(g, 'help', '阿璃替你挡下潮汐')
    return
  }
  g.invincible = 58
  g.health--
  g.damage++
  if (fall) g.falls++
  const lost = g.carry
  if (lost) {
    g.collect &= ~g.carry
    g.carry = 0
  }
  emit(g, 'harm', fall ? '落入云海' : lost ? '星簇散落，回去找找' : '心火 −1')
  if (g.health <= 0) failure(g, fall ? '坠落后心火耗尽' : '潮汐耗尽了心火')
}
export const count = (mask: number) => {
  let n = 0
  for (; mask; mask &= mask - 1) n++
  return n
}
export const capacity = 6
function reward(g: Game, n = 1) {
  const before = g.dust
  g.dust = Math.min(capacity, before + n)
  return g.dust - before
}
export function prize(g: Game) {
  if (g.prize) return
  g.prize = true
  const added = reward(g)
  g.flows.push(g.stage.deep ? '高台采集' : '沿途采集')
  emit(g, 'bonus', added ? '星砂 +1' : '星砂已满', g.stage.prize, rewardY(g.stage))
}
export const pace = (g: Game) => (g.upgrade ? 6.6 : 6.05) - Math.min(count(g.carry), 3) * 0.68
function motion(g: Game, mask: number, edge: number) {
  const first = !!(g.coyote && (edge & JUMP || g.jump))
  if (edge & JUMP) g.jump = 7
  if (g.coyote && g.jump) {
    g.vy = -16.1
    g.jump = 0
    g.floor = false
    g.coyote = 0
    emit(g, 'jump', '起跳')
  }
  if (g.jump) g.jump--
  const dx = Number(!!(mask & RIGHT)) - Number(!!(mask & LEFT))
  if (dx) g.face = dx
  const speed = pace(g)
  const wind = g.d.wind,
    wing = g.wing
  if (wind && wing) {
    const casts = wing.casts
    advanceWing(g, wing, wind.law, dx, !!(edge & JUMP), first)
    if (casts !== wing.casts) {
      g.jump = 0
      g.coyote = 0
      emit(g, 'jump', impulses[wind.law.impulse])
    }
  }
  const inFlight = !!(wind && wing && flying(wing))
  if (inFlight) windForces(g, wing, wind.law, dx, speed)
  else g.vx = dx ? clamp(g.vx + dx * (g.floor ? 1.4 : 0.96), -speed, speed) : g.vx * 0.62
  if (Math.abs(g.vx) < 0.2) g.vx = 0
  g.x = clamp(g.x + g.vx, 44, 1236)
  const y = g.y
  if (!inFlight) g.vy = Math.min(19, g.vy + 0.76)
  g.y += g.vy
  g.floor = false
  if (g.vy >= 0)
    for (const p of g.stage.tiles) {
      if (g.x >= p.left - 9 && g.x <= p.right + 9 && y <= p.y && g.y >= p.y) {
        g.y = p.y
        g.vy = 0
        g.floor = true
        break
      }
    }
  if (g.floor && wing && wind) touchGround(wing, wind.law)
  if (g.floor) g.coyote = 6
  else g.coyote = Math.max(0, g.coyote - 1)
  if (g.floor && g.y < g.stage.height) g.air++
  if (g.y > 787) {
    hurt(g, true)
    if (wing && wind) g.wing = openWing(g.x)
    g.x = g.x < 374 ? (g.face > 0 ? 248 : 456) : g.face > 0 ? 729 : 965
    g.y = g.stage.height
    g.floor = true
    g.vx = 0
    g.vy = 0
  }
  if (g.screen !== 'play') return
  if (!g.prize && Math.abs(g.x - g.stage.prize) < 43 && Math.abs(g.y - 72 - rewardY(g.stage)) < 61) prize(g)
}
export function available(g: Game) {
  return g.stage.marks.findIndex((x, i) => !(g.collect & (1 << i)) && closeTo(g, x))
}
export const inZone = (g: Game) => (g.kind === 'sweep' ? g.y > g.stage.height - 96 : covered(g, g.x))
function power(g: Game) {
  if (!canSkill(g)) return
  const v = g.stage.verb
  g.dust -= skillCost(g)
  g.special++
  g.flows.push('连技')
  g.cast = 14
  g.recover = 12
  if (v === 'salvage') drop(g)
  if (v === 'counter') {
    g.hold = 0
    g.step++
    if (!g.parried) g.center = catchAt(g)
  }
  if (v === 'echo') g.step++
  if (v === 'guide') {
    g.bird = g.x
    g.ward = 68
  }
  emit(g, 'skill', playbooks[v].skill)
}
function drop(g: Game) {
  const n = count(g.carry)
  g.step += n
  g.carry = 0
  reward(g)
  if (inherited(g, 'salvage')) {
    reward(g)
    g.gifts++
  }
  g.flows.push('入仓')
  emit(g, 'pick', '送达 ' + n + ' 簇')
}
function miss(g: Game, note: string) {
  g.misses++
  emit(g, 'miss', note)
}
function action(g: Game) {
  if (g.recover) return
  const s = g.stage
  g.cast = 11
  g.recover = 9
  switch (s.verb) {
    case 'echo': {
      if (!closeTo(g, s.marks[g.step])) {
        miss(g, '走近发光的铃印')
        break
      }
      if (!g.step) {
        g.until = g.local + s.duration
        if (inherited(g, 'echo')) g.gifts++
      }
      g.step++
      emit(g, 'chain', g.step === 1 ? '留影成功' : '连起第 ' + g.step + ' 印')
      break
    }
    case 'counter': {
      if (!sweet(g)) {
        g.recover = 32
        miss(g, !inBeat(g) ? '先站进圈内' : '抢拍，等内圈亮起')
        break
      }
      g.parried = true
      g.step++
      g.deflects++
      g.hold = 53
      if (nextHit(g) <= 7 && reward(g)) {
        emit(g, 'bonus', '极限反震 · 星砂 +1')
      }
      emit(g, 'chain', '反震成功')
      break
    }
    case 'guide': {
      if (g.beacon && g.lock && Math.abs(g.bird - 640) < 2) {
        if (!closeTo(g, g.bird)) {
          miss(g, '靠近桥心的灯灵')
          break
        }
        g.beacon = false
        g.follow = true
        g.flows.push('点灯')
        emit(g, 'chain', '风灯已亮')
        break
      }
      if (!g.follow && !g.lock && !closeTo(g, g.bird)) {
        miss(g, '靠近灯灵，按 J 唤醒')
        break
      }
      g.follow = !g.follow
      g.lock = 1
      emit(g, 'chain', g.follow ? '灯灵跟随你' : '灯灵在原地等你')
      break
    }
    case 'salvage': {
      if (vault(g) && g.carry) {
        drop(g)
        break
      }
      if (g.d.load === 'seal' && count(g.carry) >= 2) {
        miss(g, '已满两簇，先入仓')
        break
      }
      const id = available(g)
      if (id < 0) {
        miss(g, g.carry ? '背到任一仓台按 J' : '靠近星簇再拾取')
        break
      }
      g.collect |= 1 << id
      g.carry |= 1 << id
      emit(g, 'pick', '携带 ' + count(g.carry) + ' 簇')
    }
  }
}
function bird(g: Game) {
  if (g.stage.verb !== 'guide' || !g.follow || g.stun) return
  const n = g.x - g.bird
  if (Math.abs(n) > 28) g.bird += Math.sign(n) * Math.min(g.stage.step, Math.abs(n) - 28)
  if (g.beacon && (g.bird - 640) * g.stage.direction >= 0) {
    g.bird = 640
    g.follow = false
    emit(g, 'bell', '靠近灯灵按 J 点灯', 640, 396)
    return
  }
  const target = g.stage.marks[1]
  if ((g.bird - target) * g.stage.direction >= -35) {
    g.step = 1
    emit(g, 'save', '灯灵抵达')
  }
}
function incoming(g: Game) {
  const s = g.stage
  if (s.enemy === 'none') return
  if (nextHit(g) === s.warn) {
    g.center = s.verb === 'counter' ? catchAt(g) : g.x
    emit(g, 'warn', g.kind === 'sweep' ? '横扫将至' : '锁定落点', g.x, s.height - 74)
  }
  if (nextHit(g) === s.window && s.verb === 'counter') emit(g, 'bell', '反震时机', g.center, s.height - 128)
  if (nextHit(g) > 0) return
  if (!g.parried) {
    emit(g, 'strike', g.kind === 'sweep' ? '潮涌横扫' : '落潮', g.center, s.height - 30)
    if (inZone(g)) hurt(g)
    if (g.stage.verb === 'guide' && covered(g, g.bird)) {
      if (g.ward && Math.abs(g.x - g.bird) < 213) {
        g.safe++
        emit(g, 'guard', '护住灯灵', g.bird, 364)
      } else if (!g.lock && g.kind === 'spot') {
        // An unawakened lamp is sheltered in its original stand.
      } else if (g.lock) {
        g.flame--
        g.stun = 24
        emit(g, 'harm', '灯火 −1', g.bird, 364)
        if (g.flame <= 0) failure(g, '灯灵熄灭了')
      }
    }
  }
  g.wave++
  wave(g)
}
function voyageTick(g: Game, edge: number) {
  const v = g.voyage!
  if (v.won) {
    if (g.t - v.changed < 46) return
    const receipt = passage(v)
    g.passages.push(receipt)
    const shield = receipt.reward === 'shield'
    if (shield && receipt.room === 0 && v.sea.config.grace && g.stage.verb === 'echo') {
      g.echoGrace = true
    } else if (shield) {
      g.ward += 165
      g.health = Math.min(g.maxhp, g.health + 1)
    } else {
      const extra = reward(g, 2)
      if (!extra) g.ward += 60
    }
    const note = g.echoGrace ? '首印可续 2 秒' : shield ? '青灯护航' : '金灯入仓'
    g.flows.push(note)
    emit(g, 'chain', note)
    delete g.voyage
    return
  }
  const key =
    edge & F && v.sea.config.weave
      ? 'F'
      : edge & L
        ? 'undo'
        : edge & JUMP
          ? 'reset'
          : edge & J
            ? 'J'
            : edge & K
              ? 'K'
              : edge & LEFT
                ? '<'
                : edge & RIGHT
                  ? '>'
                  : null
  if (!key) return
  helm(v, key, g.t)
  if (v.won) emit(g, 'bell', '双船到港')
  else if (!v.blocked && g.logs.length < 350) emit(g, key === 'reset' ? 'miss' : 'pick', '操舵 ' + key)
}
function flyingTick(g: Game, mask: number) {
  const f = g.flight!
  if (f.done) {
    if (++f.frame - f.at < 33) return
    g.flights.push(recordFlight(f))
    const n = reward(g, f.assisted ? 0 : f.resets === 0 && f.wing.casts === 1 ? 2 : 1)
    if (!f.assisted) {
      g.wing!.charge = true
      if (f.index === 1) g.cool = 0
      if (f.index === 2) g.ward += 80
    }
    g.flows.push('风环' + (f.index + 1) + (f.assisted ? '·引航' : '·蓄风'))
    emit(g, 'chain', '穿过风环' + (n ? '　+' + n + ' 星砂' : ''))
    delete g.flight
    return
  }
  const casts = f.wing.casts,
    step = f.pass
  windPlay(f, mask)
  if (f.done) emit(g, 'bell', '风环完成')
  else if (g.logs.length < 350 && casts !== f.wing.casts)
    emit(g, 'skill', impulses[f.wind.law.impulse], f.x, f.y)
  else if (g.logs.length < 350 && f.pass > step) emit(g, 'pick', '风环 ' + f.pass, f.x, f.y)
}
function boardTick(g: Game, edge: number) {
  const b = g.board!
  if (b.won) {
    if (g.t - b.changed < 38) return
    const clean = b.path.length <= arena(b).witness.length + 1
    const n = reward(g, clean ? 2 : 1)
    if (b.index === 1 && g.saved) g.health = Math.min(g.maxhp, g.health + 1)
    if (b.index === 2) g.ward += clean ? 120 : 60
    g.sigils.push(recordBoard(b, g.t))
    g.flows.push('星台' + (b.index + 1) + (clean ? '·共鸣' : '·点亮'))
    emit(
      g,
      'chain',
      '过星台' +
        (n ? '　+' + n + ' 星砂' : '') +
        (b.index === 2 ? '　护幕延长' : b.index === 1 && g.saved ? '　同伴回血' : ''),
    )
    delete g.board
    return
  }
  const key =
    edge & L
      ? 'undo'
      : edge & JUMP
        ? 'reset'
        : edge & J
          ? 'J'
          : edge & K
            ? 'K'
            : edge & LEFT
              ? '<'
              : edge & RIGHT
                ? '>'
                : null
  if (!key) return
  const next = playStep(b, key, g.t)
  if (next === b) return
  g.board = next
  if (next.won) emit(g, 'bell', '星台完成')
  else if (!next.blocked && g.logs.length < 350) emit(g, key === 'reset' ? 'miss' : 'pick', '星台 ' + key)
}
export function tick(g: Game, mask: number) {
  if (g.screen === 'won' || g.screen === 'lost') return
  const edge = mask & ~g.prior
  g.prior = mask
  g.t++
  if (g.t >= maxTime) {
    g.screen = 'lost'
    g.reason = '潮夜结束'
    emit(g, 'lost', g.reason)
    return
  }
  if (g.screen !== 'play') {
    if (edge & (J | K)) answer(g, !!(edge & J))
    return
  }
  if (g.voyage) {
    voyageTick(g, edge)
    return
  }
  if (g.flight) {
    flyingTick(g, mask)
    return
  }
  if (g.board) {
    boardTick(g, edge)
    return
  }
  g.local++
  for (const k of timers) if (g[k] > 0) g[k]--
  motion(g, mask, edge)
  if (g.screen !== 'play') return
  if (g.finish) {
    if (g.local - g.finish >= 25 && (g.solo || atExit(g))) leave(g)
    return
  }
  if (edge & L && !g.cool) {
    g.ward = (g.upgrade ? 86 : 64) + Number(g.gift === 'tide' || g.gift === 'double') * 17
    g.cool = inherited(g, 'counter') ? 133 : 193
    if (inherited(g, 'counter')) g.gifts++
    emit(g, 'guard', '展开护幕')
  }
  if (g.until && g.local > g.until && g.echoGrace) {
    g.echoGrace = false
    g.until += 120
    emit(g, 'guard', '护幕为首印续时 2 秒')
  } else if (g.until && g.local > g.until) {
    g.until = 0
    g.step = 0
    miss(g, '留影消散，重新从首印开始')
  }
  if (edge & J) action(g)
  else if (edge & K) power(g)
  bird(g)
  if (!hasNext(g)) incoming(g)
  if (hasNext(g) && g.screen === 'play') {
    reward(g)
    g.finish = g.local
    g.flows.push('过关')
    emit(g, 'clear', g.solo ? '完成目标' : '渡门已开')
  }
}
const timers = ['cast', 'recover', 'ward', 'cool', 'stun', 'hold', 'invincible'] as const
export function instructions(g: Game) {
  if (g.screen === 'lost') return g.reason
  if (g.screen === 'won') return g.result
  if (g.screen !== 'play') return dialogue(g).text
  if (g.voyage) return voyageTip(g.voyage, g.t)
  if (g.flight) return flightHint(g.flight)
  if (g.board) return directions(g.board, g.t)
  if (g.finish) return g.solo ? '完成原型目标' : (east(g) ? '向右' : '向左') + '穿过发光渡门'
  const s = g.stage
  if (s.verb === 'counter') {
    return sweet(g)
      ? '现在按 J 反震'
      : !inBeat(g)
        ? (g.center > g.x ? '向右' : '向左') + '追到反震圈内'
        : '已站定，等内圈亮起按 J'
  }
  if (inDanger(g) && nextHit(g) < 40 && !g.ward)
    return !g.cool ? '按 L 开护幕' : g.kind === 'sweep' ? '跳起躲开横扫' : '离开预警圈'
  if (s.verb === 'echo')
    return (
      (s.marks[g.step] > g.x ? '右侧' : '左侧') +
      '亮印上按 J ' +
      (g.step ? '连印' : '留影') +
      (g.echoGrace ? ' · 可续 2 秒' : '')
    )
  if (g.beacon && g.lock && g.bird === 640) return '靠近桥心的灯灵，按 J 点亮风灯'
  if (s.verb === 'guide')
    return !g.follow ? '靠近灯灵按 J 带它出发' : (east(g) ? '向右' : '向左') + '引灯，靠近它按 L 挡潮'
  if (vault(g) && g.carry) return '按 J 把星簇入仓'
  if ((g.d.load === 'seal' && count(g.carry) >= 2) || count(g.carry) + g.step >= s.required)
    return '去任一端的仓台按 J 入仓'
  if (
    count(g.carry) >= 2 &&
    g.logs.some(e => e.at >= g.t - g.local && e.kind === 'harm' && e.note === '星簇散落，回去找找')
  )
    return '星簇太重会减速，先回近处仓台按 J 入仓'
  return '靠近星簇按 J 收集，两端可以入仓'
}
export const progressText = (g: Game) => {
  if (g.voyage) return seaStatus(g.voyage)
  if (g.flight) return windStatus(g.flight)
  if (g.board) return outcome(g.board)
  const s = g.stage
  if (s.verb === 'guide')
    return (
      '灯火 ' +
      g.flame +
      ' · ' +
      (g.finish ? 100 : Math.round(clamp((g.bird - s.marks[0]) / (s.marks[1] - s.marks[0]), 0, 1) * 100)) +
      '%'
    )
  const a = s.verb === 'echo' ? '连印' : s.verb === 'counter' ? '破潮' : '入仓'
  return a + ' ' + g.step + '/' + s.required + (s.verb === 'salvage' ? ' · 负重 ' + count(g.carry) : '')
}
export const suggestion = (g: Game) => {
  if (g.screen === 'won' && g.d.episode && g.lent !== undefined) {
    const end = epilogue(g.d.episode, g.lent, !!g.reunited, !!g.helped)
    return (g.vow ? g.d.lines.farewell + ' ' : '') + end
  }
  if (g.screen === 'won')
    return g.carryMail
      ? '鲸把信顶上云端。天亮时，全城的风铃都收到了阿璃的回音。'
      : g.vow
        ? g.d.lines.farewell
        : g.saved
          ? '阿璃把灯点亮。海的另一端，传来一声遥远的回答。'
          : g.d.story === 'letter'
            ? '你把没有署名的信交给了海。鲸群终于听见了你。'
            : '你赶上了潮头。夜澜的来信里，再没提到那盏灯。'.replace('夜澜', g.d.lines.sender)
  if (g.screen === 'lost')
    return g.stage.verb === 'salvage' && g.logs.some(x => x.note === '星簇散落，回去找找')
      ? '负重会拖慢脚步。每次先存两簇，潮汐将至时开护幕。'
      : g.flame <= 0
        ? '让阿璃紧跟在身边，在潮落的一刻按 L 一起躲过。'
        : g.falls
          ? '靠近断桥边缘再跳。负重会影响跳跃距离。'
          : species[g.stage.enemy].reply
  return playbooks[g.stage.verb].rule
}
