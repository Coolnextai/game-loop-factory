import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  AudioLines,
  Boxes,
  Box,
  ChartNoAxesCombined,
  Check,
  ChevronRight,
  Clapperboard,
  Code2,
  Compass,
  Cpu,
  Flag,
  Gamepad2,
  History,
  Layers,
  MapPin,
  Maximize2,
  MessageSquareText,
  Mic2,
  Minimize2,
  Music2,
  Palette,
  PanelTop,
  Repeat2,
  Route,
  ScrollText,
  Ship,
  Split,
  Target,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { prototypes } from '../bench/fleet.ts'
import { labels, type Mechanic } from '../../../fleet/src/rules.ts'
import { edition, economical, current, type FleetProject } from './record.ts'
import './graph.css'

export const departments = {
  director: ['关卡策划', Route, '航线与节奏'],
  logic: ['玩法程序', Code2, '干扰与判定'],
  objects: ['舰艇角色', Ship, '分队与职责'],
  art: ['场景美术', Palette, '木星与港区'],
  animation: ['动作镜头', Clapperboard, '运动与视角'],
  tech: ['技术美术', Cpu, '光效与密度'],
  hud: ['界面交互', PanelTop, '航门与提示'],
  story: ['剧情分支', ScrollText, '救援与送信'],
  music: ['音乐音效', Music2, '配乐与警报'],
  speech: ['中文配音', Mic2, '舰桥与港口'],
} as const
export type Dept = keyof typeof departments
export type GraphAction =
  | Dept
  | 'idea'
  | 'request'
  | 'core'
  | 'parallel'
  | 'mechanism'
  | 'slice'
  | 'synthesis'
  | 'bench'
  | 'evolve'
  | 'cost'
  | 'production'
  | 'history'
  | 'port'
  | 'duel'
