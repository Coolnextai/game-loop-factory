// The same design drives prototypes, simulation, combined play, comparisons and exports.
import { type Materials, checkMaterials, mediaDelta, materialKeys, slots } from './media.ts'
import { type Episode, checkEpisode, episodeName } from './episode.ts'
import { weaveName } from './weave.ts'
import { type Voyage, voyageKey, checkVoyage, currents } from './voyage.ts'
import { type Wind, checkWind, windID } from './wind.ts'
import { type Sigil, checkSigil, signature, codeOf } from './sigil.ts'
import { choices } from '../bell/rules.ts'

export const verbs = ['echo', 'counter', 'guide', 'salvage'] as const
export type Verb = (typeof verbs)[number]
export const playbooks = {
  echo: {
    name: '留影解谜',
    short: '留影',
    loop: ['留影', '越桥', '连印'],
    query: '能否在回声消失前同时点亮两岸？',
    rule: '站到亮起的铃印，按 J 留影。赶到下一印按 J，完成整条回路。',
    skill: '提前连印',
    why: '花掉星砂，能隔空连上一枚远印。也可以赶路，保留星砂。',
    win: '在时限内连起所有铃印',
    loss: '过时要从首印重新开始',
    gift: '余响让下一次连印的时间更宽裕',
  },
  counter: {
    name: '借潮反击',
    short: '借潮',
    loop: ['引潮', '听拍', '反震'],
    query: '玩家会站在危险里等最后一拍吗？',
    rule: '追到指定的反震圈，等圆环缩至内圈时按 J 反震。每次命中都能破一层潮甲。',
    skill: '双重反震',
    why: '成功反震后，花星砂接一次连击。也可以等待下一拍。',
    win: '破除所有潮甲',
    loss: '抢拍会有短暂硬直，错拍会受伤',
    gift: '反震会缩短护幕的冷却时间',
  },
  guide: {
    name: '引灯护送',
    short: '引灯',
    loop: ['唤灯', '引路', '护送'],
    query: '为护住比自己慢的灯灵，愿意放弃多少速度？',
    rule: '靠近灯灵按 J 让它跟随，再按一次让它停下。带到发光灯座，按 L 能护住身边的灯。',
    skill: '渡灯',
    why: '花星砂让跟随的灯灵跃向自己。也可以折返替它挡潮。',
    win: '让灯灵安全抵达灯座',
    loss: '灯灵熄灭，本段失败',
    gift: '学会引灯后，进入下一段时获得短暂护幕',
  },
  salvage: {
    name: '拾星撤离',
    short: '拾星',
    loop: ['拾星', '负重', '入仓'],
    query: '带着一袋星砂继续冒险，还是先回码头存下？',
    rule: '靠近星簇按 J 采集，回到任一端的仓台按 J 入仓。携带越多，移动越慢。',
    skill: '远程入仓',
    why: '交出星砂就能原地入仓，省下一次往返。也可以背到码头。',
    win: '存够本段的星簇',
    loss: '受击会掉落未入仓的星簇',
    gift: '入仓后额外留下一份星砂',
  },
} as const
export const options = {
  main: Object.fromEntries(verbs.map(k => [k, playbooks[k].name])) as Record<Verb, string>,
  crossing: { relay: '依次接力', fork: '渡口二选一', letters: '双岸来信 · 跨局选路' },
  form: { basic: '单式', link: '星砂连技', bond: '跨玩法传承' },
  path: { straight: '依次连印', turn: '回折连印' },
  stance: { wait: '定点引潮', chase: '追逐落点' },
  flame: { free: '连续护送', beacon: '中途点灯' },
  load: { open: '自由背负', seal: '两簇封袋' },
  pact: { off: '不开委托', light: '追光委托', clean: '无伤委托' },
  cycle: { simple: '逐段过关', forge: '铸铃与留存', return: '继承与再挑战' },
  story: { letter: '失联来信', aid: '支线救援', promise: '约定与多结局' },
  foe: { moth: '烬羽蛾', ray: '掠云鳐', both: '两种交替' },
  terrain: { bank: '平岸', terrace: '高低双径', isles: '断桥浮岛' },
  signal: { plain: '本色光效', ink: '描边与拍点', stage: '聚光与预演' },
  sky: choices.landscape,
  hero: choices.actor,
  music: choices.melody,
  difficulty: { gentle: '舒缓', normal: '标准', sharp: '紧张' },
} as const
export type Field = keyof typeof options
export type Axis = 'depth' | 'loop' | 'content' | 'art' | 'level'
export const axes: Record<Axis, string> = {
  depth: '玩法深度',
  loop: '游戏循环',
  content: '剧情与生态',
  art: '视觉反馈',
  level: '关卡路线',
}
export const axisList = Object.keys(axes) as Axis[]
export const fields: Record<Field, string> = {
  crossing: '出场方式',
  path: '连印顺序',
  stance: '落潮位置',
  flame: '沿途目标',
  load: '载重规则',
  main: '主玩法',
  form: '动作组合',
  cycle: '资源循环',
  pact: '工坊委托',
  story: '故事分支',
  foe: '敌人编排',
  terrain: '关卡结构',
  signal: '战斗反馈',
  sky: '环境',
  hero: '主角',
  music: '配乐',
  difficulty: '节奏',
}
export const scriptFields = {
  sender: '委托人',
  smith: '铸铃师的开场白',
  ask: '求救时的台词',
  reason: '潮汐真相',
  farewell: '兑现约定的结语',
}
export type Lines = { [K in keyof typeof scriptFields]: string }
export type Design = { [K in Field]: keyof (typeof options)[K] } & {
  side: Verb[]
  lines: Lines
  sigil?: Sigil
  wind?: Wind
  voyage?: Voyage
  episode?: Episode
  materials?: Materials
}
export const firstLines: Lines = {
  sender: '夜澜',
  smith: '这炉火只能亮到潮来。要我把星砂铸进铃里，还是留给鲸？',
  ask: '阿璃还在桥下。你听，那盏灯敲了三声。能带它回来吗？',
  reason: '那不是潮水，是一头鲸在敲门。灯里有它从前的名字。',
  farewell: '我们把名字还给了海。后来每到潮起，阿璃都会飞回桥头等你。',
}
export const base: Design = {
  path: 'straight',
  stance: 'wait',
  flame: 'free',
  load: 'open',
  crossing: 'relay',
  main: 'echo',
  side: ['counter', 'guide'],
  form: 'basic',
  cycle: 'simple',
  pact: 'off',
  story: 'letter',
  foe: 'moth',
  terrain: 'bank',
  signal: 'plain',
  sky: 'dawn',
  hero: 'courier',
  music: 'strings',
  difficulty: 'normal',
  lines: firstLines,
}
export const cast = { courier: '澄音', warden: '夜澜' } as const
export const partner = (d: Design) => (d.hero === 'courier' ? 'warden' : 'courier')
export const allFields = Object.keys(fields) as Field[]
export type ChangeKey = Field | 'side' | 'lines' | 'sigil' | 'wind' | 'voyage' | 'episode' | 'materials'
export const labels = {
  ...fields,
  side: '辅玩法',
  lines: '剧本',
  sigil: '原创星台',
  wind: '空中动作',
  voyage: '双航规则',
  episode: '剧情支线',
  materials: '生成素材',
}
export const axisFields: Record<Axis, ChangeKey[]> = {
  depth: ['main', 'side', 'crossing', 'form', 'path', 'stance', 'flame', 'load', 'sigil', 'wind', 'voyage'],
  loop: ['cycle', 'pact'],
  content: ['story', 'foe', 'lines', 'episode'],
  art: ['signal', 'sky', 'hero', 'music', 'materials'],
  level: ['terrain', 'difficulty'],
}
export const twist = { echo: 'path', counter: 'stance', guide: 'flame', salvage: 'load' } as const
export const variant: Pick<Design, 'path' | 'stance' | 'flame' | 'load'> = {
  path: 'turn',
  stance: 'chase',
  flame: 'beacon',
  load: 'seal',
}
export const challenge = {
  echo: '连印顺序折返。先越过近处的暗印，点亮远印后再回来。',
  counter: '定点潮会偏移。追到偏移的反震圈，横浪也要对准位置。',
  guide: '灯灵会在半路停下。走近它按 J 点燃风灯才能继续。',
  salvage: '最多携带两簇。选好入仓顺序，或用连技隔空入仓。',
}
export function checkDesign(d: Design) {
  if (
    !d ||
    typeof d !== 'object' ||
    Object.keys(d).length !==
      allFields.length +
        2 +
        Number(Object.hasOwn(d, 'materials')) +
        Number(Object.hasOwn(d, 'episode')) +
        Number(['sigil', 'wind', 'voyage'].some(k => Object.hasOwn(d, k))) ||
    ['sigil', 'wind', 'voyage'].filter(k => Object.hasOwn(d, k)).length > 1 ||
    allFields.some(k => typeof d[k] !== 'string' || !Object.hasOwn(options[k], d[k])) ||
    !Array.isArray(d.side) ||
    d.side.length > 3 ||
    d.side.some(v => !verbs.includes(v)) ||
    new Set([d.main, ...d.side]).size !== d.side.length + 1 ||
    !d.lines ||
    Object.keys(d.lines).length !== Object.keys(scriptFields).length ||
    (Object.keys(scriptFields) as (keyof Lines)[]).some(
      k =>
        typeof d.lines[k] !== 'string' ||
        !d.lines[k].trim() ||
        d.lines[k].length > (k === 'sender' ? 12 : 96),
    )
  )
    throw new Error('无法识别的多玩法设计，请检查主辅玩法、场景和剧本。')
  if (Object.hasOwn(d, 'sigil')) checkSigil(d.sigil!)
  if (Object.hasOwn(d, 'wind')) checkWind(d.wind!)
  if (Object.hasOwn(d, 'materials')) checkMaterials(d.materials!)
  if (Object.hasOwn(d, 'episode')) checkEpisode(d.episode!)
  if (Object.hasOwn(d, 'voyage')) checkVoyage(d.voyage!)
}
export function titleOf(d: Design, k: ChangeKey) {
  if (k === 'materials')
    return d.materials
      ? materialKeys(d.materials)
          .map(k => slots[k])
          .join(' + ')
      : '内置素材'
  if (k === 'episode') return d.episode ? episodeName(d.episode) : '未接入'
  if (k === 'voyage')
    return d.voyage
      ? currents[d.voyage.motion] +
          (d.voyage.grace ? ' · 首印续时' : '') +
          (d.voyage.weave ? ' · ' + weaveName(d.voyage.weave) : '') +
          ' / ' +
          codeOf(voyageKey(d.voyage)).slice(0, 5)
      : '未接入'
  if (k === 'wind') return d.wind ? d.wind.name + ' / ' + codeOf(windID(d.wind)).slice(0, 5) : '未接入'
  if (k === 'sigil') return d.sigil ? d.sigil.name + ' / ' + codeOf(signature(d.sigil)).slice(0, 5) : '未接入'
  if (k === 'side') return d.side.map(v => playbooks[v].short).join('、') || '无'
  if (k === 'lines') return d.lines.sender + '的委托'
  return (options[k] as Record<string, string>)[d[k]]
}
export function difference(a: Design, b: Design) {
  return [
    ...allFields,
    'side' as const,
    'lines' as const,
    'sigil' as const,
    'wind' as const,
    'voyage' as const,
    'episode' as const,
    'materials' as const,
  ]
    .filter(k =>
      k === 'voyage'
        ? (a.voyage && voyageKey(a.voyage)) !== (b.voyage && voyageKey(b.voyage))
        : k === 'wind'
          ? (a.wind && windID(a.wind)) !== (b.wind && windID(b.wind))
          : k === 'sigil'
            ? (a.sigil && signature(a.sigil)) !== (b.sigil && signature(b.sigil))
            : k === 'materials'
              ? mediaDelta(a[k], b[k]).length > 0
              : JSON.stringify(a[k]) !== JSON.stringify(b[k]),
    )
    .map(k => ({ key: k, label: labels[k], from: titleOf(a, k), to: titleOf(b, k) }))
}
export function fingerprint(d: Design) {
  const s = JSON.stringify([
    ...allFields.map(k => d[k]),
    d.side,
    ...(Object.keys(scriptFields) as (keyof Lines)[]).map(k => d.lines[k]),
    ...(d.sigil ? [signature(d.sigil)] : []),
    ...(d.wind ? [windID(d.wind)] : []),
    ...(d.voyage ? [voyageKey(d.voyage)] : []),
    ...(d.materials
      ? [
          [d.materials.scene, d.materials.prop],
          ...materialKeys(d.materials)
            .filter(k => k !== 'scene' && k !== 'prop')
            .map(k => [k, d.materials![k]]),
        ]
      : []),
    ...(d.episode
      ? [
          [
            'episode',
            d.episode.title,
            d.episode.npc,
            d.episode.keepsake,
            d.episode.ask,
            d.episode.returned,
            d.episode.alone,
            d.episode.thanks,
            d.episode.kept,
            d.episode.sequel,
          ],
        ]
      : []),
  ])
  let n = 2166136261
  for (let i = 0; i < s.length; i++) n = Math.imul(n ^ s.charCodeAt(i), 16777619)
  return (n >>> 0).toString(36)
}
export function plain(d: Design): Design {
  const { sigil: _, wind: __, voyage: ___, ...rest } = d
  return rest
}
export const withVoyage = (d: Design, voyage: Voyage): Design => ({ ...plain(d), voyage })
export const withSigil = (d: Design, sigil: Sigil): Design => ({ ...plain(d), sigil })
export const withWind = (d: Design, wind: Wind): Design => ({ ...plain(d), wind })
export function alone(d: Design, v: Verb): Design {
  const { episode: _, ...solo } = plain(d)
  return {
    ...solo,
    main: v,
    side: [],
    story: 'letter',
    form: 'basic',
    cycle: 'simple',
    crossing: 'relay',
    pact: 'off',
  }
}
export const chapterNames = ['闻风埠', '踏浪长堤', '沉灯小径', '云上渡口', '回音栈道', '鲸眠之门']
export const chapterAct = ['第一幕', '第一幕', '救援支线', '第二幕', '第二幕', '终幕']
export const splitRoad = (d: Design) => d.crossing !== 'relay' && d.side.length > 0
export const doubleShore = (d: Design) =>
  d.crossing === 'letters' && splitRoad(d) && d.cycle === 'return' && d.story !== 'letter'
