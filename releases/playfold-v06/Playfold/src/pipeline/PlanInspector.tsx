import { useStages, LevelDetail } from './LevelStages.tsx'
import { levelStart } from './levels.ts'
import { useLayoutEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Check,
  Play,
  X,
  GitBranch,
  Columns2,
  Layers3,
} from 'lucide-react'
import { Btn, IconBtn } from '../components/ui.tsx'
import { useWorkshop, nodeIcons, type DraftFocus } from './context.tsx'
import { graph, description, type Node } from './plan.ts'
import { group, cards, nodeGroup, nodeNames } from './flowMap.ts'
import { type Line } from './line.ts'
import { productionMode } from './previewPlan.ts'
import { type PlanningProps, DirectionPicker } from './ProductionMap.tsx'
import { openingRationale } from './directions.ts'
import { InputContrast } from './InputContrast.tsx'
import { hints } from './commonInput.ts'
import { letter } from './concepts.ts'
import { signature } from '../tide/sigil.ts'
import { windID } from '../tide/wind.ts'
import { LabPlay } from './LabRoom.tsx'
import { Trial } from './AirRoom.tsx'
import { asset, sky, portrait } from '../bell/art.ts'
import { partner, options, smithOn } from '../tide/design.ts'
import { graphic } from '../tide/art.ts'

