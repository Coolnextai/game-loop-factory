import { useMemo, useState, type ReactNode } from 'react'
import {
  Workflow,
  ArrowUpRight,
  ArrowRight,
  Boxes,
  Check,
  ChevronRight,
  ChevronDown,
  Clapperboard,
  FileText,
  GitBranch,
  HeartPulse,
  Image,
  Layers3,
  ListChecks,
  LoaderCircle,
  MessageSquareText,
  Play,
  RefreshCw,
  Repeat2,
  ScanSearch,
  Scale,
  SlidersHorizontal,
  Split as ForkIcon,
  Columns2,
} from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { modes } from '../canvas/flow.ts'
import { type Draft } from './Pitch.tsx'
import { type DraftLab, directionTitle } from './directions.ts'
import { type Line, type Position } from './line.ts'
import { graph, type Node } from './plan.ts'
import { letter } from './concepts.ts'
import { useWorkshop } from './context.tsx'
import { FlowSurface } from './FlowSurface.tsx'
import { Assets, Title, Split } from './Board.tsx'
import { type Explorer } from './AimPanel.tsx'
import { hints } from './commonInput.ts'
import { productionMode } from './previewPlan.ts'
import { aimLabel } from './experience.ts'
import { axes, playbooks, fingerprint, chapterNames, roomName, alone } from '../tide/design.ts'
import { take } from '../tide/pilot.ts'
import { keyFrame } from '../tide/Film.tsx'
import { PlanCompare } from './PlanCompare.tsx'

export type PlanningProps = {
  test: Draft
  line?: Line
  issue?: string
  brief: string
  classic: boolean
  lab?: DraftLab
  n: number
  blank: boolean
  explore: Explorer
  primary: () => void
  label: string
  working: boolean
  model: boolean
  write: () => void
  open: (id: Node) => void
  preview: (white?: boolean) => void
  progress: string
  arrangement: Line['layout']
  arrange: (v: Line['layout']) => void
}

export function DirectionPicker({ test, working }: Pick<PlanningProps, 'test' | 'working'>) {
  const both = test.ready?.both
  if (!both?.alternative || !test.other) return null
  return (
    <div className="pm-directions" role="group" aria-label="选择玩法方向">
      {[both.lab, both.alternative].map((x, i) => (
        <button
          key={i}
          aria-pressed={test.side === !!i}
          disabled={working}
          onClick={() => test.changeSide(!!i)}
        >
          {directionTitle(x)} <span>{x.options.length}</span>
        </button>
      ))}
    </div>
  )
}

