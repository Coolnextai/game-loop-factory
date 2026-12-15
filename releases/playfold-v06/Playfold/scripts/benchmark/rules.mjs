// Independent checks of the task specifications. No expected values are read
// inside the calculators. These calculations do not test generated games.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const sum = a => a.reduce((s, x) => s + x, 0)
function harvest(price, days, sale, wallet = 48) {
  const start = wallet,
    plots = [],
    payments = []
  let initial
  for (let day = 1; day <= 8; day++) {
    while (plots[0] === day) {
      wallet += sale
      plots.shift()
      payments.push(day)
    }
    while (plots.length < 3 && wallet >= price && day + days <= 8) {
      plots.push(day + days)
      wallet -= price
    }
    if (day === 1) initial = plots.length
  }
  return { profit: wallet - start, first: payments[0], initial }
}
function wind(draw) {
  // Count the subsets containing one or more wind cards.
  let all = 0,
    hits = 0
  for (let mask = 0; mask < 1 << 12; mask++) {
    if (mask.toString(2).split('1').length - 1 !== draw) continue
    all++
    if (mask & 7) hits++
  }
  return { all, hits, p: hits / all }
}
function letters(picks) {
  let count = 0,
    points = 0
  for (const card of picks) {
    if (card === 'W') points += 1 + (++count === 2 ? 6 : 0)
    if (card === 'N') points += 3
  }
  return points
}
function expedition(floor, target) {
  // Exhaust the contingent strategies. A trip cannot be taken without its fee.
  function best(balance, left) {
    if (balance >= target || !left || balance < 300) return Number(balance >= target)
    return Math.max(...branches(balance, left))
  }
  function branches(balance, left) {
    const gain = n => best(balance - 300 + n, left - 1)
    return [gain(450), 0.4 * gain(800) + 0.6 * gain(floor)]
  }
  return {
    floor,
    target,
    successByFirstChoice: branches(500, 2),
    riskNet: 0.4 * 800 + 0.6 * floor - 300,
    afterLoss: 500 - 300 + floor,
  }
}
const shop = (x, y) => ({ elapsed: Math.max(x, y) + 10, idle: Math.max(x - y, 0) })
function race(first) {
  const scores = [first, 6, 4, 3, 2, 1]
  const teamA = sum([0, 4, 5].map(i => scores[i]))
  const teamB = sum(scores) - teamA
  return [teamA, teamB, teamA - teamB]
}
function tower(cap) {
  return [[24], [12, 24], [8, 16, 24]].map(hours => {
    let last = 0,
      stock = 0,
      total = 0
    for (const h of hours) {
      stock = Math.min(cap, stock + ((h - last) * 60) / 6)
      total += Math.floor(stock / 40)
      stock %= 40
      last = h
    }
    return total
  })
}
function flags(interval, departures) {
  assert(departures.length <= 2)
  return [0, 30, 60, 90].map(t =>
    departures.includes(t) ? 7 : Math.max(2, 8 - 2 * Math.floor(t / interval)),
  )
}
function garden(bonus, plan) {
  let cash = 6,
    fixed = 1,
    recycler = false,
    seeds = 3
  const ledger = []
  for (const [i, option] of [...plan].entries()) {
    const price = { R: 3, H: 4, S: 2, '-': 0 }[option]
    if (price > cash || (option === 'R' && recycler) || !seeds)
      return { valid: false, ledger, blocked: i + 1 }
    cash -= price
    if (option === 'R') recycler = true
    if (option === 'H') fixed += 2
    const power = fixed + (option === 'S' ? 2 : 0)
    seeds = Math.max(0, seeds - Math.max(0, [1, 3, 5, 7][i] - power))
    cash += 1 + (recycler ? bonus : 0)
    ledger.push({ power, cash, seeds })
  }
  return { valid: true, won: plan.length === 4 && seeds >= 1, ledger }
}
function depot(space, actions) {
  let q = ['BCA', 'CB', 'BAD'],
    order = 'ACABDCBB',
    held = '',
    steps = 0
  const open = i => q[i].length > 0 && (q[i][0] === order[0] || held.length < space)
  const history = []
  for (const key of actions.replaceAll(' ', '')) {
    if (key === 'U') {
      assert(history.length)
      ;[q, order, held, steps] = history.pop()
      continue
    }
    history.push([q.slice(), order, held, steps])
    if (key === 'H') {
      assert(held.includes(order[0]))
      held = held.replace(order[0], '')
      order = order.slice(1)
    } else {
      const i = Number(key) - 1
      assert(open(i))
      const x = q[i][0]
      q[i] = q[i].slice(1)
      if (x === order[0]) order = order.slice(1)
      else held += x
    }
    steps++
  }
  return {
    available: q.filter((x, i) => open(i)).length,
    free: space - held.length,
    steps,
    won: !order.length,
  }
}
function ring(ms, full = 120) {
  if (ms < -750 || ms >= 750) return null
  return Math.abs(ms) <= full ? 2 : Math.abs(ms) <= 240 ? 1 : 0
}
function narrative(threshold) {
  const paths = [],
    ends = new Set()
  let maximum = 0
  function play(actions = '', spent = 0, bridge = 0, letter = 0, ledger = []) {
    maximum = Math.max(maximum, bridge + letter)
    const ending = bridge >= 3 ? (letter >= 2 ? 'both' : 'boat') : letter >= 2 ? 'reunion' : 'neither'
    ends.add(ending)
    if (actions.length === 7) {
      paths.push({ actions, ledger, ending })
      return
    }
    const cost = spent >= threshold ? 1 : 2
    if (spent + cost <= 7)
      for (const action of ['B', 'L']) {
        play(
          actions + action,
          spent + cost,
          bridge + Number(action === 'B'),
          letter + Number(action === 'L'),
          [...ledger, cost],
        )
      }
    play(actions + '-', spent, bridge, letter, [...ledger, 0])
  }
  play()
  const example = paths.find(x => x.actions === 'BLBLB--')
  return {
    threshold,
    maximum,
    ends: [...ends].sort(),
    example: example ?? null,
    fullLengthPaths: paths.length,
    bothPaths: paths.filter(x => x.ending === 'both').length,
  }
}
export function checks() {
  const w3 = wind(3),
    w4 = wind(4),
    p3 = expedition(200, 900),
    p3b = expedition(0, 900),
    s = shop(90, 45)
  const a = depot(2, '111H33H23HH2'),
    b = depot(3, '13311H322H'),
    g = garden(2, 'RHHH'),
    g2 = garden(1, 'RHHH'),
    other = garden(1, '-HSS')
  const early = narrative(4),
    late = narrative(6)
  const math = {
    P01: [
      harvest(8, 2, 14).profit,
      harvest(16, 4, 38).profit,
      harvest(16, 4, 38).first,
      harvest(16, 4, 38, 24).initial,
    ],
    P02: [100 * w3.p, 100 * (1 - (1 - w3.p) ** 4), letters('WNWN'), 100 * w4.p],
    P03: [450 - 300, p3.riskNet, (100 * (450 - 200)) / (800 - 200), p3b.riskNet],
    P04: [s.elapsed, s.idle, (100 * s.idle) / s.elapsed, shop(90 - 20, 45 + 20).elapsed],
    P05: [
      ...race(8).slice(0, 2),
      Array.from({ length: 25 }, (_, i) => i).find(x => !race(x)[2]),
      race(11)[2],
    ],
    P06: [...tower(120), sum(tower(240))],
    P07: [flags(60, [])[2], sum(flags(60, [])), sum(flags(60, [60, 90])), sum(flags(30, []))],
    P08: [g.ledger[0].cash, g.ledger[1].cash, g.ledger.at(-1).power, g2.ledger[1].cash],
    P09: [depot(2, '12').available, depot(2, '12U').free, a.steps, depot(3, '12').available],
    P10: [ring(-120), ring(121), ring(241), ring(150, 160)],
    P11: [7 - sum(early.example.ledger.slice(0, 2)), early.example.ledger[2], early.maximum, late.maximum],
  }
  assert.equal(harvest(8, 2, 14, 24).profit, 54)
  assert.equal(letters('WWWN'), 12)
  assert(Math.abs(p3.successByFirstChoice[1] - 0.64) < 1e-9)
  assert.equal(p3b.afterLoss, 200)
  assert.equal(shop(70, 65).idle, 5)
  assert.equal(sum(flags(30, [60, 90])), 28)
  assert(g.won && !g2.valid && g2.blocked === 3 && other.won)
  assert(a.won && b.won && b.steps === 10)
  assert.deepEqual(
    [-751, -750, -241, -240, -120, 0, 120, 121, 240, 241, 749, 750].map(t => ring(t)),
    [null, 0, 0, 1, 2, 2, 2, 1, 1, 0, 0, null],
  )
  assert.equal(ring(161, 160), 1)
  assert.deepEqual(
    early.ends.filter(x => x !== 'both'),
    late.ends,
  )
  assert(early.bothPaths > 0 && late.bothPaths === 0)
  return {
    math,
    details: {
      P02: {
        w3,
        w4,
        finalPick: [0, 1, 2].map(n => {
          const prefix = 'W'.repeat(n) + 'N'.repeat(3 - n)
          return {
            windBefore: n,
            windDelta: letters(prefix + 'W') - letters(prefix),
            normalDelta: letters(prefix + 'N') - letters(prefix),
          }
        }),
      },
      P03: [expedition(200, 800), p3, p3b],
      P08: { original: g, oldPathAfterChange: g2, alternative: other },
      P09: { base: a, expanded: b },
      P10: { sameErrors: [-150, 150, 161].map(ms => [ms, ring(ms), ring(ms, 160)]) },
      P11: [early, late],
    },
  }
}
export function audit(ref) {
  const { math, details } = checks()
  const rows = ref.tasks.flatMap(q =>
    q.probes.map((item, i) => {
      assert.equal(item.id, q.id + '-' + (i + 1))
      const calculated = math[q.id][i]
      const ok = Number.isFinite(calculated) && Math.abs(calculated - item.expected) <= item.tol + 1e-10
      return { ...item, calculated, ok }
    }),
  )
  assert.equal(rows.length, 44)
  return {
    scope: '按题意独立复算题卡数值，未调用生成模型，不能据此给作品判分。',
    first: rows.filter(x => x.stage === '首版' && x.ok).length,
    revision: rows.filter(x => x.stage === '改版' && x.ok).length,
    failed: rows.filter(x => !x.ok).map(x => x.id),
    rows,
    details,
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const ref = JSON.parse(readFileSync(new URL('judge/contract.json', import.meta.url)))
  const output = audit(ref)
  console.log(
    'Task specifications',
    output.first + '/33 first build',
    output.revision + '/11 revision',
    'mismatch',
    output.failed,
  )
  const dest = new URL('results/answers.json', import.meta.url)
  if (process.argv.includes('--check')) assert.deepEqual(output, JSON.parse(readFileSync(dest)))
  else writeFileSync(dest, JSON.stringify(output, null, 2) + '\n')
  if (output.failed.length) process.exitCode = 1
}