type Args = {
  project: FleetProject
  full: boolean
  stage: number
  setStage: (n: number) => void
  onNode: (n: GraphAction) => void
  onPlay: (m: Mechanic, white: boolean) => void
}
function WireLayer({ stage }: { stage: number }) {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    const svg = ref.current!,
      area = svg.parentElement!
    const draw = () => {
      const offset = area.getBoundingClientRect()
      if (!offset.width) return
      const places = new Map<string, { x: number; y: number; w: number; h: number }>()
      area.querySelectorAll<HTMLElement>('[data-step]').forEach(n => {
        const pos = n.getBoundingClientRect()
        places.set(n.dataset.step!, { x: pos.x - offset.x, y: pos.y - offset.y, w: pos.width, h: pos.height })
      })
      const paths: string[] = [],
        returning: string[] = []
      function join(a: string, b: string) {
        const l = places.get(a),
          r = places.get(b)
        if (!l || !r) return
        const x = l.x + l.w,
          y = l.y + 0.5 * l.h,
          x2 = r.x,
          y2 = r.y + 0.5 * r.h
        const m = x + (x2 - x) * 0.55
        paths.push(`M${x} ${y}C${m} ${y} ${m} ${y2} ${x2} ${y2}`)
      }
      function loop(a: string, b: string) {
        const l = places.get(a),
          r = places.get(b)
        if (!l || !r) return
        const x = l.x + 0.5 * l.w,
          x2 = r.x + 0.5 * r.w,
          y = l.y + l.h,
          y2 = r.y + r.h
        const bottom = Math.max(y, y2) + 10
        returning.push(`M${x} ${y}V${bottom - 5} q0 5 -5 5 H${x2 + 5} q-5 0 -5 -5 V${y2}`)
      }
      if (offset.width < 675) {
        function drop(a: string, b: string) {
          const l = places.get(a),
            r = places.get(b)
          if (!l || !r) return
          const x = l.x + l.w * 0.5,
            y = l.y + l.h,
            x2 = r.x + 0.5 * r.w,
            y2 = r.y
          const mid = (y + y2) * 0.5
          paths.push(`M${x} ${y}C${x} ${mid} ${x2} ${mid} ${x2} ${y2}`)
        }
        join('request', 'idea')
        for (const k of prototypes) {
          drop('idea', 'rule-' + k)
          drop('rule-' + k, 'white-' + k)
          drop('white-' + k, 'parallel')
        }
        join('parallel', 'mechanism')
        join('mechanism', 'core')
        loop('mechanism', 'parallel')
        const l = places.get('core'),
          r = places.get('slice')
        if (l && r) paths.push(`M${l.x + l.w * 0.5} ${l.y + l.h}V${r.y}`)
        drop('slice', 'top-begin')
        drop('slice', 'second')
        drop('tail', 'synthesis')
        drop('bottom-end', 'synthesis')
        join('synthesis', 'bench')
        join('bench', 'evolve')
        drop('evolve', 'cost')
        join('cost', 'production')
        loop('evolve', 'synthesis')
      } else {
        join('request', 'idea')
        for (const k of prototypes) {
          join('idea', 'rule-' + k)
          join('rule-' + k, 'white-' + k)
          join('white-' + k, 'parallel')
        }
        join('parallel', 'mechanism')
        join('mechanism', 'core')
        loop('mechanism', 'parallel')
        const l = places.get('core'),
          r = places.get('slice'),
          label = places.get('sliceLabel')
        if (l && r && label) {
          const x = l.x + 0.5 * l.w,
            x2 = r.x + r.w * 0.5,
            bottom = label.y + label.h - 4
          paths.push(`M${x} ${l.y + l.h}V${bottom - 7}q0 7 -7 7H${x2 + 7}q-7 0 -7 7V${r.y}`)
        }
        for (const part of ['top', 'bottom']) {
          join('slice', part + '-begin')
          join(part + '-end', 'synthesis')
        }
        join('synthesis', 'bench')
        join('bench', 'evolve')
        join('evolve', 'cost')
        join('cost', 'production')
        loop('evolve', 'synthesis')
      }
      svg.children[0].setAttribute('d', paths.join(' '))
      svg.children[1].setAttribute('d', returning.join(' '))
    }
    const observer = new ResizeObserver(draw)
    observer.observe(area)
    area.querySelectorAll('[data-step]').forEach(n => observer.observe(n))
    draw()
    return () => observer.disconnect()
  }, [stage])
  return (
    <svg ref={ref} className="bf-wires" aria-hidden="true">
      <path />
      <path strokeDasharray="4 4" />
    </svg>
  )
}
export function FleetGraph({ project: p, full, stage, setStage, onNode, onPlay }: Args) {
  const [wide, widen] = useState(false)
  const d = current(p),
    ver = 'V' + String(p.active + 1).padStart(2, '0')
  const key = edition(d),
    cost = p.costs?.find(x => x.run === key)
  const checked = !!p.reviews[key]?.evidence?.trim()
  const rsi = p.rounds.at(-1)?.id || 0
  const step = (
    key: GraphAction,
    Icon: LucideIcon,
    title: string,
    line: string,
    detail: string,
    extra?: ReactNode,
  ) => (
    <button
      data-step={key}
      type="button"
      className={'bf-block bf-' + key}
      onClick={() => onNode(key)}
      title={title + ' · ' + detail}
    >
      <span>
        <Icon />
        {title}
      </span>
      <small>{line}</small>
      {extra}
      <em>{detail}</em>
    </button>
  )
  const work = Object.entries(departments) as [Dept, (typeof departments)[Dept]][]
  return (
    <div className={'bw-graph bf-graph' + (wide ? ' bf-expanded' : '')} inert={full}>
      <div className="bf-head">
        <strong>
          <Workflow />
          制作管线
        </strong>
        <div className="bf-tabs" role="group" aria-label="管线阶段">
          {['全流程', '玩法原型', '内容制作'].map((l, i) => (
            <button key={l} aria-pressed={stage === i} onClick={() => setStage(i)}>
              {l}
            </button>
          ))}
        </div>
        <div className="bf-end">
          <button onClick={() => onNode('history')} title="制作记录">
            <History />
            {ver}
            <ChevronRight />
          </button>
          <button onClick={() => widen(x => !x)} aria-expanded={wide}>
            {wide ? <Minimize2 /> : <Maximize2 />}
            {wide ? '收起详情' : '展开管线'}
          </button>
        </div>
      </div>
      <div className="bf-scroll" key={stage}>
        <div className="bf-net">
          <WireLayer stage={stage} />
          {stage !== 2 && (
            <>
              <div className="bf-label">
                <span>01</span>玩法原型
                <i />
                玩法设计与行为验证
              </div>
              <div className="bf-row bf-proto">
                {step('request', MessageSquareText, '用户创意', p.q.title, '查看原始需求')}
                {step('idea', Compass, 'AI 制作人', '体验与假设', '分派玩法与目标')}
                <div className="bf-rules">
                  {prototypes.map((k, i) => (
                    <button
                      key={k}
                      data-step={'rule-' + k}
                      className={k === d.mechanic ? 'chosen' : ''}
                      onClick={() => onPlay(k, false)}
                      title={'玩法 ' + 'ABC'[i] + ' · ' + labels[k]}
                    >
                      <b>{'ABC'[i]}</b>
                      {labels[k]}
                      {k === d.mechanic && <Check />}
                    </button>
                  ))}
                </div>
                <div className="bf-rules bf-white">
                  {prototypes.map((k, i) => (
                    <button
                      key={k}
                      data-step={'white-' + k}
                      title={'试玩白模 ' + 'ABC'[i] + ' · ' + labels[k]}
                      onClick={() => onPlay(k, true)}
                    >
                      <Box />
                      白模 {'ABC'[i]}
                      <ArrowUpRight />
                    </button>
                  ))}
                </div>
                {step('parallel', Split, '平行试玩', '同航线对照', '独立、联动、回流')}
                {step(
                  'mechanism',
                  Repeat2,
                  '玩法 RSI',
                  rsi ? '第 ' + rsi + ' 轮' : '待推演',
                  '提案、复验与取舍',
                )}
                {step('core', Target, '核心玩法', labels[d.mechanic], '确认规则与难度')}
              </div>
            </>
          )}
          {stage !== 1 && (
            <>
              <div className="bf-label" data-step="sliceLabel">
                <span>02</span>垂直切片
                <i />
                内容制作与验收
              </div>
              <div className="bf-row bf-slice">
                {step(
                  'slice',
                  MapPin,
                  '代表关卡',
                  '品质目标',
                  d.duel ? '断列与撤离' : d.harbor ? '战役与回声港' : '舰队突围',
                )}
                <div className="bf-crew">
                  {work.map(([k, [name, Icon, detail]], i) => (
                    <button
                      key={k}
                      title={name + ' · ' + detail}
                      data-step={
                        i === 0
                          ? 'top-begin'
                          : i === 1
                            ? 'second'
                            : i === 8
                              ? 'tail'
                              : i === 4
                                ? 'top-end'
                                : i === 5
                                  ? 'bottom-begin'
                                  : i === 9
                                    ? 'bottom-end'
                                    : undefined
                      }
                      onClick={() => onNode(k)}
                    >
                      <Icon />
                      <span>{name}</span>
                      <em>
                        {d.duel
                          ? (
                              {
                                objects: '归航号与失联舱',
                                animation: '侧闪与折返',
                                speech: '舰桥与失联舱',
                                tech: '回波与碎片',
                                art: '舰体与星尘',
                                logic: '蓄能与联动',
                              } as Partial<Record<Dept, string>>
                            )[k] || detail
                          : detail}
                      </em>
                    </button>
                  ))}
                </div>
                <div
                  className={'bf-composite' + (d.duel && d.harbor ? ' bf-triple' : '')}
                  data-step="synthesis"
                >
                  <button onClick={() => onNode('synthesis')} title="章节试玩">
                    <Layers />
                    实机合成
                  </button>
                  {d.duel && (
                    <button onClick={() => onNode('duel')} title="驾驶归航号">
                      <Gamepad2 />
                      近舰交锋
                    </button>
                  )}
                  {(!d.duel || d.harbor) && (
                    <button onClick={() => onNode(d.harbor ? 'port' : 'synthesis')}>
                      <Gamepad2 />
                      {d.harbor ? '回声港' : d.story ? '战役' : '演练'}
                    </button>
                  )}
                </div>
                {step(
                  'bench',
                  ChartNoAxesCombined,
                  '质量 Bench',
                  checked ? '有人工记录' : '三项评测',
                  '可玩 · 视听 · 工程',
                )}
                {step('evolve', Repeat2, '内容 RSI', d.harbor ? '供电与接驳' : '比较切片', '保留失败样本')}
                {step(
                  'cost',
                  Boxes,
                  '同品质复做',
                  cost ? (economical(cost) ? '预算内' : cost.checked ? '超预算' : '待对齐品质') : '成本验证',
                  '记录两次制作',
                )}
                {step(
                  'production',
                  Flag,
                  '正式生产',
                  checked && cost && economical(cost) ? '核对结论' : '待验收',
                  '查看缺口并导出',
                )}
              </div>
            </>
          )}
          {wide && (
            <div className="bf-foot">
              <button onClick={() => onNode('core')}>
                <Gamepad2 />
                玩法设计 · {labels[d.mechanic]}
              </button>
              <button onClick={() => onNode('speech')}>
                <AudioLines />
                试听通讯
              </button>
              <button onClick={() => onNode('bench')}>
                <ChartNoAxesCombined />
                查看复验数据 <ChevronRight />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
