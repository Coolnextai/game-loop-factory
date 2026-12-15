// Prepare the bundled example with real evaluator output. No author history, network or API keys.
import { writeFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { produce } from '../src/core/production.ts'
import { kinds, makeSpec, projects } from '../src/core/spec.ts'
import { idea, briefs, direction, active, act } from '../src/core/project.ts'
import { runAuto, applyAuto, ticket, configureAuto } from '../src/core/autopilot.ts'
import { checkProject } from '../src/core/validate.ts'
import { witness } from '../src/core/route.ts'
import { pitch } from '../src/core/branches.ts'
const all = []
for (const k of kinds) {
  const s = makeSpec(k),
    brief =
      k === 'space'
        ? '做一款太空冒险。冰封轨道站与地球失联，修复中继站，找回船员的航行日志。让玩家在直穿与绕行之间做选择。'
        : briefs[k]
  const start = await produce({
    name: projects[k],
    brief,
    guide: direction(k),
    idea: idea(s, pitch(s).title, brief),
    source: 'local',
    automatic: k === 'space',
  })
  let p = start
  if (k === 'space') {
    assert(ticket(p))
    const job = await runAuto(p, async () => {})
    p = configureAuto(applyAuto(p, job), false)
    console.log('First production batch', job.result)
    assert.equal(job.result.mode, 'adopted')
    assert(job.log.auto.second.safe && job.log.holdout.safe)
  }
  p.production.sample = true
  p.events.unshift(act('制作示例已保存', '保留脚本实测结果。自动优化由你决定何时继续。', p.head))
  assert(p.versions.every(v => !!witness(v.spec).proof))
  assert(!p.runs.length && !p.votes.length && !p.auto?.enabled)
  checkProject(p, {})
  console.log(
    p.name,
    active(p).num,
    p.production.options.map(o => [o.goalScore, o.rate, o.reason]),
  )
  all.push(p)
}
writeFileSync('src/starters.json', JSON.stringify(all) + '\n')