function TaskArt({ line: { d }, id }: { line: Line; id: Node }) {
  if (id === 'visual') return <img className="pm-task-art" src={asset(sky(d.sky))} alt={options.sky[d.sky]} />
  if (id === 'cast')
    return (
      <div className="pm-task-art">
        <img src={asset(portrait(d.hero))} alt="主角" />
        <img src={asset(portrait(partner(d)))} alt={d.lines.sender} />
      </div>
    )
  if (id === 'quest' && smithOn(d))
    return (
      <div className="pm-task-art">
        <img src={graphic('tidesmith')} alt="铸铃师朱弦" />
      </div>
    )
  if (id === 'enemies')
    return (
      <div className="pm-task-art">
        <img src={graphic(d.foe === 'ray' ? 'tideray' : 'tidemoth')} alt="小怪" />
        <img src={asset('bellwhale')} alt="沉钟鲸" />
      </div>
    )
  return null
}
function Tasks({ line, open, node, lab, n, preview, write }: PlanningProps & { line: Line; node: Node }) {
  const { seeDraft, play } = useWorkshop()
  const stages = useStages()
  const list = graph(line.order)
  const item = list.find(x => x.id === node) || list[0]
  const id = item.id
  const category = nodeGroup(id)
  const target = description(line.d, id, line.order)
  const Symbol = nodeIcons[id]
  const status =
    id === 'producer' ? line.order.goal : id === 'build' ? line.q.title + ' · 等待白模、角色与音频' : target
  const prev = list.filter(x => item.needs.includes(x.id))
  const next = list.filter(x => x.needs.includes(id))
  return (
    <div className="pm-tasks">
      <div className="pm-task-detail">
        <div className="pm-task-name">
          <Symbol />
          <h2>{item.name}</h2>
          <span>{item.owner}</span>
        </div>
        <p>{item.purpose}</p>
        <TaskArt line={line} id={id} />
        {(category === 'box' || category === 'build') && (
          <LevelDetail stages={stages} white={category === 'box'} />
        )}
        {status !== item.purpose && <p className="pm-target">{status}</p>}
        {id === 'producer' && (
          <p>
            {line.order.audience} · {productionMode(line.q)}
          </p>
        )}
        {id === 'producer' && !!line.order.unmet.length && <p>待确定　{line.order.unmet.join('，')}</p>}
        {id === 'mix' && lab && (
          <p>
            选中 {letter(n)} · {lab.options[n].name}
          </p>
        )}
        {(['上游', '下游'] as const).map((label, i) => {
          const rel = i ? next : prev
          return rel.length ? (
            <div key={label} className="pm-needs">
              <strong>{label}</strong>
              <div>
                {rel.map(k => (
                  <button key={k.id} onClick={() => open(k.id)}>
                    {k.name}
                    <ChevronRight />
                  </button>
                ))}
              </div>
            </div>
          ) : null
        })}
        {id === 'rsi' && (
          <div className="pm-needs">
            <strong>回写</strong>
            <div>
              {(['mix', 'map', 'visual', 'narrative'] as const).map(k => (
                <button key={k} onClick={() => open(k)}>
                  {list.find(x => x.id === k)?.name}
                  <ChevronRight />
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="pm-task-actions">
          {category === 'design' && lab && (
            <Btn icon={<Play />} onClick={() => seeDraft({ kind: 'lab' })}>
              试玩 {letter(n)}
            </Btn>
          )}
          {category === 'box' && (
            <Btn onClick={() => play(levelStart(stages.lane, stages.segment, true))} icon={<Layers3 />}>
              试跑白模
            </Btn>
          )}
          {category === 'build' && (
            <>
              <Btn onClick={() => play(levelStart(stages.lane, stages.segment, false))} icon={<Play />}>
                试玩本段
              </Btn>
              <Btn icon={<Play />} onClick={() => preview()}>
                预演主线
              </Btn>
            </>
          )}
          {category === 'trial' && lab && (
            <Btn icon={<Columns2 />} onClick={() => seeDraft({ kind: 'parallel' })}>
              平行对照
            </Btn>
          )}
          {category === 'rsi' && lab && (
            <Btn icon={<GitBranch />} onClick={() => seeDraft({ kind: 'fun' })}>
              体验目标
            </Btn>
          )}
          <button className="pf-link" onClick={write}>
            调整想法
            <ArrowRight />
          </button>
        </div>
      </div>
      <div className="pm-index">
        <h3>
          任务分派 <span>共 {list.length} 个节点 · 立项后执行</span>
        </h3>
        {cards.map(pos => (
          <div key={pos} className="pm-index-row">
            <b>{nodeNames[pos]}</b>
            <div>
              {list
                .filter(x => group[pos].includes(x.id))
                .map(x => (
                  <button key={x.id} aria-pressed={x.id === id} onClick={() => open(x.id)}>
                    {x.id === id && <Check />}
                    {x.name}
                  </button>
                ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Ideas({ props, focus }: { props: PlanningProps; focus: DraftFocus }) {
  const { lab, test, n, working, explore, open, write } = props
  const { seeDraft } = useWorkshop()
  const stages = useStages()
  if (!lab)
    return (
      <div className="iv-empty">
        <p>
          {props.progress ||
            props.issue ||
            (props.classic ? '这条管线使用经典玩法组合，可在设计节点中逐一试玩。' : '还没有可试玩的方案。')}
        </p>
        {props.classic ? (
          <Btn onClick={() => open('mix')}>查看玩法组合</Btn>
        ) : (
          <Btn onClick={write}>继续描述</Btn>
        )}
      </div>
    )
  const sibling = n ? 0 : 1
  const names = hints(lab.options)
  const both = test.ready?.both
  const side = focus.kind === 'parallel'
  const sig = 'stats' in lab ? signature(lab.options[n]) : windID(lab.options[n])
  return (
    <div className={'iv-page iv-lab' + ('stats' in lab ? '' : ' iv-air')}>
      {both?.alternative && test.other && (
        <div className="pm-both">
          <DirectionPicker {...props} />
          <span>{openingRationale(both.lab, both.alternative)}</span>
        </div>
      )}
      <div className="iv-choice" role="group" aria-label="试玩草稿">
        {lab.options.map((o, i) => (
          <button key={i} aria-pressed={i === n} disabled={working} onClick={() => stages.select(i)}>
            <b>{letter(i)}</b>
            <span>
              <strong>{o.name}</strong>
              <small title={names[i]}>{names[i]}</small>
            </span>
          </button>
        ))}
      </div>
      <InputContrast key={focus.kind} list={lab.options} selected={n} expanded={side} />
      {side ? (
        <div className="pm-continue">
          <Btn icon={<Columns2 />} onClick={() => open('trial')}>
            查看推演任务
          </Btn>
          <Btn kind="primary" icon={<Play />} onClick={() => seeDraft({ kind: 'lab' })}>
            试玩 {letter(n)}
          </Btn>
        </div>
      ) : 'stats' in lab ? (
        <LabPlay
          key={focus.kind + sig}
          id={n}
          s={lab.options[n]}
          alternative={lab.options[sibling]}
          explore={explore}
          active={false}
          locked={false}
        />
      ) : (
        <Trial
          key={focus.kind + sig}
          id={n}
          move={lab.options[n]}
          other={lab.options[sibling]}
          explore={explore}
          active={false}
          locked={false}
        />
      )}
      <div className="iv-tools">
        <span>本机预演 · 立项前不保存项目，未调用模型。</span>
        <button className="iv-text" onClick={write}>
          调整想法 <ArrowRight />
        </button>
      </div>
    </div>
  )
}
export function PlanInspector(props: PlanningProps & { focus: DraftFocus }) {
  const { focus, line } = props
  const { seeDraft } = useWorkshop()
  const close = () => seeDraft()
  const back = useRef<HTMLButtonElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const tasks = focus.kind === 'tasks'
  const title = tasks
    ? '制作任务'
    : focus.kind === 'parallel'
      ? '平行推演'
      : focus.kind === 'fun'
        ? '体验目标'
        : '玩法试玩'
  useLayoutEffect(() => {
    const trigger = document.activeElement
    back.current?.focus({ preventScroll: true })
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])
  useLayoutEffect(() => {
    if (body.current) body.current.scrollTop = 0
  }, [focus])
  return (
    <div
      className="pm-layer"
      onKeyDownCapture={e => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation()
          e.preventDefault()
          close()
        }
      }}
    >
      <button className="pm-veil" tabIndex={-1} aria-label="收起详情" onClick={close} />
      <section className={'pm-inspector' + (tasks ? ' pm-narrow' : '')} role="region" aria-label={title}>
        <header className="pm-bar">
          <button className="pm-back" ref={back} aria-label="返回制作管线" onClick={close}>
            <ArrowLeft />
            返回管线
          </button>
          <b>{title}</b>
          <span>{props.blank ? '示例' : line?.q.title}</span>
          <IconBtn label="关闭详情" onClick={close}>
            <X />
          </IconBtn>
        </header>
        <div ref={body} className="pf-scroll pm-body">
          {line && focus.kind === 'tasks' ? (
            <Tasks {...props} line={line} node={focus.node} />
          ) : (
            <Ideas props={props} focus={focus} />
          )}
        </div>
      </section>
    </div>
  )
}
