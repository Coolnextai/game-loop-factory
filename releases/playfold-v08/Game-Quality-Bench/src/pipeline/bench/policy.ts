import { axisList, axes, type Axis } from '../../tide/design.ts'
import { type Metrics, measured } from '../evidence.ts'

export const benefit = (a: Metrics, b: Metrics) =>
  axisList.filter(k => {
    if (k === 'art')
      return (
        !a.eye.referenceOnly &&
        !b.eye.referenceOnly &&
        (b.eye.film.percent > a.eye.film.percent + 3 ||
          (b.eye.film.percent >= a.eye.film.percent && b.eye.lead > a.eye.lead))
      )
    return (
      measured(b, k) > measured(a, k) ||
      (k === 'depth' && b.elite.length > a.elite.length && b.distinct > a.distinct)
    )
  })
export function guard(a: Metrics, b: Metrics) {
  const list: string[] = []
  if (
    a.played !== b.played ||
    a.total !== b.total ||
    a.seeds.length !== b.seeds.length ||
    a.seeds.some((seed, i) => b.seeds[i] !== seed)
  )
    return ['两版场景或策略数量不同，请同组复测']
  if (
    a.proof.content.some(
      x => (x.startsWith('借出与保留') || x.startsWith('重逢对白')) && !b.proof.content.includes(x),
    )
  )
    list.push('已有剧情回访未能重现')
  if (a.timing && b.timing) {
    if (b.timing.hits < a.timing.hits - 3 || b.timing.weak > a.timing.weak)
      list.push('风环对发力时机变得过于苛刻')
    if (b.timing.noise > a.timing.noise + 3) list.push('风环被随机操作穿过的次数增加')
    if (b.timing.link < a.timing.link - 1) list.push('连招在更多航线中失去作用')
  }
  if (a.stress && b.stress) {
    const x = a.stress,
      y = b.stress
    if (y.solvable < x.solvable - 2 || y.limited > x.limited + 2) list.push('独立星台布局的通路复验变差')
    if (y.low > x.low + 2 || y.blind > x.blind + 2) list.push('过多新布局被单键或随机操作解开')
    if (y.deep < x.deep - 2) list.push('需要两项星术的最短解减少')
  }
  if (b.careful < b.seeds.length || b.passes < 72) list.push('缺少稳定通路')
  if (b.novice < a.novice - 1) list.push('慢反应路线退步')
  if (b.spam) list.push('单键可通关')
  if (b.passes < a.passes - 7) list.push('通关率下降超过 7 个百分点')
  if (b.falls > a.falls + b.seeds.length * 2) list.push('坠落次数增加')
  if (b.damage > a.damage + b.played * 1.15) list.push('平均受击增加超过 1.15 次')
  if (a.returned && b.returned < a.returned - Math.ceil(b.seeds.length * 0.5)) list.push('继承后的通关变少')
  if (a.delivered && !b.delivered) list.push('再战的来信无法送达')
  if (a.fulfilled && !b.fulfilled) list.push('已验证的委托无法完成')
  else if (a.signed >= a.seeds.length && b.signed && a.fulfilled / a.signed - b.fulfilled / b.signed > 0.25)
    list.push('委托完成率下降超过 25 个百分点')
  if (
    a.endings.length > b.endings.length ||
    a.endings.some(k => !b.endings.includes(k) && !(k === '第一封回信' && b.endings.includes('独行过海')))
  )
    list.push('丢失了已有结局')
  if (a.elite.some(k => !b.elite.includes(k))) list.push('已通关的玩法不再出现')
  if (!a.eye.referenceOnly && !b.eye.referenceOnly && b.eye.film.percent < a.eye.film.percent - 5)
    list.push('实机镜头中预警达标率下降超过 5 个百分点')
  if (!a.eye.referenceOnly && !b.eye.referenceOnly && b.eye.percent < a.eye.percent - 3)
    list.push('轮廓与背景更难区分')
  for (const k of ['depth', 'level', 'loop'] as Axis[])
    if (measured(b, k) < measured(a, k)) list.push(axes[k] + '证据减少')
  return list
}
// A new interaction can inflate the depth checklist while removing viable strategies.
// Require that the combined regression repeats on an independent set of scripts.
export function recurringFriction(a: Metrics, b: Metrics, before: Metrics, after: Metrics) {
  const worse = (x: Metrics, y: Metrics) =>
    x.played === y.played && y.distinct < x.distinct && y.damage > x.damage && y.median > x.median + 120
  // A gain seen only while selecting the candidate does not offset those losses.
  if (after.clears > before.clears || !worse(a, b) || !worse(before, after)) return
  return (
    '两组打法都减少，受击更多且通关更慢。复验打法 ' +
    before.distinct +
    ' → ' +
    after.distinct +
    ' 种，受击 ' +
    before.damage +
    ' → ' +
    after.damage +
    ' 次'
  )
}
export function improvement(a: Metrics, b: Metrics) {
  const gain = benefit(a, b)
  return (
    gain.length > 0 ||
    b.passes >= a.passes + 5 ||
    b.novice > a.novice ||
    b.damage < a.damage - b.played * 0.35
  )
}
export function tradeoffs(a: Metrics, b: Metrics) {
  const costs: string[] = []
  if (b.clears < a.clears) costs.push('通关少 ' + (a.clears - b.clears) + ' 局')
  if (b.novice < a.novice) costs.push('慢反应通关少 ' + (a.novice - b.novice) + ' 局')
  if (b.returned < a.returned) costs.push('继承再战通关少 ' + (a.returned - b.returned) + ' 局')
  if (b.damage > a.damage) costs.push('受击总数多 ' + (b.damage - a.damage) + ' 次')
  if (b.distinct < a.distinct) costs.push('成功打法组合少 ' + (a.distinct - b.distinct) + ' 种')
  if (b.median - a.median > 120)
    costs.push('通关中位时长增加 ' + ((b.median - a.median) / 60).toFixed(1) + ' 秒')
  if (!a.eye.referenceOnly && !b.eye.referenceOnly && b.eye.film.percent < a.eye.film.percent)
    costs.push('预警轮廓达标率低 ' + (a.eye.film.percent - b.eye.film.percent) + ' 个百分点')
  if (!a.eye.referenceOnly && !b.eye.referenceOnly && b.eye.percent < a.eye.percent)
    costs.push('背景分离低 ' + (a.eye.percent - b.eye.percent) + ' 个百分点')
  if (b.delivered < a.delivered) costs.push('跨局送信少 ' + (a.delivered - b.delivered) + ' 局')
  if (b.fulfilled < a.fulfilled) costs.push('完成委托少 ' + (a.fulfilled - b.fulfilled) + ' 局')
  return costs
}

// X checks establish whether the extra steps actually bought a choice. Without
// that gain, a slower AND more punishing version needs an observable benefit.
export function addedFriction(a: Metrics, b: Metrics) {
  return (
    b.median > a.median + 120 &&
    b.damage > a.damage &&
    b.clears <= a.clears &&
    b.novice <= a.novice &&
    b.distinct <= a.distinct &&
    b.returned <= a.returned
  )
}
