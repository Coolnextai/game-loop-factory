import { defaultRequest } from '../plan.ts'
import { uid, type Space } from '../../core/project.ts'
import { DEFAULT, labels, validateSpec, type Spec, MECHANICS } from '../../../fleet/src/rules.ts'
import { aims, propose, verifyRound, summary, type Focus } from '../bench/fleet.ts'
import { failedGates, reviewVersion } from '../bench/review.ts'
import { FORMAT, current, edition, checkFleetProject, type FleetProject } from './record.ts'
import type { Mode } from '../../canvas/flow.ts'
export const brief =
  '参考舰队穿行的镜头，做一个《三体Ⅱ》末日战役场景游戏。人类舰队在木星外轨遭遇水滴，智子制造假航迹，玩家可以反制智子。驾驶接触艇、指挥五支编队、折返救援或送出记录，撤离时水滴两次折返。可以单独演练与观战。'
export const wantsFleet = (s: string) =>
  /末日战役|(?:三体|水滴|智子|质子).{0,65}(?:舰队|舰群|战舰|遭遇战|舰阵)|(?:舰队|战舰|舰群|舰阵).{0,65}(?:水滴|智子|质子|三体)|黑暗森林.{0,25}战役|木星.{0,20}舰队/.test(
    s,
  )
export const newId = () => 'fleet-' + uid()
export function insert(w: Space, p: FleetProject): Space {
  checkFleetProject(p)
  return { ...w, fleet: { projects: [p, ...(w.fleet?.projects ?? []).filter(x => x.id !== p.id)] } }
}
export function tell(p: FleetProject, text: string, from: 'user' | 'producer' = 'producer'): FleetProject {
  return { ...p, turns: [...p.turns, { from, text }].slice(-60) }
}
export function revise(p: FleetProject, spec: Spec, note: string) {
  validateSpec(spec)
  if (p.versions.length >= 64) throw Error('已到 64 版，请导出项目后另建副本。')
  return { ...p, versions: [...p.versions, { spec, note, at: Date.now() }], active: p.versions.length }
}
export function step(p: FleetProject, focus: Focus, auto: boolean) {
  const r = propose(current(p), focus, (p.rounds.at(-1)?.id ?? 0) + 1)
  const rec = verifyRound(r)
  const key = edition(current(p)),
    ratings = p.reviews[key]
  const blocked = !!ratings && !!failedGates({ version: reviewVersion, edition: key, ratings }).length
  const ready = auto && r.keep && !blocked
  const reply = (blocked ? '验收门槛未通过，本轮只保留对照。' : '') + summary(rec)
  let next = tell(
    { ...p, rounds: [...p.rounds, r].slice(-30) },
    (ready ? '已合入。' : r.keep ? '候选待确认。' : '') +
      (!ready && r.keep ? reply.replace('采用', '建议采用') : reply),
  )
  if (ready)
    next = revise(
      next,
      { ...r.from, mechanic: r.selected },
      'Bench 复验 · ' + aims[focus] + ' · ' + labels[r.selected],
    )
  return next
}
export function tune(d: Spec, s: string): Spec {
  const spec = { ...d }
  const goal = s.match(
    /(?:目标|生还|撤离|保住|至少|救下|保存|保全|保护|保留|存活)\D{0,5}([12]?[0-9],?[0-9]{2,3})\s*艘?/,
  )
  if (goal) spec.goal = Math.max(800, Math.min(2000, +goal[1].replace(',', '')))
  if (/放慢|慢一[点些]|更慢|降速|节奏慢/.test(s)) spec.tempo = Math.max(0.72, +(d.tempo - 0.12).toFixed(2))
  else if (/加速|更快|加快|快一点/.test(s)) spec.tempo = Math.min(1.35, +(d.tempo + 0.12).toFixed(2))
  if (/简单|标准|普通难度|^普通$/.test(s)) spec.hard = false
  else if (/困难|绝境|更难/.test(s)) spec.hard = true
  if (/冰蓝|冷色|冷蓝|蓝调/.test(s)) spec.light = 'ice'
  if (/日蚀|背光|日食|暗调/.test(s)) spec.light = 'eclipse'
  if (/琥珀|暖色|暖黄/.test(s)) spec.light = 'amber'
  if (/换.*?(航线|路线|来袭|阵列)|随机路线/.test(s))
    spec.seed = (Math.imul(d.seed, 1664525) + 1013904223) >>> 0 || 1
  if (/关闭配音|关掉配音|去掉配音|仅字幕|只留字幕/.test(s)) spec.voice = false
  else if (/打开配音|开启配音|中文配音/.test(s)) delete spec.voice
  if (/关闭反制|关掉反制|去掉反制|普通校时|仅辨认目标/.test(s)) spec.counter = false
  else if (/反制智子|智子反制|幻影诱导|反制校时|开启反制|加入反制|引向幻影/.test(s)) spec.counter = true
  if (/取消静音/.test(s)) spec.gain = 0.85
  else if (/静音|关掉音乐/.test(s)) spec.gain = 0
  else if (/音乐小|音量低|音量小|轻一点/.test(s)) spec.gain = 0.32
  else if (/打开音乐|音量大/.test(s)) spec.gain = 0.85
  if (/减少特效|少一点火光|减弱爆炸/.test(s)) spec.activity = 0.48
  else if (/增强特效|更多火光|加强爆炸/.test(s)) spec.activity = 1.42
  if (/只要指挥|只留指挥|仅指挥|纯指挥|只要演练|去掉驾驶/.test(s)) spec.story = false
  else if (/三章|战役模式|加入驾驶|完整战役|加入救援|开启战役/.test(s)) spec.story = true
  if (/镜面扫描|提前撤离|编队预撤|共速接应|高速接力|进阶战役/.test(s)) {
    spec.deep = true
    spec.story = true
  }
  if (/关闭追击|关闭折返|去掉追击|取消追击|取消水滴折返|不要追击/.test(s)) spec.pursuit = false
  else if (/两次折返|水滴折返|加入追击|撤离追击|开启追击|追击战/.test(s)) {
    spec.story = true
    spec.deep = true
    spec.pursuit = true
  }
  if (/基础战役|关闭预撤|关闭进阶/.test(s)) spec.deep = false
  if (spec.story === false) spec.deep = false
  if (/关闭调度|取消调度/.test(s)) spec.logistics = false
  else if (/舰桥调度|编队结对|分配回响|开启调度/.test(s)) spec.logistics = true
  if (/关闭回声港|关掉回声港|取消接驳|去掉战后推演/.test(s) || spec.story === false) spec.harbor = false
  else if (/回声港|战后推演|进港接驳|交替回充|蓄能舱|独立供电/.test(s)) {
    spec.harbor = true
    spec.story = true
    if (/交替回充/.test(s)) spec.grid = 'exchange'
    if (/蓄能舱/.test(s)) spec.grid = 'buffer'
    if (/独立供电/.test(s)) spec.grid = 'standard'
  }
  if (/关闭近舰|取消近舰|去掉近舰|关闭交锋|移除交锋|仅指挥|去掉驾驶|只要演练/.test(s)) {
    if (spec.duel) spec.duel = false
  } else if (/近舰交锋|近距操舰|驾驶归航号|回波破障|近舰战斗|借尾流/.test(s)) {
    spec.duel = true
    spec.story = true
  }
  if (!spec.story && spec.duel) spec.duel = false
  if (spec.duel && /关闭慢镜头|取消慢动作|取消慢镜头|实时速度/.test(s)) spec.realTime = true
  else if (spec.duel && /打开慢镜头|开启慢镜头|开启慢动作|回波慢放/.test(s)) spec.realTime = false
  if (/座舱|第一人称/.test(s)) spec.cockpit = true
  if (/舷外|跟拍|第三人称/.test(s)) spec.cockpit = false
  if (/精简提示|关闭预告/.test(s)) spec.concise = true
  if (/详细提示|开启预告/.test(s)) spec.concise = false
  const m = MECHANICS.find(x => s.includes(labels[x]))
  if (m) spec.mechanic = m
  return spec
}
export function commission(s = brief, id = newId(), mode: Mode = 'auto'): FleetProject {
  const tuned = tune({ ...DEFAULT, mechanic: 'split' }, s)
  const story = tuned.story !== false
  const spec = { ...tuned, harbor: false, story: false, deep: false, counter: false, pursuit: false }
  if (spec.duel) delete spec.duel
  const title = s.match(/(?:取名|叫做|命名为|游戏名|名为)[「“《]?([^」”》。，,\s]{1,18})/)?.[1] || '末日战役'
  const q = { ...defaultRequest, title, brief: s, count: 3, mode, rounds: 1, focus: 'depth' as const }
  let p: FleetProject = {
    schema: FORMAT,
    id,
    q,
    versions: [{ spec, note: '玩法原型 · ' + labels[spec.mechanic], at: Date.now() }],
    active: 0,
    turns: [],
    rounds: [],
    reviews: {},
    devices: [],
  }
  p = tell(
    tell(p, s, 'user'),
    '让玩家在提前保护和临界避让之间取舍。先用三套白模平行试玩，再把通过复验的规则交给 3D 实机。',
  )
  p = step(p, 'timing', mode === 'auto' && !MECHANICS.some(x => s.includes(labels[x])))
  if (story) {
    p = revise(p, { ...current(p), story: true }, '垂直切片 · 近距接触、舰阵指挥、双线撤离')
    p = tell(
      p,
      '已合成三章战役。驾驶时校准航标，换取指挥资源。第四波后选择散阵方式，最后由你决定接应失联舰或送出记录。',
    )
    if (tuned.deep !== false) {
      p = revise(p, { ...current(p), deep: true }, '进阶战役 · 镜面扫描、编队预撤与分支速度')
      p = tell(
        p,
        '已加入镜面扫描。样本能预判第九波首个目标。预撤一队会降低指令上限，撤离时救援要减速，送信要加速。',
      )
    }
  }
  if (tuned.counter ?? (story && tuned.deep !== false)) {
    p = revise(p, { ...current(p), counter: true }, '智子反制 · 诱导水滴转向幻影')
    p = tell(
      p,
      '紫色假航迹出现后，立即校时就能辨明目标。等白线进入青区再校时，还可以引开一次突袭。评测里可看同航线对照。',
    )
  }
  if (current(p).deep && tuned.pursuit !== false) {
    p = revise(p, { ...current(p), pursuit: true }, '水滴折返 · 撤离追击与轨道避让')
    p = tell(
      p,
      '水滴会在撤离中折返两次。看到红线后，上升或下降避开它。' +
        (current(p).counter ? '指挥时反制成功会带来幻影，撤离时按 Q 可以引开水滴。' : ''),
    )
  }
  if (current(p).story && tuned.harbor) {
    p = revise(
      p,
      { ...current(p), harbor: true, grid: tuned.grid || 'standard' },
      '回声港 · 八站接驳与跨章补给',
    )
    p = tell(p, '战后推演已接入。八座航站可以接人、送信或补能，前一章的信号和幻影会随艇进港。')
  }
  if (current(p).story && tuned.duel) {
    p = revise(p, { ...current(p), duel: true }, '近舰交锋 · 手动操舰与回波联动')
    p = tell(p, '近舰交锋接在水滴转向之后。靠近救生舱接人，水滴掠过时读取航迹。战果会带入舰队指挥。')
  }
  checkFleetProject(p)
  return p
}
