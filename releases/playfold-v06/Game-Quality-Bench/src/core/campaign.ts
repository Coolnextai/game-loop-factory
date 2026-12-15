import type { Project, Revision } from './project.ts'
import { environment, missionInfo, goal, type Spec } from './spec.ts'
import { validateCampaign, type Campaign } from '../runtime/campaign.ts'

export type Plan = {
  stages: { follow?: boolean; version: string; title: string; text: string; seed: number }[]
  ending: string
  secret: string
}
const story = [
  '环海站已经静默了十六年。今天，它传回一段三秒的敲击声。沿着失压的栈桥接通信标，找到声音的来源。',
  '日蚀到来，甲板开始解体。黑匣子传来了返航船的坐标。抢在耀斑前接通下一站，侧翼补给能让你多出四秒。',
  '失踪的船员还在环的另一头。起点按 E 乘上磁轨，光标入蓝区时按空格充能。到站按 E 校准，或从侧翼取回日志直接解码。',
  '返航船掠过碎裂的观测阵列。先沿着侧翼接近信号，再决定是否冒险穿过快速通道。',
  '主引擎断电前还剩一次重启机会。船员们在嘈杂的电波里报告着各自的位置。',
  '地球回传了最后一段引航数据。跨过失重区，完成星门同步，点亮归途。',
]
function introText(s: Spec) {
  if (s.mission === 'escape') return '冰层从身后碎裂。撤离艇将从最后一道气闸离港。' + goal(s)
  if (s.mission === 'flight')
    return '信号来自引力环的另一侧。张开喷气翼，跟着橙色航标飞向星门。W / S 升降，A / D 左右，按住 E 减速微调。'
  return '监听站在静默中收到三声敲击。登上断裂的栈桥，追踪信号。' + goal(s)
}
export function assemble(p: Project, revisions: Revision[]): Plan {
  if (new Set(revisions.map(r => r.id)).size !== revisions.length) throw Error('请选择不同版本来组合章节。')
  const preset = p.plan || initialPlan(p)
  const stages = revisions.map(v => {
    if (v.spec.kind !== 'space' || !p.versions.includes(v)) throw Error('只能使用本项目的太空动作冒险版本。')
    const mission = missionInfo(v.spec)
    const repeated = revisions.some(x => x.id !== v.id && x.spec.mission === v.spec.mission)
    const title = repeated
      ? 'V' + String(v.num).padStart(2, '0') + ' · ' + (v.title || mission[0])
      : mission[0]
    return { version: v.id, seed: v.spec.seed, title: title.slice(0, 30), text: introText(v.spec) }
  })
  const result = { ...preset, stages }
  compileCampaign(p, result)
  return result
}
export function initialPlan(p: Project): Plan {
  const versions = p.versions.slice(0, 3)
  if (p.production && !p.controlled) {
    // A default voyage uses one chapter per objective. A selected RSI revision
    // replaces the older build for that objective without duplicating a stage.
    const head = p.versions.find(v => v.id === p.head)
    const index = versions.findIndex(v => v.spec.mission === head?.spec.mission)
    if (head && index >= 0) versions[index] = head
  }
  return {
    stages: versions.map((v, i) => ({
      version: v.id,
      title: (v.spec.mission || (p.production && !p.controlled)
        ? missionInfo(v.spec)[0]
        : v.spec.art
          ? v.title
          : environment(v.spec)
      ).slice(0, 30),
      text:
        p.production || p.versions.some(r => r.spec.mission)
          ? introText(v.spec)
          : i === 0 && p.name !== '星环回声'
            ? p.brief.trim().slice(0, 240) || story[i]
            : story[i],
      seed:
        p.production || p.versions.some(r => r.spec.mission)
          ? v.spec.seed
          : ((v.spec.seed - 1 + i * 137) % 999999) + 1,
    })),
    ending: '地球收到了返航坐标。舰桥的灯一盏接一盏亮起。耳机里还留着一道模糊的回声，等待下一次出发。',
    secret:
      '日志在星门里拼成了一张航图。你终于解开那三声敲击的含义。舷窗外，失踪的船员们正从另一侧的光里走来。',
  }
}
export const chapterPrompt = (s: Spec, i: number) =>
  s.mission ? goal(s) : story[i] || '前往' + environment(s) + '，恢复中继信号。'
export function chapterVersion(p: Project, ch: Plan['stages'][number]) {
  return ch.follow ? p.head : ch.version
}
export function compileCampaign(p: Project, plan = p.plan || initialPlan(p)): Campaign {
  if (!Array.isArray(plan?.stages) || plan.stages.length > 6) throw Error('无效的章节编排。')
  const campaign = {
    episodes: plan.stages.map(ch => {
      if (
        !ch ||
        !p.versions.some(v => v.id === ch.version) ||
        (ch.follow !== undefined && typeof ch.follow !== 'boolean')
      )
        throw Error('章节引用的版本无效。')
      const v = p.versions.find(v => v.id === chapterVersion(p, ch))
      if (!v || v.spec.kind !== 'space' || !Number.isInteger(ch.seed) || ch.seed < 1 || ch.seed > 999999)
        throw Error('请为每章选择有效版本和地图种子。')
      return { title: ch.title, text: ch.text, spec: { ...v.spec, seed: ch.seed } }
    }),
    ending: plan.ending,
    secret: plan.secret,
  }
  validateCampaign(campaign)
  return campaign
}
