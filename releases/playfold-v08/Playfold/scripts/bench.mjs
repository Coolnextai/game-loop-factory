// CI and local replay use the same evaluator as the graph. No model, network or project writes.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { parseArgs } from 'node:util'
import { strict as assert } from 'node:assert'
import { checkLine, importLine } from '../src/pipeline/check.ts'
import { recheck } from '../src/pipeline/evolve.ts'
import { edition } from '../src/pipeline/production.ts'
import {
  qualityBench,
  prototypeBench,
  briefing,
  domains,
  labels,
  verdicts,
} from '../src/pipeline/bench/report.ts'

const usage = `npm run bench -- [--project 文件.playfold.json] [--from 版本号] [--out 报告.json] [--check] [--require-ready]
默认复算《星海来信》，并在 build/ 写入当前报告。--check 复算后与已保存报告逐项比对，不写入。
提供项目或选择其他基准时，--check 需通过 --out 指定预期报告。--require-ready 在缺少生产验收时返回退出码 2。
导入项目的盲测记录须重新核验。本命令不启动浏览器，不采集新的画面、真人、设备或费用数据。`
async function main() {
  const { values: args } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
      project: { type: 'string' },
      from: { type: 'string' },
      out: { type: 'string' },
      check: { type: 'boolean' },
      'require-ready': { type: 'boolean' },
    },
  })
  if (args.help) {
    console.log(usage)
    return
  }
  const sample = 'src/pipeline/voyage75.json'
  const input = resolve(args.project ?? sample)
  if (args.check && (args.project || args.from) && !args.out)
    throw Error('自定义对照需要 --out 指定预期报告。')
  const dest = resolve(
    args.out ?? (args.check ? 'docs/7.5-game-quality-bench.json' : 'build/game-quality-bench.json'),
  )
  if (input === dest || !dest.endsWith('.json')) throw Error('报告请使用单独的 JSON 文件。')
  const raw = JSON.parse(await readFile(input, 'utf8'))
  const p = args.project ? importLine(raw) : raw
  checkLine(p, true)
  const from = args.from === undefined ? p.versions.at(-1) : p.versions.find(v => String(v.no) === args.from)
  if (args.from !== undefined && (!from || !edition(p))) throw Error('基准版本不存在，或当前项目尚未合成。')
  let count = 0
  for (const r of [...p.rounds].reverse()) count += await recheck(r, undefined, p.media)
  const report = edition(p) ? qualityBench(p, from, undefined, true) : prototypeBench(p)
  console.log(report.protocol, p.q.title, '·', p.rounds.length, '轮', count, '次脚本复算一致')
  if (report.stage === 'slice') {
    console.log(briefing(report))
    const m = report.mechanisms
    console.log(
      '机制验证',
      m.version,
      m.candidate.map(k => k.name + ' ' + k.confirmed + '/' + k.total).join('，'),
    )
    for (const r of p.rounds.slice().reverse()) {
      if (!r.discovery) continue
      const { plan, audit } = r.discovery
      const prefix = '玩法创造 · 第 ' + r.no + ' 轮 · ' + plan.tried + ' 条'
      if (!audit) {
        console.log(prefix, r.reason)
        continue
      }
      const { before, after } = audit.positions
      console.log(
        prefix,
        r.candidates[r.best].name,
        r.accepted === r.from ? '保留原版' : r.accepted ? '合入 V' + r.accepted : '待决定',
      )
      console.log(
        '新图',
        audit.before.boards,
        '张，合并重复局面的取舍',
        before.distinctForks,
        '→',
        after.distinctForks,
        '/',
        before.states,
        '完整规划新增',
        audit.planning.after.gained,
        '丢失',
        audit.planning.after.lost,
      )
      if (audit.veto.length) console.log('复验未过', audit.veto.join('。'))
      if (audit.stress)
        console.log('额外抽检', audit.stress.after.boards, '张', audit.stress.veto.join('。') || '未超限')
    }
    const v = report.review.result
    console.log('人工评审', v.status, 'Q', v.Q ?? '—', 'Y', v.Y ?? '—')
    for (const key of domains) {
      const row = report.findings[key]
      console.log(labels[key], verdicts[row.state], row.summary)
    }
  } else {
    console.log('原型', report.rows.length, '个方案，独立试玩', report.observed, '次')
  }
  const payload = JSON.stringify(report, null, 2) + '\n'
  if (args.check) {
    const expected = JSON.parse(await readFile(dest, 'utf8'))
    assert.deepEqual(JSON.parse(payload), expected, '本次复算结果与预期报告不一致。')
    console.log('一致', dest)
  } else {
    await mkdir(dirname(dest), { recursive: true })
    await writeFile(dest, payload)
    console.log('已写入', dest)
  }
  if (args['require-ready'] && !report.productionReady) process.exitCode = 2
}
main().catch(e => {
  console.error(e.message)
  process.exitCode = 1
})
