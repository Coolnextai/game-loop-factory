import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Gamepad2,
  GitBranch,
  Layers3,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ScanEye,
  Sparkles,
  Workflow,
} from 'lucide-react'
import { useWorkshop } from './context.tsx'
import { type Version, complete, pending, gate, observe, start } from './line.ts'
import { graph } from './plan.ts'
import { useQuick } from './quickContext.tsx'
import { QuickEditor } from './QuickEditor.tsx'
import { type Design, playbooks, options, difference, fingerprint, roomName } from '../tide/design.ts'
import { type Take, take } from '../tide/pilot.ts'
import { currents } from '../tide/voyage.ts'
import { Player, type Start } from '../tide/Player.tsx'
import { Film, useTransport, useFrame } from '../tide/Film.tsx'
import { verified } from './enjoy.ts'
import { recording } from './evidence.ts'
import { ver } from '../canvas/flow.ts'
import { availableChapters } from './levels.ts'
import { Btn, IconBtn } from '../components/ui.tsx'
import './gameWindow.css'
import { StageCanvas } from './StageCanvas.tsx'

export function gameTitle(d: Design) {
  return d.voyage ? currents[d.voyage.motion] : d.wind?.name || d.sigil?.name || playbooks[d.main].name
}
const clock = (frame: number) =>
  Math.floor(frame / 3600) + ':' + String(Math.floor(frame / 60) % 60).padStart(2, '0')
