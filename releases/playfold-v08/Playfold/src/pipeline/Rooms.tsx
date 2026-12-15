import { useEffect, useState, useMemo, useRef, type ReactNode } from 'react'
import { placement } from './assignments.ts'
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Columns2,
  Lock,
  LockOpen,
  Play,
  Pause,
  Plus,
  RefreshCw,
  RotateCcw,
  Volume2,
  VolumeX,
  Box,
  Layers3,
  Maximize2,
  CheckCircle2,
  FlaskConical,
  GitBranch,
} from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import { asset, portrait, sky } from '../bell/art.ts'
import {
  type Design,
  type Verb,
  type ChangeKey,
  type Field,
  type Lines,
  cast,
  playbooks,
  roomVerb,
  splitRoad,
  doubleShore,
  roomName,
  scene,
  checkDesign,
  verbs,
  fields,
  options,
  labels,
  twist,
  variant,
  challenge,
  roleOf,
  partner,
  species,
  scriptFields,
  smithOn,
  requestText,
  difference,
  fingerprint,
} from '../tide/design.ts'
import { graphic } from '../tide/art.ts'
import { Film, keyFrame, soloReel, useTransport, heroMoment } from '../tide/Film.tsx'
import { take, letterSample } from '../tide/pilot.ts'
import { Song } from '../tide/sound.ts'
import { cue } from '../tide/signals.ts'
import { type Node, arity, graph, roomsFor, description } from './plan.ts'
import { addBranch, block, gate, start, ready, complete } from './line.ts'
import { useWorkshop, nodeIcons } from './context.tsx'
import { Action, Section } from './Studio.tsx'
import { useStages, LevelRoom, LevelChecks } from './LevelStages.tsx'
import { levelFrame, challengeRooms } from './levels.ts'
import { MediaBench } from './MediaBench.tsx'
import { Split } from './Board.tsx'
import { Lens } from './Lens.tsx'
import { routeProof, optics } from './evidence.ts'
import { locked } from './evolve.ts'

