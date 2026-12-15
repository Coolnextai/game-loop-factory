// Fixed local prompts. The audit seeds never participate in generating or ranking edits.
// Run with --check to compare with the report committed with this version.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { commissioned, requestFrom, generateLab, proposalInput } from '../src/pipeline/producer.ts'
import { generateAir, airRevision, family } from '../src/pipeline/flightLab.ts'
import { aimFor } from '../src/pipeline/experience.ts'
import { wantsVoyage } from '../src/tide/voyage.ts'
import { checkLine } from '../src/pipeline/check.ts'
import { refinePrototype, assessLanes } from '../src/pipeline/prototype.ts'
import { compareRuns } from '../src/pipeline/paired.ts'
import { productionReport } from '../src/pipeline/production.ts'
import { offersOf } from '../src/pipeline/concepts.ts'
import { complete, produce } from '../src/pipeline/line.ts'
import { evaluate, routeProof, seedsFor } from '../src/pipeline/evidence.ts'
import { fingerprint } from '../src/tide/design.ts'
import { take, hash, replay } from '../src/tide/pilot.ts'

const development = [
  '做一个双船冒险，右船重复左船上一步，带上星砂和护幕。加入 NPC 支线。',
  '试试镜海双航，航道反过来移动。主角是信使少女，侧重成长和继承再战。',
  '做一个双城接力的双船冒险，轮流操舵。关卡面向新手，不要 NPC 支线。',
  '双船可以交换航道，要有剧情回访、重逢和多个结局，给我两种小怪。',
  '做一款风环动作冒险，落地蓄力，二段跳穿过风环，想要多种打法。',
  '做一款滑翔穿环的游戏。希望有更清晰的预警和救援剧情。',
  '风环动作，助跑蓄风，最高点悬停。月夜里加 NPC 委托。',
  '空中动作游戏。想练习起跳后再冲刺，落地前穿完风环。关卡难一点。',
  '设计星台解谜，灯灵慢我两步，按 K 换位，点亮金环。',
  '做星台解谜，想让玩家自己找到多种解法，出错能救回来。剧情里要有重逢。',
  '星台解谜，移动后点亮相邻两格，想看更多可选路线。',
  '做一个星台冒险，灯灵慢一步跟随。希望有成长和继承再战。',
]
// Freeze these additional briefs after choosing the ranking policy on the first 12.
const unseen = [
  '双船航行，想让两边反向，K 键翻转，保留救援剧情。黑发男主，钟声配乐。',
  '双船右侧延迟一步出发。做一个能反复玩的新手游戏，不要额外的 NPC。',
  '我想用二段跳穿越风环，第一次先练习，后面要有多结局和工坊。',
  '高难跑酷，助跑蓄能，空中冲刺，给追求时机的玩家。加一段人物委托。',
  '做一个星台换位解谜。两个角色联动点灯，冒险结束后带着加护再来一次。',
  '用星台做一个走错也有机会的冒险。灯灵慢我三步，有 NPC 剧情支线。',
]
const cases = [...development, ...unseen]
const blockedSeeds = new Set([0, 1, 2, 3, 4].flatMap(n => [...seedsFor(n, true), ...seedsFor(n, false)]))
const rows = []
const metrics = m => ({
  clears: m.clears,
  played: m.played,
  novice: m.novice,
  spam: m.spam,
  paths: m.paths,
  endings: m.endings.length,
  distinct: m.distinct,
  medianFrames: m.median,
  damage: m.damage,
  frames: m.sample.filter(v => v.actor !== 'spam').reduce((n, r) => n + r.time, 0),
  returned: m.returned,
  starts: m.starts,
  delivery: m.delivered,
  choice: m.proof.content.some(s => s.startsWith('借出与保留')),
  reunion: m.proof.content.some(s => s.startsWith('重逢对白')),
})
for (const [i, brief] of cases.entries()) {
  const seed = 10103 + i * 587
  const q = requestFrom(brief, { rounds: 4 }, 'auto')
  const kind = wantsVoyage(brief) ? 'voyage' : family(brief)
  const lab =
    kind === 'voyage'
      ? undefined
      : kind === 'wind'
        ? await generateAir({ brief, seed, generation: 1, aim: aimFor(brief), intent: airRevision(brief) })
        : await generateLab(proposalInput(brief, seed))
  const first = { ...commissioned(q, lab), studio: true }
  const p = await produce(first)
  checkLine(p, true)
  assert(complete(p) && !p.job && !p.issue, brief + '  ' + p.issue)
  if (kind === 'voyage') {
    if (i < 3) assert.equal(p.d.voyage?.motion, first.d.voyage.motion)
    if (i === 2) assert(!p.d.episode)
    if (i === 3) assert.equal(p.d.voyage?.special, 'exchange')
  }
  const index = (i < development.length ? 501 : 3101) + i
  const a = evaluate(first.d, index, true, true),
    b = evaluate(p.d, index, true, true)
  assert.deepEqual(a.seeds, b.seeds)
  assert(!b.seeds.some(seed => blockedSeeds.has(seed)))
  const prototype = refinePrototype(first)
  const v1 = p.versions.at(-1).d
  assert.equal(fingerprint(v1), fingerprint(prototype.d))
  const baseline = evaluate(v1, index, true, true)
  assert.deepEqual(a.seeds, baseline.seeds)
  assert(
    p.rounds.every(
      r => r.bench?.protocol === 'playfold-gqb-1' && (r.accepted === r.from || !r.bench.veto.length),
    ),
  )
  const proof = productionReport(p)
  assert(!proof.ready && !proof.issued && !proof.human)
  const branches = assessLanes(first)
  assert(branches.length > 0 && branches.every(l => l.proven.every(Boolean)))
  const variants = offersOf(first)
  let replayed = 0
  for (const { d } of variants) {
    const movie = take(d, 'keeper', b.seeds[0])
    if (movie.game.screen === 'won' && hash(replay(d, movie.seed, movie.trace)) === hash(movie.game))
      replayed++
  }
  const row = {
    brief,
    set: i < development.length ? 'development' : 'unseen',
    kind,
    seed,
    seeds: a.seeds,
    proposals: variants.length,
    replayed,
    blockout: routeProof(p.d).ok,
    prototypeChanged: fingerprint(first.d) !== fingerprint(v1),
    rule: prototype.text,
    lanes: branches.map(l => ({
      lane: l.code,
      name: l.name,
      proof: l.proven,
      passed: l.passed,
      total: l.total,
    })),
    firstBuild: metrics(baseline),
    regression: compareRuns(a, b),
    replica: proof.unit ? { index: proof.unit.index, test: proof.unit.test } : null,
    production: proof.misses,
    versions: p.versions.length,
    rounds: p.rounds
      .slice()
      .reverse()
      .map(r => ({
        focus: r.focus,
        bench: r.bench?.protocol,
        veto: r.bench?.veto,
        watch: r.bench?.watch,
        tests: r.tests,
        decision: r.gate,
        changed: r.accepted > r.from,
        name: r.candidates[r.best].name,
      })),
    before: metrics(a),
    after: metrics(b),
  }
  rows.push(row)
  console.log(
    i + 1,
    kind,
    replayed + '/' + variants.length,
    row.versions,
    'versions',
    row.after.clears + '/' + row.after.played,
    'clears',
  )
}
function tally(rows) {
  const sum = f => rows.reduce((a, r) => a + Number(f(r)), 0)
  const totals = key => ({
    clears: sum(r => r[key].clears),
    runs: sum(r => r[key].played),
    novice: sum(r => r[key].novice),
    spam: sum(r => r[key].spam),
    paths: sum(r => r[key].paths),
    endings: sum(r => r[key].endings),
    modes: sum(r => r[key].distinct),
    damage: sum(r => r[key].damage),
    minutes: Math.round((sum(r => r[key].frames) / 3600) * 10) / 10,
    hitsPerMinute: Math.round((100 * 3600 * sum(r => r[key].damage)) / sum(r => r[key].frames)) / 100,
    reunion: sum(r => r[key].reunion),
    returning: sum(r => r[key].starts > 0),
  })
  const all = rows.flatMap(r => r.rounds)
  const summary = {
    projects: rows.length,
    blockouts: sum(r => r.blockout),
    proposals: sum(r => r.proposals),
    replayed: sum(r => r.replayed),
    rounds: all.length,
    accepted: all.filter(r => r.changed).length,
    ruleChanges: sum(r => r.prototypeChanged),
    reproduced: sum(r => !!r.replica),
    before: totals('before'),
    firstBuild: totals('firstBuild'),
    after: totals('after'),
    lostRuns: sum(r => r.regression.lost),
    gainedRuns: sum(r => r.regression.gained),
    fewerClears: sum(r => r.after.clears < r.before.clears),
    fewerCombinations: sum(r => r.after.distinct < r.before.distinct),
    moreDamage: sum(r => r.after.damage > r.before.damage),
    players: 0,
  }
  return summary
}
const summary = tally(rows)
const groups = Object.fromEntries(
  ['development', 'unseen'].map(set => [set, tally(rows.filter(r => r.set === set))]),
)
console.log(JSON.stringify(summary), JSON.stringify(groups.unseen))
const file = 'docs/7.4-studio-study.json',
  out = JSON.stringify({ summary, groups, rows }, null, 2) + '\n'
if (process.argv.includes('--check'))
  assert.equal(readFileSync(file, 'utf8') === out, true, '样本与本次复算不符')
else writeFileSync(file, out)
