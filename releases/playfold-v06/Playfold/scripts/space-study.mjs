import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import assert from 'node:assert/strict'
import { anonymousGame } from '../src/core/study.ts'
import { evaluate, utility, ENGINE } from '../src/core/evaluate.ts'
import { runAuto, configureAuto, applyAuto } from '../src/core/autopilot.ts'
import { probe } from '../src/core/choice.ts'
import { createProject, active, refName } from '../src/core/project.ts'
import { portable, checkProject } from '../src/core/validate.ts'
import { assetIds, assetPath, assetMime } from '../src/runtime/art.ts'
import { diff, key, toggle } from '../src/core/spec.ts'

const dir = 'build/space-study'
mkdirSync(dir, { recursive: true })
const project = configureAuto(createProject('space'), true)
const delivery = await runAuto(project, async () => {})
const fresh = applyAuto(project, delivery)
// Repeat the optimization before pairing the study to the actual identifiers in the shipped demo.
const result = JSON.parse(readFileSync('src/starters.json', 'utf8')).find(
  p => p.versions[0].spec.kind === 'space',
)
const a = result.versions[0],
  b = active(result)
assert.deepEqual(JSON.parse(JSON.stringify(active(project).spec)), a.spec)
assert.deepEqual(JSON.parse(JSON.stringify(active(fresh).spec)), b.spec)
assert.deepEqual(JSON.parse(JSON.stringify(delivery.log.holdout)), result.experiments[0].holdout)
assert.deepEqual(JSON.parse(JSON.stringify(delivery.log.auto.second)), result.experiments[0].auto.second)
assert.equal(delivery.result.examined, result.auto.last.examined)
assert.equal(result.runs.length + result.votes.length, 0)
assert.notEqual(a.id, b.id)
assert.equal(delivery.result.mode, 'adopted')
assert.equal(b.parent, a.id)
assert.deepEqual(diff(a.spec, b.spec), ['加入二次点火', '补给效率 100 → 60%'])
result.name = '星环回声 · 路线实验'
assert(result.lab[a.id])
result.lab[b.id] = evaluate(b.spec)
checkProject(result, {})
// Fixed audit sample, outside all training/validation searches and the exploratory pilot.
const count = 1000,
  offset = 840201
const arms = [
  a,
  b,
  { label: '只调整补给', spec: { ...a.spec, yieldPct: b.spec.yieldPct } },
  { label: '只增加二次点火', spec: toggle(a.spec, 'jets', true) },
]
const all = arms.map(v => {
  const choice = probe(v.spec, count, offset)
  const report = evaluate(v.spec, count, offset)
  const { rows, ...selection } = choice
  const { samples, ...stats } = report
  const delta = rows.filter(r => r.outcome !== null).map(r => (r.a.score - r.b.score) / 60)
  return {
    rows,
    samples,
    summary: {
      version: v.label ?? refName(v),
      rules: key(v.spec),
      yieldPct: v.spec.yieldPct,
      selection,
      fullRuns: stats,
      avgAirAdvantage: delta.reduce((n, x) => n + x, 0) / delta.length,
      won: samples.filter(x => x.win).length,
    },
  }
})
const both = all.slice(0, 2)
const original = both[0].summary,
  refined = both[1].summary
