import { type Axis, type Design, doubleShore, playbooks, splitRoad } from '../../tide/design.ts'
import { control, drive, input, nextEntry } from '../../tide/pilot.ts'
import { create, dialogue, J, K, tick, type Entry, type Game } from '../../tide/world.ts'
import { replayFlight } from '../../tide/wind.ts'
import { solves } from '../../tide/sigil.ts'
import { chart, payout, initialRoute, sail, type Helms } from '../../tide/voyage.ts'
import { switchTest } from './choice.ts'

export const coreProtocol = 'playfold-choice-1'
export const checks = {
  X00: ['双船分流', 'depth'],
  X01: ['星砂与护幕', 'depth'],
  X02: ['空中发力', 'depth'],
  X03: ['星台双技能', 'depth'],
  X04: ['渡口选路', 'depth'],
  X05: ['信物取舍', 'content'],
  X06: ['重逢回访', 'content'],
  X07: ['跨局来信', 'loop'],
  X08: ['营救或赶路', 'content'],
} as const
export type CaseID = keyof typeof checks
export type Finding = { id: CaseID; proven: boolean; detail: string }
export type Mechanisms = { seed: number; findings: Finding[]; proven: CaseID[] }

// Identical seed, pilot, and inputs up to the decision. Change only that answer.
// Continue with the same adaptive policy. Never patch inventory or game state.
type Decision = 'route' | 'encounter' | 'post' | 'ask'
function branch(d: Design, seed: number, question: Decision, yes: boolean, entry?: Entry) {
  const g = create(d, seed, entry)
  const c = control('keeper', seed)
  let before: number | undefined
  let memory: string | undefined
  let boss: Game['stage']['verb'] | undefined
  let first: { dust: number; ward: number; room: number; verb: Game['stage']['verb'] } | undefined
  for (let i = 0; i < 6800 && g.screen !== 'won' && g.screen !== 'lost'; i++) {
    if (g.stage.i === 5 && !g.duet) boss = g.stage.verb
    const key = input(g, c)
    if (g.screen === 'reunion') memory = dialogue(g).text
    if (before === undefined && g.screen === question && key & (J | K)) {
      before = g.t
      if (yes && g.dust < dialogue(g).cost) break
      tick(g, yes ? J : K)
      first = { dust: g.dust, ward: g.ward, room: g.stage.i, verb: g.stage.verb }
    } else tick(g, key)
    if (g.local > 1800) break
  }
  return { before, first, memory, verb: boss, end: g.result, won: g.screen === 'won', saved: g.saved }
}
function paired(d: Design, seed: number, question: Decision, entry?: Entry) {
  const a = branch(d, seed, question, true, entry)
  const b = branch(d, seed, question, false, entry)
  if (!a.first || !b.first || a.before !== b.before || !a.won || !b.won) return
  return { a, b, yes: a.first, no: b.first }
}

