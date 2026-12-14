import test from 'node:test'
import assert from 'node:assert/strict'
import {
  base,
  type Design,
  verbs,
  alone,
  checkDesign,
  roomVerb,
  variant,
  scene,
  creature,
  fingerprint,
} from '../src/tide/design.ts'
import {
  create,
  tick,
  pace,
  count,
  LEFT,
  RIGHT,
  J,
  JUMP,
  L,
  dialogue,
  inheritedEntry,
  progressText,
  capacity,
  spin,
} from '../src/tide/world.ts'
import { take, actors, drive, replay, hash, splitMoment } from '../src/tide/pilot.ts'
import { routeProof, verifyRecord, recording, decode, pass } from '../src/pipeline/evidence.ts'
import { keyTimes, sampleInk } from '../src/pipeline/measure.ts'
import type { Line } from '../src/pipeline/line.ts'
import preset from '../src/pipeline/example.json' with { type: 'json' }
const sample = preset as unknown as Line
const d = sample.d
const a = sample.versions.at(-1)!.d
test('each concept has a playable standalone rule, objective, legal trace and a distinct win condition', () => {
  const results = new Set<string>()
  for (const v of verbs) {
    const proto = alone(d, v)
    assert.deepEqual(proto.side, [])
    const entry = { solo: true, room: 1 }
    const { game: g, trace } = take(proto, 'keeper', 17, entry)
    assert(pass(g), v)
    assert.deepEqual(g.closed, [1])
    assert.deepEqual(g.verbs, [v])
    assert.equal(hash(replay(proto, 17, trace, entry)), hash(g))
    assert(g.logs.some(x => x.kind === 'clear'))
    assert(
      g.logs.some(x =>
        x.note.includes({ echo: '连起', guide: '抵达', counter: '反震成功', salvage: '送达' }[v]),
      ),
    )
    assert(!take(proto, 'spam', 17, entry).game.closed.length)
    const proof = routeProof(d, v)
    assert(proof.ok && proof.trivial === 0)
    results.add(hash(g))
  }
  assert.equal(results.size, 4)
})
test('all supported main and auxiliary counts are schedulable and present along the rescue path', () => {
  for (const main of verbs)
    for (let count = 0; count < 4; count++)
      for (const story of ['letter', 'promise'] as const) {
        const side = verbs.filter(v => v !== main).slice(0, count)
        const x = { ...base, main, side, story }
        checkDesign(x)
        const roomIds = story === 'letter' ? [0, 1, 3, 4, 5] : [0, 1, 2, 3, 4, 5]
        assert.deepEqual(new Set(roomIds.map(i => roomVerb(x, i))), new Set([main, ...side]))
        const g = drive(x, 37, 'keeper').game
        assert(pass(g))
        assert.deepEqual(new Set(g.verbs), new Set([main, ...side]))
      }
})
test('real input cases include three endings, smith, a lost stake, boss hand-off and earned double inheritance', () => {
  const runs = actors.map(style => take(d, style, 17).game)
  const cleared = runs.filter(pass)
  assert.deepEqual(new Set(cleared.map(g => g.result)), new Set(['鲸鸣归海', '灯火相随', '独行过海']))
  assert(cleared.some(g => g.alternate))
  assert(cleared.some(g => g.duet && !g.alternate))
  assert(cleared.some(g => g.upgrade) && cleared.some(g => !g.upgrade))
  assert(cleared.some(g => g.contract === 'declined'))
  const good = cleared.find(g => g.contract === 'complete')!
  assert(good && good.visited.includes('forge') && good.visited.includes('contract'))
  const double = inheritedEntry(good, 'double')!
  assert(double.gift === 'double' && double.seals === good.inherit)
  const next = create(d, 114, double)
  assert.equal(next.dust, Math.min(6, 3 + good.inherit))
  assert.equal(next.maxhp, create(d).maxhp + 2)
  assert(next.stage.interval < create(d, 114).stage.interval)
  tick(next, L)
  assert.equal(next.ward, 81)
  assert(pass(drive(d, 114, 'keeper', double).game))
  assert.equal(inheritedEntry(cleared.find(g => g.contract === 'declined')!, 'double'), undefined)
  assert.equal(inheritedEntry(take(a).game, 'feather'), undefined)
  const failed = Array.from({ length: 24 }, (_, i) => take(d, 'rush', i + 6).game).find(
    g => g.contract === 'failed',
  )
  assert(failed && !inheritedEntry(failed, 'double'))
})
test('the optional contract can be enabled even without forging and never blocks the main route', () => {
  const plain: Design = { ...base, pact: 'light', cycle: 'simple' }
  const skipped = take(plain, 'sprinter').game
  assert(skipped.visited.includes('contract') && !skipped.visited.includes('forge') && pass(skipped))
  assert.equal(scene(plain, 3), 'kiln')
  assert.notEqual(scene(base, 3), 'kiln')
  assert.equal(creature(d, 1), 'moth')
  assert.equal(creature(d, 3), 'ray')
  assert.equal(creature(d, 5), 'whale')
  const withReward = take(plain).game
  assert.equal(withReward.contract, 'complete')
  assert(withReward.dust <= capacity)
})
test('the choice interface can be entered by exact replay, paused and answered with a legal input', () => {
  const keeper = take(d)
  const when = keeper.game.logs.find(x => x.note === '下桥救援')!.at
  const g = replay(d, keeper.seed, keeper.trace.slice(0, when - 1))
  assert.equal(g.screen, 'ask')
  assert.equal(dialogue(g).text, d.lines.ask)
  tick(g, 0)
  tick(g, J)
  assert.equal(g.stage.i, 2)
  const no = replay(d, keeper.seed, keeper.trace.slice(0, when - 1))
  tick(no, 0)
  tick(no, 16)
  assert.equal(no.stage.i, 3)
  assert(!no.saved)
  assert.notEqual(hash(g), hash(no))
})
test('the light and high-road geometry create real jump decisions and cargo slows the player', () => {
  const s = create({ ...base, main: 'salvage', side: [], terrain: 'isles' }, 17, { solo: true, room: 1 })
  const speed = pace(s)
  for (let i = 0; i < 18; i++) tick(s, RIGHT)
  tick(s, J)
  assert.equal(count(s.carry), 1)
  assert(pace(s) < speed)
  const before = s.health
  for (let i = 0; i < 54; i++) {
    tick(s, RIGHT)
    if (s.falls) break
  }
  assert.equal(s.falls, 1)
  assert.equal(s.health, before - 1)
  assert.equal(s.carry, 0)
  assert.equal(s.collect, 0)
  const g = create({ ...base, terrain: 'isles' }, 17, { room: 1 })
  for (let i = 0; i < 70; i++) tick(g, RIGHT | (i === 29 ? JUMP : 0))
  assert.equal(g.falls, 0)
  assert(g.prize)
})
test('a repeated action cannot finish the reflection prototype, including fast cadence', () => {
  for (const stance of ['wait', 'chase'] as const)
    for (const level of ['sharp', 'gentle', 'normal'] as const)
      for (const period of [2, 5, 9, 13, 21, 137]) {
        const g = create({ ...alone(base, 'counter'), difficulty: level, stance }, 71, {
          room: 1,
          solo: true,
        })
        for (let i = 0; i < 1100; i++) tick(g, i % period === 0 ? J : 0)
        assert(!pass(g))
      }
})
test('the pressure-test regression for the return bridge and a loaded bag has a stable route', () => {
  const hard: Design = {
    ...base,
    main: 'salvage',
    side: ['echo', 'guide'],
    flame: 'beacon',
    form: 'bond',
    cycle: 'forge',
    pact: 'light',
    story: 'aid',
    terrain: 'isles',
  }
  const trial = take(hard, 'keeper', 616)
  assert.equal(trial.game.screen, 'won', progressText(trial.game))
  assert.equal(trial.game.falls, 0)
  assert.deepEqual(trial.trace, take(hard, 'keeper', 616).trace)
})
test('synchronized runs stop at a physical divergence, support exact seeking and deterministic controls', () => {
  const A = take(a),
    B = take(d)
  const t = splitMoment(A, B)
  assert(t > 0 && t < Math.min(A.trace.length, B.trace.length))
  const x = replay(a, A.seed, A.trace, {}, t),
    y = replay(d, B.seed, B.trace, {}, t)
  assert.notEqual(x.stage.i, y.stage.i)
  assert.notEqual(x.stage.verb, y.stage.verb)
  assert.equal(x.t, y.t)
  for (let i = t; i < A.trace.length; i++) tick(x, A.trace[i])
  assert.equal(hash(x), hash(A.game))
  assert.equal(splitMoment(A, B), t)
})
test('a manual trace carries its rule set and detects timing, input, terminal and world changes', () => {
  const { game, trace, entry } = take(a)
  const r = recording(game, trace, entry, 'content', '保留下桥选择')
  assert.deepEqual(decode(r.keys), trace)
  assert(verifyRecord(r))
  for (const wrong of [
    { d },
    { end: 'other' },
    { keys: r.keys.slice(2) },
    { won: false },
    { keys: '!' },
    { keys: r.keys + '0' },
  ])
    assert(!verifyRecord({ ...r, ...wrong }))
  assert.notEqual(fingerprint(d), fingerprint(a))
  assert.notEqual(fingerprint(a), fingerprint({ ...a, lines: { ...a.lines, ask: '另一个问题' } }))
})
test('world clock, limits and controls stay bounded across randomized arrangements', () => {
  for (let i = 0; i < 96; i++) {
    const main = verbs[i % 4]
    const setup: Design = {
      ...base,
      ...variant,
      main,
      side: verbs.filter(k => k !== main).slice(0, (i % 3) + 1),
      form: 'bond',
      story: 'promise',
      cycle: 'return',
      pact: 'clean',
      terrain: spin(i, 37) > 0.55 ? 'terrace' : 'isles',
      foe: 'both',
      difficulty: i % 2 ? 'normal' : 'sharp',
    }
    const { game: g, trace } = take(setup, 'keeper', 197 + i)
    assert(pass(g), 'guarded route ' + i)
    assert(g.health <= g.maxhp && g.health > 0 && g.dust >= 0 && g.dust <= capacity)
    assert(trace.every(b => Number.isInteger(b) && b >= 0 && b <= 63 && (!(b & LEFT) || !(b & RIGHT))))
    assert.equal(trace.length, g.t)
    const stamp = hash(g)
    tick(g, RIGHT)
    assert.equal(hash(g), stamp)
  }
})
test('rendered-edge bins are sensitive to foreground occlusion and ignore off-screen samples', () => {
  const blank = new Uint8ClampedArray(1280 * 30 * 4)
  const white = blank.slice()
  white.fill(255)
  const ink = { x: 0, y: 15, r: 0, sweep: true }
  const sample = (data: Uint8ClampedArray) => sampleInk(data, blank, 1280, 30, ink, 0, 0, 1)
  assert.equal(sample(white).percent, 100)
  assert.equal(sample(blank).blocked, 48)
  const left = white.slice()
  for (let i = 0; i < 30; i++) left.fill(0, (i * 1280 + 640) * 4, (i * 1280 + 1280) * 4)
  assert.equal(sample(left).percent, 50)
  const times = keyTimes(take(d))
  assert(times.length >= 6)
  assert(times.every((t, i) => !i || t > times[i - 1]))
})

