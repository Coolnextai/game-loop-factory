import { aimFor } from './experience.ts'
import { actionRequest } from './flightLab.ts'
import { recognize } from './intent.ts'
export const initialIdeas = [
  '星台解谜。让人能找到两种解法，走错后还能补救。',
  '实时动作。想让看准时机的人有优势，乱按很难过。',
  '制作人决定，直接开做。',
]
export const firstQuestion =
  '你希望玩家停下来琢磨，还是靠反应和手感过关？也可以只说想让人有什么感受，具体规则我来想。'
export function wantsDiscussion(s: string) {
  if (
    /直接(?:开始|做|开做)|你来定|你决定|随便|自由发挥|自主创造|全自动|不要问|直接生成|放手做|帮我决定/.test(s)
  )
    return false
  if (/先聊|一起想|先讨论|先问我|还没想好|不知道做什么|帮我出出|我没想好|没想好|给点灵感/.test(s)) return true
  const short = s.replace(/[\s?？!！。.，,]/g, '')
  if (
    short.length >= 30 ||
    actionRequest(s) ||
    recognize(s).length ||
    aimFor(s).length ||
    /星台|关卡|换位|解谜|格挡|战斗|引灯|救援|反击|收集|策略|护送|跳跃|回声|跑酷|剧情|叙事/.test(s)
  )
    return false
  return (
    /^(?:我想|我要|想|我打算|我们|帮我|能不能|给我|能帮我|请|我想要|我)?(?:做|设计|新建|制作|创建|开发|玩|要|有|创作|生成|来)?(?:一[款个]|个|款)?(?:有趣的?|好玩的?|新|原创|有意思的?|小游戏|游戏|新游戏|玩法|新玩法|游戏项目|创意|想法|项目|需求|游戏创意|游戏想法|开始|游戏吧|游戏吗){1,3}$/.test(
      short,
    ) || /^(?:开始|先聊|我有一个想法|来个游戏)$/.test(short)
  )
}
export function combined(note: string, s: string) {
  if (!note || /^(?:重来|重新|清空|从头|取消)/.test(s)) return s.trim()
  return note.replace(/[。！？?!\s]+$/, '') + '。' + s.trim()
}
