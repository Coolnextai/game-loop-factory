// Rebuild all figures from deterministic games and controllers. Does not read workspaces or call a model.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { kinds, makeSpec, missionInfo, labels, key, diff, goal } from '../src/core/spec.ts'
import { createProject, idea, active, lookup } from '../src/core/project.ts'
import { checkProject } from '../src/core/validate.ts'
import { cast, demonstration } from '../src/core/footage.ts'
import { ENGINE, evaluate, utility, goals } from '../src/core/evaluate.ts'
import { replay, stateHash } from '../src/core/play.ts'
import { questionFor } from '../src/core/choice.ts'
import { compare } from '../src/core/replay.ts'
import { diverge, axes, briefFrom, produce } from '../src/core/production.ts'
import { proposal, localAnswer } from '../src/core/producer.ts'
import { runAuto, applyAuto, ticket } from '../src/core/autopilot.ts'

const plans = {
  space: [
    '在冰海空间站修复 3 座中继站，找回航行日志，希望玩家权衡快慢路线。',
    '太空动作冒险，冰裂追赶，必须穿过 4 道安全门撤离。',
    '驾驶喷气翼飞行，穿越 4 座引力环，初始氧气 85 秒。',
  ],
  rally: [
    '海岸拉力赛，连续 3 圈，高速和近路共享能量。',
    '赛车能量夺标，穿过近路光门。',
    '雨夜海岸漂移挑战，3 圈。',
  ],
  jump: [
    '让小猫在 12 座浮岛间投递信件。',
    '浮岛高空集邮，收集 8 枚金币，二段跳。',
    '跳跃游戏，限时滑翔，给新手更多机会。',
  ],
  grow: ['经营市集果园，12 天赚够 42 金币。', '订单工坊，15 天完成果篮订单。', '果园土壤复育，经营 15 天。'],
}
const maps = 20,
  start = 50001,
  rows = [],
  receipts = []
