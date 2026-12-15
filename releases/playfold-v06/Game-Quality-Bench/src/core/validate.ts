import { checkFleet } from '../pipeline/fleet/record.ts'
import { checkPipeline } from '../pipeline/check.ts'
import { checkShelf, validLayout } from '../canvas/check.ts'
import { type Project, type Space, FORMAT, lookup, uid } from './project.ts'
import { compileCampaign } from './campaign.ts'
import { verify, lockNames, allowed, validKind, key } from './spec.ts'
import type { Library } from '../runtime/art.ts'
import { ENGINE, goals } from './evaluate.ts'
function valid(value: any, label = '内容'): asserts value {
  if (!value) throw new Error('项目数据无效，请检查' + label)
}
const str = (x: any, n = 4096) => typeof x === 'string' && x.length <= n
const id = (x: any) => str(x, 64) && /^[a-z0-9-]{1,64}$/i.test(x) && !Object.hasOwn(Object.prototype, x)
const list = (x: any, n = 5000) => Array.isArray(x) && x.length <= n
const num = (x: any) => Number.isFinite(x)
const plain = (x: any) => !!x && typeof x === 'object' && !Array.isArray(x)
const masks = (x: any, k?: string) =>
  list(x, 18000) && x.every((v: any) => Number.isInteger(v) && v >= 0 && v <= (k === 'space' ? 511 : 31))
const mark = (x: any) =>
  !x ||
  (plain(x) &&
    masks(x.trace, 'space') &&
    str(x.location) &&
    num(x.seed) &&
    num(x.frame) &&
    (!x.pos || (num(x.pos.x) && num(x.pos.y))))
const report = (r: any) =>
  plain(r) &&
  str(r.id) &&
  str(r.engine) &&
  num(r.n) &&
  list(r.split, 3) &&
  r.split.length === 3 &&
  r.split.every(num) &&
  list(r.samples, 1000) &&
  r.samples.every(
    (x: any) =>
      x &&
      num(x.seed) &&
      [0, 1, 2].includes(x.policy) &&
      num(x.frames) &&
      num(x.errors) &&
      num(x.progress) &&
      num(x.point) &&
      num(x.score) &&
      num(x.bypass),
  ) &&
  [r.rate, r.avg, r.progress, r.errors, r.spread, r.point, r.block, r.duration, r.routes].every(num)
