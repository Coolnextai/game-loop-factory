import {
  type Spec,
  type Effect,
  type Kind,
  type Locked,
  has,
  verifyChange,
  diff,
  key,
  clamp,
  toggle,
  pinLayout,
} from './spec.ts'
import type { Idea } from './project.ts'
import { type Task, localAnswer } from './producer.ts'
import { inactiveReason, ruleHint, type Rule } from './logic.ts'
import { type Goal, evaluate, utility } from './evaluate.ts'
import { ringRadius, cellReadout, flightHeight } from './orbit.ts'
import { start } from './play.ts'
import { witness } from './route.ts'

export const lenses = ['策略取舍', '机制创新', '成长经济', '关卡节奏'] as const
export type Lens = (typeof lenses)[number]
export const prompts: Record<Kind, string[]> = {
  space: [
    '让玩家在补氧和直穿之间更难下决定',
    '每次避开震荡波时刷新推进冷却',
    '把连续无损的奖励留到后半程',
    '第 2 区断口 3.8 米，补氧 9 秒',
  ],
  jump: [
    '让金币收集和保命互相影响',
    '每到达 3 座新岛额外获得金币',
    '每收集 6 枚金币恢复一颗心',
    '开头宽松，后半段再提高难度',
  ],
  rally: [
    '让短近路和长近路有不同的最优选择',
    '每次漂移成功补充一格能量',
    '完美过弯积累下一段的资源',
    '在第 3 段安排左弯，近路放到右侧',
  ],
  grow: [
    '要提前收获还是囤积等涨价',
    '雨天收获多得一颗果实',
    '让改良的回报来得更早',
    '第 3 天雨天，市价 7 金',
  ],
}
export type Pitch = Idea & {
  lab?: {
    won: number
    total: number
    first: number
    second: number
    valid: number
    errors: number
    exit: boolean
    gain: number
  }
  from: '本地推演' | 'Astra' | '你的设定' | '玩法组合'
}
type Pattern = {
  field: Lens
  title: string
  hook: string
  test: string
  risk: string
  changes: (s: Spec) => Spec
}
const run =
  (...ops: ((s: Spec) => Spec)[]) =>
  (s: Spec) =>
    ops.reduce((a, f) => f(a), s)
const on =
  (...list: Effect[]) =>
  (s: Spec) =>
    list.reduce((a, f) => toggle(a, f, true), s)
const off =
  (...list: Effect[]) =>
  (s: Spec) =>
    list.reduce((a, f) => toggle(a, f, false), s)
const set = (values: Partial<Spec>) => (s: Spec) => ({ ...s, ...values })
const rule =
  (on: Rule['on'], give: Rule['give'], every = 1, when: Rule['when'] = 'always') =>
  (s: Spec) => {
    const r = { on, give, every, when }
    return s.rules.some(x => ruleHint(x) === ruleHint(r)) ? s : { ...s, rules: [...s.rules, r] }
  }