for (const k of kinds) {
  const base = makeSpec(k)
  const p = createProject(k, '基准', goal(base), idea(base, missionInfo(base)[0], goal(base)), false)
  for (const [i, v] of p.versions.entries()) {
    const s = v.spec,
      t = demonstration(s),
      r = evaluate(s, maps, start)
    assert(t.meta.win && replay(s, t.inputs).state.status === 'won')
    const first = compare(base, s, demonstration(base))
    const explored = {}
    for (const axis of Object.keys(axes)) {
      const d = diverge({ ...p, active: v.id }, axis)
      checkProject(d, {})
      explored[axis] = d.versions.slice(-2).map(x => {
        const proof = demonstration(x.spec)
        assert(proof.meta.win)
        return {
          name: x.title,
          changes: diff(v.spec, x.spec),
          controller: cast(x.spec)[proof.policy],
          frames: proof.inputs.length,
          hash: stateHash(replay(x.spec, proof.inputs).state),
        }
      })
    }
    const item = {
      genre: labels[k],
      title: missionInfo(s)[0],
      objective: goal(s),
      spec: key(s),
      route: {
        controller: cast(s)[t.policy],
        frames: t.inputs.length,
        time: (t.inputs.length / 60).toFixed(2),
        hash: stateHash(replay(s, t.inputs).state),
      },
      initialTrace: first.change ? { frame: first.frame, difference: first.change } : null,
      coverage: {
        games: r.n,
        wins: r.samples.filter(x => x.win).length,
        breakdown: r.split,
        choices: questionFor(s).title,
        ...r.choices,
      },
      explored,
    }
    rows.push(item)
    const brief = plans[k][i],
      d = localAnswer(proposal(brief, k), true).idea
    assert.equal(s.mission, d.spec.mission)
    const prod = await produce({
      name: '基准',
      brief,
      guide: briefFrom(d.spec, brief),
      source: 'local',
      idea: d,
      automatic: true,
    })
    checkProject(prod, {})
    const pick = active(prod)
    const control = evaluate(pick.spec, maps, start)
    const branch = prod.production.options.map((x, j) => ({
      title: prod.versions[j].title,
      score: x.goalScore,
      excluded: x.reason,
      proof: x.proof?.frames || null,
    }))
    const receipt = {
      brief,
      goal: goals[prod.priority],
      screened: prod.production.tested,
      branch,
      selected: pick.num,
      outcome: 'blocked',
      candidates: 0,
      reason: prod.production.reason,
    }
    if (ticket(prod)) {
      const job = await runAuto(prod, async () => {}),
        next = applyAuto(prod, job)
      checkProject(next, {})
      const after = evaluate(lookup(next, next.head).spec, maps, start)
      const ad = job.result.mode === 'adopted',
        h1 = job.log?.holdout,
        h2 = job.log?.auto?.second
      assert(!ticket(next))
      if (ad) {
        assert(h1?.safe && h2?.safe && job.result.gain > 0)
        assert(demonstration(active(next).spec).meta.win)
      } else assert.equal(prod.head, next.head)
      Object.assign(receipt, {
        outcome: job.result.mode,
        reason: job.result.message,
        candidates: job.result.examined,
        changes: diff(pick.spec, active(next).spec),
        validation: [h1, h2]
          .filter(Boolean)
          .map(h => [utility(h.base, prod.priority), utility(h.final, prod.priority)]),
        audit: [utility(control, prod.priority), utility(after, prod.priority)],
        rate: [control.rate, after.rate],
      })
    }
    receipts.push(receipt)
    console.log(
      k,
      i + 1,
      item.title,
      'wins',
      item.coverage.wins,
      '/60',
      'selected',
      pick.num,
      receipt.goal,
      receipt.outcome,
      receipt.candidates,
      receipt.audit,
      receipt.changes,
    )
  }
}
const summary = {
  engine: ENGINE,
  scope:
    '本地规则引擎、自建默认地图及脚本玩家。无真人意见，无外部模型。额外抽查采用场景 50001–50020，不参与选版或复验。',
  maps,
  start,
  verifiedStarts: rows.length,
  explorationPairs: rows.length * Object.keys(axes).length,
  games: rows.reduce((n, r) => n + r.coverage.games, 0),
  screened: receipts.reduce((n, r) => n + r.screened, 0),
  candidates: receipts.reduce((n, r) => n + r.candidates, 0),
  promoted: receipts.filter(x => x.outcome === 'adopted').length,
  kept: receipts.filter(x => x.outcome === 'kept').length,
  blocked: receipts.filter(x => x.outcome === 'blocked').length,
  betterOnAudit: receipts.filter(x => x.outcome === 'adopted' && x.audit[1] > x.audit[0]).length,
}
assert.equal(summary.verifiedStarts, 12)
assert.equal(summary.promoted + summary.kept + summary.blocked, 12)
const quote = x => '"' + String(x).replaceAll('"', '""') + '"'
const table = [
  [
    '类型',
    '初始路线',
    '过关要求',
    '真实地图通关脚本',
    '通关帧数',
    '通关时长（秒）',
    '与初稿共享操作的首次分歧帧',
    '分歧原因',
    '模拟场景',
    '脚本局数',
    '通关局数',
    '决策问题',
    '前项占优',
    '后项占优',
    '持平',
    '未到达',
    ...Object.values(axes).map(x => x[0] + ' · 两版均有通关证明'),
  ],
]
for (const x of rows)
  table.push([
    x.genre,
    x.title,
    x.objective,
    x.route.controller,
    x.route.frames,
    x.route.time,
    x.initialTrace?.frame || '',
    x.initialTrace?.difference || '未观察到',
    start + '–' + (start + maps - 1),
    x.coverage.games,
    x.coverage.wins,
    x.coverage.choices,
    x.coverage.first,
    x.coverage.second,
    x.coverage.tie,
    x.coverage.invalid,
    ...Object.values(x.explored).map(a => a.map(y => y.name).join(' / ')),
  ])
writeFileSync(
  'docs/3.0-平行试玩实测.csv',
  '\ufeff' + table.map(r => r.map(quote).join(',')).join('\r\n') + '\r\n',
)
writeFileSync('docs/3.0-自动制作实测.json', JSON.stringify({ summary, rows, receipts }, null, 2) + '\n')
console.log(summary)
