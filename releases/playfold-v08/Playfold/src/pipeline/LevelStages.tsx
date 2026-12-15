import { useMemo } from 'react'
import {
  Boxes,
  Check,
  ChevronDown,
  Pause,
  ChevronRight,
  Layers3,
  History,
  LoaderCircle,
  Play,
  ScanLine,
  Waypoints,
} from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { ver } from '../canvas/flow.ts'
import { fingerprint, playbooks } from '../tide/design.ts'
import { Film, useTransport } from '../tide/Film.tsx'
import { take } from '../tide/pilot.ts'
import { complete, gate, num } from './line.ts'
import { useWorkshop } from './context.tsx'
import { Title } from './StageTitle.tsx'
import {
  availableChapters,
  challengeRooms,
  chapterLabel,
  exerciseNames,
  levelFrame,
  levelKey,
  levelLanes,
  levelText,
  levelStart,
  laneReel,
  levelProof,
  mainChoice,
  trialSeed,
  type Lane,
} from './levels.ts'
import { currents } from '../tide/voyage.ts'
import './levelStages.css'

// Selection belongs to the viewer. Only the existing commission / adoption
// actions write a rule and its rooms into the production design.
export function useStages() {
  const { p, d, review, composing, level, setLevel, pick, index } = useWorkshop()
  const lanes = useMemo(() => levelLanes(p, d, review), [p.air, p.lab, review, p.order.rank, fingerprint(d)])
  const exercises = !lanes[0].verb
  const active = review ? 0 : mainChoice(p, d)
  const state = review ? {} : level
  const selected = Math.min(
    lanes.length - 1,
    Math.max(
      0,
      exercises
        ? review
          ? 0
          : index
        : (state.classic ??
            (composing
              ? index
              : Math.max(
                  0,
                  lanes.findIndex(x => x.verb === d.main),
                ))),
    ),
  )
  const lane = lanes[selected]
  const segment = state.segment ?? 1
  const accepted = exercises && selected === active
  const preview = (composing && exercises) || accepted || !!state.preview
  const room = preview && exercises ? challengeRooms[segment] : 1
  const select = (i: number) => {
    if (exercises || composing) pick(i)
    setLevel({ segment, classic: exercises ? undefined : i, preview: true })
  }
  const switchSegment = (i: number) => setLevel({ ...state, segment: i, preview: true, chapter: undefined })
  const changeChapter = (chapter: number) => {
    const part = challengeRooms.findIndex(x => x === chapter)
    setLevel({ ...state, chapter, segment: exercises && preview && part >= 0 ? part : segment })
  }
  const shared = lanes.length > 1 && new Set(lanes.map(l => levelKey(l, segment))).size === 1
  return {
    lanes,
    selected,
    lane,
    accepted,
    active,
    exercises,
    segment,
    select,
    switchSegment,
    shared,
    preview,
    chapter: state.chapter ?? room,
    changeChapter,
    reset: () => setLevel({ segment, classic: state.classic }),
    show: () => select(selected),
    fork: { count: lanes.length, selected, exercises, staged: p.order.workflow === 'staged' },
  }
}
export type Stages = ReturnType<typeof useStages>
function Wait({ text, busy }: { text: string; busy?: boolean }) {
  return (
    <div className="pf-idle">
      {busy ? <LoaderCircle className="spin" /> : <Boxes />}
      <span>{text}</span>
    </div>
  )
}
export function SegmentPicker({ stages: s, disabled }: { stages: Stages; disabled?: boolean }) {
  if (!s.exercises) return null
  return (
    <div className="pf-segments" role="group" aria-label="白模挑战">
      {exerciseNames.map((name, i) => (
        <button key={i} disabled={disabled} aria-pressed={s.segment === i} onClick={() => s.switchSegment(i)}>
          {name}
        </button>
      ))}
    </div>
  )
}
function Blockout({
  lane,
  segment,
  selected,
  select,
  disabled,
  approved,
}: {
  lane: Lane
  segment: number
  selected: boolean
  select: () => void
  disabled?: boolean
  approved: boolean
}) {
  const reel = useMemo(() => laneReel(lane, segment), [fingerprint(lane.d), segment])
  const frame = levelFrame(reel, reel.entry.room!)
  const desc = levelText(lane, segment)
  const proved = levelProof(reel, segment)
  return (
    <button
      className="pf-blockout"
      type="button"
      aria-pressed={selected}
      data-choice={lane.code}
      title={lane.name + ' · ' + desc.goal + (proved ? ' · 参考输入已跑通' : ' · 待复核')}
      aria-label={lane.code + ' ' + lane.name + '白模，' + desc.title + '，' + desc.detail}
      disabled={disabled}
      onClick={select}
    >
      <span className="pf-blueprint">
        <Film
          reel={reel}
          frame={frame}
          width={410}
          label={lane.name + '关卡白模'}
          options={{ box: true, compact: true }}
        />
        <b>{lane.code}</b>
      </span>
      <span className="pf-maptext">
        <strong>{desc.title}</strong>
        <small>{desc.detail}</small>
      </span>
      {approved && <em>主线</em>}
    </button>
  )
}
type StageProps = { stages: Stages; pending?: boolean; disabled?: boolean }
export function Whiteboxes({ stages: s, pending, disabled }: StageProps) {
  const { composing, done, live, inspect, play, bookmark, p, d } = useWorkshop()
  const available = !pending && (composing || !!done.map)
  const busy = live?.nodes.some(k => k === 'map' || k === 'box')
  const count = s.lanes.length
  const meta = !available
    ? busy
      ? '编排中'
      : '待编排'
    : s.shared
      ? '共用布局'
      : count + ' 套' + (s.exercises ? ' · 各 3 关' : '原型')
  const reached = bookmark?.reachable ?? done.box?.proof?.reachable
  return (
    <section className="pf-box pf-whiteboxes pm-box">
      <Title icon={Boxes} name="关卡白模" meta={meta} open={() => inspect('box')} />
      {available ? (
        <>
          <SegmentPicker stages={s} disabled={disabled} />
          <div className="pf-blockouts" role="group" aria-label="各玩法对应的关卡白模" data-count={count}>
            {s.lanes.map((lane, i) => (
              <Blockout
                key={lane.id}
                lane={lane}
                segment={s.segment}
                select={() => s.select(i)}
                disabled={disabled}
                selected={s.selected === i}
                approved={!composing && s.exercises && i === s.active}
              />
            ))}
          </div>
          <div className="pf-mixbar">
            <button
              className="pf-link"
              disabled={disabled}
              onClick={() => play(levelStart(s.lane, s.segment, true))}
            >
              <Play />
              试玩 {s.lane.code} 白模
            </button>
            {!composing && gate(p) === 'box' ? (
              <button
                className="pf-gate-white"
                onClick={() => play({ d, title: p.q.title + ' · 主线白模', white: true, rehearsal: true })}
              >
                <Play />
                试玩主线白模
              </button>
            ) : (
              <button onClick={() => inspect(done.box ? 'box' : 'map')}>
                {!composing
                  ? reached !== undefined
                    ? '主线 ' + reached + ' 段可达'
                    : '等待验收'
                  : '查看编排'}
                <ChevronRight />
              </button>
            )}
          </div>
        </>
      ) : (
        <Wait busy={busy} text={busy ? '编排路线与机关' : '等待玩法和内容'} />
      )}
    </section>
  )
}
function Rendered({ stages: s, disabled }: StageProps) {
  const { p, d, composing, inspect, play, done, bookmark } = useWorkshop()
  const detailed = s.preview && !s.exercises
  const design = s.preview ? s.lane.d : d
  const chapters = availableChapters(design)
  const chapter = detailed ? 1 : chapters.includes(s.chapter) ? s.chapter : 1
  const n = challengeRooms.findIndex(x => x === chapter)
  const same = s.preview && (detailed || n === s.segment)
  const reel = useMemo(
    () => (same ? laneReel(s.lane, s.segment) : take(design)),
    [same, s.segment, fingerprint(design)],
  )
  const frame = levelFrame(reel, chapter)
  const candidate = s.preview && !s.accepted && (!composing || detailed)
  const launch = () => {
    if (same) play(levelStart(s.lane, s.segment, false))
    else
      play({
        title: p.q.title + ' · ' + chapterLabel(chapter, reel.game.port, design),
        d: design,
        seed: trialSeed,
        entry: { room: chapter },
        rehearsal: true,
      })
  }
  const caption = s.preview
    ? s.lane.code + ' · ' + s.lane.name
    : design.voyage
      ? currents[design.voyage.motion]
      : design.wind?.name || design.sigil?.name || playbooks[design.main].name
  const audit =
    bookmark?.percent ?? (done.audit?.eye?.referenceOnly ? undefined : done.audit?.eye?.film.percent)
  return (
    <>
      <button
        className="pf-shot"
        onClick={launch}
        aria-label={'试玩本段实机 · ' + caption}
        data-choice={s.preview ? s.lane.code : 'main'}
      >
        <Film
          reel={reel}
          frame={frame}
          width={896}
          options={{ compact: true }}
          label={caption + '实机合成'}
        />
        <span className="pf-scene-badge">
          <Play fill="currentColor" />
          {same ? s.lane.code + ' · ' + (detailed ? '原型' : exerciseNames[s.segment]) : '试玩本段'}
        </span>
      </button>
      <div className="pf-shot-select">
        {detailed ? (
          <button onClick={s.reset}>
            <Layers3 />
            回到主线
            <ChevronRight />
          </button>
        ) : (
          <label>
            <select
              aria-label={composing ? '预演章节' : '画布章节'}
              value={chapter}
              disabled={disabled}
              onChange={e => s.changeChapter(+e.target.value)}
            >
              {chapters.map((k, i) => (
                <option key={k} value={k}>
                  0{i + 1}　{chapterLabel(k, reel.game.port, design)}
                </option>
              ))}
            </select>
            <ChevronDown />
          </label>
        )}
        {candidate && !detailed ? (
          <button onClick={s.reset}>
            回到主线
            <ChevronRight />
          </button>
        ) : !s.preview ? (
          <button onClick={s.show} disabled={disabled}>
            预演 {s.lane.code}
            <ChevronRight />
          </button>
        ) : detailed ? (
          <button onClick={() => inspect('box')}>
            查看白模
            <ChevronRight />
          </button>
        ) : (
          <button onClick={() => inspect('audit')}>
            <ScanLine />
            {!composing && audit !== undefined ? '预警达标 ' + audit + '%' : '实机验收'}
          </button>
        )}
      </div>
      <div className="pf-playrow">
        <button className="pf-game" title={p.q.title + ' · ' + caption} onClick={() => inspect('build')}>
          <b>{p.q.title}</b>
          <small>{caption}</small>
        </button>
        <Btn
          icon={<Play />}
          disabled={disabled}
          kind={composing || candidate ? 'tint' : 'primary'}
          onClick={() =>
            candidate ? launch() : play({ d: design, title: p.q.title + (composing ? ' · 制作预演' : '') })
          }
        >
          {candidate ? '试玩 ' + s.lane.code : composing ? '预演主线' : '试玩主线'}
        </Btn>
      </div>
    </>
  )
}
export function Composite(props: StageProps) {
  const { stages: s, pending } = props
  const { composing, done, live, p, inspect, go, review } = useWorkshop()
  const built = !pending && (composing || !!done.build)
  const building = live?.nodes.includes('build')
  const number = num(p)
  const meta = !built
    ? building
      ? '合成中'
      : '待合成'
    : s.preview && !s.accepted && (!composing || !s.exercises)
      ? '候选预演'
      : composing
        ? '主线预演'
        : '主线'
  return (
    <section className="pf-box pf-output pm-build">
      <Title
        icon={Layers3}
        name="实机合成"
        meta={meta}
        open={() => inspect('build')}
        last={
          !composing &&
          !review && (
            <button
              className="pf-decision pf-history-link"
              title="查看版本与反馈"
              onClick={() => go('versions')}
            >
              <History />
              {number ? ver(number) + ' · 历史' : '版本记录'}
              <ChevronRight />
            </button>
          )
        }
      />
      {built ? (
        <Rendered {...props} />
      ) : (
        <Wait
          busy={building}
          text={building ? '合成场景、角色与声音' : done.box ? '等待角色与音频' : '等待白模验收、角色与音频'}
        />
      )}
    </section>
  )
}
export function LevelPicker({ stages: s, disabled }: { stages: Stages; disabled?: boolean }) {
  return (
    <div className="pf-level-picker">
      <div role="group" aria-label="选择关卡方案" className="pf-lane-picker">
        {s.lanes.map((l, i) => (
          <button
            key={l.id}
            disabled={disabled}
            onClick={() => s.select(i)}
            aria-pressed={s.selected === i}
            title={l.name}
          >
            <b>{l.code}</b>
            <span>{l.name}</span>
            {s.selected === i && <Check />}
          </button>
        ))}
      </div>
      <SegmentPicker stages={s} disabled={disabled} />
    </div>
  )
}
export function LevelDetail({
  stages: s,
  white,
  disabled,
}: {
  stages: Stages
  white: boolean
  disabled?: boolean
}) {
  const { composing } = useWorkshop()
  const lane = s.lane
  const reel = useMemo(() => laneReel(lane, s.segment), [fingerprint(lane.d), s.segment])
  const text = levelText(lane, s.segment)
  return (
    <div className="pf-level-detail">
      <LevelPicker stages={s} disabled={disabled} />
      <LevelFilm
        key={fingerprint(lane.d) + '-' + s.segment}
        reel={reel}
        white={white}
        lane={lane}
        segment={s.segment}
      />
      <div>
        <b>
          <Waypoints />
          {lane.code} · {lane.name}　{levelProof(reel, s.segment) ? '参考输入已跑通' : '待复核'}
        </b>
        <p>{text.goal}</p>
        <small>
          {s.shared
            ? '这一组共用布局，分别验证操作与通关路径。'
            : !s.exercises
              ? '各原型独立试跑，再按玩法组合编入主线。'
              : composing
                ? '立项时将选中的三关编入主线。'
                : s.accepted
                  ? '这套白模已接入主线。'
                  : '当前是候选预演，主线保持原样。'}
        </small>
      </div>
    </div>
  )
}