const log = result.experiments[0]
const holds = [log.holdout, log.auto.second].map(h => ({
  firstSeed: h.base.offset,
  lastSeed: h.base.offset + 19,
  base: utility(h.base, 'depth'),
  end: utility(h.final, 'depth'),
  gain: h.gain,
  safe: h.safe,
  before: h.base.choices,
  after: h.final.choices,
}))
const details = {
  engine: ENGINE,
  settings: {
    goal: project.auto.goal,
    rounds: project.auto.rounds,
    scope: project.auto.scope,
    continuous: project.auto.continuous,
  },
  groups: new Set(log.rounds.map(r => r.group)).size,
  examined: delivery.result.examined,
  changes: diff(a.spec, b.spec),
  holds,
  offset,
  count,
  original,
  refined,
  controls: all.slice(2).map(x => x.summary),
  humanVotes: 0,
}
console.log(JSON.stringify(details, null, 2))
const csv = matrix => '\uFEFF' + matrix.map(row => row.join(',')).join('\r\n') + '\r\n'
const name = x => (x === 1 ? '直穿' : x === -1 ? '绕行' : x === 0 ? '平局' : '无效')
const choiceFile = csv([
  [
    '地图种子',
    '原版断口及补给',
    '原版直穿剩氧秒',
    '原版绕行剩氧秒',
    '原版占优路线',
    '新版断口及补给',
    '新版直穿剩氧秒',
    '新版绕行剩氧秒',
    '新版占优路线',
  ],
  ...both[0].rows.map((v, i) => [
    v.seed,
    ...both.flatMap(x => {
      const row = x.rows[i]
      return [
        row.a.context,
        ...[row.a, row.b].map(p => (p.valid ? (p.score / 60).toFixed(3) : '未到达')),
        name(row.outcome),
      ]
    }),
  ]),
])
const gamesFile = csv([
  [
    '版本',
    '地图种子',
    '脚本策略',
    '结果',
    '时长帧',
    '时长秒',
    '受损次数',
    '找回日志数',
    '首次受损区（-1为无）',
  ],
  ...all.flatMap(x =>
    x.samples.map(r => [
      x.summary.version,
      r.seed,
      ['突进穿越', '补给绕行', '机动探索'][r.policy],
      r.win ? '成功' : '失败',
      r.frames,
      (r.frames / 60).toFixed(3),
      r.errors,
      r.score,
      r.point,
    ]),
  ),
])
const art = Object.fromEntries(
  [...new Set([a, b].flatMap(v => assetIds(v.spec)))].map(id => [
    id,
    'data:' + assetMime(id) + ';base64,' + readFileSync('public/assets/' + assetPath(id)).toString('base64'),
  ]),
)
const html = anonymousGame(readFileSync('build/studio/trial.js', 'utf8'), art, [a, b])
const notes = [
  '# 星环回声 · 路线实验',
  '',
  '## 发给玩家',
  '',
  '只发送 01 内的 HTML。请让玩家独立试玩 A 和 B，至少在每版完成一次中继接通，最好各玩到结算。两种玩法都请体验直穿和侧翼，空中可试着再按一次跳跃。为避免暗示偏好，试玩前不透露哪个是新版。玩家可标记感兴趣或困惑的位置，选择更想重玩的一版，下载反馈文件后自行决定是否交给创作者。文件不会自动联网。',
  '',
  '## 创作者回收',
  '',
  '打开 Playfold 3.0，点击左上角项目名，选择「导入项目」，导入 02 内的 .playfold.json。进入「RSI 进化 → 真人反馈」，确保对照版本是 V04 与 V01。选择「导入反馈」，导入玩家同意交回的 .feedback.json 文件。A/B 是展示顺序，不对应固定的版本号。每份反馈只导入一次。也可以直接在随本包发布的三路线示例中，选 V04 与 V01 作为对照并导入同一批反馈。每份反馈仅在一个项目中导入一次。自行重建的项目编号不同，请保留原包。',
  '',
  '这里提供的项目从未接收真人数据。导入项目默认关闭自动优化，便于冻结对照。若以后启用「全自动」，对照版本可能变化。建议完成一轮回收后再开启。',
  '',
  '## 预先定义的比较',
  '',
  '本次全自动同时调整补给效率与二次点火。首站接通后比较剩余氧气，直穿多则记直穿占优，绕行多则记绕行占优。两条路径都必须到达。任一路线失败则记无效。两条脚本使用同一张地图、同一套物理和碰撞，路线和操作策略不同。这个指标衡量两条路线各有优势的情境数量，不测玩家偏好。',
  '',
  '默认全自动探索了 ' +
    details.groups +
    ' 组、' +
    details.examined +
    ' 个候选，筛选和验证使用独立地图。最后两组各 20 张独立地图的目标分改变量为 ' +
    holds.map(x => '+' + x.gain).join(' 和 ') +
    '。补给效率从 100% 降为 60%，只影响未手动指定的补给量。新增的二次点火可在空中修正落点。地图形状、速度、场景及其他机制保持一致。',
  '',
  '额外复验的 1,000 张地图使用 ' +
    offset +
    ' 至 ' +
    (offset + count - 1) +
    ' 号种子。原版直穿 / 绕行占优为 ' +
    original.selection.first +
    ' / ' +
    original.selection.second +
    '，新版为 ' +
    refined.selection.first +
    ' / ' +
    refined.selection.second +
    '。新版平局 ' +
    refined.selection.tie +
    ' 张，无效 ' +
    refined.selection.invalid +
    ' 张。每版 3,000 局完整脚本中，原版通关 ' +
    original.won +
    ' 局，新版 ' +
    refined.won +
    ' 局。平均每局受损由 ' +
    original.fullRuns.errors.toFixed(3) +
    ' 次变为 ' +
    refined.fullRuns.errors.toFixed(3) +
    ' 次。详情见 03 目录。',
  '',
  '另做两个单变量对照，区分单独调补给和单独加二次点火的影响。03 目录的完整对局表包含四组共 12,000 局。首站表只比较最终候选与原始版本。报告中的场次全部是脚本，未注入真人偏好。',
  '',
  '选择更均衡不代表游戏更有趣。脚本知道地图和波动时机，表现不代表新玩家。真人盲测用原始发布地图，无法替代跨地图测试。请关注玩家是否体验过两条路线、是否愿意再玩以及为什么做出选择。按场次统计，不按身份去重。',
  '',
  '## 复现',
  '',
  '完整工程安装依赖后运行 npm run sample:space。脚本会从初始规格独立重跑，检查最终规则和两组复验结果与内置示例完全相同，再复用该示例的版本编号。重新执行 npm run sample:production 会刷新示例编号。',
].join('\n')
const files = {
  '01-仅发给玩家/星环回声-盲测.html': html,
  '02-创作者保留/路线实验.playfold.json': JSON.stringify(portable(result, {})),
  '03-脚本复验/首站剩氧-1000张地图.csv': choiceFile,
  '03-脚本复验/完整对局-12000局.csv': gamesFile,
  '03-脚本复验/结果摘要.json': JSON.stringify(details, null, 2),
  '03-脚本复验/自动优化报告.json': JSON.stringify(log, null, 2),
  '请先阅读.md': notes,
}
for (const [name, content] of Object.entries(files)) {
  const path = dir + '/' + name
  mkdirSync(path.slice(0, path.lastIndexOf('/')), { recursive: true })
  writeFileSync(path, content)
}
writeFileSync(
  'build/Playfold-space-study.zip',
  zipSync(Object.fromEntries(Object.entries(files).map(([k, val]) => [k, strToU8(val)])), { level: 6 }),
)
