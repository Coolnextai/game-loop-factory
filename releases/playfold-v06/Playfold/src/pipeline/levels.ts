import { type Design, type Verb, alone, chapterNames, playbooks, roomName } from '../tide/design.ts'
import { type Entry, course } from '../tide/world.ts'
import { heroMoment, take, type Take } from '../tide/pilot.ts'
import { type Wind, floorY, windText, setupFrames, windID } from '../tide/wind.ts'
import { type Sigil, signature, goalText } from '../tide/sigil.ts'
import { chart, voyageKey, voyageText, currents } from '../tide/voyage.ts'
import { offersOf } from './concepts.ts'
import type { Line } from './line.ts'

// One challenge in each act. These are the actual entry rooms in the game,
// so the whitebox, rendered shot and player use the same rules and collisions.
export const challengeRooms = [0, 3, 5] as const
export const exerciseNames = ['入门', '进阶', '终幕']
export const trialSeed = 17
export type LevelFocus = { segment?: number; chapter?: number; preview?: boolean; classic?: number }
export type Lane = { id: string; code: string; name: string; d: Design; verb?: Verb }
export function mainChoice(p: Line, d = p.d) {
  if (d.voyage)
    return offersOf({ ...p, d }).findIndex(o => o.d.voyage && voyageKey(o.d.voyage) === voyageKey(d.voyage!))
  const { wind, sigil } = d
  if (p.air && wind) return p.air.options.findIndex(o => windID(o) === windID(wind))
  if (p.lab && sigil) return p.lab.options.findIndex(o => signature(o) === signature(sigil))
  return -1
}
export function levelLanes(p: Line, d: Design, review = false): Lane[] {
  if (review && d.voyage) return [{ id: 'main', code: '主', name: currents[d.voyage.motion], d }]
  if (review && (d.wind || d.sigil)) return [{ id: 'main', code: '主', name: (d.wind || d.sigil)!.name, d }]
  if (!review) {
    const lab = offersOf({ ...p, d })
    if (lab.length) return lab.map((x, i) => ({ ...x, code: String.fromCharCode(65 + i) }))
  }
  return p.order.rank.map((verb, i) => ({
    id: 'verb-' + verb,
    code: String.fromCharCode(65 + i),
    name: playbooks[verb].name,
    d: alone(d, verb),
    verb,
  }))
}
export function levelEntry(lane: Lane, segment: number): Entry {
  return lane.verb ? { room: 1, solo: true } : { room: challengeRooms[segment] ?? 3 }
}
export function levelKey(lane: Lane, segment: number) {
  if (lane.d.voyage) return JSON.stringify(chart(lane.d.voyage, segment).cells)
  if (lane.d.wind) {
    const { gates, radius } = lane.d.wind.routes[segment]
    return JSON.stringify([gates, radius])
  }
  if (lane.d.sigil) {
    const { hero, ally, dock, marks, lit, need } = lane.d.sigil.rooms[segment]
    return JSON.stringify([hero, ally, dock, marks, lit, need])
  }
  const { tiles, marks, required } = course(lane.d, 1, trialSeed)
  return JSON.stringify([tiles, marks, required])
}
export function levelText(lane: Lane, segment: number) {
  const d = lane.d
  if (d.voyage) {
    const sea = chart(d.voyage, segment)
    return {
      title: currents[d.voyage.motion],
      detail: sea.cells.length + ' 步 · ' + sea.solutions.length + ' 条航线',
      goal: voyageText(d.voyage) + '。躲开红礁，收集 ' + sea.goal + ' 盏灯。金灯更多可得星砂，否则获得护幕。',
    }
  }
  if (d.wind) return flightText(d.wind, segment)
  if (d.sigil) return puzzleText(d.sigil, segment)
  const v = lane.verb || d.main
  const s = course(d, 1, trialSeed)
  const labels = {
    echo: s.required + ' 枚铃印 · 限时连印',
    counter: s.required + ' 次反震 · 逐拍破甲',
    guide: '护送灯灵 · 抵达灯座',
    salvage: s.marks.length + ' 处星簇 · 存满 ' + s.required + ' 份',
  }
  return { title: playbooks[v].short + '原型', detail: labels[v], goal: playbooks[v].rule }
}
function flightText(w: Wind, i: number) {
  const { gates, plan } = w.routes[i]
  const [x, y] = gates[0],
    [end, h] = gates.at(-1)!
  const name =
    gates.length === 1
      ? '单环试飞'
      : end < x
        ? '折返双环'
        : h < y - 95
          ? '高阶跃升'
          : h < y - 40
            ? '上升双环'
            : h > y + 40
              ? '下落双环'
              : '连穿双环'
  return {
    title: name,
    detail:
      gates.length === 1
        ? '离地 ' + (floorY - y) + ' · 起跳后 ' + (plan.fire - plan.jump) + ' 帧发力'
        : '横距 ' + Math.abs(end - x) + ' · 高差 ' + Math.abs(y - h),
    goal:
      windText(w.law).join('，') +
      '。' +
      (gates.length > 1 ? '按顺序穿过两个风环，中途不能落地。' : '穿过风环即可过关。'),
  }
}
function puzzleText(s: Sigil, i: number) {
  const room = s.rooms[i]
  const target = goalText(s.logic, room)
  return {
    title: target.split('，')[0],
    detail: '限 ' + room.limit + ' 步 · 最短 ' + room.witness.length + ' 步',
    goal:
      '你在第 ' +
      (room.hero + 1) +
      ' 格，灯灵在第 ' +
      (room.ally + 1) +
      ' 格。' +
      room.limit +
      ' 步内' +
      target +
      '。',
  }
}
export function laneReel(lane: Lane, segment: number) {
  return take(lane.d, 'keeper', trialSeed, levelEntry(lane, segment))
}
export function levelFrame(reel: Take, room: number) {
  if (reel.entry.solo) return heroMoment(reel, reel.d.main)
  const first = reel.game.logs.find(x => x.i === room && x.kind === 'begin')?.at ?? 0
  const idx = challengeRooms.findIndex(x => x === room)
  if (reel.d.voyage && idx >= 0) return Math.min(reel.trace.length, first + 38)
  const { wind, sigil } = reel.d
  if (!reel.entry.solo && idx >= 0 && wind) {
    const r = wind.routes[idx]
    return Math.min(reel.trace.length, first + setupFrames(wind.law) + r.plan.fire + 8)
  }
  if (!reel.entry.solo && idx >= 0 && sigil) return Math.min(reel.trace.length, first + 13)
  const hit = reel.game.logs.find(x => x.i === room && x.at >= first && x.kind === 'warn')?.at
  return Math.min(reel.trace.length, (hit ?? first + 43) + 21)
}
export function levelProof(reel: Take, segment: number) {
  if (reel.d.voyage) return reel.game.passages.some(x => x.room === segment)
  if (reel.d.wind) return reel.game.flights.some(x => x.room === segment && !x.assisted)
  if (reel.d.sigil)
    return reel.game.sigils.some(x => x.room === segment && x.path === reel.d.sigil!.rooms[segment].witness)
  return reel.game.screen === 'won'
}
export function levelStart(lane: Lane, segment: number, white: boolean) {
  return {
    d: lane.d,
    title:
      lane.code +
      ' · ' +
      lane.name +
      ' · ' +
      (lane.verb ? '原型' : exerciseNames[segment]) +
      (white ? '白模' : '实机'),
    entry: levelEntry(lane, segment),
    seed: trialSeed,
    white,
    rehearsal: true,
  }
}
export const availableChapters = (d: Design) =>
  chapterNames.map((_, i) => i).filter(i => i !== 2 || d.story !== 'letter')
