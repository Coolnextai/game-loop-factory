import {
  type FileAsset,
  type Medium,
  type Tool,
  defaults,
  slots,
  validateMedia,
  mediaKinds,
  mediaDelta,
  isAudio,
} from '../tide/media.ts'
import { type Line, gate, revise, start, writeEvent } from './line.ts'

export type ModelChoice = Partial<Record<Medium, Tool>>
export const kinds: Medium[] = [...mediaKinds]
const matchers: Record<Medium, RegExp> = {
  scene:
    /(?:2\s*d|二维)[^，。]{0,15}(?:场景图?|天幕|背景(?!音乐|音效)|底图|原画)|(?:画一|绘制|生成|合成|重画).{0,16}(?:场景图|背景图|背景画)/i,
  prop: /(?:3\s*d|三维|GLB)[^，。]{0,16}(?:物件|模型|道具|摆件|灯塔|引航灯|棱晶|水晶|宝石)|(?:道具|摆件).{0,8}(?:建模|GLB)/i,
  motion:
    /动作(?!冒险|类|游戏|手游|平台|解谜|设计|战斗|闯关|射击|玩法|角色扮演|要素|RPG|act)|动效关键帧|(?:转向|转弯|起跳|跳跃|落地|奔跑|跑步|冲刺|施法|角色)动画/i,
  fx: /特效|粒子效果|拖尾|尾迹|\bVFX\b/i,
  music: /音乐(?!游戏|节奏|类|闯关)|配乐|\bBGM\b|背景曲|主题曲|循环乐曲/i,
  voice: /对白配音|配音|语音旁白|角色语音|朗读台词/,
  sfx: /音效|提示音|效果音|\bSFX\b/i,
}
export function requestedMedia(text: string): Medium[] {
  if (
    /能否|是否|可不可以|怎样|如何|能不能|可以吗|吗[。!！]?$|[?？]|先别|别生成|不要生成|无需生成|不要调用|别调用|不用生成|暂不|先不|只想|不调用|不能生成|别做|不需要生成|不想生成/.test(
      text,
    )
  )
    return []
  const active = text
    .split(/[。！!;；\n]/)
    .filter(t =>
      /(?:生成|合成|画一|绘制|画个|做个|制作|建模|建一个|生成一张|加个|加入|添加|做一个|换个|换成|给我|来个|来一|做一|编一|写一|设计一|换一|配一|补一|加一|改一|修改|重做|(?:给|为).{0,12}配音|朗读台词)/.test(
        t,
      ),
    )
    .join('。')
  const allow = active
    .split(/[,，、。]/)
    .filter(
      t =>
        !/(?:不要|不用|先别|无需|取消|不含|去掉|删除|关闭|不做|不需要|不想|别加|保持|保留|原样|不改|不变|不动|不调整)/.test(
          t,
        ),
    )
    .join('。')
  return kinds.filter(k => matchers[k].test(allow))
}
export function pickTool(kind: Medium, prompt: string, choices: ModelChoice = {}, available: Tool[] = []) {
  const ids: Record<Medium, string> = {
    scene: /太空|天体|星轨|星球|星际|宇宙|银河|行星|太空站/.test(prompt) ? 'orbit' : 'island',
    prop: /晶|宝石|钻石|结晶|棱镜/.test(prompt) ? 'prism' : 'beacon',
    motion: /迅|快|利落|冲刺|干脆|敏捷/.test(prompt) ? 'surge' : 'float',
    fx: /光带|流光|丝带|拖尾|尾迹/.test(prompt) ? 'silk' : 'stars',
    music:
      /鼓|脉冲|快|追逐|低音|战斗|紧张|电子/.test(prompt) && !/无鼓|不要鼓|去掉鼓/.test(prompt)
        ? 'pulse'
        : 'luna',
    voice: /低|沉稳|老人|男声/.test(prompt) ? 'bard' : 'sprite',
    sfx: /风|厚重|呼啸|低沉|转向|冲刺/.test(prompt) ? 'rush' : 'chime',
  }
  const localId = ids[kind]
  if (choices[kind]) return choices[kind]
  if (kind === 'voice' && !/拟声|精灵语|旅人语/.test(prompt)) {
    const target = localId === 'bard' ? 'system-eddy' : 'system-tingting'
    const system = available.find(t => t.kind === kind && !t.remote && t.id === target)
    if (system) return system
  }
  return defaults.find(d => d.id === localId)!
}
export function reportFiles(files: FileAsset[]) {
  return files.map(file => slots[file.kind] + '（' + file.model + '）').join('、')
}
export function materialChange(p: Line, files: FileAsset[], remove?: Medium, initial = false): Line {
  if (p.locks.includes('materials')) throw Error('生成素材已锁定，请先解锁。')
  const afterScope =
    p.order.workflow === 'staged' && !!p.deliveries.scope && !p.deliveries.visual && !p.deliveries.sound
  if (initial && (p.versions.length || (Object.keys(p.deliveries).length && !afterScope)))
    throw Error('只能在立项时写入初始素材。')
  const list = [...(p.media || [])],
    d = { ...p.d }
  const refs = { ...d.materials }
  for (const file of files) {
    const cached = list.find(x => x.id === file.id)
    if (!cached) list.push(file)
    else if (cached.data !== file.data || cached.kind !== file.kind) throw Error('素材标识冲突，请重试。')
    refs[file.kind] = file.id
  }
  if (remove) delete refs[remove]
  if (Object.keys(refs).length) d.materials = refs
  else delete d.materials
  const diff = mediaDelta(d.materials, p.d.materials)
  if (!diff.length) return p
  validateMedia(list)
  const base = { ...p, media: list }
  const line = initial ? { ...base, d, order: { ...p.order, design: d } } : revise(base, d)
  const updated = writeEvent(
    line,
    [
      ...(diff.some(k => !isAudio(k)) ? ['visual' as const] : []),
      ...(diff.some(isAudio) ? ['sound' as const] : []),
    ],
    remove ? '恢复内置素材' : '接入生成素材',
    remove ? slots[remove] : reportFiles(files),
    initial && !afterScope ? p.created + 2 : Date.now(),
  )
  return initial || line.q.mode === 'pro' || gate(line)
    ? updated
    : start(updated, { limit: 1, buildOnly: true })
}
