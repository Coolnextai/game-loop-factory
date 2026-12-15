import { useMemo, useState } from 'react'
import { ArrowRight, Play } from 'lucide-react'
import { bundle } from 'playfold:fleet'
import { Btn, Modal } from '../../components/ui.tsx'
import { current, edition, economical, type FleetProject, type Replication } from './record.ts'
import { tune } from './producer.ts'
import { departments, type Dept } from './FleetGraph.tsx'
import { CIRCUITS, circuitNote } from '../../../fleet/src/harbor.ts'
import { NAMES, target, type Spec } from '../../../fleet/src/rules.ts'
import radio from '../../../fleet/assets/radio.json'
import type { FleetStart } from '../../../fleet/src/runtime.js'

const tools: Record<Dept, [string, string, FleetStart]> = {
  director: ['航线生成器', '更换航线会重排来袭与航门，保留当前规则。', 'port'],
  logic: ['战役模拟器', '校时可以识别假航迹。开启反制后，可在临界时刻把一次突袭引向幻影。', 'handover'],
  objects: [
    '舰队编组',
    '五支编队共 2,000 艘。预撤一队可保住这队的剩余舰艇，同时降低后续的指令上限。',
    'handover',
  ],
  art: ['WebGL 场景', '同时调整木星轨道与环城港区的光照。', 'port'],
  animation: ['飞行摄影机', '选择进港时的初始视角。航行中按 C 随时切换。', 'port'],
  tech: ['实时渲染', '调整爆炸强度与城市建筑密度。设备负载过高时会降低渲染分辨率。', 'incident'],
  hud: ['航行仪表', '详细模式显示下一站的报价，精简模式只保留当前航门。', 'port'],
  story: ['战役脚本', '接触艇扫描、指挥选择和撤离去向会改变后续可用的资源。', 'chapters'],
  music: ['Web Audio', '战役与港区使用不同的配乐。在通讯播报期间，背景声会自动降低。', 'incident'],
  speech: ['Kokoro · 中文合成', '从游戏内嵌音轨试听。四种合成音色，原创通讯对白。', 'incident'],
}
const samples = [
  ['hsight', '接触艇'],
  ['hsilent', '指挥席'],
  ['hclock', '通信席'],
  ['hport', '港口值班员'],
] as const
function VoicePicker({ enabled, duel }: { enabled: boolean; duel?: boolean }) {
  const clips: readonly (readonly [keyof typeof radio, string])[] = duel
    ? [
        ['h8line', '归航号 · 通信席'],
        ['h8sight', '接触艇 · 观测席'],
        ['h8turn', '归航号 · 舰长'],
        ['h8other', '失联舱'],
        ['h8back', '后排 · 通信席'],
        ['h8window', '后排 · 舰长'],
        ['h8range', '借尾流 · 通信席'],
        ['h8eyes', '借尾流 · 观测席'],
        ['h8all', '归队 · 通信席'],
        ['h8alone', '归队 · 舰长'],
        ...(enabled ? samples : []),
      ]
    : enabled
      ? samples
      : ([
          ['sight', '接触艇'],
          ['relay', '指挥席'],
          ['clock', '通信席'],
        ] as const)
  const [index, choose] = useState(0)
  const key = (clips[index] || clips[0])[0]
  const src = useMemo(() => {
    const text = (bundle as { template: string }).template
    const line = text.split('data-call="' + key + '">')[1]?.split('</span>')[0]
    return line ? 'data:audio/mpeg;base64,' + line : undefined
  }, [key])
  return (
    <div className="bf-voice">
      <label>
        试听角色
        <select value={index} onChange={e => choose(+e.target.value)}>
          {clips.map(([k, name], i) => (
            <option value={i} key={k}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p>“{radio[key][1]}”</p>
      <audio key={key} src={src} controls preload="metadata" aria-label="试听中文对白" />
    </div>
  )
}
export function Workshop({
  job,
  p,
  close,
  apply,
  preview,
}: {
  job: Dept
  p: FleetProject
  close: () => void
  apply: (d: Spec, note: string) => void
  preview: (k: FleetStart) => void
}) {
  const d = current(p)
  const [draft, edit] = useState(d)
  const [phrase, describe] = useState('')
  const [name] = departments[job]
  const [engine, fallback, clip] = tools[job]
  const hint = d.duel
    ? (
        {
          logic: '近舰交锋的难度会改变船体耐久、碎片速度与反应时间。校时规则用于后续舰队指挥。',
          art: '光照会同时改变归航号装甲的反光、尘埃、岩群和远景。',
          animation: '完美回波、极限侧闪和破障会短暂慢放。可切回实时速度，操舰时按 C 检视舰体。',
          tech: '调节破障粒子、辉光、岩屑与星尘密度，保留水滴路径和交会提示。',
          hud: '精简模式保留告警和状态环，操舰时按 H 切换。回声港也会隐藏下一站预告。',
          story: '首次接触水滴后，归航号的救援和航迹记录会影响下一章。',
        } as Partial<Record<Dept, string>>
      )[job] || fallback
    : fallback
  const cfg = tune(draft, phrase)
  const changed = edition(cfg) !== edition(d)
  const set = (s: Partial<Spec>) => edit({ ...draft, ...s })
  const field = (label: string, options: string[], value: number, change: (i: number) => void) => (
    <label>
      {label}
      <select value={value} onChange={e => change(+e.target.value)}>
        {options.map((o, i) => (
          <option key={o} value={i}>
            {o}
          </option>
        ))}
      </select>
    </label>
  )
  const grid = draft.grid ?? 'standard'
  const test =
    d.duel && ['logic', 'animation', 'tech', 'speech', 'story', 'art', 'hud'].includes(job)
      ? 'duel'
      : !d.story
        ? 'play'
        : clip === 'port' && !d.harbor
          ? 'contact'
          : clip
  const place = {
    director: '换一条航线，节奏慢一点',
    logic: '开启反制智子',
    objects: '开启编队预撤',
    art: '改用冰蓝色调',
    animation: '改成座舱视角',
    tech: '减少特效',
    hud: '精简提示',
    story: '加入回声港',
    music: '音乐小一点',
    speech: '仅字幕',
  }[job]
  return (
    <Modal
      title={name}
      dismiss={close}
      width={468}
      footer={
        <>
          <Btn icon={<Play />} onClick={() => preview(test)}>
            看当前版本
          </Btn>
          <Btn
            kind="primary"
            disabled={!changed}
            onClick={() => apply(cfg, name + ' · ' + (phrase.trim() || '调整制作参数'))}
          >
            合成新版本
          </Btn>
        </>
      }
    >
      <div className="bw-form bf-tool">
        <div className="bf-engine">{engine}</div>
        <p>{hint}</p>
        {job === 'director' && (
          <>
            <div className="bf-seed">
              航线 {draft.seed}
              <Btn onClick={() => edit(tune(draft, '换条航线'))}>换条航线</Btn>
            </div>
            {draft.harbor && (
              <>
                {field('供电规则', Object.values(CIRCUITS), Object.keys(CIRCUITS).indexOf(grid), i =>
                  set({ grid: Object.keys(CIRCUITS)[i] as Spec['grid'] }),
                )}
                <p>{circuitNote[grid]}</p>
              </>
            )}
          </>
        )}
        {job === 'logic' &&
          draft.duel &&
          field('操舰与战役难度', ['标准', '绝境'], +draft.hard, i => set({ hard: !!i }))}
        {job === 'logic' &&
          field('应对干扰', ['普通校时', '反制智子'], +!!draft.counter, i => set({ counter: !!i }))}
        {job === 'objects' && (
          <>
            {field('舰桥调度', ['关闭', '每四波分配一次回响'], Number(!!draft.logistics), i =>
              set({ logistics: !!i }),
            )}
            <div className="bf-fleet">
              {NAMES.map((n, i) => (
                <span key={n}>
                  {i + 1}　{n}
                </span>
              ))}
            </div>
            {field(
              '撤离协议',
              ['基础撤离', '扫描与预撤', '预撤与折返追击'],
              draft.deep ? (draft.pursuit ? 2 : 1) : 0,
              i => set({ story: true, deep: i > 0, pursuit: i === 2 }),
            )}
          </>
        )}
        {job === 'art' &&
          field(
            '光照',
            ['木星暖光', '冰蓝色调', '暗面背光'],
            ['amber', 'ice', 'eclipse'].indexOf(draft.light),
            i => set({ light: (['amber', 'ice', 'eclipse'] as const)[i] }),
          )}
        {job === 'animation' &&
          draft.duel &&
          field('近舰交锋', ['关键动作慢放', '实时速度'], Number(!!draft.realTime), i =>
            set({ realTime: !!i }),
          )}
        {job === 'animation' &&
          field('进港镜头', ['舷外跟拍', '座舱视角'], Number(!!draft.cockpit), i =>
            set({ cockpit: !!i, harbor: true, story: true }),
          )}
        {job === 'tech' && (
          <label>
            特效与场景密度<span>{Math.round(100 * draft.activity)}%</span>
            <input
              type="range"
              min=".2"
              max="1.6"
              step=".05"
              value={draft.activity}
              onChange={e => set({ activity: +e.target.value })}
            />
          </label>
        )}
        {job === 'hud' &&
          field(
            draft.duel ? '战役提示' : '航站预告',
            draft.duel ? ['完整提示', '精简提示'] : ['显示下一站', '仅当前站'],
            Number(!!draft.concise),
            i => set(draft.duel ? { concise: !!i } : { concise: !!i, harbor: true, story: true }),
          )}
        {job === 'story' && (
          <>
            {field(
              '内容范围',
              ['指挥演练', '三章战役', '战役与战后推演'],
              draft.harbor ? 2 : draft.story ? 1 : 0,
              i =>
                set({ story: i > 0, deep: i > 0 && draft.deep, harbor: i === 2, duel: i > 0 && draft.duel }),
            )}
            <p>
              {cfg.duel ? '归航号接回救生舱可补充回响，读取航迹可增加校时机会。' : ''}撤离目标 {target(cfg)}{' '}
              艘。
              {cfg.harbor ? '救援线侧重接人，记录线侧重送信。' : '可随时回到章节选择。'}
            </p>
          </>
        )}
        {['logic', 'story'].includes(job) &&
          field('水滴转向后', ['直接接管舰队', '驾驶归航号 · 近舰交锋'], Number(!!draft.duel), i =>
            set({ duel: !!i, story: i ? true : draft.story }),
          )}
        {job === 'music' && (
          <label>
            总音量<span>{Math.round(100 * draft.gain)}%</span>
            <input
              type="range"
              step=".05"
              min="0"
              max="1"
              value={draft.gain}
              onChange={e => set({ gain: +e.target.value })}
            />
          </label>
        )}
        {job === 'speech' && (
          <>
            <VoicePicker enabled={!!draft.harbor} duel={draft.duel} />
            {field('启动默认', ['仅字幕', '中文配音与字幕'], Number(draft.voice !== false), i =>
              set({ voice: !!i }),
            )}
          </>
        )}
        <label>
          想改哪里
          <input placeholder={place} maxLength={80} value={phrase} onChange={e => describe(e.target.value)} />
        </label>
        {phrase && !changed && <p>当前指令没有改变设置，可直接调整上面的选项。</p>}
      </div>
    </Modal>
  )
}
export function Costs({
  p,
  close,
  save,
}: {
  p: FleetProject
  close: () => void
  save: (c: Replication) => void
}) {
  const run = edition(current(p))
  const last = p.costs?.find(x => x.run === run)
  const [x, set] = useState<Replication>(
    last ?? { run, budget: 0, first: 0, repeat: 0, hours: 0, hoursRepeat: 0, note: '', checked: false },
  )
  const fields = [
    ['budget', '单段预算'],
    ['first', '首段成本'],
    ['repeat', '复做成本'],
    ['hours', '首段工时'],
    ['hoursRepeat', '复做工时'],
  ] as const
  const valid = fields.every(([k]) => x[k] > 0 && x[k] <= 1e9) && x.note.trim().length > 0
  return (
    <Modal
      title="同品质复做 · 成本验证"
      dismiss={close}
      width={468}
      footer={
        <>
          <Btn onClick={close}>取消</Btn>
          <Btn kind="primary" disabled={!valid} icon={<ArrowRight />} onClick={() => save(x)}>
            保存实测
          </Btn>
        </>
      }
    >
      <div className="bw-form bf-costs">
        <p>同一版本、同一币种，按两个同类片段的实际用量填写。复做成本含返工，不计首次制作的工具投入。</p>
        <label>
          片段与计价单位
          <input
            value={x.note}
            maxLength={300}
            placeholder="填写两段内容、币种与验收依据"
            onChange={e => set({ ...x, note: e.target.value })}
          />
        </label>
        {fields.map(([k, label]) => (
          <label key={k}>
            {label}
            <input
              type="number"
              min=".01"
              step="any"
              value={x[k] || ''}
              onChange={e => set({ ...x, [k]: +e.target.value })}
            />
          </label>
        ))}
        <label>
          两个片段已按同一质量标准验收
          <input
            type="checkbox"
            checked={x.checked}
            onChange={e => set({ ...x, checked: e.target.checked })}
          />
        </label>
        <p>
          {valid
            ? economical(x)
              ? '按填写记录，复做在预算内。'
              : x.checked
                ? '本次复做超出预算。'
                : '需先确认两个片段的质量。'
            : '尚未完成复做验证。'}
        </p>
      </div>
    </Modal>
  )
}