function Brief({ brief, line, blank, issue, lab, open, write, model, working }: PlanningProps) {
  const audience = line?.order.audience
  const rule = line?.d.wind || line?.d.sigil
  const goal =
    rule && line
      ? '把「' +
        rule.name +
        '」接入' +
        playbooks[line.d.main].name +
        '，' +
        (line.d.wind ? '安排三段风环挑战。' : '安排三段星台解谜。')
      : line?.order.goal
  return (
    <div className="pf-producer">
      <section className="pf-box pf-request">
        <Title
          name="创作需求"
          icon={FileText}
          open={write}
          last={
            <button className="pf-link" onClick={write}>
              {blank ? '写需求' : '编辑'}
            </button>
          }
        />
        <button className="pf-brief" title={brief} onClick={write}>
          {brief}
        </button>
      </section>
      <svg width="20" height="30" aria-hidden>
        <path d="M10 0V29M6 24L10 29L14 24" />
      </svg>
      <section className="pf-box pf-planner">
        <Title
          name="AI 制作人"
          icon={Clapperboard}
          meta={line ? modes[line.q.mode] : '待补充'}
          open={() => (line ? open('producer') : write())}
        />
        {issue ? (
          <button className="pm-ask" onClick={write} aria-live="polite">
            {issue}
          </button>
        ) : (
          line && (
            <button className="pf-plantext" onClick={() => open('producer')}>
              <b>{aimLabel(lab?.aim) || axes[line.order.focus]}</b>
              <span title={audience}>{audience}</span>
              <p title={line.order.goal}>{goal}</p>
            </button>
          )
        )}
        <div className="pf-assign">
          {!line || issue ? (
            <button className="pf-link" onClick={write}>
              <MessageSquareText />
              继续描述
            </button>
          ) : (
            <>
              <button title={line.order.scope} onClick={() => open('mix')}>
                <GitBranch />
                {line.order.rank.length} 项主线玩法
              </button>
              <button onClick={() => open('producer')}>
                {line.order.unmet.length
                  ? line.order.unmet.length + ' 项待定'
                  : model
                    ? '分派预案'
                    : working
                      ? '分派中'
                      : '任务分派'}
                <ChevronRight />
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
export function PlanWait({
  icon: Icon,
  label,
  progress,
}: {
  icon: typeof GitBranch
  label: string
  progress?: string
}) {
  return (
    <div className="pm-wait">
      {progress ? <LoaderCircle className="spin" /> : <Icon />}
      {progress || label}
    </div>
  )
}
function PlanDesign(props: PlanningProps) {
  const { test, line, lab, n, open, working, classic, issue, progress } = props
  const { seeDraft, play } = useWorkshop()
  const names = useMemo(() => (lab ? hints(lab.options) : []), [lab])
  const launch = () => (lab ? seeDraft({ kind: 'lab' }) : line ? open('mix') : props.write())
  return (
    <section className="pf-box pm-design">
      <Title
        icon={GitBranch}
        name="玩法设计"
        open={launch}
        meta={
          lab ? directionTitle(lab) + ' · ' + lab.options.length + ' 套' : classic ? '经典玩法' : 'AI 设计师'
        }
      />
      {lab ? (
        <>
          <DirectionPicker {...props} />
          <div className="pm-options" role="group" aria-label="原创玩法分支" data-count={lab.options.length}>
            {lab.options.map((option, i) => (
              <button
                key={i}
                aria-pressed={n === i}
                onClick={() => test.select(i)}
                disabled={working}
                title={option.name + ' · ' + names[i]}
              >
                <b>{letter(i)}</b>
                <span>
                  <strong>{option.name}</strong>
                  <small>{names[i]}</small>
                </span>
                {n === i && <Check />}
              </button>
            ))}
          </div>
        </>
      ) : classic && line ? (
        <div className="pm-classic">
          {line.order.rank.map((k, i) => (
            <button
              key={k}
              onClick={() =>
                play({ title: playbooks[k].name, d: alone(line.d, k), entry: { room: 1, solo: true } })
              }
            >
              <b>{i + 1}</b>
              <span>
                <strong>{playbooks[k].name}</strong>
                <small>{playbooks[k].loop.join(' → ')}</small>
              </span>
              <Play />
            </button>
          ))}
        </div>
      ) : (
        <PlanWait
          icon={GitBranch}
          label={issue ? '等待明确玩法方向' : '等待制作人分派'}
          progress={progress}
        />
      )}
      <div className="pf-mixbar">
        {lab ? (
          <>
            <button className="pf-link pm-open-lab" onClick={launch}>
              <Play />
              试玩 {letter(n)}
            </button>
            {props.blank ? (
              <button onClick={() => open('mix')}>
                主线组合
                <ChevronRight />
              </button>
            ) : (
              <button disabled={working} onClick={test.refresh}>
                <RefreshCw />
                换一批
              </button>
            )}
          </>
        ) : (
          <button onClick={launch}>
            <Layers3 />
            {classic ? '查看玩法组合' : '玩法分派'}
            <ChevronRight />
          </button>
        )}
      </div>
    </section>
  )
}
function BuildStill({ line, lab, n, open, preview }: PlanningProps & { line: Line }) {
  const [split, divide] = useState(44)
  const [room, jump] = useState(1)
  const reel = useMemo(() => take(line.d), [fingerprint(line.d)])
  const parts = chapterNames.map((_, i) => i).filter(i => i !== 2 || line.d.story !== 'letter')
  const selected = parts.includes(room) ? room : 1
  const frame = keyFrame(reel, selected)
  return (
    <>
      <div className="pf-shot">
        <Split reel={reel} frame={frame} split={split} setSplit={divide} />
      </div>
      <div className="pf-shot-select">
        <button onClick={() => open('map')}>
          <Boxes />
          {parts.length} 个章节
        </button>
        <label>
          <select aria-label="预演章节" value={selected} onChange={e => jump(+e.currentTarget.value)}>
            {parts.map((id, i) => (
              <option key={id} value={id}>
                0{i + 1}　{roomName(id, reel.game.port)}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
        <button onClick={() => divide(split === 0 ? 44 : 0)}>{split === 0 ? '看分界' : '全实机'}</button>
      </div>
      <div className="pf-playrow">
        <button className="pf-game" title={line.q.title} onClick={() => open('build')}>
          <b>{line.q.title}</b>
          <small>{lab ? letter(n) + ' · ' + lab.options[n].name : playbooks[line.d.main].name}</small>
        </button>
        <Btn icon={<Play />} kind="tint" onClick={() => preview(split === 100)}>
          {split === 100 ? '试玩白模' : '预演主线'}
        </Btn>
      </div>
    </>
  )
}
function PlanBuild(props: PlanningProps) {
  const { line, open, working, lab, classic } = props
  return (
    <section className="pf-box pf-output pm-build">
      <Title
        icon={Boxes}
        name="关卡白模"
        open={() => open('box')}
        last={
          <>
            <ArrowRight />
            <button className="pf-build" onClick={() => open('build')}>
              <b>实机合成</b>
            </button>
            <span>预演</span>
            <i />
            <IconBtn label="查看合成任务" onClick={() => open('build')}>
              <ArrowUpRight />
            </IconBtn>
          </>
        }
      />
      {line && (lab || classic) ? (
        <BuildStill {...props} line={line} />
      ) : (
        <PlanWait icon={Boxes} label={working ? '等待玩法筛选' : '等待玩法和内容'} />
      )}
    </section>
  )
}
const cycle = [
  { key: 'trial', title: '定位问题', icon: ScanSearch },
  { key: 'mix', title: '生成改动', icon: SlidersHorizontal },
  { key: 'audit', title: '同场复验', icon: Columns2 },
  { key: 'rsi', title: '选版回写', icon: Scale },
] as const
function PlanLoop({ line, lab, open, write }: PlanningProps) {
  const { seeDraft } = useWorkshop()
  const q = line?.q
  const inspect = () => (line ? open('rsi') : write())
  const aim = aimLabel(lab?.aim)
  const emphasis = line ? axes[line.order.focus] : '玩法深度'
  const stages = [
    aim || emphasis,
    '对照不同策略',
    '原版与候选',
    q?.mode === 'director' ? '导演确认' : q?.mode === 'pro' ? '手动选版' : '保留更稳的一版',
  ]
  return (
    <section className="pf-box pm-loop">
      <Title
        icon={Repeat2}
        name="自动进化"
        meta={q && q.mode === 'auto' ? 'RSI · 最多 ' + q.rounds + ' 轮' : 'RSI · 待启动'}
        open={inspect}
        last={
          <button className="pf-decision" onClick={inspect}>
            进化计划 <ArrowUpRight />
          </button>
        }
      />
      <div className="pm-steps">
        {cycle.map(({ key, title, icon: Icon }, i) => (
          <button key={key} onClick={() => (line ? open(key) : write())}>
            <Icon />
            <span>
              <strong>{title}</strong>
              <small title={stages[i]}>{stages[i]}</small>
            </span>
            {i < 3 && <ArrowRight />}
          </button>
        ))}
      </div>
      <div className="pm-loop-end">
        <button onClick={inspect}>
          <ForkIcon />
          回到玩法、关卡和内容
        </button>
        <button className="pf-link" onClick={() => (lab ? seeDraft({ kind: 'fun' }) : inspect())}>
          <HeartPulse />
          {lab ? '体验目标' : '评审条件'} <ChevronRight />
        </button>
      </div>
    </section>
  )
}
function TaskHead({
  line,
  working,
  progress,
  blank,
  issue,
  classic,
  lab,
  model,
  label,
  primary,
  write,
  open,
}: PlanningProps) {
  const { rail } = useWorkshop()
  const enabled = !working && (!!lab || classic || !!issue)
  const title = blank
    ? '示例管线'
    : issue
      ? '待补充'
      : model
        ? '本机预演 · 提交后由 Astra 重新提案'
        : '本机预演 · 未立项'
  return (
    <header className="pm-head">
      <button className="pm-count" onClick={() => (line ? open('producer') : write())}>
        <Workflow />
        <b>制作管线</b>
        {line && <span>{graph(line.order).length} 个节点</span>}
        <ChevronRight />
      </button>
      <div className="pm-state" role="status">
        {working && <LoaderCircle className="spin" />}
        <span>{working ? progress : title}</span>
      </div>
      <div className="pm-do">
        {!rail && (
          <Btn className="pm-talk" aria-label="继续对话" icon={<MessageSquareText />} onClick={write}>
            <span>继续对话</span>
          </Btn>
        )}
        <Btn
          disabled={!enabled}
          kind="primary"
          className="pm-commit"
          icon={working ? <LoaderCircle className="spin" /> : <ArrowRight />}
          onClick={primary}
        >
          {working ? '推演中' : label}
        </Btn>
      </div>
    </header>
  )
}
export function ProductionMap(props: PlanningProps) {
  const { line, issue, working, progress, model, blank, lab, write, open, arrange, arrangement } = props
  const blocks: Record<Position, ReactNode> = {
    producer: <Brief {...props} />,
    design: <PlanDesign {...props} />,
    content: line ? (
      <Assets planned />
    ) : (
      <section className="pf-box pf-art-card">
        <Title icon={Image} name="内容制作" open={write} />
        <PlanWait icon={Image} label="待分派场景、角色、剧情和音频" />
      </section>
    ),
    build: <PlanBuild {...props} />,
    trial: <PlanCompare {...props} />,
    rsi: <PlanLoop {...props} />,
  }
  const hot: Position[] = working
    ? progress.includes('拆解') || progress.includes('请求')
      ? ['producer']
      : ['design']
    : issue
      ? ['producer']
      : []
  const desc = working
    ? progress
    : issue
      ? '待补充需求'
      : blank
        ? '输入想法，实时更新管线'
        : model
          ? '提交后 Astra 会重新提案'
          : line
            ? productionMode(line.q)
            : '等待需求'
  return (
    <>
      <TaskHead {...props} />
      {issue && (
        <button className="pm-issue" onClick={write}>
          {issue}
          <ArrowRight />
        </button>
      )}
      <main className="pf-main pf-canvas">
        <FlowSurface
          planning
          layout={arrangement}
          onLayout={arrange}
          blocks={blocks}
          hot={hot}
          feedback={false}
          status={
            <div className="pm-footer">
              <button onClick={() => (line ? open('producer') : write())}>
                <ListChecks />
                <span>{desc}</span>
                <ChevronRight />
              </button>
              <span>{model ? 'Astra · 提交前不请求模型' : lab && !blank ? '立项前不保存' : '本机预演'}</span>
            </div>
          }
        />
      </main>
    </>
  )
}
