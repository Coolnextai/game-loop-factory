import { pressureText } from './bench/pressure.ts'
import { type Axis, type ChangeKey, difference, labels } from '../tide/design.ts'
import { briefIntent } from './plan.ts'
import { type Line, start, approve, setMode, gate, pending, complete } from './line.ts'
import type { Mode } from '../canvas/flow.ts'
import { priority } from './producer.ts'
import { scriptFor } from '../tide/episode.ts'
import { helmKey, wantsVoyage, namesVoyage, reinvention, keepMechanic } from '../tide/voyage.ts'
import { indexNum } from './intent.ts'

export function coreSwitch(p: Line, s: string) {
  if (keepMechanic(s) || /怎么|如何|能否|可不可以|能不能|为什么|哪种|哪套|吗|[?？]/.test(s)) return
  if (!wantsVoyage(s)) return
  if (namesVoyage(s)) return 'voyage'
  // Switch the interaction itself for an open request. Honor a named family.
  if (!reinvention(s)) return
  return p.d.voyage ? 'wind' : p.d.wind ? 'board' : 'voyage'
}
export function optimizeCount(s: string) {
  const match = s.match(/([一二两三四五六1-6])\s*轮/)
  return match ? indexNum(match[1]) : 1
}

const noun =
  /剧情|故事|人物|角色|委托|台词|支线|对白|内容|生态|NPC|美术|画面|视觉|角色|配乐|怪物|敌人|小怪|预警|提示|核心玩法|玩法深度|成长|经济|关卡|循环|路线|难度|地图|场景|节奏|结局/i
const intent =
  /优化|改进|加深|深化|加强|丰富|完善|升级|提升|打磨|重新制作|加点|扩写|更多|不好|太少|不够|有点少|有点弱|比较浅|太浅|更强|做深|更有|怎么改进/
const question = /如何|能不能|是不是|什么|哪|区别|为什么|好玩吗|[?？]$/
export function focusRequest(s: string): Axis | undefined {
  if (
    !noun.test(s) ||
    !intent.test(s) ||
    question.test(s) ||
    wantsVoyage(s) ||
    keepMechanic(s) ||
    /(?:别|不想|暂不|不需要|不要|不用|不做|先不)(?:再|继续)?(?:优化|改|增加|加|丰富|升级|提升|扩写|深化|打磨|调整)/.test(
      s,
    )
  )
    return
  return priority(s) || (/难度|节奏/.test(s) ? 'level' : /美术|场景|提示|配乐/.test(s) ? 'art' : 'content')
}
export function directPatch(p: Line, request: string) {
  const s = briefIntent(request).t.trim()
  if (
    question.test(request) ||
    wantsVoyage(s) ||
    /^(?:先别|不要改|不用|先不|取消修改)|(?:不要|不用|不想|取消|不需要|别改)(?:月夜|黑夜|夜晚|夕阳|日落|清晨|双路线|高台|断桥|高难|简单|新手)/.test(
      s,
    )
  )
    return
  const d = { ...p.d }
  if (/(?:改|换|切|加|设置|想|要|用|变|调整|让|做|设|希望|太难|太简单|太快|看不清|简单点|慢一点)/.test(s)) {
    if (/月夜|月色|夜景|夜空|星空|黑夜|夜晚|深夜|夜间|晚上/.test(s)) d.sky = 'lunar'
    else if (/夕阳|晚霞|黄昏|落日|日落|傍晚/.test(s)) d.sky = 'dusk'
    else if (/明亮的白天|白天|日出|晨光|早晨|清晨/.test(s)) d.sky = 'dawn'
    if (/男主|守潮人|黑发主角/.test(s)) d.hero = 'warden'
    else if (/女主|信使少女|白发主角/.test(s)) d.hero = 'courier'
    if (/弦乐|弦音/.test(s)) d.music = 'strings'
    if (/钟声|钟琴|铃音|铃铛/.test(s)) d.music = 'bells'
    if (/太难|简单点|放慢|新手|慢一点|轻松|太快|降低难度/.test(s)) d.difficulty = 'gentle'
    else if (/太简单|硬核|高难|加快|更难|提高难度/.test(s)) d.difficulty = 'sharp'
    if (/多结局|多个结局/.test(s)) d.story = 'promise'
    if (/两种小怪|多种怪物|两种敌人|交替出现/.test(s)) d.foe = 'both'
    if (/断桥|浮岛/.test(s)) d.terrain = 'isles'
    else if (/高台|双层路线/.test(s)) d.terrain = 'terrace'
    if (/看不清|强化预警|加强描边|突出危险/.test(s)) d.signal = 'stage'
    if (
      /加(?:一条|一个|点|上|个)?(?:新)?(?:NPC|角色|剧情)?支线|加入.{0,6}(?:NPC|委托)|安排.{0,6}重逢/i.test(s)
    ) {
      const chapter = scriptFor(d, p.q.brief + s)
      d.episode = { ...chapter.episode, sequel: true }
    }
  }
  if (/(?:取消|移除|去掉|删除|不要)(?:角色|NPC|剧情)?支线/i.test(request.replace(/\s+/g, '')))
    delete d.episode
  if (d.materials) {
    const m = { ...d.materials }
    if (
      /(?:取消|移除|去掉|删除|不要)(?:自定义|生成的?)?\s*(?:3\s*d|三维)?\s*(?:道具|摆件|模型)/i.test(request)
    )
      delete m.prop
    if (
      /(?:取消|移除|去掉|删除|不要)(?:自定义|生成的?)?\s*(?:2\s*d|二维)?\s*(?:背景(?!音乐)|场景)|恢复内置(?:场景|背景(?!音乐))|(?:切换到?|改为|换成|改成|设为|换回)(?:内置的?)?(?:月夜|夜景|黑夜|黄昏|星空|夕阳|晚霞|日出|清晨)/i.test(
        request,
      ) ||
      d.sky !== p.d.sky
    )
      delete m.scene
    const action = request.replace(/\s+/g, '')
    if (
      /(?:移除|去掉|删除|取消|恢复内置|换回内置)(?:自定义的?|生成的?)?(?:配乐|背景音乐|音乐|BGM)/i.test(
        action,
      ) ||
      d.music !== p.d.music
    )
      delete m.music
    if (/(?:移除|去掉|删除|取消|恢复内置|换回内置)(?:自定义的?|生成的?)?(?:音效|提示音|SFX)/i.test(action))
      delete m.sfx
    if (/(?:移除|去掉|删除|取消|恢复内置|换回内置)(?:自定义的?|生成的?)?(?:特效|粒子|拖尾)/.test(action))
      delete m.fx
    if (/(?:移除|去掉|删除|取消|恢复内置|换回内置)(?:自定义的?|生成的?)?(?:动作|动画)/.test(action))
      delete m.motion
    if (/(?:移除|去掉|删除|取消|恢复内置|换回内置)(?:自定义的?|生成的?)?(?:对白配音|配音)/.test(action))
      delete m.voice
    if (Object.keys(m).length) d.materials = m
    else delete d.materials
  }
  const ask = s.match(
    /(?:求救台词|求救对白|呼救声)(?:改成|写成|换成|改为|换为)\s*[「“"]([^「」“”"]{1,96})[」”"]/,
  )
  if (ask) {
    d.lines = { ...d.lines, ask: ask[1] }
    if (d.story === 'letter') d.story = 'aid'
  }
  const changes = difference(p.d, d)
  if (!changes.length) return
  return { d, details: changes.map(c => c.label + '改为' + c.to).join('，'), keys: changes.map(c => c.key) }
}
export function lockInstruction(s: string): { key: ChangeKey; lock: boolean } | undefined {
  const match = s.match(/^(?:帮我|请)?(锁定|解锁|解除锁定)(.+?)[。！!]*$/)
  if (!match) return
  const key = (Object.keys(labels) as ChangeKey[]).find(k => labels[k] === match[2])
  if (key) return { key, lock: match[1] === '锁定' }
}
export function changeMode(p: Line, mode: Mode) {
  const next = setMode(p, mode)
  if (next === p || mode !== 'auto' || complete(next) || pending(next)) return next
  return gate(next) ? approve(next) : start(next)
}
export const onlyDraft = (text: string) =>
  /(?:只看|预览|先看|先试|不要改|不改主线|不要动|别改|暂不|暂时不|先别|不合入|换一批|再来一批|对比|候选|草稿|提案|哪版|比较)/.test(
    text,
  )