export function checkLibrary(a: any): asserts a is Library {
  valid(plain(a), '素材表')
  for (const [k, v] of Object.entries(a))
    valid(
      id(k) &&
        !/^(sky|sunset|moon|tree|grass|suit|dawn|eclipse|aurora|deck|pilot|hull|odyssey)$/.test(k) &&
        str(v, 3500000) &&
        /^data:image\/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(String(v)),
      '背景素材',
    )
}
export function checkProject(p: Project, lib: Library) {
  valid(
    plain(p) &&
      id(p.id) &&
      str(p.name, 80) &&
      str(p.brief) &&
      str(p.intent) &&
      str(p.audience) &&
      num(p.created) &&
      (p.priority === undefined || (typeof p.priority === 'string' && Object.hasOwn(goals, p.priority))) &&
      (p.controlled === undefined || typeof p.controlled === 'boolean'),
    '项目简报',
  )
  valid(
    list(p.versions, 1000) &&
      p.versions.length >= 2 &&
      lookup(p, p.head) &&
      lookup(p, p.active) &&
      list(p.locks, 20) &&
      p.locks.every(x => Object.hasOwn(lockNames, x)),
    '版本信息',
  )
  if (p.diagram !== undefined) {
    valid(plain(p.diagram) && ['director', 'pro'].includes(p.diagram.mode), '创作模式')
    validLayout(p.diagram.positions)
    if (p.diagram.compact !== undefined) validLayout(p.diagram.compact)
  }
  if (p.plan !== undefined) compileCampaign(p, p.plan)
  const a = p.auto
  if (a !== undefined) {
    valid(
      plain(a) &&
        (a.continuous === undefined || typeof a.continuous === 'boolean') &&
        typeof a.enabled === 'boolean' &&
        id(a.epoch) &&
        Object.hasOwn(goals, a.goal) &&
        ['full', 'tuning'].includes(a.scope) &&
        Number.isInteger(a.rounds) &&
        a.rounds >= 1 &&
        a.rounds <= 4 &&
        Number.isSafeInteger(a.cycles) &&
        a.cycles >= 0 &&
        a.cycles <= 99999 &&
        (!a.cursor || id(a.cursor)) &&
        (!a.avoid || (list(a.avoid, 100) && a.avoid.every(id))),
      '自动优化配置',
    )
    if (a.last) {
      const x = a.last
      valid(
        id(x.id) &&
          ['adopted', 'kept', 'rollback', 'error', 'restored'].includes(x.mode) &&
          num(x.at) &&
          lookup(p, x.entry) &&
          lookup(p, x.target) &&
          str(x.message, 1500) &&
          num(x.examined) &&
          num(x.gain) &&
          num(x.traces) &&
          num(x.feedback),
        '自动优化结果',
      )
    }
  }
  const k = p.versions[0].spec.kind
  const known = new Set<string>()
  const spec = (s: any) => {
    // Only migrate the pre-release project format at a storage/import boundary.
    if (plain(s) && !Object.hasOwn(s, 'rules')) s.rules = []
    if (plain(s) && s.kind === 'space' && !Object.hasOwn(s, 'yieldPct')) s.yieldPct = 100
    verify(s)
    valid(s.kind === k && (!s.art || Object.hasOwn(lib, s.art)), '游戏类型和素材引用')
  }
  for (const r of p.versions) {
    spec(r.spec)
    valid(
      id(r.id) &&
        r.id !== 'root' &&
        typeof r.parent === 'string' &&
        (!r.parent || known.has(r.parent)) &&
        !known.has(r.id) &&
        str(r.title, 120) &&
        str(r.hypothesis) &&
        str(r.risk) &&
        str(r.note) &&
        num(r.created) &&
        Number.isSafeInteger(r.num) &&
        r.num > 0 &&
        str(r.source) &&
        str(r.by) &&
        mark(r.mark) &&
        list(r.unmet, 80) &&
        r.unmet.every(x => str(x)),
      '版本结构',
    )
    known.add(r.id)
  }
  valid(
    list(p.chat) &&
      p.chat.every(
        x =>
          x &&
          id(x.id) &&
          str(x.text, 12000) &&
          num(x.at) &&
          mark(x.mark) &&
          (!x.link || known.has(x.link)) &&
          (!x.origin || str(x.origin)) &&
          (!x.tokens || num(x.tokens)),
      ),
    '对话',
  )
  valid(
    list(p.runs, 200) &&
      p.runs.every(
        x =>
          x &&
          id(x.id) &&
          num(x.at) &&
          known.has(x.revision) &&
          num(x.frame) &&
          str(x.summary) &&
          str(x.status) &&
          num(x.progress) &&
          x.trace &&
          masks(x.trace.inputs, k) &&
          num(x.trace.seed),
      ),
    '回放',
  )
  valid(
    list(p.votes) &&
      p.votes.every(
        x =>
          x &&
          id(x.id) &&
          num(x.at) &&
          list(x.pair, 2) &&
          x.pair.length === 2 &&
          x.pair[0] !== x.pair[1] &&
          x.pair.every(y => known.has(y)) &&
          (x.pick === 'none' || x.pick === 'exit' || x.pair.includes(x.pick)) &&
          str(x.comment) &&
          list(x.stats, 2) &&
          x.stats.every(y => num(y.frame) && num(y.progress) && str(y.status)) &&
          (x.external === undefined || typeof x.external === 'boolean') &&
          (!x.moments ||
            (list(x.moments, 6) &&
              x.moments.every(
                m =>
                  x.pair.includes(m.revision) &&
                  ['spark', 'puzzle', 'stuck'].includes(m.beat) &&
                  num(m.frame) &&
                  num(m.point) &&
                  str(m.position) &&
                  m.trace &&
                  num(m.trace.seed) &&
                  masks(m.trace.inputs, k) &&
                  m.trace.inputs.length === m.frame,
              ))),
      ),
    '盲测结果',
  )
  valid(
    list(p.events) &&
      p.events.every(x => x && id(x.id) && num(x.at) && str(x.title) && str(x.note) && known.has(x.to)),
    '操作记录',
  )
  valid(plain(p.lab) && Object.entries(p.lab).every(([i, r]) => known.has(i) && report(r)), '模拟报告')
  if (p.production !== undefined) {
    const d = p.production
    valid(
      plain(d) &&
        typeof d.automated === 'boolean' &&
        (d.sample === undefined || typeof d.sample === 'boolean') &&
        Object.hasOwn(goals, d.goal) &&
        num(d.created) &&
        ['local', 'astra'].includes(d.source) &&
        id(d.selected) &&
        str(d.reason, 800) &&
        num(d.tested) &&
        list(d.options, 3) &&
        d.options.length === 3 &&
        new Set(d.options.map(o => o?.id)).size === 3 &&
        d.options.some(o => o.id === d.selected) &&
        list(d.constraints, 16) &&
        d.constraints.every(x => Object.hasOwn(lockNames, x)) &&
        [d.required, d.excluded].every(a => list(a, 30) && a.every(f => allowed[k].includes(f))) &&
        d.options.every(
          (o, i) =>
            plain(o) &&
            p.versions[i]?.id === o.id &&
            known.has(o.id) &&
            id(o.hash) &&
            key(p.versions[i].spec) === o.hash &&
            num(o.goalScore) &&
            o.goalScore >= 0 &&
            o.goalScore <= 100 &&
            num(o.tested) &&
            num(o.rate) &&
            o.rate >= 0 &&
            o.rate <= 1 &&
            num(o.errors) &&
            str(o.reason, 400) &&
            (o.proof === undefined ||
              (plain(o.proof) &&
                [0, 1, 2].includes(o.proof.policy) &&
                Number.isInteger(o.proof.frames) &&
                o.proof.frames > 0 &&
                o.proof.frames <= 18000)) &&
            list(o.adjusted, 60) &&
            o.adjusted.every(t => str(t, 500)),
        ) &&
        d.tested === d.options.reduce((a, b) => a + b.tested, 0),
      '制作与平行筛选记录',
    )
  }
  valid(list(p.experiments, 300), '实验数量')
  for (const e of p.experiments) {
    if (e.auto) {
      const x = e.auto,
        v = x.second
      valid(
        plain(x) &&
          str(x.message, 1800) &&
          num(x.score) &&
          num(x.traces) &&
          ['adopted', 'kept'].includes(x.outcome),
        '自动实验',
      )
      if (v !== undefined)
        valid(
          plain(v) && report(v.base) && report(v.final) && typeof v.safe === 'boolean' && num(v.gain),
          '第二组独立复验',
        )
    }
    for (const trial of [e, e.control]) {
      if (!trial) continue
      valid(
        id(trial.id) &&
          str(trial.reason) &&
          report(trial.base) &&
          num(trial.at) &&
          Object.hasOwn(goals, trial.goal) &&
          known.has(trial.startId) &&
          list(trial.rounds, e.auto ? 12 : 4) &&
          (!trial.history || str(trial.history)),
        '实验报告',
      )
      spec(trial.winner)
      if (trial.holdout)
        valid(
          report(trial.holdout.base) &&
            report(trial.holdout.final) &&
            typeof trial.holdout.safe === 'boolean' &&
            num(trial.holdout.gain),
          '独立复验结果',
        )
      for (const a of trial.rounds) {
        valid(
          (a.group === undefined || (Number.isInteger(a.group) && a.group >= 1 && a.group <= 3)) &&
            report(a.test) &&
            report(a.training) &&
            num(a.gain) &&
            num(a.examined) &&
            list(a.changes, 50) &&
            a.changes.every(x => str(x)),
          '实验结果',
        )
        spec(a.s)
      }
    }
    if (e.auto)
      valid(
        ['adopted', 'kept', 'rollback', 'error', 'restored'].includes(e.auto.outcome) &&
          str(e.auto.message, 1500) &&
          num(e.auto.traces) &&
          num(e.auto.score),
        '自动实验',
      )
    if (e.feedback) valid(num(e.feedback.point) && num(e.feedback.n), '体验信号')
    valid(
      list(e.locks, 20) &&
        e.locks.every(x => Object.hasOwn(lockNames, x)) &&
        (!e.revision || known.has(e.revision)),
      '实验版本',
    )
  }
}
export function checkSpace(s: Space) {
  valid(
    plain(s) &&
      s.format === FORMAT &&
      (s.era === undefined || s.era === 2) &&
      list(s.list, 200) &&
      s.list.some(p => p.id === s.current) &&
      new Set(s.list.map(p => p.id)).size === s.list.length,
    '工作区格式',
  )
  if (s.desk !== undefined) checkShelf(s.desk)
  if (s.pipeline !== undefined) checkPipeline(s.pipeline)
  if (s.fleet !== undefined) checkFleet(s.fleet)
  checkLibrary(s.library)
  for (const p of s.list) checkProject(p, s.library)
  valid(
    list(s.memory, 500) &&
      s.memory.every(
        x =>
          id(x.id) &&
          id(x.from) &&
          validKind(x.kind) &&
          Object.hasOwn(goals, x.goal) &&
          str(x.note) &&
          list(x.effects, 40) &&
          x.effects.every(f => allowed[x.kind].includes(f)) &&
          (!x.fields || (list(x.fields, 20) && x.fields.every(f => Object.hasOwn(lockNames, f)))) &&
          num(x.at) &&
          id(x.revision),
      ),
    '经验库',
  )
}
export function portable(p: Project, library: Library) {
  const assets: Library = {}
  for (const v of p.versions) if (v.spec.art) assets[v.spec.art] = library[v.spec.art]
  // Exclude free-form player feedback and raw author sessions. Only creator-authored data and simulations travel.
  return {
    format: FORMAT,
    engine: ENGINE,
    project: {
      ...p,
      auto: undefined,
      votes: [],
      runs: [],
      chat: p.chat.map(({ mark, ...m }) => m),
      versions: p.versions.map(({ mark, ...v }) => v),
    },
    library: assets,
  }
}
export function importProject(data: any, workspace: Space) {
  valid(
    plain(data) &&
      data.format === FORMAT &&
      (data.engine === ENGINE ||
        (data.engine === 'pf-2.0' && !data.project?.versions?.some?.((v: any) => v?.spec?.mission)) ||
        (data.engine === 'pf-1.0' && data.project?.versions?.[0]?.spec?.kind !== 'space')),
    '文件版本',
  )
  checkLibrary(data.library)
  const p: Project = data.project
  checkProject(p, data.library)
  const library = { ...workspace.library }
  for (const [key, value] of Object.entries(data.library as Library)) {
    if (library[key] && library[key] !== value) throw new Error('遇到同名背景素材，请先更换背景编号。')
    library[key] = value
  }
  const project = {
    ...p,
    auto: undefined,
    id: uid(),
    name: p.name.slice(0, 45) + ' · 导入',
    created: Date.now(),
    votes: [],
    runs: [],
  }
  return { ...workspace, list: [project, ...workspace.list], current: project.id, library }
}
