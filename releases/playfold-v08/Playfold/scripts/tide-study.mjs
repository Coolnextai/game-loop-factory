import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createLine, produce, start } from '../src/pipeline/line.ts'
import { defaultRequest } from '../src/pipeline/plan.ts'
import { checkLine, portable } from '../src/pipeline/check.ts'
import { evaluate } from '../src/pipeline/evidence.ts'
import { packHtml } from '../src/tide/package.ts'
import { images } from '../src/tide/art.ts'
import { approaches } from '../src/tide/pilot.ts'
import { axes } from '../src/tide/design.ts'
import assert from 'node:assert/strict'
const out = 'build/tide-study/'
mkdirSync(out, { recursive: true })
let time = Date.UTC(2026, 11, 13, 10, 45, 0)
const initial = start(createLine({ ...defaultRequest, rounds: 5 }, undefined, 'tide-sample-20261213', time))
const pulses = []
const p = await produce(
  initial,
  async u => pulses.push({ nodes: u.nodes, tests: u.tests, message: u.status, done: Object.keys(u.done) }),
  () => (time += 300),
)
delete p.completed
checkLine(p)
const template = 'src/pipeline/example.json'
const json = x => JSON.stringify(x, null, 2) + '\n'
if (process.argv.includes('--sample')) writeFileSync(template, json(p))
else
  assert.deepEqual(
    JSON.parse(readFileSync(template, 'utf8')),
    JSON.parse(json(p)),
    '内置样板与当前规则不一致',
  )
let total = 0
const rows = [
  [
    '轮次',
    '阶段',
    '候选',
    '优先维度',
    '种子',
    '脚本',
    '通关',
    '结局',
    '时长帧',
    '受击次数',
    '连技次数',
    '铸铃',
    '工坊委托',
    '继承加护',
    '继承再战通关',
    '再战帧数',
    '再战结局',
    '再战路线',
    '送信选择',
    '送信机制',
    '再战结果指纹',
    '渡口选择',
    '路线回报',
    '路径',
    '输入结果指纹',
    '未通关原因',
  ],
]
const summary = [
  [
    '轮次',
    '当前版',
    '目标',
    '方案',
    '动作规则证据项',
    '循环证据项',
    '剧情证据项',
    '高低路证据项',
    '背景样本分离率',
    '校准镜头数',
    '预警达标截面',
    '预警全部截面',
    '预警达标率',
    '通关',
    '有效局',
    '慢反应通关',
    '受击',
    '中位帧',
    '结局',
    '遇到双岸来信',
    '选择接信',
    '成功送达',
    '结论',
    '脚本总数',
  ],
]
for (const r of p.rounds.toReversed()) {
  total += r.tests
  for (const [idx, c] of r.candidates.entries())
    for (const hold of [false, true]) {
      if (hold && idx !== 0 && idx !== r.best) continue
      const m = evaluate(c.d, r.no, hold, true)
      const { sample, ...actual } = m
      assert.deepEqual(JSON.parse(json(actual)), JSON.parse(json(hold ? r.check[idx ? 1 : 0] : c.sample)))
      for (const s of sample)
        rows.push([
          r.no,
          hold ? '留出' : '初筛',
          c.name,
          axes[r.focus],
          s.seed,
          approaches[s.actor],
          +s.won,
          s.ending,
          s.time,
          s.damage,
          s.skills,
          +s.forge,
          s.contract,
          s.next?.gift || '',
          s.next ? +s.returned : '',
          s.next?.time || '',
          s.next?.ending || '',
          s.next?.road || '',
          s.next?.post || '',
          s.next?.mail || '',
          s.next?.control || '',
          s.road === 'port' ? '星落港' : s.road === 'bridge' ? '回音栈道' : '',
          s.road ? +s.payout : '',
          s.path.join('→'),
          s.control,
          s.reason,
        ])
      if (hold)
        summary.push([
          r.no,
          r.from,
          axes[r.focus],
          c.name,
          m.proof.depth.length,
          m.proof.loop.length,
          m.proof.content.length,
          m.proof.level.length,
          m.eye.percent,
          m.eye.film.count,
          m.eye.film.hits,
          m.eye.film.total,
          m.eye.film.percent,
          m.clears,
          m.played,
          m.novice,
          m.damage,
          m.median,
          m.endings.join('、'),
          m.letters,
          m.accepts,
          m.delivered,
          r.reason,
          r.tests,
        ])
    }
}
const csv = a =>
  '\ufeff' +
  a.map(r => r.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(',')).join('\r\n') +
  '\r\n'
writeFileSync(out + '归潮.playfold.json', json(portable(p)))
writeFileSync(out + '归潮-主程明细.csv', csv(rows))
writeFileSync(out + '归潮-跨系统复验.csv', csv(summary))
writeFileSync(out + '归潮-分派过程.json', json(pulses))
if (!process.argv.includes('--sample')) {
  const media = Object.fromEntries(
    images.map(id => [
      id,
      'data:image/webp;base64,' + readFileSync('public/assets/' + id + '.webp').toString('base64'),
    ]),
  )
  const script = readFileSync('build/studio/tide.js', 'utf8')
  writeFileSync(out + '归潮.html', packHtml(script, p.q.title, p.d, media))
}
console.log(
  '多玩法样板',
  Object.keys(p.deliveries).length,
  '项交付',
  p.versions.length,
  '版',
  p.rounds.length,
  '轮，共',
  total,
  '次脚本测试（含白模复验与完整再战）',
  rows.length - 1,
  '条主程明细',
)
