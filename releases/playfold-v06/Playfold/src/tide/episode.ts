import type { Design, Lines } from './design.ts'
// The planner and every optimization pass must respect the same exclusions.
export function excludesEpisode(brief: string) {
  return /(?:不要|不加|不用|不需要|不做|移除|不想要|别加|取消|去掉|禁止|没有|无须|无需)(?:再|加上?|制作|设计|生成|任何|额外的?|可选的?|新)?(?:NPC|角色|人物|支线|剧情|故事|救援)/i.test(
    brief.replace(/\s+/g, ''),
  )
}
export type Episode = {
  title: string
  npc: string
  keepsake: string
  ask: string
  returned: string
  alone: string
  thanks: string
  kept: string
  sequel: boolean
}
export function checkEpisode(a: Episode) {
  if (!a || Object.keys(a).length !== 9 || typeof a.sequel !== 'boolean') throw Error('支线缺少阶段或角色。')
  for (const key of ['title', 'npc', 'keepsake', 'ask', 'returned', 'alone', 'thanks', 'kept'] as const) {
    const x = a[key]
    if (
      typeof x !== 'string' ||
      !x.trim() ||
      x.length > (key === 'title' ? 22 : key === 'npc' || key === 'keepsake' ? 10 : 92)
    )
      throw Error('支线角色、委托和回访需完整。')
  }
  if (a.returned === a.alone || a.thanks === a.kept) throw Error('支线缺少分歧结果。')
}
export function episodeName(e: Episode) {
  return e.title + (e.sequel ? ' · 重逢' : ' · 初遇')
}
export function episodeReply(e: Episode, lent: boolean, met: boolean) {
  if (!met)
    return {
      name: e.npc,
      text: e.ask,
      yes: '借出' + e.keepsake,
      a: '下一段有护幕相随。' + (e.sequel ? '到渡口还能收到回礼。' : ''),
      no: '带走' + e.keepsake,
      b: '收下 2 份星砂，留给连技与工坊。',
      cost: 0,
    }
  return {
    name: e.npc,
    text: lent ? e.returned : e.alone,
    yes: lent ? '带上回礼' : '分享星砂',
    a: lent ? '领到 2 星砂，带到终幕。' : '花 1 星砂让同伴归队，恢复 2 点心火。',
    no: '领路去渡口',
    b: '保留星砂，为接下来的渡口加上护幕。',
    cost: lent ? 0 : 1,
  }
}
export function epilogue(e: Episode, lent: boolean, met: boolean, helped: boolean) {
  if (!e.sequel || !met) return lent ? e.thanks : e.kept
  return lent || helped ? e.thanks : e.kept
}
// Compose playable narrative from the actual player, action family and reward system.
// Only the fixed data template is executed. User or model text never becomes code.
export function scriptFor(d: Design, brief: string) {
  const voice = d.voyage
    ? 'boat'
    : d.wind
      ? 'wind'
      : d.sigil
        ? 'star'
        : d.main === 'counter'
          ? 'beat'
          : 'shore'
  const night = /星夜|月|夜|星空/.test(brief) || d.sky === 'lunar'
  const craft = /钟|铃|工坊/.test(brief) || voice === 'beat'
  const npc =
    voice === 'boat'
      ? '摆渡人 · 观澜'
      : craft
        ? '听钟人 · 白砚'
        : night
          ? '巡夜人 · 织星'
          : voice === 'wind'
            ? '风筝师 · 青禾'
            : '守桥人 · 汀兰'
  const keepsake =
    voice === 'boat' ? '半张航图' : craft ? '小铜铃' : night ? '月灯' : voice === 'wind' ? '风筝线' : '桥头灯'
  const where =
    voice === 'boat'
      ? '两艘船要从不同的水道回家'
      : craft
        ? '钟楼的第三声还没有响'
        : night
          ? '今晚星光太暗，孩子们认不出归路'
          : voice === 'wind'
            ? '风把最后一只纸鸢卷过了山口'
            : '断桥下还有一队人没上岸'
  const title =
    voice === 'boat'
      ? '两岸一张图'
      : craft
        ? '遗失的第三声'
        : night
          ? '借一夜星光'
          : voice === 'wind'
            ? '纸鸢寄远'
            : '桥头的灯'
  const episode: Episode = {
    title,
    npc,
    keepsake,
    sequel: false,
    ask: where + '。能把你的' + keepsake + '借给我吗？我替你挡住下一阵潮。',
    returned: '认得这件' + keepsake + '吗？多亏有你，大家已经平安上岸。船家托我带了点星砂。',
    alone: '我绕过了浅滩，才赶上你。缺的最后一点星砂，要用来点亮渡口的灯。',
    thanks: npc.split(' · ')[1] + '在渡口等你。' + keepsake + '挂在桅杆上，成了回家的人都看得懂的路标。',
    kept: '入夜后，远处也亮起了灯。你把' + keepsake + '收进信封，留给下一班船。',
  }
  const lines: Lines = {
    sender: d.lines.sender,
    ask: '桥底传来三声轻响。是阿璃在学' + npc.split(' · ')[1] + '报平安！再晚一步，潮水就会淹过桥洞。',
    smith:
      voice === 'boat'
        ? '金灯换来的星砂很耐烧。拿两份铸铃，还是留给下一段航程？'
        : '我可以用两份星砂把风铸进铃里。先听听阿璃的意见吧。',
    reason: '那头鲸一直在找自己的名字。' + keepsake + '上刻着它的最后一个字，三份星砂就够把字照亮。',
    farewell: '阿璃把最后一个字念了出来。等候多年的鲸慢慢转身，替回家的船分开了海。',
  }
  return { episode, lines }
}
