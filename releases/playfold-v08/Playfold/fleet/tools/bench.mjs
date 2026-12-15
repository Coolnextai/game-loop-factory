import { portBench } from '../src/portBench.ts'
import { campaignProof } from '../src/proof.ts'
import { DEFAULT, MECHANICS, makeSchedule, replay, random, validateSpec, target } from '../src/rules.ts'
import { pilot, pilots } from '../src/pilot.ts'
import { duelBench, DUEL_HOLDOUT } from '../src/duelBench.ts'
import { writeFileSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const file = process.argv[2]
const src = file ? JSON.parse(readFileSync(file, 'utf8')) : undefined
const spec = src?.versions?.[src.active]?.spec ||
  src || {
    ...DEFAULT,
    story: true,
    deep: true,
    counter: true,
    pursuit: true,
    harbor: true,
    logistics: true,
    duel: true,
    grid: 'standard',
  }
validateSpec(spec)
const n = Math.min(1000, Math.max(1, Math.floor(Number(process.env.ROUTES) || 64)))
const report = { case: 'playfold-fleet-local-v1', routes: n, spec, flights: [], command: [] }
if (spec.duel) {
  report.duels = []
  for (const hard of [false, true]) {
    const b = duelBench({ ...spec, hard }, n, DUEL_HOLDOUT)
    report.duels.push({ hard, ...b })
    console.log(
      hard ? '近舰绝境' : '近舰标准',
      b.policies.map(p => p.title + ' ' + p.rate + '% / ' + p.exact + '%').join(' · '),
    )
    console.log('回波', b.guard, '联动', b.link, '侧闪', b.dash, '复现', b.stable, '/', b.total, b.reasons)
    console.log('尾流截获', b.slip, '尾流破障', b.cut)
    if (n >= 24) assert.ok(b.ready, b.reasons.join('，'))
    assert.equal(b.stable, b.total)
    assert.equal(b.policies[0].wins, 0)
  }
}
if (spec.harbor) {
  const r = (report.port = portBench(
    spec,
    Math.max(2, Math.min(512, n)),
    process.env.PORT_AUDIT_SEED === undefined ? undefined : Number(process.env.PORT_AUDIT_SEED),
  ))
  console.log(
    '接驳',
    r.policies.map(x => x.name + ' ' + x.rate + '%').join(' · '),
    '无解',
    r.impossible,
    '复现',
    r.base.replays + '/' + r.base.n,
  )
  console.log('航线配对差值（百分点）', r.interval, '候选', r.alt.grid, r.gained, r.lost, r.veto)
  assert.equal(r.base.replays, r.base.n)
  assert.equal(r.impossible, 0)
}
for (const hard of [false, true]) {
  const d = { ...spec, hard }
  const { routes, ...proof } = campaignProof(d, n)
  console.log(
    hard ? '绝境' : '标准',
    proof.plan.map(x => x.id + ' ' + x.all + '/' + x.n + ' 完整，全程撞击 ' + x.collisions).join('　'),
  )
  for (const x of proof.counter ?? [])
    console.log(
      '反制',
      x.style,
      x.interval + ' s',
      '平均省',
      x.saved,
      '条',
      '增/持/减',
      x.gained,
      x.unchanged,
      x.lost,
      '平均差',
      x.mean,
    )
  for (const x of proof.pursuit ?? [])
    console.log('折返', x.id, '忽略/变轨/幻影', x.straight, x.manual, x.decoy, '跨章使用', x.used)
  report.flights.push({ hard, ...proof, routes })
  assert.ok(proof.replay)
  assert.ok(proof.reachable)
  const rn = random(spec.seed ^ 0x746341)
  const seeds = Array.from({ length: n }, () => Math.max(1, Math.floor(rn() * 4294967295)))
  for (const mechanic of MECHANICS)
    for (const script of pilots) {
      const rows = seeds.map(seed => {
        const cfg = { ...d, seed, mechanic }
        const x = pilot(cfg, script, makeSchedule(cfg))
        const y = replay(cfg, x.log)
        assert.deepEqual(y.results, x.results)
        assert.ok(y.left >= 0 && y.left <= 2000)
        return x.left
      })
      const metric = {
        hard,
        mechanic,
        script,
        mean: Math.round(rows.reduce((a, b) => a + b, 0) / n),
        target: target(d),
        passed: rows.filter(x => x >= target(d)).length,
      }
      report.command.push(metric)
      if (mechanic === spec.mechanic) console.log(script, metric.passed + '/' + n, metric.mean)
    }
}
if (process.env.REPORT) writeFileSync(process.env.REPORT, JSON.stringify(report))
console.log('OK', report.command.length * n, '战术回放', n * 6, '段飞行', n * 8, '次分支恢复')