function measure(d: Design, seed: number): Mechanisms {
  const findings: Finding[] = []
  const add = (id: CaseID, proven: boolean, detail: string) => findings.push({ id, proven, detail })
  if (d.voyage) {
    const forks = [0, 1, 2].filter(i => {
      const sea = chart(d.voyage!, i)
      const paid = new Set<string>()
      for (const path of sea.solutions) {
        let p = initialRoute()
        for (const k of path.keys) {
          const step = sail(sea, p, k as Helms)
          if (typeof step === 'string') break
          p = step
        }
        if (p.keys.length === sea.cells.length && p.amber + p.jade >= sea.goal) paid.add(payout(p))
        if (paid.size === 2) return true
      }
      return false
    })
    add('X00', forks.length === 3, forks.length + ' / 3 段可沿不同航线分别取得星砂、护幕')
    if (d.main === 'echo') {
      const x = switchTest(d, seed, true)
      add(
        'X01',
        !!x?.changed,
        !x
          ? '未能建立同图对照'
          : x.changed
            ? '立即连印选星砂，停手 ' + x.rows[3].hold / 60 + ' 秒改选护幕，再晚 2 秒都未开门'
            : '延迟连印时，未验证护幕能挽回一次开门',
      )
    }
  }
  if (d.wind) {
    const w = d.wind
    const rows = w.routes.map((r, i) => {
      const exact = replayFlight(w, i)
      // Leave the jump and steering unchanged, move the second press past the test.
      return exact.done && !replayFlight(w, i, r.plan, 1000).done
    })
    add(
      'X02',
      rows.every(Boolean),
      '仅撤去空中发力，' + rows.filter(Boolean).length + ' / 3 条原航迹无法穿完风环',
    )
  }
  if (d.sigil) {
    const { logic, rooms } = d.sigil
    const rows = rooms.map(r =>
      ['J', 'K'].filter(
        k =>
          r.witness.includes(k) &&
          solves(logic, r, r.witness) &&
          !solves(logic, r, r.witness.replaceAll(k, '')),
      ),
    )
    add(
      'X03',
      rows.some(v => v.length === 2),
      '逐段拿掉一类按键，原解依赖 ' +
        rows.map(r => r.join('、') || '方向键').join(' / ') +
        '。仅检验这三条解法',
    )
  }
  const incomplete = '未取得两条均通关的配对记录'
  if (splitRoad(d)) {
    const r = paired(d, seed, 'route')
    const ok = !!r && r.yes.room === 4 && r.no.room === 4 && r.yes.verb !== r.no.verb
    add(
      'X04',
      ok,
      r
        ? '星落港用' +
            playbooks[r.yes.verb].short +
            '，回音栈道用' +
            playbooks[r.no.verb].short +
            '，两路均通关'
        : incomplete,
    )
  }
  if (d.episode) {
    const r = paired(d, seed, 'encounter')
    const active = !!r && r.yes.ward > r.no.ward && r.no.dust > r.yes.dust
    add(
      'X05',
      active,
      r
        ? '借出信物多 ' +
            (r.yes.ward - r.no.ward) / 60 +
            ' 秒护幕，保留多 ' +
            (r.no.dust - r.yes.dust) +
            ' 份星砂'
        : incomplete,
    )
    if (d.episode.sequel) {
      const remembered = !!r && !!r.a.memory && !!r.b.memory && r.a.memory !== r.b.memory
      add(
        'X06',
        remembered,
        remembered ? '只改初遇选择，重逢时听到了两段不同的回应' : r ? '重逢时未验证出不同回应' : incomplete,
      )
    }
  }
  if (doubleShore(d)) {
    const first = drive(d, seed, 'keeper').game
    const next = first.screen === 'won' && nextEntry(first, 'keeper')
    const r = next && paired(d, seed + 97, 'post', next)
    const changed = !!r && !!r.a.verb && !!r.b.verb && r.a.verb !== r.b.verb && r.a.end !== r.b.end
    add(
      'X07',
      changed,
      r
        ? '再战接信走向「' +
            r.a.end +
            '」，留信走向「' +
            r.b.end +
            '」' +
            (changed ? '，终幕玩法随之改变' : '，未验证两项差别')
        : incomplete,
    )
  }
  if (d.story !== 'letter') {
    const r = paired(d, seed, 'ask')
    add(
      'X08',
      !!r && r.yes.room === 2 && r.no.room === 3 && r.a.saved && !r.b.saved,
      r ? '营救进入支路，赶路直达下一段，均可完成主线' : incomplete,
    )
  }
  return { seed, findings, proven: findings.filter(x => x.proven).map(x => x.id) }
}

// Designs are small serializable rule sets. Include plans and witnesses, which
// the edition fingerprint intentionally omits. Reuse only exact inputs.
const memo = new Map<string, Mechanisms>()
export function mechanisms(d: Design, seed = 17) {
  const key = seed + '/' + JSON.stringify(d)
  let out = memo.get(key)
  if (!out) {
    out = measure(d, seed)
    if (memo.size >= 192) memo.delete(memo.keys().next().value!)
    memo.set(key, out)
  }
  return out
}