type PatternRow = [number, string, string, string, string, (s: Spec) => Spec]
// Mechanics are constructed as small edits over the supplied level. The same design lens applies
// to very different runtimes. Each proposal specifies a behavior, a test and a possible downside.
function collection(s: Spec, iteration: number): Pattern[] {
  const mid = Math.max(1, Math.floor(s.length / 2)),
    cycle = iteration % 3
  const book: Record<Kind, PatternRow[]> = {
    space: [
      [
        0,
        '借氧推进',
        '花两秒氧气穿过风暴，或去侧翼慢慢补回。',
        '比较直穿与绕行到达首站后的剩氧，观察优势会不会随补给量反转。',
        '如果每次都选侧翼，推进成本可能过高。',
        run(on('oxygen', 'impulse', 'siphon', 'compass'), set({ goal: Math.max(40, 53 - cycle * 4) })),
      ],
      [
        0,
        '险路回报',
        '贴近震荡波闪避，成功就多获得六秒氧气。',
        '检查高风险直穿能否在低补给地图反超绕行。',
        '关闭震荡波或绕开主路都会失去奖励。',
        run(on('surge', 'oxygen', 'impulse'), rule('evade', 'air')),
      ],
      [
        0,
        '氧气换装甲',
        '带伤到站后，可以花氧气维修，也可以继续带伤快跑。',
        '观察低氧时的维修次数和到达星门时的装甲余量。',
        '氧气太宽裕会让维修成为固定操作。',
        run(on('service', 'surge', 'rescue'), set({ lives: 2, goal: 46 + cycle * 3 })),
      ],
      [
        1,
        '失联电台',
        '在下一站对准频率，或者带上日志直接开门。',
        '比较用扫描辅助校准与绕行取得日志的时间成本。',
        '校准和移动重叠时，可能误触。',
        run(on('sync', 'compass', 'archive'), rule('tune', 'air')),
      ],
      [
        1,
        '连闪引擎',
        '在脉冲穿过身体的一刻使用推进，即刻刷新冷却。',
        '对照气流出现后的第二次推进是否更早，能否连过断桥。',
        '连续推进可能越过下一次应当起跳的位置。',
        run(on('impulse', 'surge'), rule('evade', 'reset')),
      ],
      [
        1,
        '临界逃生',
        '主桥正在坍缩，留一次空中点火来修正落点。',
        '比较同一处断口的坠落次数和起跳时间。',
        '双重保护可能会消除判断落点的必要。',
        run(on('collapse', 'jets'), set({ gravity: 107 + cycle * 6 })),
      ],
      [
        1,
        '黑匣子护盾',
        '沿侧翼回收航行日志，下一次震荡伤害由护盾吸收。',
        '观察带日志通过下一段主桥的玩家是否增加。',
        '如果绕行太安全，玩家可能从不消耗护盾。',
        run(on('archive', 'surge', 'compass'), off('shield'), rule('cache', 'guard')),
      ],
      [
        2,
        '光速补偿',
        '在耀斑前接通中继，储存一次护盾。',
        '比较下一段是否更愿意用护盾直穿风暴。',
        '熟练玩家可能一直保持护盾。',
        run(on('flare', 'surge'), off('shield'), rule('escape', 'guard')),
      ],
      [
        2,
        '闪避储能',
        '避开震荡波攒 1 点，到站后自动用 1 点补 6 秒氧气。',
        '检查成功闪避后是否更愿意直穿下一座桥。',
        '满氧时兑换没有收益。',
        run(on('surge'), rule('evade', 'bank'), rule('relay', 'air', 1, 'spend1')),
      ],
      [
        2,
        '无损接力',
        '无损接通中继，让下一次推进更远，并补回氧气。',
        '比较无损链中断前后的剩氧、推进距离和绕行次数。',
        '失误会同时损失时间和推进优势。',
        run(on('charge', 'impulse'), rule('relay', 'air', 1, 'combo')),
      ],
      [
        2,
        '最后的氧气',
        '氧气低于 20 秒时，接通中继站可以额外延长 6 秒。',
        '检查低氧救援能否让本会中断的后半程继续。',
        '提前到站的人可能故意等待奖励。',
        run(set({ goal: 40 + cycle * 2, length: 5 }), rule('relay', 'air', 1, 'thin')),
      ],
      [
        2,
        '远征回收',
        '在后半段收回漂流的日志，顺便维修受损装甲。',
        '观察后半程带伤玩家是否主动寻找侧翼信号。',
        '无损玩家不会从维修获益，需要日志本身有吸引力。',
        run(on('archive', 'surge'), rule('cache', 'armor', 1, 'late')),
      ],
      [
        3,
        '逐日逃生',
        '每段都有耀斑倒计时，花时间取补给可以延迟耀斑。',
        '检查玩家在连续坍塌和低氧时会选哪条路线。',
        '多个倒计时会抬高理解成本。',
        run(on('flare', 'oxygen', 'collapse'), set({ difficulty: 3 + cycle })),
      ],
      [
        3,
        '先稳后险',
        '第一处断口较窄，此后拉开跨度，侧翼补给也跟着增加。',
        '观察首次坠落能否从起点后移，并让后半段保留挑战。',
        '后半程需要在更靠近边缘的位置起跳。',
        run(on('oxygen', 'compass'), a =>
          Array.from({ length: a.length }, (_, i) => i).reduce(
            (r, i) =>
              pinLayout(r, i + 1, { span: Math.round(16 + (22 * i) / (a.length - 1)), supply: 3 + 2 * i }),
            a,
          ),
        ),
      ],
      [
        3,
        '交错航线',
        '把补给舱分放在左右两翼，给出不同的撤离窗口。',
        '比较前后两段的变线次数，确认绕路不再沿着同一侧。',
        '方向切换太频繁会妨碍玩家阅读场景。',
        run(on('oxygen', 'compass'), a =>
          Array.from({ length: a.length }, (_, i) => i).reduce(
            (r, i) => pinLayout(r, i + 1, { side: i % 2 ? 1 : -1, supply: i % 2 ? 3 : 8 }),
            a,
          ),
        ),
      ],
      [
        3,
        '风眼',
        '站与站之间安排一段低重力长跳，用浮空延长判断时间。',
        '核对主桥第二处断口是否落地，检查中段节奏。',
        '落地太慢可能错过第二次起跳。',
        run(set({ gravity: 79 + 3 * cycle }), a => pinLayout(a, mid + 1, { span: 39, side: 1 })),
      ],
      [
        1,
        '磁环共振',
        '从起点腾空越过断桥。在蓝区按跳跃充能，可返还氧气并获得护盾。',
        '比较空中捷径的到站时间和剩氧。错过充能的代价是否能被感知？',
        '护盾加上快速移动，可能压缩直穿的价值。',
        run(on('rail'), rule('ride', 'guard')),
      ],
      [
        2,
        '高空储能',
        '在空中充能积攒奖励点，后续到站消耗一点修复装甲。',
        '检查带伤玩家会选择空中捷径还是留氧绕行。',
        '未受损时奖励点会保留，需在后续区域提供消费机会。',
        run(on('rail', 'surge'), rule('ride', 'bank'), rule('relay', 'armor', 1, 'spend1')),
      ],
    ],
    jump: [
      [
        2,
        '登岛储备',
        '每枚金币带来 1 点，登岛时自动花 3 点续命。',
        '观察带伤玩家是否改变落点去找金币。',
        '满生命时会囤积点数。',
        run(rule('pickup', 'bank'), rule('arrive', 'heal', 1, 'spend3')),
      ],
      [
        0,
        '金币续命',
        '绕向高处金币，每收集一组恢复一颗心。',
        '比较贪心路线与贴边路线的完赛率和拾取量。',
        '满生命时奖励不会触发。',
        run(on('double'), rule('pickup', 'heal', 5 + cycle)),
      ],
      [
        0,
        '稳跳还是连跳',
        '连续起跳更赚钱，停下来则更容易对准下一座岛。',
        '比较过关时长与实际金币数。',
        '固定节奏可能过度奖励重复操作。',
        run(on('chain'), off('magnet'), set({ goal: 4 + cycle })),
      ],
      [
        1,
        '空中接力',
        '二段跳与水平冲刺各留一次补救。',
        '比较同一次起跳中两种动作的使用顺序。',
        '动作叠加可能跳过整座岛。',
        run(on('double', 'dash'), set({ gravity: 106 })),
      ],
      [
        1,
        '漂流信标',
        '移动平台要读节奏，信标则会短暂吸引周围金币。',
        '检查经过信标后磁力是否改变收集轨迹。',
        '吸附距离太大可能让路线选择消失。',
        run(on('save', 'drift'), off('magnet'), rule('checkpoint', 'magnetic')),
      ],
      [
        2,
        '登岛津贴',
        '连续抵达新岛，分段发放金币。',
        '看错过高处金币的玩家能否靠坚持完成门槛。',
        '只靠登岛就能达标会削弱收集欲。',
        run(set({ goal: clamp(mid + 2, 2, 12) }), rule('arrive', 'coin', 2 + cycle)),
      ],
      [
        2,
        '最后一颗心',
        '生命濒危时拾取金币可以恢复一颗心。',
        '观察首次失足后主动收集和重试的次数。',
        '一颗心附近可能长时间维持低风险状态。',
        run(on('save'), rule('pickup', 'heal', 2, 'critical')),
      ],
      [
        3,
        '邮路缓坡',
        '前两次跨越更近，末段才拉开距离。',
        '检查首次跌落位置是否后移。',
        '后半段门槛提高，需检查最终落点。',
        a => ({
          ...a,
          offsets: {
            ...a.offsets,
            1: { x: -25, y: 12 },
            2: { x: -12, y: 4 },
            [a.length - 2]: { x: 14, y: -7 },
          },
        }),
      ],
      [
        3,
        '风中急件',
        '用滑翔延长下落，在浮动平台之间寻找着陆窗口。',
        '比较触地时的等待时长。',
        '节奏可能拖慢。',
        run(on('glide', 'drift'), set({ speed: 108 + cycle * 4 })),
      ],
    ],
    rally: [
      [
        0,
        '能量只够一次',
        '在直道立即加速，或把同一格能量留给长近路。',
        '看首段最优操作是否随近路长度改变。',
        '近路若总能获胜，加速就会失去价值。',
        run(on('gates', 'shared'), off('turbo')),
      ],
      [
        0,
        '微利捷径',
        '首段短近路，下一段拉开距离，迫使驾驶员重新判断。',
        '检查两段的能量使用顺序。',
        '熟悉路线后可能只需背答案。',
        run(on('gates', 'shared'), a =>
          pinLayout(pinLayout(a, 1, { skip: 53 + cycle * 10 }), 2, { skip: 198 }),
        ),
      ],
      [
        1,
        '漂移接力',
        '完成漂移自动加速，把油门交给过弯时机。',
        '比较出弯后速度和偏离路面的次数。',
        '自动加速可能反而把新手带出弯道。',
        run(on('gates'), rule('drift', 'speed')),
      ],
      [
        1,
        '雨夜抢线',
        '湿滑路面配合慢车，利用近路触发自动提速。',
        '看玩家是否愿意舍弃车流中的主路线。',
        '雨天可能把入弯窗口压得过窄。',
        run(on('rain', 'traffic', 'gates'), rule('shortcut', 'speed')),
      ],
      [
        2,
        '漂移蓄势',
        '完成漂移存 1 点，过段时花 2 点加速。',
        '观察在哪一条弯道提前为下一段蓄力。',
        '高速出弯可能增加失误。',
        run(rule('drift', 'bank'), rule('pass', 'speed', 1, 'spend2')),
      ],
      [
        2,
        '能量回流',
        '空槽时通过弯道，获得一次额外蓄能。',
        '比较后续直道加速次数。',
        '频繁回能可能弱化加速与近路的冲突。',
        run(on('shared', 'gates'), off('turbo'), rule('drift', 'refill', 1, 'empty')),
      ],
      [
        2,
        '无损奖励',
        '完美过弯累计两次，修复一格受损耐久。',
        '观察受损后是否更愿意稳住方向。',
        '连续犯错的人很难获得奖励。',
        run(on('traffic'), rule('perfect', 'heal', 2)),
      ],
      [
        3,
        '连续反向弯',
        '开场两个弯方向相反，近路跟着换边。',
        '检查连续转向时的出界次数。',
        '变向太快时很难兼顾慢车。',
        run(on('gates'), a => pinLayout(pinLayout(a, 1, { turn: 1, gate: 1 }), 2, { turn: -1, gate: -1 })),
      ],
      [
        3,
        '末圈冲线',
        '后半段完美过弯后自动加速。',
        '比较后半程的分段用时与事故率。',
        '后段速度突变可能影响对弯心的判断。',
        rule('perfect', 'speed', 1, 'late'),
      ],
    ],
    grow: [
      [
        0,
        '囤货窗口',
        '果篮订单和市价同时出现，留货等高价或按时交单。',
        '观察玩家是否在非最高价日出售。',
        '订单收益过高会让市价失效。',
        run(on('order', 'prices'), a => pinLayout(pinLayout(a, 3, { price: 4 }), 4, { price: 7 })),
      ],
      [
        0,
        '向土壤投资',
        '先花钱改良，还是先多播两株？让天气影响回本时间。',
        '看最优开局是否随天气反转。',
        '经营期短时改良来不及回本。',
        run(on('improve', 'climate'), set({ length: 10 + cycle })),
      ],
      [
        1,
        '雨日发芽',
        '雨天播种让所有幼苗额外成长一天。',
        '观察玩家是否会等到雨天播种。',
        '长期无雨时这条规则不会生效。',
        run(on('climate'), rule('sow', 'ripen', 1, 'wet')),
      ],
      [
        1,
        '丰收余果',
        '高价日收获时多得一颗果实，仍需择日出售。',
        '比较抢收后的出售时机。',
        '收获要占一天，可能错过最高价。',
        run(on('prices'), rule('harvest', 'fruit', 1, 'high')),
      ],
      [
        2,
        '共生苗圃',
        '播种存 1 点，收获时用 2 点让其他果苗多长一天。',
        '观察是否会把每日投入分配到多块土地。',
        '最后一天加速成熟用处很小。',
        run(rule('sow', 'bank'), rule('harvest', 'ripen', 1, 'spend2')),
      ],
      [
        2,
        '改良返利',
        '改良土壤会返还部分金币，提高前期投资意愿。',
        '观察回本点和首次升级日期。',
        '回报太高会让先改良始终占优。',
        run(on('improve'), rule('upgrade', 'cash', 1, 'early')),
      ],
      [
        2,
        '两次交易',
        '完成两次出售后获得额外金币。',
        '检查分批出售是否值得占用一次行动。',
        '奖金可能鼓励小额频繁出售。',
        rule('sell', 'cash', 2),
      ],
      [
        3,
        '雨后集市',
        '开局连下两天雨，第四天出现高价。',
        '检查玩家能否在涨价前安排好收获。',
        '过于固定的开场容易只剩一条路线。',
        run(on('prices', 'climate'), a =>
          pinLayout(pinLayout(pinLayout(a, 1, { rain: true }), 2, { rain: true }), 4, { price: 7 }),
        ),
      ],
      [
        3,
        '末季加速',
        '后半季每两次播种让果树更快成熟。',
        '比较最后两天尚未成熟的果树数。',
        '过早进入快节奏会压缩规划时间。',
        rule('sow', 'ripen', 2, 'late'),
      ],
    ],
  }
  if (s.mission === 'flight')
    book.space = [
      [
        0,
        '蓝环换盾',
        '偏航收回日志可挡住一次漏环。',
        '比较蓝环和直飞的损伤次数。',
        '奖励太多会削弱高度控制的要求。',
        run(on('archive', 'oxygen'), off('shield'), rule('cache', 'guard')),
      ],
      [
        0,
        '航时交易',
        '冲刺消耗氧气，选择性对接高储量蓝环。',
        '比较同一组地图上剩余的氧气。',
        '连续加速会过早耗尽氧气。',
        run(
          on('impulse', 'siphon', 'oxygen', 'compass'),
          set({ goal: 46 + cycle * 4, yieldPct: 90 + 10 * cycle }),
        ),
      ],
      [
        1,
        '穿环推进',
        '飞过引力环后立刻刷新推进。',
        '测试能否在连续穿环时保持高速。',
        '漏环后的恢复可能过慢。',
        run(on('impulse', 'charge'), rule('relay', 'reset')),
      ],
      [
        1,
        '航迹修复',
        '每回收两次蓝环，就修复一格受损装甲。',
        '检查受损后绕行是否能补救。',
        '航段太短可能来不及修复。',
        run(on('archive'), rule('cache', 'armor', 2)),
      ],
      [
        2,
        '无损航线',
        '装甲完好时穿环积攒奖励点，抵达下一环可以兑换护盾。',
        '检查奖励是否发放在有意义的航段。',
        '领先优势会进一步扩大。',
        run(off('shield'), rule('relay', 'guard', 1, 'spend1'), rule('relay', 'bank', 1, 'intact')),
      ],
      [
        2,
        '回收换氧',
        '每回收两次日志增加六秒氧气。',
        '测试两次对接能否赚回氧气。',
        '蓝环收益过高可能使直飞失去价值。',
        run(on('archive', 'oxygen'), rule('cache', 'air', 2), set({ yieldPct: 65 + cycle * 5 })),
      ],
      [
        3,
        '渐窄航道',
        '前段引力环宽松，后段收窄，逐步学习高度控制。',
        '检查失误是否集中在末段。',
        '后段太窄可能失去挽回机会。',
        run(
          a => pinLayout(a, 1, { span: 13 }),
          a => pinLayout(a, a.length, { span: 41 }),
          set({ difficulty: 2 + cycle }),
        ),
      ],
      [
        3,
        '高速折返',
        '提高航速，在首个蓝环考验转向和减速。',
        '观察对接后能否及时回正。',
        '过快可能让提示难以看清。',
        run(a => pinLayout(a, 1, { side: -1, supply: 7 }), set({ speed: 115 + cycle * 5, gravity: 85 })),
      ],
    ]
  if (s.mission === 'escape')
    book.space = [
      [
        0,
        '补给避险',
        '绕路拿补给可获得一次震荡保护。',
        '检查下一段失误后能否挽回。',
        '绕行耗时可能抵消护盾收益。',
        run(on('surge', 'oxygen'), off('shield'), rule('cache', 'guard')),
      ],
      [
        0,
        '奋力直冲',
        '避开震荡波时立即刷新推进。',
        '比较直达时与冰裂的距离。',
        '掌握节奏后可能总走直线。',
        run(on('surge', 'impulse'), rule('evade', 'reset')),
      ],
      [
        1,
        '凌空接力',
        '每两次起跳重置推进。',
        '观察是否出现跳跃和推进交替的新路线。',
        '需要防止原地重复跳跃。',
        run(on('jets', 'impulse'), rule('leap', 'reset', 2)),
      ],
      [
        1,
        '逐门加速',
        '穿过安全门即可再次推进。',
        '检查每段初始速度。',
        '推进可能使落点过远。',
        run(on('impulse', 'charge'), rule('relay', 'reset')),
      ],
      [
        2,
        '储能逃生',
        '闪避获得奖励点，进入安全门用点数恢复装甲。',
        '检查装甲受损后的补救。',
        '新手可能更难获得奖励。',
        run(on('surge'), rule('evade', 'bank'), rule('relay', 'armor', 1, 'spend1')),
      ],
      [
        2,
        '后程护盾',
        '后半程穿门获得护盾。',
        '检查冲刺段的损伤次数。',
        '不再需要精确避障。',
        run(on('surge'), off('shield'), rule('relay', 'guard', 1, 'late')),
      ],
      [
        3,
        '冰裂加速',
        '冰裂逼近得更快，桥面更窄，侧翼补给更强。',
        '观察紧迫感与失误的关系。',
        '起步太慢会难以赶上。',
        run(on('oxygen'), set({ difficulty: 4, speed: 108 + cycle * 3, yieldPct: 115 })),
      ],
      [
        3,
        '短桥喘息',
        '缩短前两段的断口，留出熟悉时间。',
        '观察第一道安全门前的损伤。',
        '高手可能觉得前段缺乏挑战。',
        run(
          a => pinLayout(a, 1, { span: 15 }),
          a => pinLayout(a, 2, { span: 19 }),
          set({ gravity: 90 + cycle * 3 }),
        ),
      ],
    ]
  return book[s.kind].map(([idx, title, hook, test, risk, changes]) => ({
    field: lenses[idx],
    title,
    hook,
    test,
    risk,
    changes,
  }))
}
export function proposePatterns(s: Spec, locks: Locked[], lens: Lens, round: number, prompt = '') {
  const all = collection(s, round)
  const seen = new Set<string>([key(s)])
  const results: Pitch[] = []
  const fields = [lens, ...lenses.filter(x => x !== lens)]
  const text = prompt.replace(/[\s，。！？]/g, '')
  const score = (p: Pattern) => {
    const bag = p.title + p.hook + p.test + p.risk
    const pairs = Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2))
    return pairs.filter(pair => bag.includes(pair)).length * 4 + 4 - fields.indexOf(p.field)
  }
  const sorted = all.map((_, i) => all[(i + round * 2) % all.length]).sort((a, b) => score(b) - score(a))
  for (const pattern of sorted) {
    let spec = pattern.changes(s)
    if (spec.kind === 'space' && has(spec, 'siphon') && !has(spec, 'impulse'))
      spec = toggle(spec, 'impulse', true)
    try {
      verifyChange(s, spec, locks)
      if (seen.has(key(spec)) || spec.rules.some(r => inactiveReason(spec, r) && !s.rules.includes(r)))
        continue
      if (!diff(s, spec).length) continue
      seen.add(key(spec))
      results.push({
        spec,
        title: pattern.title,
        note: pattern.hook,
        hypothesis: pattern.test,
        risk: pattern.risk,
        unmet: [],
        from: '本地推演',
      })
    } catch {
      continue
    }
  }
  // Fall back to a small, verifiable change if authors protected the mechanics.
  if (results.length < 3) {
    const fallback: Partial<Spec>[] = [
      { difficulty: clamp(s.difficulty + (s.difficulty === 5 ? -1 : 1), 1, 5) },
      { length: s.length + 1 },
      { lives: s.lives + 1 },
      { speed: s.speed + 5 },
      { gravity: s.gravity - 10 },
      { goal: s.goal + 3 },
    ]
    for (const change of fallback) {
      const spec = { ...s, ...change }
      try {
        verifyChange(s, spec, locks)
        const updates = diff(s, spec)
        if (!updates.length || seen.has(key(spec))) continue
        seen.add(key(spec))
        results.push({
          spec,
          from: '本地推演',
          title: '单变量对照',
          note: updates[0],
          hypothesis: '只改变一个参数，比较完成率和失误次数。',
          risk: '单项数值无法验证复杂的选择。',
          unmet: [],
        })
      } catch {}
    }
  }
  return results
}
export function localPitches(task: Task, lens: Lens, round: number) {
  const { base, locks, prompt } = task
  const exact = prompt.trim() ? localAnswer(task) : undefined
  const list: Pitch[] = exact?.idea ? [{ ...exact.idea, from: '你的设定' }] : []
  const suggestions = proposePatterns(base, locks, lens, round, prompt)
  // Alternatives must never silently reverse an explicit instruction.
  const note = exact?.idea
    ? '第一项按输入直接生成，其余为独立备选。'
    : prompt
      ? '按关键词匹配可执行方案。未识别的要求不会自动生效。'
      : ''
  if (!exact?.idea && prompt && /已锁定|超出|需要新建|暂不支持/.test(exact?.reply || ''))
    return { pitches: [], note: exact!.reply }
  for (const item of suggestions) {
    if (list.some(x => !diff(x.spec, item.spec).length)) continue
    list.push(item)
    if (list.length === 3) break
  }
  return {
    pitches: list,
    note: list.length ? note : '可改动的机制已被锁定。请在玩法或数值与地图中检查保护项。',
  }
}
export function measurePitches(base: Spec, ideas: Pitch[], goal: Goal) {
  if (!ideas.length) return []
  const control = evaluate(base, 6, 3101)
  return ideas.map(x => {
    const r = evaluate(x.spec, 6, 3101)
    return {
      ...x,
      lab: {
        won: r.samples.filter(a => a.win).length,
        total: r.n,
        first: r.choices!.first,
        second: r.choices!.second,
        valid: r.choices!.valid,
        errors: r.errors,
        exit: !!witness(x.spec).proof,
        gain: utility(r, goal) - utility(control, goal),
      },
    }
  })
}
export function journey(s: Spec) {
  const g = start(s)
  if (s.mission === 'flight')
    return g.region!.areas.map(f => ({
      label: '第 ' + (f.i + 1) + ' 环',
      detail:
        '高度 ' +
        flightHeight(f).toFixed(1) +
        ' m · 半径 ' +
        ringRadius(s, f).toFixed(1) +
        ' m' +
        (has(s, 'oxygen') ? ' · ' + cellReadout(f) : ''),
      intensity: Math.round((f.gap / 4.4) * 100),
    }))
  if (s.kind === 'space')
    return g.region!.areas.map(f => ({
      label: '第 ' + (f.i + 1) + ' 区',
      detail:
        '断口 ' +
        f.gap.toFixed(1) +
        ' m · ' +
        (f.side > f.main ? '右' : '左') +
        '翼' +
        (has(s, 'oxygen') ? ' +' + f.supply + ' 秒' : ''),
      intensity: Math.round((f.gap / 4.4) * 100),
    }))
  if (s.kind === 'jump')
    return g.islands.slice(1).map((v, i) => {
      const gap = Math.ceil(v.x - g.islands[i].x - g.islands[i].w)
      return {
        label: '第 ' + (i + 2) + ' 岛',
        detail: '跨越 ' + gap + ' px',
        intensity: clamp(gap / 2.1, 0, 100),
      }
    })
  if (s.kind === 'rally')
    return g.road.map((v, i) => ({
      label: '路段 ' + (i + 1),
      detail: (v.curve > 0 ? '右' : '左') + '弯' + (has(s, 'gates') ? ' · 近路 ' + v.skip + ' m' : ''),
      intensity: Math.abs(v.curve) * 90,
    }))
  return g.days.slice(0, s.length).map((v, i) => ({
    label: '第 ' + (i + 1) + ' 天',
    detail: (v.rain ? '雨' : '晴') + ' · ' + v.price + ' 金',
    intensity: (v.price / 7) * 100,
  }))
}

