// Reproducible tests only. These runs never touch the user's storage, account, or model.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { solveCourse, exampleTracks, flightStudy } from '../src/tide/aerobatics.ts'
import { composeCourse } from '../src/tide/choreography.ts'
import { structure, windID, checkWind } from '../src/tide/wind.ts'
import { signature, checkSigil } from '../src/tide/sigil.ts'
import { drive } from '../src/tide/pilot.ts'
import { base, withWind, withSigil } from '../src/tide/design.ts'
import { routeProof } from '../src/pipeline/evidence.ts'
import { askedAim, allTraits, traits, challenges, measure } from '../src/pipeline/experience.ts'
import { branchNames, airIntent, family, obeyAir, inventAir, checkAirLab } from '../src/pipeline/flightLab.ts'
import { constraints, fits } from '../src/pipeline/intent.ts'
import { synthesize, checkLab } from '../src/pipeline/synthesize.ts'
import { practice } from '../src/pipeline/practice.ts'
import { behaviouralID } from '../src/pipeline/trial.ts'
import { requestFrom, explicitLimits, proposalInput } from '../src/pipeline/producer.ts'
import { localOrder } from '../src/pipeline/plan.ts'
import { designControl, singleFactor, hypothesis } from '../src/pipeline/hypothesis.ts'
import { offersOf } from '../src/pipeline/concepts.ts'
import {
  contrast,
  hints,
  runStars,
  starObservation,
  airObservation,
  shortSequence,
} from '../src/pipeline/commonInput.ts'
import { judge } from '../src/pipeline/enjoy.ts'
import spire from '../src/pipeline/spire.json' with { type: 'json' }
import wind from '../src/pipeline/wind.json' with { type: 'json' }
const out = 'build/invent-study/'
mkdirSync(out, { recursive: true })
const data = (file, o) => writeFileSync(out + file + '.json', JSON.stringify(o, null, 2) + '\n')
const csv = (file, rows) => {
  const quote = x => '"' + String(x ?? '').replaceAll('"', '""') + '"'
  const keys = Object.keys(rows[0])
  writeFileSync(
    out + file + '.csv',
    '\uFEFF' +
      [keys, ...rows.map(r => keys.map(k => r[k]))].map(a => a.map(quote).join(',')).join('\r\n') +
      '\r\n',
  )
}
const quick = process.argv.includes('--quick')
const short = process.argv.includes('--skip-evaluation')
const count = quick ? 3 : 48
const world = d => {
  const a = routeProof(d)
  const r = drive(d)
  assert.equal(a.ok, true, a.problems.join(' / '))
  assert.equal(r.game.screen, 'won', r.game.reason)
  return a.runs
}
const flightCases = []
const options = k => Object.keys(branchNames[k])
for (const source of options('source'))
  for (const impulse of options('impulse'))
    for (const trigger of options('trigger'))
      for (const link of options('link')) {
        const law = { source, impulse, trigger, link }
        const w = solveCourse(law, exampleTracks)
        const m = w && flightStudy(w)
        const full = w ? world(withWind(base, w)) : 0
        const adapted = composeCourse(law, 51121049 + flightCases.length * 51)
        const other = adapted ? world(withWind(base, adapted)) : 0
        flightCases.push({
          规则: structure(law),
          反推关卡有解: +!!adapted,
          反推关卡整局复验: other,
          三关有解: +!!w,
          整局复验条数: full,
          连招失效关数: m?.link,
          发力偏移通过: m?.risk,
          观察通过: m?.adapt,
          随机通过: m?.noise,
        })
      }