export const chapterLabel = (i: number, port: boolean, d: Design) => {
  const j = challengeRooms.findIndex(x => x === i)
  return j >= 0 && (d.wind || d.sigil || d.voyage)
    ? roomName(i, port) + ' · ' + exerciseNames[j]
    : roomName(i, port)
}

// Navigation requests are intentionally narrow. Changing a level, asking why
// two maps differ, and starting a new project go through the normal producer.
export function levelRequest(s: string) {
  const text = s.trim()
  if (
    !/^(?:请|帮我|我想|给我|想|直接|先)*(?:试跑|玩一下|试玩|试试|开玩|打开|看一下|看看|看下|看|查看|进入)/.test(
      text,
    ) ||
    !/白[模膜]|实机/.test(text) ||
    /改|换|重做|采用|为什么|是否|怎么|区别|[?？]/.test(text)
  )
    return
  const code = text.match(/([a-dA-D])(?=案|版|\s|的|白|实|入门|进阶|终幕|第|关卡|方案|$)/)?.[1]?.toUpperCase()
  const segment = /入门|教学|第[一1]关/.test(text)
    ? 0
    : /进阶|第[二2]关/.test(text)
      ? 1
      : /终幕|第[三3]关/.test(text)
        ? 2
        : undefined
  return {
    index: code ? 'ABCD'.indexOf(code) : undefined,
    segment,
    white: /白[模膜]/.test(text),
    play: /试跑|玩一下|试玩|试试|开玩/.test(text),
    main: /主线/.test(text) && !code,
  }
}