export function directory(s: Spec) {
  return collection(s, 0).map(({ field, title, hook }) => ({ field, title, hook }))
}
export function combine(s: Spec, locks: Locked[], names: string[]): Pitch {
  if (!names.length || names.length > 3 || new Set(names).size !== names.length)
    throw Error('请选择 1 到 3 个不同玩法。')
  const patterns = names.map(name => {
    const entry = collection(s, 0).find(item => item.title === name)
    if (!entry) throw Error('找不到该玩法。')
    return entry
  })
  let combined = s
  for (const item of patterns) {
    combined = item.changes(combined)
    verifyChange(s, combined, locks)
  }
  if (!diff(s, combined).length) throw Error('当前版本已包含这些玩法。')
  // If re-applying one chosen idea changes the result, a later edit has overwritten it.
  // This also catches a pair of contradictory map pins or options.
  for (const entry of patterns) {
    const retry = entry.changes(combined)
    if (diff(retry, combined).length) throw Error('「' + entry.title + '」与其他选择冲突，请调整组合。')
  }
  for (const r of combined.rules) {
    const reason = inactiveReason(combined, r)
    if (reason && !s.rules.some(x => x === r && inactiveReason(s, x))) throw Error(reason)
  }
  return {
    spec: combined,
    title: names.join(' × '),
    note: patterns.map(x => x.hook).join(' '),
    hypothesis: patterns.map(x => x.test).join(' '),
    risk: patterns.map(x => x.risk).join(' '),
    unmet: [],
    from: '玩法组合',
  }
}