test('the two dock choices have distinct rules, scenery and rewards in a single frame of play', () => {
  const before = take(d, 'artist', 802)
  const event = before.game.logs.find(x => x.kind === 'choice' && x.note.startsWith('星落港'))!
  assert(event)
  const a = replay(d, before.seed, before.trace, {}, event.at - 1)
  const b = replay(d, before.seed, before.trace, {}, event.at - 1)
  assert.equal(a.screen, 'route')
  assert.equal(hash(a), hash(b))
  tick(a, J)
  tick(b, 16)
  assert(a.port && !b.port)
  assert.equal(a.stage.verb, 'salvage')
  assert.equal(b.stage.verb, 'counter')
  assert.equal(scene(d, 4, a.port), 'port')
  assert.notEqual(scene(d, 4, a.port), scene(d, 4, b.port))
  assert.equal(a.stage.enemy, 'ray')
  assert.equal(b.stage.enemy, 'moth')
  const alternate = take(d, 'saver', 802)
  assert(before.game.flows.includes('星港加赠'))
  assert(alternate.game.flows.includes('栈道护幕'))
  const boss = alternate.game.logs.find(e => e.kind === 'begin' && e.i === 5)!
  assert.equal(replay(d, 802, alternate.trace, {}, boss.at).ward, 200)
  assert([alternate, before].every(r => pass(r.game) && r.game.visited.includes('contract')))
  const proof = routeProof(d)
  assert.equal(proof.reachable, 7)
  assert(proof.ok)
})
test('all pairs of main and secondary mechanics allow both a star port run and a bridge run', () => {
  for (const main of verbs)
    for (const side of verbs.filter(k => k !== main)) {
      const x: Design = {
        ...base,
        main,
        side: [side],
        form: 'link',
        crossing: 'fork',
        terrain: 'terrace',
        story: 'aid',
      }
      const proof = routeProof(x)
      assert.equal(proof.reachable, 7)
      assert(proof.ok, main + ' and ' + side)
      assert.notEqual(roomVerb(x, 4, true), roomVerb(x, 4, false))
      assert.equal(routeProof(x, main).reachable, 1)
    }
})