export function reportProduction(p: Line) {
  if (!p.studio || p.q.mode !== 'auto' || p.job || p.issue || p.paused || !p.versions.length) return
  if (pending(p))
    return '新方案影响了已有通关记录，我暂时保留原版。你可以说「保留当前版」，也可以先比较两版。'
  if (!complete(p)) return
  const top = p.versions[0]
  const latest = p.rounds[0]
  if (latest?.discovery && latest.accepted === top.no) {
    const v = 'V' + String(top.no).padStart(2, '0')
    if (latest.accepted === latest.from) {
      const reason = latest.best ? latest.reason : latest.candidates[1]?.blocked[0] || latest.reason
      return '我保留了 ' + v + '。' + reason.replace(/[。]+$/, '') + '。在「玩法创造」里可以试被拦下的方案。'
    }
    const { plays, audit, plan } = latest.discovery
    const test = plays[latest.best - 1]?.example
    if (audit && test) {
      const show = (s: string) => Array.from(s, helmKey).join(' ')
      const priority = plan.target
        ? '针对你提交的路线，' +
          pressureText(plan.target) +
          (plays[latest.best - 1].addressed
            ? '现在可以换一种奖励。'
            : '这一处仍然只有一种选择，收益来自其他局面。')
        : ''
      return (
        v +
        ' 加入「' +
        latest.candidates[latest.best].name +
        '」。' +
        priority +
        audit.after.boards +
        ' 张新图上，提前取舍从 ' +
        audit.before.forks +
        ' 处增至 ' +
        audit.after.forks +
        ' 处。\n\n在「玩法创造」里试试 ' +
        show(test.dust) +
        ' 拿星砂，或 ' +
        show(test.shield) +
        ' 拿护幕。玩家更喜欢哪版，还要看盲测。'
      )
    }
  }
  const proof = top.results
  const story = top.d.episode
  const notes = [
    'V' +
      String(top.no).padStart(2, '0') +
      ' 已可试玩。' +
      proof.clears +
      ' / ' +
      proof.played +
      ' 局脚本通关。',
    story
      ? '可以试试「' +
        story.title +
        '」里借出或保留' +
        story.keepsake +
        '，' +
        (story.sequel ? '重逢时会有不同回应。' : '看看补给有什么变化。')
      : top.d.voyage
        ? '试试两条航线，把星砂或护幕带到下一段。'
        : '',
    p.rounds.length
      ? '已复验 ' +
        p.rounds.length +
        ' 轮，采纳 ' +
        p.rounds.filter(r => r.accepted !== undefined && r.accepted > r.from).length +
        ' 轮。'
      : '',
  ]
  return notes.filter(Boolean).join('')
}
