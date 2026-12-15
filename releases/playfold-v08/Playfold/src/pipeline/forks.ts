// Two continuations of a single take. No synthetic rewards, state patches or copied outcomes.
import { type Screen, J, K, create, tick, dialogue, lastRoom, type Game } from '../tide/world.ts'
import { input, control, type Take, replay, splitMoment } from '../tide/pilot.ts'

export type Fork = Exclude<Screen, 'play' | 'lost' | 'won'>
export const forkNames: Record<Fork, string> = {
  encounter: '借出信物',
  reunion: '渡口重逢',
  ask: '支线救援',
  forge: '工坊铸铃',
  contract: '工坊委托',
  route: '渡口选路',
  post: '双岸来信',
  vow: '归还名字',
  duet: '回程接力',
}
export function isFork(id: string | null): id is Fork {
  return !!id && Object.hasOwn(forkNames, id)
}
export type Point = {
  id: Fork
  frame: number
  dust: number
  dialogue: ReturnType<typeof dialogue>
  canAfford: boolean
  source: Take
}
export function decisions(source: Take) {
  const { d, seed, trace, entry } = source
  const g = create(d, seed, entry)
  const points: Point[] = []
  for (const mask of trace) {
    if (isFork(g.screen) && !(g.prior & (J | K)) && mask & (J | K)) {
      const question = dialogue(g)
      if (!points.some(p => p.id === g.screen))
        points.push({
          source,
          id: g.screen,
          frame: g.t,
          dust: g.dust,
          dialogue: question,
          canAfford: g.dust >= question.cost,
        })
    }
    tick(g, mask)
  }
  return points
}
export function pickPoint(points: Point[], id?: Fork): Point | undefined {
  const ready = points.filter(x => x.canAfford)
  const find = (target?: Fork) => ready.find(x => x.id === target)
  return find(id) || find('post') || find('route') || ready[0]
}
type FirstWave = { at: number; result: string }
export type Branch = {
  name: string
  detail: string
  reel: Take
  wave?: FirstWave
  atBoss?: Game['stage']['verb']
}
function continuation(point: Point, yes: boolean, pause: boolean): Branch {
  const { source, frame, id } = point
  const { d, style, entry, seed } = source
  const trace = source.trace.slice(0, frame)
  const answer = yes ? J : K
  function choose(): Game {
    const state = replay(d, seed, trace, entry)
    if (state.screen !== id || state.prior & (J | K) || state.dust < dialogue(state).cost)
      throw Error('当前记录无法执行这项选择')
    trace.push(answer)
    tick(state, answer)
    if (state.screen === id) throw Error('选择未生效')
    return state
  }
  const game = choose()
  const policy = control(style, seed)
  let wave: FirstWave | undefined
  let atBoss: Game['stage']['verb'] | undefined
  const max = style === 'spam' ? 420 : game.d.sigil ? 6800 : 5150
  while (game.screen !== 'lost' && game.screen !== 'won' && game.t < max && game.local <= 1800) {
    const opening =
      game.stage.i === lastRoom &&
      !game.duet &&
      !game.board &&
      !game.flight &&
      !game.voyage &&
      game.screen === 'play' &&
      game.wave === 0
    if (opening) atBoss = game.stage.verb
    const mask = pause && opening ? 0 : input(game, policy)
    const safe = game.safe,
      damage = game.damage,
      assists = game.assists
    trace.push(mask)
    tick(game, mask)
    if (opening && game.wave === 1)
      wave = {
        at: game.t,
        result:
          game.damage > damage
            ? '损失心火'
            : game.assists > assists
              ? '消耗阿璃援护'
              : game.safe > safe
                ? '护幕挡潮'
                : '未受影响',
      }
  }
  return {
    name: yes ? point.dialogue.yes : point.dialogue.no,
    detail: yes ? point.dialogue.a : point.dialogue.b,
    reel: { game, trace, d, style, entry, seed },
    wave,
    atBoss,
  }
}
export function forkAt(point: Point, hesitate = false) {
  if (!point.canAfford) throw Error('星砂不足，两边须满足相同条件')
  const pause = hesitate && point.id === 'route'
  const a = continuation(point, true, pause)
  const b = continuation(point, false, pause)
  // Usually both clips share the original clock. For a missed defence, align their actual impacts.
  const anchor = pause && a.wave && b.wave ? Math.min(90, a.wave.at, b.wave.at) : 0
  const startA = anchor ? a.wave!.at - anchor : 0
  const startB = anchor ? b.wave!.at - anchor : 0
  const total = Math.max(a.reel.trace.length - startA, b.reel.trace.length - startB)
  const moment = anchor || Math.min(total, Math.max(point.frame + 42, splitMoment(a.reel, b.reel)))
  return { a, b, startA, startB, total, moment, anchor, pause }
}
