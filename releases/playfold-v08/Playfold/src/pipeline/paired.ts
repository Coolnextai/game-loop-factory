// Independent of generation and candidate ranking. Run both designs on the
// same scene seeds and policies. Do not subtract scores from different rounds.
import { type Design, fingerprint } from '../tide/design.ts'
import { type Metrics, evaluate } from './evidence.ts'

export function describeChange(x: ReturnType<typeof compareRuns>['worse'][number]) {
  return x.loss
    ? '新增失败'
    : x.extraFalls > 0
      ? '多坠落 ' + x.extraFalls + ' 次'
      : x.extraDamage > 0
        ? '多受击 ' + x.extraDamage + ' 次'
        : x.gain
          ? '恢复通关'
          : x.extraFalls < 0
            ? '少坠落 ' + -x.extraFalls + ' 次'
            : '少受击 ' + -x.extraDamage + ' 次'
}
const sample = (m: Metrics) => {
  const active = m.sample!.filter(v => v.actor !== 'spam')
  const frames = active.reduce((n, v) => n + v.time, 0)
  return {
    simulationFrames: frames,
    hitsPerMinute: frames ? Math.round((m.damage * 360000) / frames) / 100 : undefined,
    paths: m.paths,
    replayStarts: m.starts,
    replayClears: m.returned,
    deliveries: m.delivered,
    fulfilled: m.fulfilled,
    storyChoice: m.proof.content.some(t => t.startsWith('借出与保留')),
    callback: m.proof.content.some(t => t.startsWith('重逢对白')),
    singleKeyClears: m.spam,
    clears: m.clears,
    played: m.played,
    distinct: m.distinct,
    damage: m.damage,
    falls: m.falls,
    endings: m.endings.length,
    medianFrames: m.median,
  }
}
export function compareRuns(a: Metrics, b: Metrics) {
  const active = (x: Metrics) => x.sample?.filter(r => r.actor !== 'spam')
  const previous = active(a),
    current = active(b)
  if (!previous || !current || previous.length !== current.length || !current.length)
    throw Error('需要两版完整的脚本记录。')
  const pairs = current.map((r, i) => {
    const base = previous[i]
    if (r.seed !== base.seed || r.actor !== base.actor) throw Error('两版需要使用同一组场景和操作策略。')
    return {
      seed: r.seed,
      actor: r.actor,
      room: r.room,
      loss: base.won && !r.won,
      gain: !base.won && r.won,
      extraDamage: r.damage - base.damage,
      extraFalls: r.falls - base.falls,
    }
  })
  const worse = pairs
    .filter(x => x.loss || x.extraDamage > 0 || x.extraFalls > 0)
    .sort(
      (x, y) =>
        Number(y.loss) - Number(x.loss) || y.extraFalls - x.extraFalls || y.extraDamage - x.extraDamage,
    )
  const better = pairs
    .filter(
      x =>
        !x.loss &&
        x.extraDamage <= 0 &&
        x.extraFalls <= 0 &&
        (x.gain || x.extraDamage < 0 || x.extraFalls < 0),
    )
    .sort(
      (a, b) =>
        Number(b.gain) - Number(a.gain) || a.extraFalls - b.extraFalls || a.extraDamage - b.extraDamage,
    )
  const lost = pairs.filter(x => x.loss).length
  const gained = pairs.filter(x => x.gain).length
  const notices: string[] = []
  if (lost) notices.push(lost + ' 局由通关变为失败')
  if (b.distinct < a.distinct) notices.push('成功打法减少 ' + (a.distinct - b.distinct) + ' 种')
  if (b.damage > a.damage) notices.push('受击增加 ' + (b.damage - a.damage) + ' 次')
  if (b.falls > a.falls) notices.push('坠落增加 ' + (b.falls - a.falls) + ' 次')
  if (b.returned < a.returned) notices.push('继承再战成功少 ' + (a.returned - b.returned) + ' 局')
  if (b.delivered < a.delivered) notices.push('跨局送信少 ' + (a.delivered - b.delivered) + ' 局')
  return { before: sample(a), after: sample(b), seeds: a.seeds, lost, gained, notices, worse, better }
}

// Fixed audit set apart from the RSI rounds. Cache only compact pairs, without designs or input traces.
export const auditGroup = 7201
const checks = new Map<string, ReturnType<typeof compareRuns>>()
export function compareDesigns(a: Design, b: Design, fresh = false) {
  const key = fingerprint(a) + '/' + fingerprint(b)
  const seen = checks.get(key)
  if (!fresh && seen) return seen
  const first = evaluate(a, auditGroup, true, true)
  const result = compareRuns(
    first,
    fingerprint(a) === fingerprint(b) ? first : evaluate(b, auditGroup, true, true),
  )
  if (checks.size >= 40) checks.clear()
  checks.set(key, result)
  return result
}
