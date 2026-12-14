import { type Line, type Shelf, lineId, complete } from './line.ts'
import { checkDesign, type Design, axisList, labels, fingerprint, verbs } from '../tide/design.ts'
import { checkOrder, graph, arity } from './plan.ts'
import { type Eye, type Metrics, verifyRecord, routeProof } from './evidence.ts'
import { checkConstraints } from './contract.ts'
import { checkLab } from './synthesize.ts'
import { idOf, checkReview } from '../tide/survey.ts'
import { maxTime } from '../tide/world.ts'
import { locked, same } from './evolve.ts'
const str = (v: unknown, n = 560) => typeof v === 'string' && v.length <= n
const size = (a: unknown, n = 120) => Array.isArray(a) && a.length <= n
const list = (a: unknown, n = 120) => size(a, n) && (a as unknown[]).every(x => str(x, 250))
const num = (n: number, max = 1e13) => Number.isSafeInteger(n) && n >= 0 && n <= max
const tag = (k: string) => str(k, 80) && /^[a-z0-9-]+$/i.test(k)
function ok(value: unknown, what: string): asserts value {
  if (!value) throw new Error('多玩法项目的' + what + '无效。')
}
function validFilm(f: Eye['film']) {
  return (
    f &&
    num(f.count, 96) &&
    f.count > 0 &&
    num(f.total, f.count * 48) &&
    num(f.hits, f.total) &&
    f.total > 0 &&
    f.percent === Math.round((100 * f.hits) / f.total)
  )
}
function metrics(m: Metrics) {
  ok(
    m &&
      Array.isArray(m.elite) &&
      m.elite.every(v => verbs.some(x => x === v)) &&
      num(m.total, 48) &&
      num(m.clears, m.total) &&
      num(m.passes, 100) &&
      (m.timing === undefined ||
        (m.timing &&
          num(m.timing.hits, 18) &&
          num(m.timing.weak, 3) &&
          num(m.timing.noise, 18) &&
          num(m.timing.link, 3))) &&
      (m.stress === undefined ||
        (m.stress && m.stress.total === 12 && Object.values(m.stress).every(n => num(n, 12)))) &&
      m.eye &&
      validFilm(m.eye.film) &&
      num(m.eye.percent, 100) &&
      num(m.eye.patches, 360) &&
      num(m.eye.readable, m.eye.patches) &&
      num(m.eye.lead, 400) &&
      Number.isFinite(m.eye.tenth) &&
      [
        m.careful,
        m.spam,
        m.forge,
        m.spend,
        m.returned,
        m.signed,
        m.fulfilled,
        m.joint,
        m.letters,
        m.accepts,
        m.delivered,
        m.distinct,
        m.damage,
        m.falls,
        m.median,
        m.frontier,
        m.bonds,
        m.novice,
        m.wins,
        m.played,
        m.paths,
        m.starts,
      ].every(x => num(x, maxTime * 48)) &&
      m.total === m.seeds?.length * 8 &&
      m.played === m.total - m.seeds.length &&
      m.clears <= m.played &&
      m.passes === Math.round((100 * m.clears) / m.played) &&
      m.returned <= m.starts &&
      m.starts <= m.clears &&
      m.delivered <= m.returned &&
      m.delivered <= m.accepts &&
      m.accepts <= m.letters &&
      m.letters <= m.starts &&
      m.fulfilled <= m.signed &&
      m.signed <= m.clears &&
      m.eye.percent === Math.round((100 * m.eye.readable) / m.eye.patches) &&
      list(m.endings, 12) &&
      list(m.elite, 5) &&
      size(m.seeds, 6) &&
      m.seeds.every(k => num(k, 1000000)) &&
      axisList.every(k => list(m.proof?.[k], 50)) &&
      m.sample === undefined,
    '试玩证据',
  )
}
import { checkAirLab } from './flightLab.ts'
import { checkReplications } from './replication.ts'
export function checkLine(p: Line, imported = false) {
  ok(p && tag(p.id) && /^tide-[a-z0-9-]{8,72}$/.test(p.id) && num(p.created), '编号')
  checkOrder(p.order, p.q)
  const nodes = graph(p.order)
  const valid = (k: string) => nodes.some(n => n.id === k)
  const validDesign = (d: Design) => {
    checkDesign(d)
    ok(
      [d.main, ...d.side].every(k => p.order.rank.includes(k)),
      '主辅玩法',
    )
  }
  validDesign(p.d)
  checkConstraints(p.d, p.contract)
  if (p.lab !== undefined) checkLab(p.lab)
  if (p.air !== undefined) {
    ok(!p.lab, '实验室')
    checkAirLab(p.air)
  }
  if (p.drafts !== undefined) {
    ok(size(p.drafts, 8), '实验室历史')
    for (const row of p.drafts) {
      if (row && 'stats' in row) checkLab(row)
      else checkAirLab(row)
    }
  }
  if (p.contrasts !== undefined) {
    ok(size(p.contrasts, 720), '盲测版本')
    for (const d of p.contrasts) validDesign(d)
  }
  if (p.protocols !== undefined) {
    const archive = new Set(p.contrasts?.map(fingerprint))
    ok(
      size(p.protocols, 32) &&
        p.protocols.every(
          x => x && num(x.at) && x.left !== x.right && archive.has(x.left) && archive.has(x.right),
        ),
      '实验对照',
    )
  }
  if (p.unverified !== undefined) {
    const ids = new Set((p.reviews || []).map(idOf))
    ok(list(p.unverified, 360) && p.unverified.every(id => ids.has(id)), '待核验答卷')
  }
  if (p.dialogue !== undefined) {
    ok(
      size(p.dialogue, 80) &&
        p.dialogue.every(
          m =>
            m &&
            ['user', 'producer'].includes(m.from) &&
            str(m.text, 1600) &&
            num(m.at) &&
            (m.review === undefined ||
              (m.to === 'fun' &&
                m.review &&
                [m.review.left, m.review.right].every(
                  k => typeof k === 'string' && /^[a-z0-9]{1,8}$/.test(k),
                ) &&
                m.review.left !== m.review.right &&
                (m.review.fixed === undefined || typeof m.review.fixed === 'boolean'))) &&
            (m.to === undefined || ['lab', 'fun', 'canvas', 'parallel', 'versions', 'rsi'].includes(m.to)),
        ),
      '制作人对话',
    )
  }
  ok(
    size(p.versions, 120) &&
      size(p.rounds, 150) &&
      size(p.events, 180) &&
      size(p.observed, 32) &&
      list(p.avoid, 24) &&
      list(p.sign, 3) &&
      p.sign.every(valid) &&
      list(p.locks, 24) &&
      p.locks.every(k => Object.hasOwn(labels, k)),
    '记录长度',
  )
  ok(
    (p.completed === undefined || tag(p.completed)) &&
      [p.issue, p.stopped].every(v => v === undefined || str(v, 1000)),
    '状态',
  )
  for (const e of p.events)
    ok(
      size(e.nodes, 20) &&
        e.nodes.every(valid) &&
        str(e.name, 520) &&
        str(e.detail, 1600) &&
        num(e.time) &&
        num(e.version, 120),
      '制作记录',
    )
  for (const e of p.events)
    if (e.stage) {
      const t = e.stage
      ok(
        num(e.version, p.versions.length) &&
          num(t.round, p.rounds.length) &&
          size(t.rank, 4) &&
          t.rank.length > 0 &&
          new Set(t.rank).size === t.rank.length &&
          t.rank.every(x => p.order.rank.includes(x)) &&
          list(t.ready, 20) &&
          t.ready.every(valid) &&
          (t.percent === undefined || num(t.percent, 100)) &&
          (t.reachable === undefined || num(t.reachable, 7)) &&
          (t.draft || e.version),
        '制作快照',
      )
      if (t.draft) validDesign(t.draft)
    }
  ok(p.deliveries && typeof p.deliveries === 'object' && !Array.isArray(p.deliveries), '交付')
  for (const [id, d] of Object.entries(p.deliveries)) {
    ok(
      d &&
        d.id === id &&
        valid(id) &&
        str(d.text, 1300) &&
        str(d.stamp, 100) &&
        num(d.at) &&
        nodes.find(n => n.id === id)?.needs.every(k => !!p.deliveries[k]),
      '上游依赖',
    )
    if (id === 'box' || arity(d.id)) ok(d.proof?.ok && d.proof.clears > 0 && !d.proof.trivial, '通路结论')
    if (id === 'audit') ok(!!d.eye, '画面验收')
    if (d.proof)
      ok(
        typeof d.proof.ok === 'boolean' &&
          list(d.proof.story) &&
          list(d.proof.proofs) &&
          list(d.proof.problems) &&
          num(d.proof.runs, 100) &&
          num(d.proof.clears, 100) &&
          num(d.proof.trivial, 100) &&
          num(d.proof.reachable, 7),
        '白模证据',
      )
    if (d.eye)
      ok(
        validFilm(d.eye.film) &&
          num(d.eye.readable, 360) &&
          num(d.eye.patches, 360) &&
          num(d.eye.percent, 100) &&
          num(d.eye.lead, 400),
        '画面验证',
      )
  }
  for (const [i, v] of p.versions.entries()) {
    ok(
      v.no === p.versions.length - i &&
        str(v.source) &&
        str(v.name) &&
        num(v.at) &&
        num(v.from, v.no - 1) &&
        (v.round === undefined || num(v.round, 150)),
      '版本',
    )
    validDesign(v.d)
    checkConstraints(v.d, v.contract)
    metrics(v.results)
  }
  if (p.deliveries.build)
    ok(
      p.versions.length &&
        p.deliveries.box?.proof?.ok &&
        p.deliveries.build.stamp === fingerprint(p.d) &&
        fingerprint(p.d) === fingerprint(p.versions[0].d),
      '可玩版',
    )
  if (p.deliveries.trial) ok(complete(p), '平行推演')
  for (const [i, r] of p.rounds.entries()) {
    ok(
      r.no === p.rounds.length - i &&
        num(r.from, p.versions.length) &&
        r.from > 0 &&
        num(r.tests, 2000) &&
        axisList.includes(r.focus) &&
        str(r.diagnosis) &&
        str(r.reason) &&
        str(r.origin) &&
        size(r.candidates, 6) &&
        r.candidates.length >= 1 &&
        num(r.best, r.candidates.length - 1) &&
        list(r.agenda, 5) &&
        r.agenda.every(k => axisList.includes(k)) &&
        list(r.targets, 20) &&
        r.targets.every(valid) &&
        size(r.check, 2) &&
        r.check.length === (r.best ? 2 : 1) &&
        num(r.sessions, 32) &&
        num(r.broken, r.sessions) &&
        ['ready', 'human', 'blocked', 'keep'].includes(r.gate) &&
        (r.accepted === undefined || num(r.accepted, p.versions.length)) &&
        (r.vote === undefined || ['original', 'candidate', 'equal'].includes(r.vote)),
      '进化轮次',
    )
    ok(fingerprint(r.candidates[0].d) === fingerprint(p.versions[p.versions.length - r.from].d), '复验基准')
    for (const c of r.candidates) {
      validDesign(c.d)
      metrics(c.sample)
      ok(
        str(c.name) &&
          str(c.why) &&
          list(c.blocked, 48) &&
          list(c.benefit, 5) &&
          list(c.loss, 5) &&
          [...c.loss, ...c.benefit].every(k => axisList.includes(k)),
        '候选',
      )
    }
    for (const m of r.check) if (m) metrics(m)
    const chosen = r.candidates[r.best]
    const can = r.gate === 'ready' || r.gate === 'human'
    ok(
      r.best > 0 === !!r.proof &&
        (r.gate === 'keep') === !r.best &&
        (!can || (r.proof?.ok && chosen.blocked.length === 0 && !!r.check[1])) &&
        (r.gate !== 'human' || r.broken > 0) &&
        (r.gate !== 'ready' || !r.broken),
      '进化判定',
    )
    if (r.accepted === undefined)
      ok(i === 0 && can && r.from === p.versions.length && !!p.deliveries.rsi, '待选项')
    if (r.accepted !== undefined && r.accepted !== r.from) {
      const v = p.versions[p.versions.length - r.accepted]
      ok(
        can &&
          r.accepted === r.from + 1 &&
          v?.round === r.no &&
          v.from === r.from &&
          same(chosen.d, v.d) &&
          same(r.check[1], v.results),
        '采纳记录',
      )
    }
    if (r.proof)
      ok(
        typeof r.proof.ok === 'boolean' &&
          list(r.proof.problems) &&
          list(r.proof.proofs) &&
          num(r.proof.runs, 50),
        '复验通路',
      )
  }
  for (const r of p.observed) {
    validDesign(r.d)
    ok(
      (r.axis === 'like' || axisList.includes(r.axis)) &&
        str(r.note, 260) &&
        num(r.at) &&
        typeof r.won === 'boolean' &&
        num(r.seed, 10000000) &&
        r.entry &&
        (!r.entry.shore ||
          (['port', 'bridge'].includes(r.entry.shore) &&
            !!r.entry.lap &&
            !!r.entry.gift &&
            r.entry.gift !== 'none')) &&
        !r.entry.solo &&
        !r.entry.room &&
        [undefined, 'none', 'feather', 'tide', 'double'].includes(r.entry.gift) &&
        (r.entry.seals === undefined || num(r.entry.seals, 4)) &&
        (r.entry.room === undefined || num(r.entry.room, 5)) &&
        (r.entry.lap === undefined || num(r.entry.lap, 10000)) &&
        str(r.end, 100) &&
        str(r.keys, maxTime) &&
        /^[a-zA-Z0-9_-]+$/.test(r.keys) &&
        (!imported || verifyRecord(r)),
      '手动试玩',
    )
  }
  if (p.reviews !== undefined) {
    ok(size(p.reviews, 360) && new Set(p.reviews.map(idOf)).size === p.reviews.length, '答卷数量')
    const keys = new Set([
      ...(p.contrasts || []).map(fingerprint),
      ...p.versions.map(v => fingerprint(v.d)),
      ...p.rounds.flatMap(r => r.candidates.map(c => fingerprint(c.d))),
    ])
    for (const r of p.reviews) {
      checkReview(r)
      ok(keys.has(r.a) && keys.has(r.b), '答卷版本')
    }
  }
  checkReplications(p)
  if (p.layout)
    for (const [k, pt] of Object.entries(p.layout))
      ok(
        ['producer', 'design', 'content', 'build', 'trial', 'rsi'].includes(k) &&
          pt &&
          [pt.x, pt.y].every(x => Number.isFinite(x) && Math.abs(x) <= 4000),
        '节点位置',
      )
  ok(!(p.job && p.paused), '任务状态')
  for (const j of [p.job, p.paused])
    if (j) {
      ok(
        !p.rounds.some(r => r.accepted === undefined) &&
          tag(j.token) &&
          ['one', 'produce', 'study'].includes(j.kind) &&
          num(j.limit, 6) &&
          j.limit > 0 &&
          (j.kind !== 'one' || (j.node && valid(j.node))) &&
          (j.kind !== 'study' || complete(p)) &&
          (j.pin === undefined || axisList.includes(j.pin)),
        '执行计划',
      )
      if (j.trial) {
        validDesign(j.trial)
        ok(j.kind === 'study' && j.limit === 1 && !locked(p.d, j.trial, p.locks), '实验范围')
      }
    }
  if (imported && p.versions.length) ok(routeProof(p.versions[0].d).ok, '主版通路')
}
export function checkPipeline(s: Shelf) {
  ok(
    s &&
      size(s.projects, 64) &&
      new Set(s.projects.map(p => p.id)).size === s.projects.length &&
      (s.selected === '' || s.projects.some(p => p.id === s.selected)),
    '项目列表',
  )
  for (const p of s.projects) checkLine(p)
}
export function portable(p: Line) {
  const project = { ...p, job: undefined, paused: undefined, completed: undefined }
  checkLine(project)
  return { format: 'playfold-tide-5', project }
}
export function importLine(x: ReturnType<typeof portable>) {
  if (x?.format !== 'playfold-tide-5') throw new Error('请选择多玩法制作项目。')
  const p = { ...x.project, id: lineId(), job: undefined, paused: undefined, completed: undefined }
  checkLine(p, true)
  if (p.reviews?.length) p.unverified = p.reviews.map(idOf)
  return p
}