function LevelFilm({
  reel,
  white,
  lane,
  segment,
}: {
  reel: ReturnType<typeof laneReel>
  white: boolean
  lane: Lane
  segment: number
}) {
  const { play } = useWorkshop()
  const end = reel.game.logs.find(
    x => x.i === reel.entry.room && x.kind === 'chain' && /过星台|穿过风环|穿环/.test(x.note),
  )?.at
  const max = lane.verb
    ? reel.trace.length
    : Math.max(
        1,
        (end ??
          reel.game.flights.find(x => x.room === segment)?.frames ??
          reel.game.sigils.find(x => x.room === segment)?.elapsed ??
          reel.trace.length) - 1,
      )
  const time = useTransport(max, Math.min(max, levelFrame(reel, reel.entry.room!)))
  return (
    <div className="pf-level-film">
      <Film
        reel={reel}
        frame={time.t}
        width={1152}
        label={lane.name + (white ? '白模' : '实机')}
        options={{ compact: true, box: white }}
      />
      <div className="pf-track">
        <IconBtn label={time.play ? '暂停关卡回放' : '播放关卡回放'} onClick={() => time.toggle(!time.play)}>
          {time.play ? <Pause /> : <Play />}
        </IconBtn>
        <input
          aria-label="本关参考输入回放"
          type="range"
          min="0"
          max={max}
          value={time.t}
          onChange={e => time.seek(+e.target.value)}
        />
        <span>{(time.t / 60).toFixed(2)} s</span>
        <Btn
          icon={<Play />}
          kind="tint"
          onClick={() => {
            time.toggle(false)
            play({ ...levelStart(lane, segment, white), prefix: reel.trace.slice(0, time.t) })
          }}
        >
          此处接管
        </Btn>
      </div>
    </div>
  )
}
// Local replays are independent of the production proof. Checking a candidate
// must not turn a mainline task green or change the published design.
export function LevelChecks({ stages: s }: { stages: Stages }) {
  const checks = useMemo(() => {
    const cases = s.exercises
      ? exerciseNames.map((name, i) => ({ name, lane: s.lane, segment: i }))
      : s.lanes.map(lane => ({ name: lane.code, lane, segment: 1 }))
    return cases.map(({ name, lane, segment }) => {
      const r = laneReel(lane, segment)
      const result = levelProof(r, segment)
      const text = levelText(lane, segment)
      return { name, title: lane.verb ? lane.name : text.title, detail: text.detail, result }
    })
  }, [s.lanes, s.selected])
  return (
    <>
      <div className="pf-subhead pf-level-count">
        <b>{s.exercises ? s.lane.code + ' · ' + s.lane.name : '独立玩法原型'}</b>
        <span>
          脚本跑通 {checks.filter(row => row.result).length} / {checks.length}
        </span>
      </div>
      <div className="pf-rows pf-level-checks">
        {checks.map(({ name, title, detail, result }, i) => (
          <button
            key={name}
            aria-pressed={i === (s.exercises ? s.segment : s.selected)}
            onClick={() => (s.exercises ? s.switchSegment(i) : s.select(i))}
          >
            <div>
              <strong>
                {name} · {title}
              </strong>
              <small>{detail}</small>
            </div>
            {result ? <Check aria-label="已跑通" /> : <span>待复核</span>}
          </button>
        ))}
      </div>
      <p>
        {s.exercises
          ? s.shared
            ? '这一关共用布局，操作规则各自保留。'
            : '每关按当前方案的规则和布局独立回放。'
          : '各原型保留各自的目标和机关。'}
        完整主线另行验收。
      </p>
    </>
  )
}
export function LevelRoom({ stages: s, white }: { stages: Stages; white: boolean }) {
  const { play, inspect, go, done, p, d } = useWorkshop()
  const evidence = done.box?.proof
  return (
    <div className="pf-screen pf-level-room">
      <div className="pf-subhead">
        <b>{white ? '关卡白模' : '候选实机预演'}</b>
        {white ? (
          <button className="pf-link" onClick={() => inspect('map')}>
            主线关卡编排
            <ChevronRight />
          </button>
        ) : (
          <button className="pf-link" onClick={s.reset}>
            回到主线
            <ChevronRight />
          </button>
        )}
      </div>
      <LevelDetail stages={s} white={white} />
      <div className="pf-level-actions">
        <Btn icon={<Play />} kind="primary" onClick={() => play(levelStart(s.lane, s.segment, white))}>
          试玩 {s.lane.code} {white ? '白模' : '实机'}
        </Btn>
        {white && done.build && (
          <Btn
            onClick={() => {
              s.show()
              inspect('build')
            }}
          >
            查看对应实机
            <ChevronRight />
          </Btn>
        )}
        {!white && <Btn onClick={() => inspect('box')}>回到白模</Btn>}
        {s.exercises && !s.accepted && !p.job && (
          <button className="pf-link" onClick={() => go('lab')}>
            到实验室选用 {s.lane.code}
            <ChevronRight />
          </button>
        )}
      </div>
      {white && (
        <div className="pf-level-result">
          <b>主线白模验收</b>
          <span>
            {evidence
              ? (evidence.ok ? '已通过' : '待修复') +
                ' · ' +
                evidence.reachable +
                ' 段可达 · ' +
                evidence.clears +
                ' 条通关输入'
              : '待验收'}
          </span>
          {(!complete(p) || gate(p) || p.job) && (
            <button
              className="pf-link"
              onClick={() => play({ d, title: p.q.title + ' · 主线白模', white: true, rehearsal: true })}
            >
              <Play />
              试玩主线白模
            </button>
          )}
        </div>
      )}
    </div>
  )
}