test('opposite shores require a previous win, rescue, two runs and an explicit mail choice', async () => {
  const { letterSample, nextTake } = await import('../src/tide/pilot.ts')
  const first = take(d, 'keeper')
  assert.equal(first.game.port, true)
  const second = nextTake(first)!
  assert.equal(second.entry.shore, 'port')
  assert.equal(second.game.port, false)
  assert.equal(second.game.carryMail, true)
  assert.equal(second.game.vow, false)
  assert.equal(second.game.result, '双岸来信')
  assert(!first.game.visited.includes('post'))
  const unearned = take(d, 'keeper', 114, { shore: 'bridge', lap: 1 })
  assert.equal(unearned.game.shore, undefined)
  assert(!unearned.game.visited.includes('post'))
  const again = letterSample(d)!
  const offer = replay(d, again.seed, again.prefix, again.entry)
  assert.equal(offer.screen, 'post')
  assert(offer.saved)
  const no = structuredClone(offer)
  tick(offer, J)
  tick(no, 16)
  assert.equal(offer.stage.verb, 'salvage')
  assert.equal(no.screen, 'vow')
  tick(no, 0)
  tick(no, J)
  assert.equal(no.stage.verb, 'guide')
  assert(!no.carryMail)
  const other = nextTake(take(d, 'saver'))!
  assert.equal(other.game.result, '双岸来信')
  assert.equal(other.entry.shore, 'bridge')
  const skipped = nextTake(take(d, 'artist'))!
  assert(skipped.game.visited.includes('post') && !skipped.game.carryMail && skipped.game.vow)
  const straight = nextTake(take(d, 'rookie'))!
  assert.equal(straight.game.port, false)
  assert(!straight.game.visited.includes('post'))
  const proof = routeProof(d)
  assert.equal(proof.runs, 26)
  assert(proof.story.includes('双岸来信'))
  assert.equal(letterSample({ ...d, crossing: 'fork' }), undefined)
})
test('a cautious collector learns to bank smaller batches after dropping a heavy load', async () => {
  const { nextTake } = await import('../src/tide/pilot.ts')
  for (const seed of [21327, 21543]) {
    const cfg: Design = {
      ...base,
      main: 'echo',
      side: ['salvage'],
      crossing: 'letters',
      pact: 'off',
      story: 'promise',
      cycle: 'return',
      terrain: 'isles',
      foe: 'moth',
      form: 'bond',
      path: seed === 21327 ? 'straight' : 'turn',
    }
    const twice = nextTake(take(cfg, 'saver', seed))!
    assert(twice.game.carryMail)
    assert(twice.game.damage < twice.game.maxhp)
    assert.equal(twice.game.result, '双岸来信')
    assert(twice.game.logs.some(e => e.kind === 'pick' && e.note.startsWith('送达 2 簇')))
  }
})