function LockBtn({ id }: { id: ChangeKey }) {
  const { p, update } = useWorkshop()
  const fixed = p.locks.includes(id)
  if (p.q.mode !== 'pro' && !fixed) return null
  return (
    <IconBtn
      disabled={!!p.job}
      aria-pressed={fixed}
      label={(fixed ? '解锁' : '锁定') + labels[id]}
      onClick={() => update(x => block(x, id))}
    >
      {fixed ? <Lock /> : <LockOpen />}
    </IconBtn>
  )
}
type Draft = { d: Design; set: (patch: Partial<Design>) => void }
export function Setting({ id, d, set }: { id: Field } & Draft) {
  const { p } = useWorkshop()
  return (
    <div className="pf-setting">
      <label>
        <b>{fields[id]}</b>
        <select
          aria-label={fields[id]}
          value={d[id]}
          disabled={!!p.job || p.locks.includes(id)}
          onChange={e => set({ [id]: e.target.value })}
        >
          {Object.entries(options[id]).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <LockBtn id={id} />
    </div>
  )
}
function useDraft() {
  const { p } = useWorkshop(),
    [d, edit] = useState(p.d)
  const key = fingerprint(p.d)
  useEffect(() => edit(p.d), [key])
  const set = (patch: Partial<Design>) =>
    edit(old => {
      const next = { ...old, ...patch }
      if (next.episode === undefined) delete next.episode
      if (next.materials === undefined) delete next.materials
      return next
    })
  return { d, set }
}
function Commit({ d, set, node }: Draft & { node: Node }) {
  const { p, stage, play, step, update, dialog } = useWorkshop()
  const dirty = difference(p.d, d)
  const can = ready(p).some(k => k.id === node)
  const white = node === 'map' || node === 'box'
  const mainline = node === 'build' || node === 'audit'
  const tryDesign = () =>
    play(white ? { d, title: p.q.title + ' · 主线白模', white: true, rehearsal: true } : { d })
  const frozen = locked(p.d, d, p.locks)
  let bad = false
  try {
    checkDesign(d)
  } catch {
    bad = true
  }
  return (
    <div className="pf-commit">
      {dirty.length ? (
        <>
          <span>
            <b>{dirty.length} 项改动</b> · {bad ? '请补全剧本' : frozen ? '涉及锁定项' : '预览中'}
          </span>
          <IconBtn label="撤销本页修改" onClick={() => set(p.d)}>
            <RotateCcw />
          </IconBtn>
          <Btn disabled={!!p.job || bad} icon={<Play />} onClick={tryDesign}>
            {white ? '试玩白模草稿' : '试玩草稿'}
          </Btn>
          {complete(p) && (
            <Btn
              kind="tint"
              icon={<FlaskConical />}
              disabled={!!p.job || frozen || bad}
              onClick={() => stage(d, true)}
            >
              先做对照
            </Btn>
          )}
          <Btn kind="primary" disabled={!!p.job || frozen || bad} onClick={() => stage(d)}>
            {p.q.mode === 'pro' ? '应用改动' : '应用并重建'}
          </Btn>
        </>
      ) : (
        <>
          {p.q.mode === 'pro' && can && node !== 'rsi' && !p.job ? (
            <Btn kind="primary" onClick={() => update(x => start(x, { kind: 'one', node }))} icon={<Play />}>
              执行此节点
            </Btn>
          ) : !complete(p) || gate(p) || p.job ? (
            <Action />
          ) : (
            <>
              <button className="pf-link" onClick={() => dialog('tasks')}>
                查看分派
              </button>
              <Btn icon={<Play />} kind="primary" onClick={tryDesign}>
                {white ? '试玩主线白模' : mainline ? '试玩主线' : '试玩组合'}
              </Btn>
            </>
          )}
        </>
      )}
      {p.paused && dirty.length > 0 && (
        <button className="pf-link" onClick={step}>
          先继续制作
        </button>
      )}
    </div>
  )
}
function Chip({
  children,
  active,
  onClick,
  off = false,
}: {
  children: ReactNode
  active: boolean
  onClick: () => void
  off?: boolean
}) {
  return (
    <button disabled={off} aria-pressed={active} onClick={onClick}>
      {children}
    </button>
  )
}
function Branch({
  v,
  n,
  d,
  set,
  choose,
  active,
}: { v: Verb; n: number; active: boolean; choose: () => void } & Draft) {
  const { p, done, play } = useWorkshop()
  const { toast } = useStudio()
  const k = twist[v]
  const reel = useMemo(() => soloReel(d, v), [fingerprint(d), v])
  const selectable = !!done[v] && !p.job
  const role = roleOf(d, v)
  const b = playbooks[v]
  function assign(next: string) {
    if (next === role) return
    if (d.main === v && next !== '主玩法') return toast('先指定另一套主玩法。')
    if (next === '主玩法') {
      set({ main: v, side: d.side.map(x => (x === v ? d.main : x)) })
    } else set({ side: next === '辅玩法' ? [...d.side, v] : d.side.filter(x => x !== v) })
  }
  return (
    <div className={'pf-branch' + (active ? ' is-current' : '')} data-branch={v}>
      <button
        className="pf-branch-film"
        disabled={!done[v]}
        aria-label={'独立试玩' + b.name}
        onClick={() => play({ d: reel.d, title: b.name, entry: reel.entry })}
      >
        <Film reel={reel} frame={heroMoment(reel, v)} crop={v} width={512} options={{ compact: true }} />
        <span>{String.fromCharCode(65 + n)}</span>
        <i>
          <Play fill="currentColor" />
        </i>
      </button>
      <div className="pf-branch-copy">
        <button onClick={choose}>
          <b>{b.name}</b>
          <small>{placement(d, v) === '渡口选路' ? '选路' : role}</small>
          <ChevronRight />
        </button>
        <p>{b.loop.join(' → ')}</p>
        <div className="pf-mini-pick">
          {['主玩法', '辅玩法', '备选'].map(r => (
            <Chip
              key={r}
              active={r === role}
              off={!selectable || p.locks.includes('side') || (r === '主玩法' && p.locks.includes('main'))}
              onClick={() => assign(r)}
            >
              {r}
            </Chip>
          ))}
        </div>
      </div>
      <button className="pf-branch-rule" onClick={choose}>
        <span>{p.order.hypotheses[v]}</span>
        <small>
          {(options[k] as Record<string, string>)[d[k]]} ·{' '}
          {done[v]?.proof?.ok ? '单段通路已验证' : '等待制作'}
        </small>
      </button>
    </div>
  )
}
function Dock({ d }: { d: Design }) {
  const { play } = useWorkshop()
  const split = splitRoad(d)
  const [a, b] = [roomVerb(d, 4), roomVerb(d, 4, true)]
  const branch = useMemo(() => (split ? take(d) : undefined), [fingerprint(d), split])
  const letter = useMemo(() => letterSample(d), [fingerprint(d)])
  const moment = branch?.game.logs.find(x => x.kind === 'choice' && x.note.startsWith('星落港'))
  if (!split || !moment || !branch) return null
  const open = () =>
    play({
      d,
      title: '渡口选路',
      seed: branch.seed,
      prefix: branch.trace.slice(0, moment.at - 1),
      hands: true,
    })
  const shore = scene(d, 4)
  return (
    <div className="pf-dock">
      <div className="pf-subhead">
        <b>
          <GitBranch />
          渡口选路
        </b>
        <button className="pf-link" onClick={open}>
          <Play />
          从分岔试玩
        </button>
      </div>
      <div className="pf-dock-pair">
        <button onClick={open}>
          <img alt="" src={asset(shore === 'lunar' ? 'bellnight' : 'belldusk')} />
          <b>回音栈道 · {playbooks[a].short}</b>
          <small>终幕获得短暂护幕</small>
        </button>
        <button onClick={open}>
          <img alt="" src={graphic('tideport')} />
          <b>星落港 · {playbooks[b].short}</b>
          <small>取高台金砂，加赠星砂</small>
        </button>
      </div>
      {doubleShore(d) ? (
        <button className="pf-post-sample" disabled={!letter} onClick={() => play(letter)}>
          <img alt="阿璃与沉钟鲸" src={graphic('tideletter')} />
          <div>
            <b>双岸来信 · 继承再战</b>
            <small>救下阿璃后换岸。接下信，换一套玩法迎战首领。</small>
            <strong>
              {letter ? '从接信处试玩' : '没有找到接信记录'}
              <ArrowUpRight />
            </strong>
          </div>
        </button>
      ) : d.crossing === 'letters' ? (
        <p>启用「继承与再挑战」和救援剧情，可开放「双岸来信」。</p>
      ) : null}
    </div>
  )
}
export function DesignRoom() {
  const { p, item, go, update, compare, play, done, dialog } = useWorkshop()
  const draft = useDraft(),
    { d } = draft
  const [selected, pick] = useState<Verb>(arity(item) ? item : d.main)
  const [adding, more] = useState(false)
  const rank = p.order.rank
  const v = rank.includes(selected) ? selected : rank[0]
  const b = playbooks[v],
    k = twist[v]
  const reel = useMemo(() => soloReel(d, v), [fingerprint(d), v])
  const [at, setAt] = useState(0)
  useEffect(() => {
    if (arity(item)) pick(item)
  }, [item])
  useEffect(() => setAt(0), [v])
  const add = (v: Verb) => {
    if (update(x => addBranch(x, v))) {
      pick(v)
      more(false)
      go('canvas')
    }
  }
  const fixed = !!p.job
  const list = roomsFor(d)
  const fork = splitRoad(d)
  function swap(index: number, by: number) {
    const side = [...d.side]
    const target = index + by
    if (side[target]) {
      ;[side[index], side[target]] = [side[target], side[index]]
      draft.set({ side })
    }
  }
  const toCompare = d.main === v ? rank.find(x => x !== v) : d.main
  return (
    <Section
      title="玩法设计"
      sub="主游戏设计师安排核心循环。每套原型都能独立试玩，备选不进入合成。"
      extra={<Commit {...draft} node={done[v] ? 'mix' : v} />}
    >
      <div className="pf-lablink">
        <span>
          {p.air
            ? '实验室已验证 ' +
              p.air.options.length +
              ' 套空中动作。' +
              (p.d.wind ? '「' + p.d.wind.name + '」可在三段风环和主线中使用。' : '可选一套接入主线。')
            : p.lab
              ? '实验室已验证 ' +
                p.lab.options.length +
                ' 种新规则。' +
                (p.d.sigil ? '「' + p.d.sigil.name + '」已接入序章、中段与终幕。' : '可选一套接入主线。')
              : '想在现有原型之外发明新动作和目标？'}
        </span>
        <button className="pf-link" onClick={() => go('lab')}>
          去玩法实验室 <ArrowUpRight />
        </button>
      </div>
      <div className="pf-grid pf-design-room">
        <section className="pf-pane">
          <div className="pf-subhead">
            <b>
              <GitBranch />
              {rank.length} 套玩法原型
            </b>
            <button className="pf-link" onClick={() => dialog('order')}>
              查看立项
              <ArrowUpRight />
            </button>
          </div>
          {rank.map((m, i) => (
            <Branch {...draft} key={m} v={m} n={i} active={m === v} choose={() => pick(m)} />
          ))}
          {rank.length < 4 && (
            <div className="pf-extra-branch">
              <Btn disabled={fixed} onClick={() => more(!adding)} icon={<Plus />}>
                {adding ? '收起可选原型' : '再生成一套玩法'}
              </Btn>
              {adding &&
                verbs
                  .filter(m => !rank.includes(m))
                  .map(m => (
                    <Btn key={m} onClick={() => add(m)} kind="tint">
                      {playbooks[m].name}
                    </Btn>
                  ))}
            </div>
          )}
          <div className="pf-combo">
            <div className="pf-subhead">
              <b>
                <Layers3 />
                合成顺序
              </b>
              <div>
                <LockBtn id="main" />
                <LockBtn id="side" />
              </div>
            </div>
            {d.side.length > 0 && <Setting {...draft} id="crossing" />}
            {d.side.length > 1 && (
              <div className="pf-suborder">
                {d.side.map((x, i) => (
                  <span key={x}>
                    <IconBtn
                      label={'前移' + playbooks[x].name}
                      disabled={i === 0 || fixed || p.locks.includes('side')}
                      onClick={() => swap(i, -1)}
                    >
                      <ArrowLeft />
                    </IconBtn>
                    {playbooks[x].short}
                    <IconBtn
                      label={'后移' + playbooks[x].name}
                      disabled={i === d.side.length - 1 || fixed || p.locks.includes('side')}
                      onClick={() => swap(i, 1)}
                    >
                      <ArrowRight />
                    </IconBtn>
                  </span>
                ))}
              </div>
            )}
            <div className="pf-road">
              {list.map((r, i) => (
                <button onClick={() => pick(r.v)} aria-pressed={v === r.v} key={r.i}>
                  <span>{r.kind === '支线' ? '支线' : String(i + 1).padStart(2, '0')}</span>
                  <b>{fork && r.i === 4 ? '二选一' : playbooks[r.v].short}</b>
                  <small>{fork && r.i === 4 ? '栈道 / 星港' : r.name}</small>
                </button>
              ))}
            </div>
            <p>
              {d.side.length
                ? d.side
                    .filter(k => placement(d, k) === '辅玩法')
                    .map(k => playbooks[k].name)
                    .join('、') + '作为辅玩法，在对应关卡接手。'
                : '主玩法贯穿所有章节。'}
              {splitRoad(d) && d.side[2]
                ? playbooks[d.side[2]].name + '在星落港出场，玩家可在渡口选择。'
                : ''}
              {d.form === 'bond' && d.side.length > 0 ? '终幕还可以换手，改用首个辅玩法反向过桥。' : ''}
            </p>
            <Setting {...draft} id="form" />
            <Setting {...draft} id="cycle" />
            <Setting {...draft} id="pact" />
            <p>
              {d.cycle === 'return'
                ? '局内花星砂强化或保留。通关后带着星砂与护幕或额外心火，挑战速度更快的下一周目。'
                : d.cycle === 'forge'
                  ? '经过渡口时可以花星砂强化动作，也可以为连技或结局留存。'
                  : '完成目标后过关，星砂带到下一段。'}
            </p>
          </div>
        </section>
        <section className="pf-pane pf-branch-detail">
          <div className="pf-subhead">
            <b>{b.name}</b>
            <span>{done[v] ? '独立原型' : '规则预览'}</span>
          </div>
          <div className="pf-detail-film">
            <Film reel={reel} frame={at || keyFrame(reel)} options={{ compact: true }} />
            <button onClick={() => play({ d: reel.d, entry: reel.entry, title: b.name, demo: 'keeper' })}>
              <Play />
              看演示
            </button>
          </div>
          <input
            className="pf-mini-time"
            aria-label="原型时间轴"
            type="range"
            min="1"
            max={reel.trace.length}
            value={at || keyFrame(reel)}
            onChange={e => setAt(+e.target.value)}
          />
          <div className="pf-branch-actions">
            <Btn
              onClick={() => play({ d: reel.d, entry: reel.entry, title: b.name })}
              disabled={!done[v]}
              icon={<Play />}
              kind="primary"
            >
              独立试玩
            </Btn>
            {toCompare && (
              <Btn icon={<Columns2 />} onClick={() => compare({ a: 'verb-' + v, b: 'verb-' + toCompare })}>
                与{playbooks[toCompare].short}对照
              </Btn>
            )}
          </div>
          {fork && <Dock d={d} />}
          <div className="pf-question">{p.order.hypotheses[v]}</div>
          <div className="pf-dl">
            <span>操作循环</span>
            <p>{b.rule}</p>
            <span>通过条件</span>
            <p>{b.win}</p>
            <span>失败代价</span>
            <p>{b.loss}</p>
            <span>资源取舍</span>
            <p>{d.form === 'basic' ? '单式版本未开启连技。' : b.why}</p>
            {d.form === 'bond' && (
              <>
                <span>下游影响</span>
                <p>{b.gift}。</p>
              </>
            )}
          </div>
          <Setting {...draft} id={k} />
          <p>
            {d[k] === variant[k] ? challenge[v] : '基础动作在教学关先独立出现。改变规则后，从第二段验证。'}
          </p>
          {p.q.mode === 'pro' && <p>专业模式下，锁定的规则不会被自动进化改写。</p>}
        </section>
      </div>
    </Section>
  )
}
const tabs: Node[] = [
  'narrative',
  'cast',
  'enemies',
  'visual',
  'sound',
  'quest',
  'map',
  'box',
  'build',
  'audit',
]
import { scriptFor } from '../tide/episode.ts'
function Tale({ d, set }: Draft) {
  const { p } = useWorkshop()
  const frozen = !!p.job || p.locks.includes('lines')
  return (
    <>
      <Setting id="story" d={d} set={set} />
      <div className="pf-subhead">
        <b>{d.episode ? d.episode.title : 'NPC 支线'}</b>
        <LockBtn id="episode" />
      </div>
      {d.episode ? (
        <div className="pf-episode">
          <p>
            {d.episode.npc} · {d.episode.ask}
          </p>
          <small>借出{d.episode.keepsake}获得护幕，带走则获得星砂。</small>
          {d.episode.sequel && (
            <>
              <p>借出后 · {d.episode.returned}</p>
              <p>保留后 · {d.episode.alone}</p>
            </>
          )}
          <div className="pf-rows">
            <button
              className="pf-link"
              disabled={!!p.job || p.locks.includes('episode')}
              onClick={() => set({ episode: { ...d.episode!, sequel: !d.episode!.sequel } })}
            >
              {d.episode.sequel ? '仅保留初遇' : '增加渡口回访'}
            </button>
            <button
              className="pf-link"
              disabled={!!p.job || p.locks.includes('episode')}
              onClick={() => set({ episode: undefined })}
            >
              移除支线
            </button>
          </div>
          {p.q.mode === 'pro' &&
            (['npc', 'ask', 'returned', 'alone', 'thanks', 'kept'] as const).map((key, i) => (
              <label key={key} className="pf-field">
                {['角色名', '初遇', '借出后重逢', '保留后重逢', '相助结语', '独行结语'][i]}
                <textarea
                  rows={2}
                  maxLength={key === 'npc' ? 10 : 92}
                  disabled={!!p.job || p.locks.includes('episode')}
                  value={d.episode![key]}
                  onChange={e => set({ episode: { ...d.episode!, [key]: e.target.value } })}
                />
              </label>
            ))}
        </div>
      ) : (
        <button
          className="pf-link"
          disabled={!!p.job || p.locks.includes('episode')}
          onClick={() => set({ episode: scriptFor(d, p.q.brief).episode })}
        >
          生成一个可分岔的 NPC 委托
        </button>
      )}
      <Dock d={d} />
      <div className="pf-story">
        <div>
          <b>踏浪长堤</b>
          <span>收到{d.lines.sender}的来信</span>
        </div>
        {d.story === 'letter' ? (
          <div>
            <b>第一封回信</b>
            <span>沿主线进入鲸眠之门</span>
          </div>
        ) : (
          <>
            <div className="pf-choices">
              <div>
                <b>绕行</b>
                <span>拿两份星砂</span>
                <small>独行过海</small>
              </div>
              <div>
                <b>救援</b>
                <span>进入沉灯小径</span>
                <small>灯火相随</small>
              </div>
            </div>
            {d.story === 'promise' && (
              <div>
                <b>归还名字</b>
                <span>已救援且交出 3 星砂</span>
                <small>鲸鸣归海 · 首领削弱</small>
              </div>
            )}
          </>
        )}
      </div>
      <div className="pf-subhead">
        <b>对白与结局</b>
        <LockBtn id="lines" />
      </div>
      {(Object.keys(scriptFields) as (keyof Lines)[])
        .filter(k => k !== 'smith')
        .map(k => (
          <label key={k} className="pf-field">
            {scriptFields[k]}
            {k !== 'sender' && (d.story === 'letter' || (d.story === 'aid' && k !== 'ask')) ? ' · 备用' : ''}
            {k === 'sender' ? (
              <input
                value={d.lines[k]}
                maxLength={12}
                disabled={frozen}
                onChange={e => set({ lines: { ...d.lines, sender: e.target.value } })}
              />
            ) : (
              <textarea
                value={d.lines[k]}
                rows={2}
                maxLength={96}
                disabled={frozen}
                onChange={e => set({ lines: { ...d.lines, [k]: e.target.value } })}
              />
            )}
          </label>
        ))}
    </>
  )
}
function Cast({ d, set }: Draft) {
  const { p, inspect } = useWorkshop()
  return (
    <>
      <div className="pf-cast">
        {(['courier', 'warden'] as const).map(v => (
          <button
            aria-pressed={d.hero === v}
            key={v}
            disabled={!!p.job || p.locks.includes('hero') || p.locks.includes('lines')}
            onClick={() => {
              if (d.hero !== v) set({ hero: v, lines: { ...d.lines, sender: cast[d.hero] } })
            }}
          >
            <img src={asset(portrait(v))} alt={cast[v]} />
            <b>{v === d.hero ? '主角 · ' + cast[v] : '委托人 · ' + d.lines.sender}</b>
            <small>{v === d.hero ? '玩家操控' : '切换为主角'}</small>
          </button>
        ))}
      </div>
      <div className="pf-subhead">
        <b>角色分工</b>
        <LockBtn id="hero" />
      </div>
      <p>主角在跑跳与施放时使用独立动作序列。另一位角色扮演委托人，出现在桥头的选择中。</p>
      <div className="pf-character">
        <img src={graphic('tidelight')} alt="阿璃" />
        <div>
          <b>阿璃 · 灯灵</b>
          <p>救援成功后为你挡一次伤害。选择归还名字能改变首领与结局。</p>
        </div>
      </div>
      <button className="pf-character pf-smith" onClick={() => inspect('quest')}>
        <img src={graphic('tidesmith')} alt="朱弦" />
        <div>
          <b>朱弦 · 铸铃师</b>
          <p>{smithOn(d) ? '铸铃和委托影响星砂留存与再战加护。' : '未登场，开启工坊后加入。'}</p>
          <span className="pf-link">
            工坊与成长
            <ChevronRight />
          </span>
        </div>
      </button>
      <Setting id="story" d={d} set={set} />
      <p>
        {d.story === 'letter'
          ? '当前仅有来信。切换到救援支线可与委托人对话。'
          : d.lines.sender + '　“' + d.lines.ask + '”'}
      </p>
    </>
  )
}
function Quest({ d, set }: Draft) {
  const { p } = useWorkshop()
  const archived = p.versions[0]?.results
  const results = archived && fingerprint(p.versions[0].d) === fingerprint(d) ? archived : undefined
  return (
    <>
      <div className="pf-forge-portrait">
        <img src={graphic('tidesmith')} alt="铸铃师朱弦" />
        <b>朱弦 · {smithOn(d) ? '云上铸铃坊' : '未登场'}</b>
      </div>
      <Setting id="cycle" d={d} set={set} />
      {d.side.length > 0 && <Setting id="crossing" d={d} set={set} />}
      {d.crossing === 'letters' && <Dock d={d} />}
      <Setting id="pact" d={d} set={set} />
      {d.cycle !== 'simple' && (
        <label className="pf-field">
          {scriptFields.smith}
          <textarea
            rows={2}
            maxLength={96}
            value={d.lines.smith}
            disabled={!!p.job || p.locks.includes('lines')}
            onChange={e => set({ lines: { ...d.lines, smith: e.target.value } })}
          />
        </label>
      )}
      <div className="pf-story">
        <div>
          <b>星砂 · 背包上限 6 份</b>
          <span>沿途采集、送货或完成段落</span>
        </div>
        {d.cycle !== 'simple' && (
          <div className="pf-choices">
            <div>
              <b>铸铃　−2</b>
              <span>强化动作，恢复心火</span>
            </div>
            <div>
              <b>留存</b>
              <span>保留给连技或约定</span>
            </div>
          </div>
        )}
        {d.pact !== 'off' && (
          <div>
            <b>{options.pact[d.pact]}　−1</b>
            <span>{requestText(d)}</span>
            <small>达成后返还 3 份，失约损失押金</small>
          </div>
        )}
        {d.story === 'promise' && (
          <div>
            <b>归还名字　−3</b>
            <span>救过阿璃，才能开启约定结局</span>
          </div>
        )}
        <div>
          <b>{d.cycle === 'return' ? '留种再战' : '本局结算'}</b>
          <span>
            {d.cycle === 'return' ? '结余与约定转成潮印。每印多带 1 份星砂。' : '下一局从初始状态开始。'}
          </span>
          {d.cycle === 'return' && (
            <small>
              羽印多 2 点心火，潮印增加星砂并延长护幕。
              {d.pact !== 'off' ? '完成委托可同时继承两种加护。' : ''}
            </small>
          )}
        </div>
      </div>
      {results && smithOn(d) && (
        <div className="pf-callout">
          <b>当前版 · 脚本复验</b>
          {d.pact !== 'off' && (
            <p>
              {results.signed} 次接下委托，{results.fulfilled} 次完成。
            </p>
          )}
          {d.cycle === 'return' && (
            <p>
              {results.starts} 次继承，{results.returned} 次再次通关。{results.joint} 次带着双重加护通关。
            </p>
          )}
          {!!results.letters && (
            <p>
              {results.letters} 次遇到阿璃的来信，{results.accepts} 次接信，{results.delivered} 次送达。
            </p>
          )}
        </div>
      )}
    </>
  )
}
function Enemies({ d, set }: Draft) {
  return (
    <>
      <Setting id="foe" d={d} set={set} />
      {(['moth', 'ray', 'whale'] as const).map(k => (
        <div className="pf-character" key={k}>
          <img
            src={graphic(k === 'whale' ? 'bellwhale' : k === 'ray' ? 'tideray' : 'tidemoth')}
            alt={species[k].name}
          />
          <div>
            <b>
              {species[k].name} ·{' '}
              {k === 'whale' ? '首领' : d.foe === 'both' || d.foe === k ? '登场' : '未启用'}
            </b>
            <p>
              {species[k].move}。{species[k].reply}
            </p>
          </div>
        </div>
      ))}
      <Setting id="difficulty" d={d} set={set} />
      <p>小怪影响所在关卡的预警形状和受击范围。沉钟鲸会轮换两种动作。</p>
    </>
  )
}
function Music({ d, set }: Draft) {
  const [playing, turn] = useState(false)
  const song = useRef<Song | undefined>(undefined)
  useEffect(() => () => song.current?.dispose(), [])
  function listen() {
    song.current?.dispose()
    if (playing) {
      turn(false)
      return
    }
    song.current = new Song()
    song.current.start()
    const ch = song.current
    turn(true)
    for (let j = 0; j < 8; j++) {
      ch.note(
        [0, 4, 7, 12, 9, 7, 4, 2][j] - (d.music === 'bells' ? 0 : 12),
        1,
        0.06,
        j * 0.31,
        d.music === 'bells' ? 'sine' : 'triangle',
      )
    }
    setTimeout(() => {
      if (song.current === ch) turn(false)
    }, 2800)
  }
  return (
    <>
      <Setting id="music" d={d} set={set} />
      <div className="pf-subhead">
        <b>试听当前音色</b>
        <Btn onClick={listen} icon={playing ? <VolumeX /> : <Volume2 />}>
          {playing ? '停止' : '试听'}
        </Btn>
      </div>
      <p>Web Audio 根据动作和关卡生成音符。护幕、命中、危险和过关各有提示。</p>
      <div className="pf-rows">
        {(['danger', 'good', 'borrow', 'escape'] as const).map((k, i) => (
          <button
            key={k}
            onClick={() => {
              const s = song.current || new Song()
              song.current = s
              s.start()
              s.cue(k)
            }}
          >
            <Volume2 />
            {['危险预警', '反震成功', '连技', '抵达结局'][i]}
          </button>
        ))}
      </div>
    </>
  )
}
function Camera({
  d,
  item,
  room,
  jump,
  set,
}: { item: Node; room: number; jump: (i: number) => void } & Draft) {
  const { play, p } = useWorkshop()
  const [road, changeRoad] = useState(true)
  const fork = splitRoad(d)
  const reel = useMemo(() => take(d, !fork || road ? 'keeper' : 'saver'), [fingerprint(d), fork, road])
  const index = room === 2 && d.story === 'letter' ? 1 : room
  const [boundary, slide] = useState(40)
  const audit = item === 'audit',
    map = item === 'map',
    split = map ? 100 : audit ? boundary : 0
  const time = useTransport(reel.trace.length, levelFrame(reel, index))
  const x = reel.game.logs.filter(a => a.at <= time.t && a.kind === 'begin').at(-1)
  const now = x?.i ?? 0
  useEffect(() => {
    time.seek(levelFrame(reel, index))
  }, [reel, index])
  useEffect(() => slide(40), [item])
  const proof = useMemo(() => routeProof(d), [fingerprint(d)])
  const eye = useMemo(() => optics(d, true), [fingerprint(d)])
  const quest = item === 'quest'
  const waiting = item === 'narrative' || item === 'cast' || quest
  const event = reel.game.logs.find(
    x =>
      x.kind === 'choice' &&
      (quest ? ['带走星砂', '铸造风铃', '接下委托', '稳妥赶路'].includes(x.note) : x.note === '下桥救援'),
  )
  return (
    <div className="pf-screen">
      <div className="pf-subhead">
        <b>
          {roomName(now, reel.game.port)} ·{' '}
          {
            playbooks[
              x?.note.startsWith('归潮') && reel.game.alternate ? d.side[0] : roomVerb(d, now, reel.game.port)
            ].name
          }
        </b>
        {audit ? (
          <div className="pf-mini-pick">
            {[100, 38, 0].map((val, i) => (
              <Chip
                key={val}
                active={val === 38 ? split > 0 && split < 100 : split === val}
                onClick={() => slide(val)}
              >
                {['白模', '分界', '实机'][i]}
              </Chip>
            ))}
          </div>
        ) : (
          <span>{map ? '主线白模' : item === 'build' ? '主线实机' : '场景预览'}</span>
        )}
      </div>
      {audit ? (
        <Split reel={reel} split={split} setSplit={slide} frame={time.t} large />
      ) : (
        <Film
          reel={reel}
          frame={time.t}
          label={map ? '主线白模回放' : '实机场景回放'}
          options={{ box: map }}
          width={1280}
        />
      )}
      <div className="pf-track">
        <IconBtn label={time.play ? '暂停镜头' : '播放镜头'} onClick={() => time.toggle(!time.play)}>
          {time.play ? <Pause /> : <Play />}
        </IconBtn>
        <input
          aria-label={map ? '白模时间' : '实机合成时间'}
          type="range"
          min={0}
          max={reel.trace.length}
          value={time.t}
          onChange={e => time.seek(+e.target.value)}
        />
        <span>{(time.t / 60).toFixed(2)} s</span>
        <Btn
          kind="tint"
          icon={<Maximize2 />}
          onClick={() => play({ d, prefix: reel.trace.slice(0, time.t), white: split === 100 })}
        >
          此处接管
        </Btn>
      </div>
      <div className="pf-mini-pick pf-room-select">
        {roomsFor(d).map(r => (
          <Chip
            key={r.i}
            onClick={() => {
              jump(r.i)
              time.seek(levelFrame(reel, r.i))
            }}
            active={r.i === now}
          >
            {roomName(r.i, reel.game.port)}
          </Chip>
        ))}
      </div>
      {fork && (
        <div className="pf-path-choice">
          <span>渡口分岔</span>
          <div className="pf-mini-pick">
            {[false, true].map(v => (
              <Chip
                key={String(v)}
                active={road === v}
                onClick={() => {
                  changeRoad(v)
                  jump(4)
                  time.seek(levelFrame(reel, 4))
                }}
              >
                {roomName(4, v)} · {playbooks[roomVerb(d, 4, v)].short}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {waiting && event && (
        <div className="pf-speech">
          <img src={quest ? graphic('tidesmith') : asset(portrait(partner(d)))} alt="" />
          <div>
            <b>{quest ? '铸铃师 · 朱弦' : d.lines.sender}</b>
            <p>{quest ? (d.cycle === 'simple' ? requestText(d) : d.lines.smith) : d.lines.ask}</p>
          </div>
          <Btn kind="tint" onClick={() => play({ d, prefix: reel.trace.slice(0, event.at - 1) })}>
            去做选择
          </Btn>
        </div>
      )}
      <div className="pf-accept">
        {(map || audit) && (
          <div>
            <Box />
            <div>
              <b>白模验收 · {proof.ok ? '通过' : '待修复'}</b>
              <p>
                {proof.reachable} 段可达 · {proof.clears} 条通关输入 · 单键通关 {proof.trivial} 次
              </p>
            </div>
            <button className="pf-link" onClick={() => play({ d, white: true, rehearsal: true })}>
              玩白模
              <ArrowUpRight />
            </button>
          </div>
        )}
        {!map && (
          <div>
            <CheckCircle2 />
            <div>
              {eye.referenceOnly ? (
                <>
                  <b>自定义画面 · 实机复检</b>
                  <p>提示至少 {eye.lead} 帧，切到实机验收查看逐帧读数。</p>
                </>
              ) : (
                <>
                  <b>预警轮廓 · {eye.film.percent}% 达标</b>
                  <p>
                    校准镜头 {eye.film.count} 张 · 背景分离 {eye.readable} / {eye.patches} · 提示至少{' '}
                    {eye.lead} 帧
                  </p>
                </>
              )}
            </div>
            <button className="pf-link" onClick={() => play({ d })}>
              玩实机
              <ArrowUpRight />
            </button>
          </div>
        )}
      </div>
      {item === 'audit' && !eye.referenceOnly && (
        <p>
          固定实机镜头检查预警遮挡，背景采样同时检查目标与预警。亮度对比均以 3
          倍为工作阈值。可在下方查看当前轨迹。
        </p>
      )}
      {item === 'audit' && (
        <Lens
          reel={reel}
          onLocate={n => {
            slide(0)
            time.seek(n)
          }}
          set={set}
        />
      )}
      {p.job && <p>正在制作。此处是规则预览，实机以通过验收的版本为准。</p>}
    </div>
  )
}
export function WorldRoom() {
  const { p, item, inspect, done, live } = useWorkshop()
  const id = tabs.includes(item) ? item : 'narrative'
  const stages = useStages()
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const bar = nav.current
    const active = bar?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (active && bar && bar.scrollWidth > bar.clientWidth)
      bar.scrollLeft = active.offsetLeft + (active.offsetWidth - bar.clientWidth) / 2
  }, [id])
  const nodes = graph(p.order)
  const node = nodes.find(k => k.id === id)!
  const draft = useDraft(),
    { d, set } = draft
  const initialRoom =
    id === 'enemies' && d.foe === 'both'
      ? d.story === 'letter'
        ? 3
        : 2
      : id === 'quest'
        ? 3
        : id === 'map' || id === 'build'
          ? stages.chapter
          : 1
  const [room, jump] = useState(initialRoom)
  useEffect(() => jump(initialRoom), [id, initialRoom])
  const candidate = id === 'build' && stages.preview && !stages.accepted
  const blocked = (id === 'build' || id === 'audit') && !done.build
  const waiting = id === 'box' && !done.map
  const body = () => {
    switch (id) {
      case 'quest':
        return <Quest {...draft} />
      case 'narrative':
        return <Tale {...draft} />
      case 'cast':
        return <Cast {...draft} />
      case 'enemies':
        return <Enemies {...draft} />
      case 'sound':
        return <Music {...draft} />
      case 'visual':
        return (
          <>
            <MediaBench key={p.id} dirty={!!difference(p.d, d).length} lock={<LockBtn id="materials" />} />
            <b>内置场景</b>
            <div className="pf-landscapes">
              {(Object.keys(options.sky) as Design['sky'][]).map(k => (
                <button
                  aria-pressed={d.sky === k}
                  disabled={!!p.job || p.locks.includes('sky') || !!d.materials?.scene}
                  key={k}
                  onClick={() => {
                    set({ sky: k })
                    jump(1)
                  }}
                >
                  <img src={asset(sky(k))} alt="" />
                  <b>{options.sky[k]}</b>
                </button>
              ))}
            </div>
            {!d.materials?.scene && <Setting id="sky" {...draft} />}
            <Setting id="signal" {...draft} />
            {smithOn(d) && (
              <button className="pf-character pf-smith" onClick={() => inspect('quest')}>
                <img src={graphic('tidekiln')} alt="云上铸铃坊" />
                <div>
                  <b>第二幕 · 云上铸铃坊</b>
                  <p>随工坊与成长支线启用。</p>
                </div>
                <ChevronRight />
              </button>
            )}
            {splitRoad(d) && (
              <button className="pf-character pf-smith" onClick={() => inspect('map')}>
                <img src={graphic('tideport')} alt="星落港夜色" />
                <div>
                  <b>渡口分岔 · 星落港</b>
                  <p>选路后使用星港场景、专属音色和高处奖励。</p>
                </div>
                <ChevronRight />
              </button>
            )}
            <p>
              内置场景会更换起始和主线背景，终幕保留月下鲸海。聚光会调整环境层次、反震轮廓、轨迹、命中粒子与预警前奏。
            </p>
            <div className="pf-colors">
              {Object.values(cue(d))
                .filter(v => typeof v === 'string' && v)
                .map(v => (
                  <i key={v} style={{ backgroundColor: String(v) }} />
                ))}
            </div>
          </>
        )
      case 'box':
        return (
          <>
            {done.map && <LevelChecks stages={stages} />}
            <button className="pf-link" onClick={() => inspect('map')}>
              调整主线地形与难度
              <ChevronRight />
            </button>
            {done.box?.proof?.problems.map(m => (
              <p className="pf-fault" key={m}>
                {m}
              </p>
            ))}
          </>
        )
      case 'map':
        return (
          <>
            <Setting id="terrain" {...draft} />
            <Setting id="difficulty" {...draft} />
            {d.side.length > 0 && <Setting {...draft} id="crossing" />}
            <Dock d={d} />
            <p>白模与实机共用跳跃、碰撞、视野与按键。断桥要先确认双向可达，再处理表现。</p>
            <div className="pf-rows">
              {roomsFor(d).map(k => (
                <button onClick={() => jump(k.i)} aria-pressed={room === k.i} key={k.i}>
                  <div>
                    <strong>
                      {k.i === 4 && splitRoad(d)
                        ? '栈道或星港 · 选路'
                        : k.name +
                          ' · ' +
                          (challengeRooms.some(i => i === k.i) && (d.wind || d.sigil || d.voyage)
                            ? (d.voyage ? '双船航行' : (d.wind || d.sigil)!.name) + ' → '
                            : '') +
                          playbooks[k.v].name}
                    </strong>
                    <small>
                      {k.kind} ·{' '}
                      {k.i === 4 && splitRoad(d)
                        ? '分别验证两路的过关和回报'
                        : k.platforms + ' 处平台 · ' + k.goal}
                    </small>
                  </div>
                  <ChevronRight />
                </button>
              ))}
            </div>
            {done.box?.proof?.problems.map(m => (
              <p className="pf-fault" key={m}>
                {m}
              </p>
            ))}
          </>
        )
      default:
        return (
          <>
            <div className="pf-rows">
              {(['mix', 'map', 'quest', 'narrative', 'cast', 'enemies', 'visual', 'sound'] as Node[]).map(
                k => (
                  <button onClick={() => inspect(k)} key={k}>
                    <div>
                      <strong>{nodes.find(t => t.id === k)?.name}</strong>
                      <small>{description(d, k, p.order)}</small>
                    </div>
                    <ChevronRight />
                  </button>
                ),
              )}
            </div>
            <Setting id="signal" {...draft} />
            <p>观察角色能否与敌人区分，关键动作能否在被遮挡前读懂。完成游戏后可以把操作反馈给下一轮。</p>
          </>
        )
    }
  }
  return (
    <Section
      title={
        id === 'box' || id === 'map' ? '关卡白模' : id === 'build' || id === 'audit' ? '实机合成' : '内容制作'
      }
      sub={
        id === 'box' || id === 'map'
          ? '先核对路线、机关与过关条件，验收主线后再合成。'
          : id === 'build' || id === 'audit'
            ? '沿用白模的物理规则，检查场景、角色和声音的表现。'
            : '先在白模验动作与路线，合成后核对叙事、声音、画面与操作反馈。'
      }
      extra={<Commit {...draft} node={id} />}
    >
      <div className="pf-world">
        <nav ref={nav} aria-label="内容管线">
          {tabs.map(k => {
            const I = nodeIcons[k]
            return (
              <button key={k} onClick={() => inspect(k)} aria-pressed={k === id}>
                <I />
                {nodes.find(t => t.id === k)?.name}
                {done[k] ? <Check /> : live?.nodes.includes(k) ? <RefreshCw className="spin" /> : null}
              </button>
            )
          })}
        </nav>
        <div className="pf-pane pf-output-detail">
          {blocked || waiting ? (
            <div className="pf-level-wait">
              <Box />
              <b>{waiting ? '等待关卡编排' : !done.box ? '等待白模验收' : '等待实机合成'}</b>
              <p>
                {waiting
                  ? '关卡编排完成后，可以逐套试玩白模。'
                  : '主线白模通过验收且角色、声音就绪后，才能合成实机。'}
              </p>
              <Btn onClick={() => inspect(waiting ? 'map' : 'box')}>
                {waiting ? '查看关卡编排' : '查看关卡白模'}
              </Btn>
            </div>
          ) : id === 'box' || candidate ? (
            <LevelRoom stages={stages} white={id === 'box'} />
          ) : (
            <Camera
              d={d}
              set={set}
              item={id}
              room={room}
              jump={i => {
                jump(i)
                if (id === 'build' || id === 'map') stages.changeChapter(i)
              }}
            />
          )}
        </div>
        <div className="pf-pane pf-controls" key={id}>
          <div className="pf-subhead">
            <b>{node.name}</b>
            <span>{node.owner}</span>
          </div>
          <p>{node.purpose}</p>
          {body()}
        </div>
      </div>
    </Section>
  )
}
