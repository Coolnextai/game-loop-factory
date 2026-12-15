import { pressureText } from './pressure.ts'
import { ver } from '../../canvas/flow.ts'
import { helmKey } from '../../tide/voyage.ts'
import type { Line } from '../line.ts'
import type { Round } from '../evolve.ts'
import { pairReviews, judge } from '../enjoy.ts'

// Always name the baseline and distinguish an experiment from an adoption.
// No votes from another pair, another version or automated replays are used.
export function discoveryNote(p: Line, r: Round) {
  const receipt = r.discovery
  if (!receipt) return ''
  const { plan, audit } = receipt
  const title = '第 ' + r.no + ' 轮以 ' + ver(r.from) + ' 为基准，测试了 ' + plan.tried + ' 条规则。'
  if (!audit || !r.best) return title + '没有候选通过初筛，保留原版。' + (r.candidates[1]?.blocked[0] || '')
  const candidate = r.candidates[r.best]
  const result = judge(pairReviews(p, { a: r.candidates[0].d, b: candidate.d }))
  const status =
    r.gate === 'blocked'
      ? '未通过复验，保留原版。' + r.reason
      : r.accepted === r.from
        ? '未采纳，保留原版。'
        : r.accepted
          ? '已合入 ' + ver(r.accepted) + '。'
          : '待选版，尚未合入。'
  const name = '「' + candidate.name + '」'
  const planner = audit.planning.after
  const sample = receipt.plays[r.best - 1].example
  const show = (s: string) => Array.from(s, helmKey).join(' ')
  const test = sample
    ? '第 ' +
      (sample.lap + 1) +
      ' 周目第 ' +
      (sample.phase + 1) +
      ' 航段，按 ' +
      show(sample.dust) +
      ' 得星砂，按 ' +
      show(sample.shield) +
      ' 得护幕。'
    : ''
  const preference =
    '同图盲测有 ' +
    result.n +
    ' 份有效答卷，' +
    (result.call === 'a' ? '偏好原版。' : result.call === 'b' ? '偏好候选。' : '还不能判断哪版更好玩。')
  const priority = plan.target
    ? pressureText(plan.target) + (receipt.plays[r.best - 1].addressed ? '能换一种奖励。' : '没有新增取舍。')
    : ''
  return [
    title + name + status + priority,
    name +
      '在 ' +
      audit.before.boards +
      ' 张新图上的提前取舍为 ' +
      audit.before.forks +
      ' → ' +
      audit.after.forks +
      ' 处。完整规划新增 ' +
      planner.gained +
      ' 个可达目标，其中 ' +
      planner.requiresPlanning +
      ' 个只看一步的策略没能完成。原有目标中，只看一步的策略有 ' +
      planner.lostOne +
      ' 个退步。',
    test + preference,
  ].join('\n')
}
export function discoveryAnswer(p: Line, text: string) {
  if (
    !p.d.voyage ||
    /(?:^|[^a-z])[abc](?![a-z])|第[一二三123]版|盲测|做个|重做|修改|暂停|开始|停止|不要|先不|升级|再来|[1-6一二三四五六]轮/i.test(
      text,
    )
  )
    return
  if (
    !/(?:这轮|本轮|刚才|刚刚|新机制|新玩法|玩法创造|玩法深度|玩法进化|新规则|自主创造|玩法更|进化后|多想一步|规划|游戏深度)/.test(
      text,
    ) ||
    !/(?:真的|有没有|效果|结果|怎么样|为何|为什么|怎么用|如何用|发生了什么|多了什么|做了什么|有什么|有用|吗|[?？]|看下|看看|看一下|说明|对比|证明)/.test(
      text,
    )
  )
    return
  const r = p.rounds.find(x => x.discovery)
  if (!r) return
  return discoveryNote(p, r) + '\n点「玩法创造」逐步对照。'
}
