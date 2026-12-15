// Compile the same TypeScript entry points used by Playfold. No score logic is duplicated here.
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const out = join(root, 'out')
const verify = process.argv[2] === '--verify'
if (process.argv.length > 3 || (!verify && process.argv[2]?.startsWith('-'))) {
  throw new Error('请用 npm run verify，或 npm run bench -- <工程.playfold.json>')
}
const file = process.argv[2] && !verify
  ? resolve(process.argv[2])
  : join(root, 'examples', '末日战役.playfold.json')
const names = ['Game Quality Bench.json', '航线复测.json', '扩展Bench.json']
if (names.some(n => join(out, n) === file)) throw new Error('输入与输出文件不能相同。')
const data = JSON.parse(readFileSync(file, 'utf8'))
const routes = verify ? 256 : Number(process.env.ROUTES || 256)
if (!Number.isSafeInteger(routes) || routes < 1 || routes > 1000) {
  throw new RangeError('ROUTES 须为 1 至 1000 的整数。')
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
mkdirSync(out, { recursive: true })
const temp = mkdtempSync(join(out, '.replay-'))
try {
  const bundle = join(temp, 'evaluator.cjs')
  await build({
    absWorkingDir: root,
    stdin: {
      contents: [
        "export { auditFleet } from './fleet/src/audit.ts'",
        "export { receipt } from './src/pipeline/fleet/FleetBench.tsx'",
        "export { checkFleetProject } from './src/pipeline/fleet/record.ts'",
      ].join('\n'),
      resolveDir: root,
      loader: 'ts',
    },
    platform: 'node',
    target: 'node22',
    bundle: true,
    packages: 'external',
    format: 'cjs',
    jsx: 'automatic',
    outfile: bundle,
  })
  const { receipt, auditFleet, checkFleetProject } = createRequire(import.meta.url)(bundle)
  checkFleetProject(data)
  const report = receipt(data)
  console.log(report.project, 'V' + String(data.active + 1).padStart(2, '0'), report.protocol)
  if (report.round) {
    const r = report.round
    console.log('最近一轮对照', r.train.length, '条探索航线，', r.test.length, '条保留航线，候选', r.top, r.keep ? '采纳' : '保留原版')
  }
  writeFileSync(join(temp, names[0]), JSON.stringify(report, null, 2))
  const complete = receipt(data, auditFleet(data.versions[data.active].spec))
  writeFileSync(join(temp, names[2]), JSON.stringify(complete, null, 2))
  const input = join(temp, 'project.json')
  writeFileSync(input, JSON.stringify(data))
  execFileSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--experimental-strip-types', 'fleet/tools/bench.mjs', input,
  ], {
    cwd: root,
    env: { ...process.env, ROUTES: String(routes), PORT_AUDIT_SEED:'0x74491da3', REPORT: join(temp, names[1]) },
    stdio: 'inherit',
  })
  let mismatches = 0
  for (const n of names) {
    const bytes = readFileSync(join(temp, n))
    JSON.parse(bytes)
    renameSync(join(temp, n), join(out, n))
    console.log('SHA-256', digest(bytes), 'out/' + n)
    if (!verify) continue
    const reference = readFileSync(join(root, 'evidence', n))
    if (!bytes.equals(reference)) {
      mismatches++
      console.error('与原件不一致', n, '原件 SHA-256', digest(reference))
    }
  }
  if (mismatches) throw new Error('复测结果有差异，请比较 out 和 evidence 目录。')
  if (verify) console.log('三份复测结果均与 V08 原件逐字节一致。')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