export function roomName(i: number, port = false) {
  return i === 4 && port ? '星落港' : chapterNames[i]
}
export function roomVerb(d: Design, i: number, port = false) {
  if (i === 1 && d.story === 'letter' && d.side.length === 3) return d.side[0]
  if (i === 2) return d.side[0] || d.main
  if (i === 3) return d.side[1] || d.main
  if (i === 4 && splitRoad(d)) return port ? d.side[2] || d.main : d.side[0]
  if (i === 4) return d.side[2] || d.side[0] || d.main
  return d.main
}
export function creature(d: Design, i: number, port = false): 'ray' | 'moth' | 'whale' | 'none' {
  if (i === 0 && d.main !== 'counter') return 'none'
  if (i === 5) return 'whale'
  return d.foe === 'both' ? (i === 1 || (i === 4 && !port) ? 'moth' : 'ray') : d.foe
}
export type Enemy = ReturnType<typeof creature>
export const species = {
  moth: { name: '烬羽蛾', move: '锁定落点后俯冲', reply: '等它锁定再离开圈，或留在圈内反震。' },
  ray: { name: '掠云鳐', move: '贴地扫过整座桥', reply: '起跳避开低潮，或落在光带上反震。' },
  whale: { name: '沉钟鲸', move: '交替使用定点潮和横扫', reply: '看清形状。圆环要走位，横浪要跳起。' },
  none: { name: '平静水面', move: '熟悉本段目标', reply: '这里没有敌人。' },
}
export const smithOn = (d: Design) => d.cycle !== 'simple' || d.pact !== 'off'
export const requestText = (d: Design) =>
  d.pact === 'light'
    ? splitRoad(d)
      ? '取走所选路线上的金色星砂'
      : '取走回音栈道上的金色星砂'
    : d.pact === 'clean'
      ? splitRoad(d)
        ? '不受伤通过所选路线'
        : '不受伤通过回音栈道'
      : '不开委托'
export function scene(d: Design, i: number, port = false) {
  if (i === 4 && port && splitRoad(d)) return 'port'
  if (i === 3 && smithOn(d)) return 'kiln'
  if (i === 5) return 'lunar'
  if (i === 2 || i === 4) return d.sky === 'dusk' ? 'lunar' : 'dusk'
  if (i === 3 && d.sky === 'dusk') return 'dawn'
  return d.sky
}
export const roleOf = (d: Design, v: Verb) =>
  v === d.main ? '主玩法' : d.side.includes(v) ? '辅玩法' : '备选'
export const cameo = (d: Design, v: Verb) =>
  chapterNames
    .filter((_, i) => roomVerb(d, i) === v && (i !== 2 || d.story !== 'letter'))
    .concat(splitRoad(d) && roomVerb(d, 4, true) === v ? ['星落港'] : [])
    .join('、') || '仅独立试玩'