function ChangeLog({ versions, draft }: { versions: Version[]; draft: Design }) {
  const { p, live, go, done, dialog, inspect, update, sample, openCreation } = useWorkshop()
  const latest = versions[0]
  const base = versions[1]
  const round = live?.latest || p.rounds[0]
  const changes = latest && base ? difference(base.d, latest.d) : []
  const work = graph(p.order).filter(t => live?.nodes.includes(t.id))
  const accepted = round?.accepted !== undefined && round.accepted > round.from
  const running = !!p.job
  const tests = (live?.tests || 0) + p.rounds.reduce((a, b) => a + b.tests, 0)
  const status = running
    ? live?.status || '已排入制作队列'
    : p.issue
      ? '制作中断'
      : p.paused
        ? '已暂停'
        : gate(p)
          ? '等待导演确认'
          : pending(p)
            ? '待确认候选'
            : complete(p)
              ? '可试玩'
              : '等待制作'
  const events = live?.committed?.events || p.events
  const facts = latest?.results
  const ballots = verified(p).filter(x => x.a === fingerprint(draft) || x.b === fingerprint(draft)).length
  const hasNewDraft = !!(complete(p) && !done.rsi && !running && !pending(p))
  return (
    <aside className="gw-log" aria-label="本次制作进展">
      <div className="gw-log-title">
        <b>
          {running ? <LoaderCircle className="spin" /> : <Sparkles />}
          {running ? '正在制作' : '制作进展'}
        </b>
        <button onClick={() => go('versions')}>
          {latest ? ver(latest.no) : '版本'} <ChevronRight />
        </button>
      </div>
      <div className="gw-summary">
        <strong>{running ? status : !complete(p) || pending(p) ? status : latest?.name || status}</strong>
        <p>
          {running
            ? work
                .map(x => x.owner)
                .filter((v, i, a) => a.indexOf(v) === i)
                .join('、') || '制作人正在分派任务。'
            : p.issue || (p.stopped && (!complete(p) || pending(p)))
              ? p.issue || p.stopped
              : changes.length
                ? changes
                    .slice(0, 3)
                    .map(x => x.label + '改为' + x.to)
                    .join('，') + '。'
                : gameTitle(draft) +
                  ' · ' +
                  options.story[draft.story] +
                  ' · ' +
                  (draft.materials?.scene ? '生成场景' : options.sky[draft.sky])}
        </p>
      </div>
      {running || !facts || !complete(p) ? (
        <div className="gw-events">
          {events.slice(0, 3).map((e, i) => (
            <button key={e.time + '-' + i} onClick={() => dialog('logs')}>
              <Check />
              <span>{e.name}</span>
            </button>
          ))}
          {!events.length && <span>各项交付会在这里更新</span>}
        </div>
      ) : (
        <div className="gw-checks">
          <button onClick={() => inspect('box')}>
            <Layers3 />
            关卡可达 <b>{done.box?.proof?.reachable || 0} 段</b>
            <ChevronRight />
          </button>
          <button onClick={() => go('parallel')}>
            <GitBranch />
            脚本通关{' '}
            <b>
              {facts.clears} / {facts.played}
            </b>
            <ChevronRight />
          </button>
          <button
            onClick={() => go('fun')}
            title={'项目中经核验并可计票的盲测答卷。另有 ' + p.observed.length + ' 次手动试玩记录。'}
          >
            <ScanEye />
            真人盲测 <b>{ballots ? ballots + ' 份' : '待收集'}</b>
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="gw-foot">
        {round && (
          <button
            className="gw-report"
            onClick={() => (round.discovery && p.d.voyage ? openCreation(true) : go('rsi'))}
          >
            <span>
              {(hasNewDraft ? '上次 · 第 ' : '第 ') +
                round.no +
                ' 轮 · ' +
                (accepted
                  ? '已合入'
                  : round.accepted !== undefined
                    ? '保留原版'
                    : running
                      ? '复验中'
                      : '待审核')}
            </span>
            <ArrowUpRight />
          </button>
        )}
        <small>
          {running
            ? tests
              ? tests + ' 次脚本测试'
              : '正在检查上游交付'
            : hasNewDraft
              ? '本次局部修改已通过合成检查。可单独发起优化。'
              : round?.reason ||
                (complete(p) ? '实机已经就绪，可以开始试玩。' : '完成白模验收后装配实机场景。')}
        </small>
        {!running && complete(p) && !gate(p) && !pending(p) && (!sample || p.studio) && (
          <button className="gw-iterate" onClick={() => update(x => start(x, { kind: 'study', limit: 1 }))}>
            <RefreshCw />
            {sample ? '另存并优化一轮' : '再优化一轮'}
          </button>
        )}
      </div>
    </aside>
  )
}
function Monitor({
  reel,
  white,
  stop,
  playing,
  launch,
}: {
  reel: Take
  white: boolean
  stop: boolean
  playing: boolean
  launch: (start: Partial<Start>) => void
}) {
  const { p } = useWorkshop()
  const t = useTransport(
    reel.trace.length,
    Math.min(reel.trace.length, reel.d.voyage ? 36 : reel.d.wind ? 68 : reel.d.sigil ? 35 : 76),
  )
  const g = useFrame(reel, t.t)
  useEffect(() => {
    if (stop || playing) t.toggle(false)
  }, [stop, playing])
  return (
    <>
      <div className="gw-screen">
        <Film reel={reel} frame={t.t} width={1280} options={{ box: white, hud: true }} label="实时游戏画面" />
      </div>
      <div className="gw-playbar">
        <IconBtn label={t.play ? '暂停游戏预演' : '播放游戏预演'} onClick={() => t.toggle(!t.play)}>
          {t.play ? <Pause /> : <Play />}
        </IconBtn>
        <IconBtn label="回到预演开头" onClick={() => t.seek(0)}>
          <RotateCcw />
        </IconBtn>
        <span>{clock(t.t)}</span>
        <input
          aria-label="游戏窗口时间轴"
          type="range"
          value={t.t}
          min={0}
          max={reel.trace.length}
          onChange={e => t.seek(Number(e.target.value))}
        />
        <span>{clock(reel.trace.length)}</span>
        <select
          aria-label="预演章节"
          value={g.stage.i}
          onChange={e =>
            t.seek(reel.game.logs.find(l => l.kind === 'begin' && l.i === Number(e.target.value))?.at || 0)
          }
        >
          {availableChapters(reel.d)
            .filter(i => reel.game.logs.some(l => l.kind === 'begin' && l.i === i))
            .map(i => (
              <option key={i} value={i}>
                {roomName(i, g.port)}
              </option>
            ))}
        </select>
        <Btn
          kind="primary"
          icon={<Gamepad2 />}
          onClick={() =>
            launch({ d: reel.d, title: p.q.title, hands: true, white, blockoutOnly: white, rehearsal: white })
          }
        >
          {white ? '试跑白模' : '开始试玩'}
        </Btn>
      </div>
    </>
  )
}
export function GameWindow({ full, obscured }: { full: () => void; obscured: boolean }) {
  const { p, live, pausedUI, done, go, update, showCreation } = useWorkshop()
  const quick = useQuick()
  const [run, launch] = useState<Start>()
  const [inspecting, inspectFlow] = useState(false)
  const [wide, expand] = useState(false)
  useEffect(() => {
    if (showCreation) expand(false)
  }, [showCreation])
  const [layer, change] = useState<'latest' | 'white' | 'candidate'>('latest')
  const node = useRef<HTMLDivElement>(null)
  const versions = [...(live?.committed?.versions || []), ...p.versions]
  const current = versions[0]
  const latest = current?.d || live?.committed?.d || p.d
  const candidate = pending(p)
  const proposed = candidate?.candidates[candidate.best]?.d
  const draft = layer === 'candidate' && proposed ? proposed : layer === 'white' ? p.d : latest
  const d = run?.d || draft
  const white = run?.white ?? (layer === 'white' || !current)
  const reel = useMemo(() => take(d, 'keeper', 17), [fingerprint(d)])
  const label = current ? ver(current.no) : '草稿'
  const stopped = inspecting || pausedUI || obscured || !!quick.active
  const built = !!current
  const work = !!p.job
  const latestChanged = !!run && fingerprint(run.d) !== fingerprint(latest) && !!current && !run.rehearsal
  useEffect(() => {
    if (!proposed && layer === 'candidate') change('latest')
  }, [!!proposed, layer])
  useEffect(() => {
    if (run) node.current?.scrollIntoView({ block: 'nearest' })
  }, [!!run])
  return (
    <div className="gw-scroll">
      <section
        aria-label="游戏生成窗口"
        ref={node}
        className="gw-dashboard"
        data-play={!!run || undefined}
        data-wide={wide || undefined}
      >
        <div className="gw-deck" data-editing={(quick.active && !wide) || undefined}>
          <div className="gw-view">
            <div className="gw-top">
              <div className="gw-lamp" data-working={work || undefined} />
              <strong>
                {run
                  ? '正在试玩'
                  : !built
                    ? done.box
                      ? '白模已验收'
                      : done.map
                        ? '白模生成中'
                        : '规则预演'
                    : layer === 'candidate'
                      ? '待复验方案'
                      : white
                        ? '关卡白模'
                        : '最新实机'}
              </strong>
              <span>
                {run
                  ? run.title || gameTitle(run.d)
                  : built && layer === 'latest'
                    ? label + ' · ' + gameTitle(d)
                    : gameTitle(d)}
              </span>
              {!run && built && (
                <select
                  aria-label="窗口显示版本"
                  value={layer}
                  onChange={e => change(e.target.value as typeof layer)}
                >
                  <option value="latest">实机</option>
                  <option value="white">白模</option>
                  {proposed && <option value="candidate">候选</option>}
                </select>
              )}
              <IconBtn
                label={wide ? '还原游戏窗口' : '放大游戏窗口'}
                onClick={() => {
                  quick.close(false)
                  expand(!wide)
                }}
              >
                {wide ? <Minimize2 /> : <Maximize2 />}
              </IconBtn>
            </div>
            {run ? (
              <Player
                key={fingerprint(run.d) + JSON.stringify(run.entry) + run.title}
                inline
                start={run}
                suspended={stopped}
                onBack={() => launch(undefined)}
                onSubmit={
                  work || run.rehearsal || latestChanged
                    ? undefined
                    : (g, trace, entry, axis, note) =>
                        update(x => observe(x, recording(g, trace, entry, axis, note)))
                }
              />
            ) : (
              <Monitor
                key={fingerprint(d) + String(white)}
                reel={reel}
                white={white}
                stop={stopped}
                playing={!!run}
                launch={s => {
                  if (quick.active) quick.close(false)
                  launch({ d, title: p.q.title, ...s, ...(layer === 'candidate' ? { rehearsal: true } : {}) })
                }}
              />
            )}
            {latestChanged && (
              <button className="gw-new" onClick={() => launch(undefined)}>
                新版本 {label} 已合成，结束本局并查看 <ArrowUpRight />
              </button>
            )}
          </div>
          {!wide &&
            (quick.active ? (
              <div className="qe-slot">
                <QuickEditor />
              </div>
            ) : (
              <ChangeLog versions={versions} draft={latest} />
            ))}
        </div>
        {!wide && <StageCanvas compact full={full} play={launch} onInspect={inspectFlow} />}
        {wide && (
          <button
            className="gw-restore"
            onClick={() => {
              expand(false)
              go('canvas')
            }}
          >
            <Workflow />
            查看制作进展
          </button>
        )}
      </section>
    </div>
  )
}
