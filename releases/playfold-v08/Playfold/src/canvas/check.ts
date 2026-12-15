import {
  type Book,
  type Shelf,
  type ModeJob,
  checkTrial,
  uid,
  modes,
  nodeOrder,
  waitingFor,
  type Layout,
} from './flow.ts'
import { checkSpec, defaults } from '../bell/rules.ts'
import { verifyRoutes } from '../bell/verification.ts'
import { aims, levers, type Rollup, type Proof, type RoutePass } from '../bell/review.ts'
import { validateVote, voteKey } from '../bell/pair.ts'
import { errors } from '../bell/incident.ts'
import { maxInputFrames } from '../bell/session.ts'
const bounded = (s: any, limit = 1000) => typeof s === 'string' && s.length <= limit
const ref = (x: string) => bounded(x, 70) && /^[a-z0-9-]+$/i.test(x) && !Object.hasOwn(Object.prototype, x)
const arr = (xs: any, length: number) => Array.isArray(xs) && xs.length <= length
const idx = (n: number, max = 100000) => Number.isInteger(n) && n >= 0 && n <= max
const rec = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x)
function check(a: unknown, key: string): asserts a {
  if (!a) throw new Error('连线项目的' + key + '无效。')
}
function validJob(j: ModeJob, b: Book) {
  if (!j) return
  check(
    rec(j) &&
      ref(j.token) &&
      ['produce', 'review', 'single'].includes(j.kind) &&
      Object.hasOwn(levers, j.lever) &&
      idx(j.rounds, 5) &&
      j.rounds > 0 &&
      Number.isFinite(j.start),
    '任务',
  )
  check(
    j.kind !== 'single' ||
      (!!j.node && nodeOrder.includes(j.node) && b.mode === 'pro' && !waitingFor(b, j.node).length),
    '节点任务',
  )
  if (j.trial !== undefined) {
    check(j.kind === 'review' && j.rounds === 1, '画布试案')
    checkTrial(b, j.trial)
  }
  check((b.mode === 'auto' || j.rounds === 1) && !(b.mode === 'pro' && j.kind === 'produce'), '任务权限')
}
const pass = (x: RoutePass) =>
  rec(x) &&
  idx(x.frames, 8400) &&
  x.frames > 0 &&
  idx(x.seed) &&
  typeof x.hash === 'string' &&
  /^[a-f0-9]{8}$/.test(x.hash)