const geometry = {
  combinations: flightCases.length,
  adaptive: flightCases.filter(k => k.反推关卡有解).length,
  solved: flightCases.filter(k => k.三关有解).length,
}
assert.equal(geometry.combinations, 300)
assert(geometry.solved >= 165)
assert(geometry.adaptive >= 288)
csv('固定风环全组合', flightCases)
console.log('Fixed maps ·', geometry)
const natural = [
  '做个星台解谜，设计师自己想规则',
  '动作冒险，空中二段跳',
  '跑酷，空中冲刺',
  '星台上要有镜像',
  '和灯灵换位',
  '影子慢两步跟随',
  '让灯灵慢三步，不要换位',
  '影子慢两步跟随，按 K 和灯灵换位，点亮金环',
  '灯灵慢两步，换位，送灯灵去终点',
  '每三步翻转镜像',
  '收集能量，牵引灯灵',
  '踏过就点亮',
  '每走一步就点灯',
  '亮灯同时换位，传送',
  '连锁反转，双人联动',
  '要有回声，延迟三步、收光、换位和护送',
  '每隔两步反转相邻灯光，K换位',
  '不要换位，不要点灯，做个星台跃迁游戏',
  '让两人相遇',
  '送灯',
  '镜像跳跃，收光',
  '用磁力拉近灯灵',
  '高难度烧脑',
  '精准点亮',
  '瞬移，按K交换位置',
  '走到终点',
  '推开',
  '玩家经过就会点亮，每三步翻转灯光',
  '延迟两步、镜像、收集光能',
  '收集光能，不能交换位置',
  '走过的地方亮起，灯灵会慢两步跟随，用 K 换位',
  '新手友好的动作冒险',
  '星台解谜，失误能补救',
  '观察有回报，星台里别靠运气',
  '星台上有多种解法',
  '想做风环，不要二段跳',
  '飞越风环，滑翔后悬停',
  '我想做空中冲刺，落地蓄风，不许回旋',
  '动作游戏，空中发力要看准时机',
  '动作平台，起跳后蓄能，二段跳',
  '空中后空翻，别用滑翔',
  '跑酷，助跑蓄风，到了最高点向前突进',
  '落地蓄风，空中冲刺，松开方向后再升一段',
  '空中动作，折返蓄能再后翻',
  '空中助跑蓄风，不能冲刺',
  '跑酷，回到起跳点再跳',
  '我不要解谜，想要跑酷',
  '我想做实时动作，飞过风环，失误能补救',
  '动作冒险，每关要有多种解法',
  '星台解谜，J 翻转相邻灯光，K 牵引灯灵',
  '星台解谜，按 K 换位，不能用镜像',
  '星台解谜，每三步翻转相邻灯光，先不用换位',
  '不要风环，做星台解谜，让灯灵重复我两步前的动作',
  '别做解谜，改成跑酷和二段跳',
  '我不喜欢换位，只要镜像点灯',
  '不要星台解谜，落地后在空中再跳',
  '有时间差的解谜，玩家要自己发现规律',
  '想玩一个云海冒险，按 J 点亮脚下的灯，按 K 换位置。',
]
const comparisons = []
const rows = [],
  known = { 风环: new Set(), 星台: new Set() }
let executed = 0,
  passed = 0,
  whole = 0
for (const [index, text] of natural.entries()) {
  const air = family(text) === 'wind'
  const tag = air ? '风环' : '星台'
  for (let i = 0; i < (quick ? 1 : 3); i++) {
    const seed = 19411337 + index * 131 + i * 99971
    let lab,
      bound,
      why = ''
    const order = localOrder(requestFrom(text))
    try {
      if (air) {
        bound = airIntent(text)
        lab = inventAir({ brief: text, generation: 1, intent: bound, seed })
      } else {
        bound = constraints(text)
        lab = synthesize(proposalInput(text, seed))
        if (!lab.options.length) why = '无符合规则的解'
      }
    } catch (e) {
      if (!/没找到符合/.test(e.message)) throw e
      why = e.message
    }
    const set = lab?.options || []
    if (set.length) {
      if (air) checkAirLab(lab)
      else checkLab(lab)
    }
    for (const option of set) {
      if (air) {
        checkWind(option)
        assert(obeyAir(option.law, bound))
      } else {
        checkSigil(option)
        assert(fits(option.logic, bound))
      }
      const key = air ? structure(option.law) : behaviouralID(option.logic)
      known[tag].add(key)
      const d = air ? withWind(order.design, option) : withSigil(order.design, option)
      whole += world(d)
      executed++
    }
    // Deliberately seek differences on a shared course. Never use these as preference votes.
    const probe = contrast(set)
    const observed = !probe
      ? []
      : probe.kind === 'air'
        ? probe.frames[probe.best].map(airObservation)
        : runStars(set, probe.room, probe.keys).at(-1).map(starObservation)
    if (probe) assert.equal(new Set(observed).size, probe.distinct)
    comparisons.push({
      原始描述: text,
      种子: seed,
      机制: tag,
      提案数: set.length,
      玩法提示: hints(set).join(' | '),
      共用关卡: probe ? 'ABC'[probe.owner] + ' 第 ' + (probe.index + 1) + ' 关' : '',
      按键或逐帧掩码: probe?.kind === 'stars' ? shortSequence(probe.keys) : probe?.keys.join(' '),
      首次分开步或帧: probe?.first,
      展示步或帧: probe?.kind === 'stars' ? probe.keys.length : probe?.best,
      同输入可见结果数: probe?.distinct ?? (set.length ? 1 : 0),
      同输入位置及状态: observed.join(' | '),
      全部可区分: Number(!!probe && probe.distinct === set.length),
    })
    if (set.length) passed++
    rows.push({
      原始描述: text,
      机制: tag,
      种子: seed,
      已解析约束: JSON.stringify(bound),
      提案数: set.length,
      核验三关: set.length * 3,
      提案编号: set.map(s => (air ? structure(s.law) : behaviouralID(s.logic))).join(' | '),
      未生成原因: why,
    })
  }
}
const prompts = {
  templates: natural.length,
  seeds: quick ? 1 : 3,
  runs: rows.length,
  any: passed,
  three: rows.filter(x => x.提案数 === 3).length,
  designs: executed,
  stages: executed * 3,
  routeChecks: whole,
  distinctAirLaws: known.风环.size,
  distinctBoardBehaviors: known.星台.size,
  failed: rows.filter(x => x.提案数 === 0).map(r => [r.原始描述, r.种子]),
}
assert(passed > rows.length * 0.85)
assert(explicitLimits('我想做一个实时多人联机游戏'))
assert.throws(() => proposalInput('灯灵延迟八步', 612))
csv('自然语言与整局复验', rows)
csv('同按键玩法对照', comparisons)
const contrasts = {
  eligible: comparisons.filter(r => r.提案数 > 1).length,
  shown: comparisons.filter(r => r.同输入可见结果数 > 1).length,
  unique: comparisons.filter(r => r.全部可区分).length,
  uniqueTrio: comparisons.filter(r => r.全部可区分 && r.提案数 === 3).length,
}
console.log('Common-input contrasts', contrasts)
console.log('Commission results', JSON.stringify(prompts))
const controls = [],
  transfer = []
