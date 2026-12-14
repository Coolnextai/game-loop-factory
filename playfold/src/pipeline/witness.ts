import { type Axis, type Design, roomName, doubleShore } from '../tide/design.ts'
import { type Stamp } from '../tide/world.ts'
import { type Take, type Approach, actors, take, nextTake } from '../tide/pilot.ts'
export type Cue = { label: string; where: string; reel: Take; frame: number; event: Stamp }
type Sample = { event: Stamp; played: Take }
const events = (r: Take) => r.game.logs.map(event => ({ event, played: r }))
// Select only actions that happened during completed runs from the displayed group.
// The same input chain drives both the film and a takeover at that point.
export function highlights(d: Design, seeds: number[], k: Axis): Cue[] {
  const cues: Cue[] = []
  const seen = new Set<string>()
  const order: Approach[] =
    k === 'depth'
      ? ['artist', 'saver', 'keeper', 'sprinter', 'trader', 'rookie', 'rush']
      : k === 'level'
        ? ['keeper', 'sprinter', 'saver', 'artist', 'trader', 'rookie', 'rush']
        : actors.filter(a => a !== 'spam')
  const add = (item: Sample | undefined, label?: string, offset = 0) => {
    if (!item || cues.length >= 5) return
    const { event, played: reel } = item
    const key = label || event.note
    if (seen.has(key)) return
    seen.add(key)
    cues.push({
      event,
      reel,
      where: roomName(event.i, reel.game.port),
      label: key,
      frame: Math.max(0, Math.min(event.at + offset, reel.trace.length)),
    })
  }
  const actions: Sample[] = []
  const successes: Take[] = []
  for (const actor of order) {
    for (const seed of seeds) {
      const t = take(d, actor, seed)
      if (t.game.screen !== 'won') continue
      successes.push(t)
      actions.push(...events(t))
      break
    }
  }
  const by = (kind: string, test: (e: Stamp) => boolean = () => true) =>
    actions.find(x => x.event.kind === kind && test(x.event))
  const choice = (s: string) => by('choice', x => x.note.startsWith(s))
  if (doubleShore(d) && ['loop', 'depth', 'content'].includes(k)) {
    const laps = successes
      .map(nextTake)
      .filter((t): t is Take => !!t && t.game.screen === 'won' && t.game.visited.includes('post'))
    const post = laps.find(t => t.game.carryMail)
    if (post) {
      const scenes = events(post)
      if (k === 'depth')
        add(
          scenes.find(x => x.event.i === 5 && x.event.kind === 'begin'),
          '送信迎战',
          65,
        )
      if (k === 'content')
        add(
          scenes.find(x => x.event.kind === 'won'),
          '双岸来信',
        )
      if (k === 'loop') {
        add(
          scenes.find(x => x.event.kind === 'choice' && x.event.note.startsWith('接信')),
          '换岸接信',
          -1,
        )
        add(
          laps.flatMap(events).find(x => x.event.note === '留在渡口'),
          '留信',
          -1,
        )
      }
    }
  }
  if (k === 'depth') {
    add(choice('星落港'), '渡口选路', -1)
    add(choice('交给'), '终幕换手', -1)
    add(
      by('chain', x => x.note === '风灯已亮'),
      '中途点灯',
    )
    const stored = successes.find(t =>
      t.game.logs
        .filter(x => x.kind === 'pick' && x.note.startsWith('送达'))
        .some((x, i, a) => i > 0 && a[i - 1].i === x.i),
    )
    if (stored)
      add(
        events(stored).find(
          ({ event: e }) =>
            e.kind === 'pick' &&
            e.note.startsWith('送达') &&
            stored.game.logs.some(
              x => x.kind === 'pick' && x.i === e.i && x.note.startsWith('送达') && x.at < e.at,
            ),
        ),
        '分批入仓',
      )
    for (const x of actions.filter(y => y.event.kind === 'skill')) add(x)
    if (!cues.length) add(by('chain') || by('pick'))
  } else if (k === 'loop') {
    add(
      by('bonus', x => x.note.startsWith('星港加赠')),
      '星港加赠',
    )
    add(choice('铸造'), '铸铃', -1)
    for (const t of successes) {
      const lap = nextTake(t)
      if (!lap || lap.game.screen !== 'won') continue
      add(events(lap)[0], lap.entry.gift === 'double' ? '双重加护再战' : '传承再战', 24)
      break
    }
    add(choice('接下'), '押注', -1)
    add(
      by('bonus', x => x.note === '完成委托'),
      '委托回礼',
      -1,
    )
    add(choice('带走'), '保留星砂', -1)
    add(choice('赶往'), '绕路取砂', -1)
    add(
      by('pick', x => x.note.startsWith('送达')),
      '入仓',
    )
  } else if (k === 'content') {
    add(choice('下桥'), '救援分岔', -1)
    add(
      by('save', x => x.note.includes('阿璃')),
      '阿璃加入',
    )
    add(by('help'), '同伴挡潮')
    add(choice('归还'), '归还名字', -1)
    add(
      by('bonus', x => x.note === '完成委托'),
      '完成委托',
    )
    add(by('won'))
  } else if (k === 'art') {
    add(
      by('warn', x => x.note === '锁定落点'),
      '落点预警',
      26,
    )
    add(
      by('warn', x => x.note === '横扫将至'),
      '横扫预警',
      26,
    )
    add(
      by('guard', x => x.note.includes('挡')),
      '护幕命中',
      5,
    )
    add(by('skill'), undefined, 6)
    add(
      by('warn', x => x.i === 5),
      '鲸眠之门',
      24,
    )
  } else {
    add(
      by('begin', x => x.note.startsWith('星落港')),
      '星落港',
      40,
    )
    add(
      by('begin', x => x.note.startsWith('回音栈道')),
      '回音栈道',
      40,
    )
    add(
      by('bonus', x => x.note === '星砂 +1'),
      d.terrain === 'bank' ? '平岸拾取' : '高台拾取',
    )
    add(
      by('jump', x => x.i > 0),
      '跃起',
      17,
    )
    add(
      by('begin', x => x.i === 2),
      '支线入口',
      24,
    )
    add(
      by('begin', x => x.i === 4),
      '反向过桥',
      36,
    )
    add(
      by('begin', x => x.note.startsWith('归潮')),
      '终幕回程',
      26,
    )
  }
  return cues
}