const certification = (r: Proof) => pass(r) && pass(r.canal) && r.seed % 2 === 1 && r.canal.seed % 2 === 0
function report(r: Rollup) {
  if (r?.example !== undefined) {
    const e = r.example
    check(
      rec(e) &&
        idx(e.seed) &&
        ['novice', 'steady', 'swift'].includes(e.style) &&
        idx(e.stage, 5) &&
        e.stage === r.stage &&
        ['garden', 'canal'].includes(e.route) &&
        idx(e.line, 6) &&
        idx(e.count, 36) &&
        e.count > 0 &&
        idx(e.frames, 8400) &&
        e.frames > 0,
      '卡点样本',
    )
    if (e.error !== undefined) {
      const x = e.error
      check(
        rec(x) &&
          Object.hasOwn(errors, x.kind) &&
          idx(x.at, e.frames) &&
          idx(x.from, x.at) &&
          x.from < x.at &&
          x.line === e.line &&
          x.stage === e.stage &&
          x.route === e.route,
        '失误位置',
      )
    }
  }
  const fields: (keyof Rollup)[] = [
    'borrowed',
    'stills',
    'samples',
    'completed',
    'rate',
    'novice',
    'steady',
    'swift',
    'hard',
    'pairs',
    'changes',
    'damage',
    'falls',
    'liability',
    'cleared',
    'pace',
    'stalled',
    'mashed',
    'single',
    'noBack',
    'noCast',
    'controlCount',
    'score',
    'stage',
    'stopCount',
    'trained',
  ]
  check(
    rec(r) &&
      bounded(r.risk) &&
      fields.every(k => typeof r[k] === 'number' && Number.isFinite(r[k])) &&
      (r.proof === undefined || certification(r.proof)) &&
      idx(r.stage, 5) &&
      idx(r.samples, 36) &&
      idx(r.trained, 54) &&
      idx(r.score * 10, 1000) &&
      idx(r.rate, 100) &&
      idx(r.novice, 100) &&
      idx(r.hard, 100) &&
      idx(r.steady, 100) &&
      idx(r.swift, 100),
    '测评',
  )
}
export function validLayout(v: Layout) {
  check(
    rec(v) &&
      Object.entries(v).every(
        ([key, p]) =>
          (key === 'evolve' || nodeOrder.includes(key as any)) &&
          !!p &&
          Number.isFinite(p.x) &&
          Number.isFinite(p.y) &&
          Math.abs(p.x) < 5000 &&
          Math.abs(p.y) < 5000,
      ),
    '节点位置',
  )
}
export function checkBook(b: Book) {
  check(
    rec(b) &&
      ref(b.id) &&
      bounded(b.title, 38) &&
      b.title.trim() &&
      bounded(b.brief, 600) &&
      bounded(b.audience, 180) &&
      Object.hasOwn(modes, b.mode) &&
      Object.hasOwn(aims, b.goal) &&
      ['local', 'astra', 'sample'].includes(b.origin) &&
      idx(b.rounds, 5) &&
      b.rounds >= 1,
    '基本信息',
  )
  check(!(b.paused && b.job) && (b.completedToken === undefined || ref(b.completedToken)), '任务交付')
  check(
    arr(b.locks, 16) &&
      new Set(b.locks).size === b.locks.length &&
      b.locks.every(k => Object.hasOwn(defaults, k)),
    '规则锁',
  )
  checkSpec(b.draft)
  check(
    (!b.error || bounded(b.error)) &&
      (!b.sourceNote || bounded(b.sourceNote)) &&
      (!b.unmet || (arr(b.unmet, 18) && b.unmet.every(v => bounded(v)))),
    '制作说明',
  )
  for (const obj of [b.stamps, b.approvals]) {
    check(
      rec(obj) &&
        Object.entries(obj).every(
          ([key, v]) => nodeOrder.includes(key as any) && (v === undefined || bounded(v, 4000)),
        ),
      '节点输入',
    )
  }
  validLayout(b.layout)
  if (b.compactLayout !== undefined) validLayout(b.compactLayout)
  check(
    arr(b.versions, 120) &&
      new Set(b.versions.map(v => v.num)).size === b.versions.length &&
      idx(b.head) &&
      ((!b.head && !b.versions.length) || (b.head > 0 && b.versions[0]?.num === b.head)) &&
      b.versions.every((v, i) => !i || v.num < b.versions[i - 1].num),
    '版本指针',
  )
  for (const v of b.versions) {
    check(
      idx(v.num) &&
        v.num > 0 &&
        Number.isFinite(v.at) &&
        bounded(v.title) &&
        bounded(v.reason) &&
        bounded(v.brief, 600) &&
        bounded(v.source, 40) &&
        Object.hasOwn(aims, v.goal) &&
        !!v.proof &&
        certification(v.proof),
      '历史版本',
    )
    checkSpec(v.spec)
  }
  check(
    arr(b.events, 96) &&
      b.events.every(
        e =>
          Number.isFinite(e.at) &&
          bounded(e.caption) &&
          bounded(e.detail, 2048) &&
          nodeOrder.includes(e.node),
      ),
    '创作记录',
  )
  for (const e of b.events)
    if (e.frame !== undefined) {
      const f = e.frame
      const nodes = (a: typeof f.done) =>
        arr(a, 7) && new Set(a).size === a.length && a.every(k => nodeOrder.includes(k))
      check(
        rec(f) &&
          bounded(f.title, 38) &&
          f.title.trim() &&
          bounded(f.brief, 600) &&
          bounded(f.audience, 180) &&
          Object.hasOwn(modes, f.mode) &&
          Object.hasOwn(aims, f.goal) &&
          idx(f.head) &&
          nodes(f.done) &&
          nodes(f.approved) &&
          (f.cycle === undefined || idx(f.cycle)) &&
          (f.selected === undefined || idx(f.selected, 2)) &&
          (f.by === undefined || ['导演', '专业', '自动优化'].includes(f.by)) &&
          arr(f.locks, 16) &&
          new Set(f.locks).size === f.locks.length &&
          f.locks.every(k => Object.hasOwn(defaults, k)),
        '制作快照',
      )
      checkSpec(f.draft)
    }
  check(arr(b.reviews, 24) && b.reviews.every((r, i) => !i || r.cycle < b.reviews[i - 1].cycle), '试验记录')
  for (const r of b.reviews) {
    check(
      rec(r) &&
        Object.hasOwn(aims, r.goal) &&
        Object.hasOwn(levers, r.lever) &&
        arr(r.candidates, 3) &&
        r.candidates.length >= 1 &&
        idx(r.pick, r.candidates.length - 1) &&
        (r.selected === undefined || idx(r.selected, r.candidates.length - 1)) &&
        idx(r.tests, 1200) &&
        idx(r.cycle) &&
        idx(r.seed) &&
        bounded(r.reason) &&
        Number.isFinite(r.start) &&
        typeof r.applied === 'boolean' &&
        (!r.applied ||
          (r.selected !== undefined && ['专业', '导演', '自动优化'].includes(r.selectedBy || ''))),
      '复验',
    )
    for (const c of r.candidates) {
      check(
        rec(c) &&
          bounded(c.label) &&
          bounded(c.note) &&
          idx(c.regressed, 6) &&
          idx(c.regressionCount, 6) &&
          arr(c.gates, 14) &&
          c.gates.every(t => bounded(t)),
        '候选方案',
      )
      checkSpec(c.spec)
      report(c.train)
      report(c.hold)
      if (c.forks !== undefined) {
        const range = c.forks
        check(
          rec(range) &&
            idx(range.points, 21) &&
            idx(range.paired, range.points) &&
            idx(range.back, range.paired) &&
            idx(range.forward, range.paired - range.back) &&
            idx(range.trade, range.forward + range.back),
          '白铃推演',
        )
      }
      check(
        c.train.trained === 36 &&
          c.hold.trained === 54 &&
          c.train.samples === 24 &&
          c.hold.samples === 36 &&
          c.regressed <= c.regressionCount &&
          (c.improved === undefined || idx(c.improved, c.regressionCount - c.regressed)),
        '样本数',
      )
    }
    check(r.tests === r.candidates.length * 90, '总局数')
  }
  if (b.votes !== undefined) {
    check(arr(b.votes, 200), '双版答卷')
    for (const v of b.votes) validateVote(v)
    check(new Set(b.votes.map(voteKey)).size === b.votes.length, '重复答卷')
  }
  check(arr(b.sessions, 14), '试玩')
  for (const s of b.sessions) {
    check(
      rec(s) &&
        (s.session === undefined || ref(s.session)) &&
        idx(s.seed) &&
        idx(s.frames, maxInputFrames) &&
        arr(s.inputs, maxInputFrames) &&
        s.inputs.every(x => Number.isSafeInteger(x) && x >= 1024) &&
        s.inputs.reduce((sum, n) => sum + Math.floor(n / 1024), 0) === s.frames &&
        typeof s.assisted === 'boolean' &&
        typeof s.hard === 'boolean' &&
        bounded(s.hash, 16) &&
        /^[a-f0-9]{8}$/.test(s.hash) &&
        (!s.rated || ['again', 'stuck', 'flat'].includes(s.rated)) &&
        rec(s.result) &&
        idx(s.result.stage, 5) &&
        idx(s.result.completed, 21) &&
        idx(s.result.hits) &&
        idx(s.result.frames, maxInputFrames) &&
        idx(s.result.wrong) &&
        idx(s.result.misses) &&
        s.result.frames === s.frames &&
        typeof s.result.won === 'boolean' &&
        ['garden', 'canal'].includes(s.result.route),
      '按键回放',
    )
    checkSpec(s.spec)
  }
  if (b.job) validJob(b.job, b)
  if (b.paused) validJob(b.paused, b)
}
export function checkShelf(s: Shelf) {
  check(
    rec(s) &&
      arr(s.books, 48) &&
      new Set(s.books.map(b => b.id)).size === s.books.length &&
      bounded(s.selected, 70) &&
      (!s.selected || s.books.some(b => b.id === s.selected)),
    '项目列表',
  )
  for (const b of s.books) checkBook(b)
}
export function importBook(data: unknown) {
  const d = data as { format: string; project: Book }
  check(d?.format === 'playfold-bell-4' && rec(d.project), '文件类型')
  const b: Book = {
    ...d.project,
    id: uid(),
    origin: 'local',
    sessions: [],
    votes: [],
    job: undefined,
    paused: undefined,
    completedToken: undefined,
    error: undefined,
  }
  checkBook(b)
  for (const v of b.versions) check(verifyRoutes(v.spec, v.proof), '历史版本通关记录')
  return b
}