for (const p of [spire, wind]) {
  for (const o of offersOf(p)) {
    const a = o.d,
      b = designControl(p, o.d)
    assert(b)
    const pair = { a, b }
    assert(singleFactor(pair))
    const idea = hypothesis(pair, judge([]))
    assert(idea.factor)
    world(a)
    world(b)
    for (const [idx, version] of [a, b].entries()) {
      const result = practice(version)
      assert.equal(result.folds.length, 3)
      for (const f of result.folds)
        for (const [i, attempt] of f.attempts.entries()) {
          transfer.push({
            项目: p.q.title,
            原方案: o.name,
            版本: idx ? '单项改动' : '原版',
            练习关: f.practice.join('、'),
            未练关: f.held,
            复验编号: i + 1,
            默认打法: attempt.policy,
            选中打法: f.champion,
            练习通过数: Math.max(...f.training),
            练习局数: 8,
            默认通过: attempt.before,
            选中通过: attempt.after,
          })
        }
    }
    controls.push({
      项目: p.q.title,
      方案: o.name,
      只改变: idea.factor.name,
      原值: idea.factor.left,
      候选值: idea.factor.right,
      机器观察: idea.signal,
      待验证问题: idea.question,
      玩家证据: 0,
    })
  }
}
csv('六对单项实验', controls)
csv('跨关打法复验', transfer)
const scenarios = [],
  log = []
// These seeds are reserved for the comparison, not the tuning set used during development.
// Keep the sampling budget and starting random stream identical. The directed arm gets a
// policy-specific objective, and in the flight forgiveness task also optimizes input margins.
if (!short)
  for (const [id, air] of [false, true].entries())
    for (const [n, t] of allTraits.entries()) {
      const brief = (air ? '动作冒险。' : '星台解谜。') + challenges[t]
      assert.deepEqual(askedAim(brief), [t])
      let won = 0,
        lost = 0,
        yes = 0,
        no = 0,
        orig = 0,
        final = 0,
        same = 0
      for (let j = 0; j < count; j++) {
        const seed = 0x635ac505 + 10000007 * id + 1311037 * n + 1709 * j
        const branches = []
        for (const aim of [[], [t]]) {
          const setup = { brief, generation: 1, seed, aim, wide: true }
          const lab = air
            ? inventAir({ ...setup, intent: airIntent(brief) })
            : synthesize({ ...setup, intent: constraints(brief) })
          const x = lab.options[0]
          assert(x)
          if (air) checkAirLab(lab)
          else checkLab(lab)
          branches.push({
            id: air ? windID(x) : signature(x),
            current: measure(x, t),
            test: measure(x, t, true),
          })
        }
        const [a, b] = branches
        yes += Number(b.test.ok)
        no += Number(a.test.ok)
        orig += Number(a.current.ok)
        final += Number(b.current.ok)
        won += Number(!a.test.ok && b.test.ok)
        lost += Number(a.test.ok && !b.test.ok)
        same += Number(a.id === b.id)
        log.push({
          描述: brief,
          目标: traits[t],
          种子: seed,
          常规初筛: a.current.result,
          定向初筛: b.current.result,
          常规复验: a.test.result,
          定向复验: b.test.result,
          常规达标: +a.test.ok,
          定向达标: +b.test.ok,
          规则与地图未变: +(a.id === b.id),
          判定标准: b.test.how,
        })
      }
      const row = {
        mechanic: air ? '风环' : '星台',
        goal: traits[t],
        n: count,
        before: orig,
        after: final,
        recheckBefore: no,
        recheckAfter: yes,
        win: won,
        loss: lost,
        same,
      }
      scenarios.push(row)
      console.log('Controlled', JSON.stringify(row))
    }
if (log.length) csv('体验目标配对复验', log)
const caution =
  '测试均由脚本执行。合格指内部结构条件，不代表真人偏好。固定风环未求出解不等于数学上无解。语言测试只核对已解析的约束，不估算对任意需求的理解率。重跑对应的源码版本方可逐项比较。'
data('实验汇总', {
  version: '6.0',
  quick,
  geometry,
  prompts,
  contrasts,
  controls,
  scenarios,
  humanResponses: 0,
  caution,
})
console.log('Study saved', out)