export function changes(a: CaseID[], b: CaseID[]) {
  return { gained: b.filter(k => !a.includes(k)), lost: a.filter(k => !b.includes(k)) }
}
export function changedCases(a: Design, b: Design, seed: number) {
  return changes(mechanisms(a, seed).proven, mechanisms(b, seed).proven)
}
export const caseNames = (keys: CaseID[]) => keys.map(k => checks[k][0]).join('、')
export const protects = (keys: CaseID[]) => (keys.length ? ['未复现已验证的取舍 · ' + caseNames(keys)] : [])
export function newAxes(keys: CaseID[]): Axis[] {
  return [...new Set(keys.map(k => checks[k][1]))]
}

export type Receipt = {
  version: typeof coreProtocol
  sample: Observation
  hold: Observation
  gained: CaseID[]
  lost: CaseID[]
  unconfirmed: CaseID[]
}
type Observation = { seed: number; from: CaseID[]; to?: CaseID[] }
function group(a: Design, b: Design | undefined, seed: number): Observation {
  return {
    seed,
    from: [...mechanisms(a, seed).proven],
    ...(b ? { to: [...mechanisms(b, seed).proven] } : {}),
  }
}
function summarize(sample: Observation, hold: Observation): Receipt {
  const first = changes(sample.from, sample.to ?? sample.from)
  const second = changes(hold.from, hold.to ?? hold.from)
  const gained = first.gained.filter(k => second.gained.includes(k))
  const lost = [...new Set([...first.lost, ...second.lost])]
  const unconfirmed = first.gained.filter(k => !hold.to?.includes(k))
  return { version: coreProtocol, sample, hold, gained, lost, unconfirmed }
}
export function compareCases(a: Design, b: Design | undefined, sample: number, hold: number): Receipt {
  return summarize(group(a, b, sample), group(a, b, hold))
}
export function validReceipt(r: Receipt, changed: boolean) {
  const valid = (keys: CaseID[]) =>
    Array.isArray(keys) &&
    keys.length <= Object.keys(checks).length &&
    keys.every(k => typeof k === 'string' && Object.hasOwn(checks, k)) &&
    new Set(keys).size === keys.length
  const group = (s: Observation) =>
    !!s &&
    Object.keys(s).length === (changed ? 3 : 2) &&
    Number.isSafeInteger(s.seed) &&
    s.seed >= 0 &&
    s.seed <= 4294967396 &&
    valid(s.from) &&
    (changed ? valid(s.to!) : !Object.hasOwn(s, 'to'))
  if (
    !r ||
    Object.keys(r).length !== 6 ||
    r.version !== coreProtocol ||
    !group(r.sample) ||
    !group(r.hold) ||
    r.sample.seed === r.hold.seed
  )
    return false
  const actual = summarize(r.sample, r.hold)
  return (['gained', 'lost', 'unconfirmed'] as const).every(
    k => valid(r[k]) && r[k].join() === actual[k].join(),
  )
}

// Audit seeds are never used by study() to generate, score or rerank candidates.
export function auditChoices(from: Design, current: Design, seeds: number[]) {
  function summarize(d: Design) {
    const runs = seeds.map(s => mechanisms(d, s))
    return runs[0].findings.map(x => {
      const confirmed = runs.filter(m => m.proven.includes(x.id)).length
      return { id: x.id, name: checks[x.id][0], confirmed, total: runs.length, example: x.detail }
    })
  }
  const baseline = summarize(from),
    candidate = summarize(current)
  const proved = (rows: typeof baseline) => rows.filter(x => x.confirmed === x.total).map(x => x.id)
  return {
    version: coreProtocol,
    seeds,
    baseline,
    candidate,
    ...changes(proved(baseline), proved(candidate)),
    switch: switchTest(current, seeds[0], true),
  }
}
