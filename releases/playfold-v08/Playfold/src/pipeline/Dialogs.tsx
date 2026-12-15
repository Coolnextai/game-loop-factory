import { applyPlan } from './production.ts'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Clapperboard,
  Cloud,
  Download,
  FileText,
  FolderOpen,
  GitBranch,
  Import,
  ListChecks,
  LoaderCircle,
  Plus,
  Settings2,
  SlidersHorizontal,
  CheckCircle2,
  History,
  Play,
  Gamepad2,
  PackageOpen,
  Database,
  BookOpen,
  ChartNoAxesCombined,
  TriangleAlert,
} from 'lucide-react'
import { Modal, Btn, message } from '../components/ui.tsx'
import { useStudio } from '../studio.tsx'
import { api } from '../storage.ts'
import { modes, ver, uid, type Mode } from '../canvas/flow.ts'
import { modeIcon } from '../canvas/context.tsx'
import { portrait, asset } from '../bell/art.ts'
import { assignments } from './assignments.ts'
import { axes, playbooks, verbs, axisList } from '../tide/design.ts'
import {
  type Request,
  type Order,
  checkOrder,
  checkRequest,
  direction,
  starts,
  defaultRequest,
  localOrder,
  briefIntent,
  graph,
} from './plan.ts'
import { changeMode } from './conversation.ts'
import { start, createLine, head, num, dirty, gate, ready } from './line.ts'
import { useWorkshop, nodeIcons, type Dialog } from './context.tsx'
import { key as fleetKey, FORMAT as fleetFormat, checkFleetProject } from './fleet/record.ts'
import { insert as insertFleet, newId as fleetId } from './fleet/producer.ts'
import { Orbit as FleetIcon } from 'lucide-react'
import { wantsVoyage } from '../tide/voyage.ts'
import { commissioned, letter } from './producer.ts'
import { rememberOther } from './directions.ts'
import { importLine } from './check.ts'
import { formats, release, type Format } from './release.ts'
import { Action, example, spire, wind, voyage } from './Studio.tsx'
const details: Record<Mode, string> = {
  auto: '说出创意即可。制作人安排玩法、内容、白模和实机，自动复验后保留有证据的改动。',
  director: '制作人安排制作。玩法组合、白模和候选版由你确认。',
  pro: '在画布上连接任务、编辑规则并锁定字段。可以单独执行节点，自己决定合成与复验时间。',
}
function ModePicker({
  mode,
  pick,
  disabled = false,
}: {
  mode: Mode
  pick: (m: Mode) => void
  disabled?: boolean
}) {
  return (
    <div className="pf-modepick">
      <div>
        {(Object.keys(modes) as Mode[]).map(k => {
          const I = modeIcon[k]
          return (
            <button key={k} disabled={disabled} aria-pressed={k === mode} onClick={() => pick(k)}>
              <I />
              {modes[k]}
            </button>
          )
        })}
      </div>
      <p>{details[mode]}</p>
    </div>
  )
}
function Create() {
  const { defaults: initial, parameters, insert, dialog } = useWorkshop()
  const defaults = parameters?.request || initial
  const { settings } = useStudio()
  const [q, set] = useState<Request>({
    ...defaultRequest,
    ...defaults,
    title: defaults?.title || '',
    brief: defaults?.brief || '',
  })
  const [error, setError] = useState(''),
    [busy, startWork] = useState(false),
    [extra, show] = useState(false)
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])
  const patch = (x: Partial<Request>) => set(a => ({ ...a, ...x }))
  const request = { ...q, title: q.title.trim() || '云海新章', brief: q.brief.trim() || defaultRequest.brief }
  const note = localOrder(request)
  const selected =
    settings.model === 'local' && parameters?.lab && request.brief === parameters.request.brief
      ? parameters
      : undefined
  const choose = (v: (typeof verbs)[number]) => {
    const listed = q.branches || note.rank
    const selected = listed.includes(v)
    const branches = selected ? listed.filter(k => v !== k) : [...listed, v]
    if (!branches.length) return
    patch({ branches, count: branches.length, first: q.first === v && selected ? 'auto' : q.first })
  }
  const go = async () => {
    if (busy) return
    setError('')
    startWork(true)
    const token = new AbortController()
    ctrl.current = token
    try {
      checkRequest(request)
      let order: Order = note
      if (settings.model === 'astra') {
        const result = await api(
          'produce',
          'POST',
          { request: uid(), task: { kind: 'tide', q: request }, budget: settings.budget },
          token.signal,
          settings.token ? { 'X-Playfold-Key': settings.token } : undefined,
        )
        if (token.signal.aborted) return
        order = result.order
        checkOrder(order, request)
      }
      const project = selected?.lab
        ? rememberOther(commissioned(request, selected.lab, order, undefined, Date.now(), selected.n), {
            lab: selected.lab,
            alternative: selected.other,
          })
        : wantsVoyage(request.brief)
          ? commissioned(
              request,
              undefined,
              order,
              undefined,
              Date.now(),
              request.brief === parameters?.request.brief ? parameters.n : 0,
            )
          : start(createLine(request, { ...order, workflow: 'staged' }))
      insert(
        applyPlan(parameters?.layout ? { ...project, layout: parameters.layout } : project, parameters?.book),
      )
    } catch (e) {
      if (!token.signal.aborted) setError(message(e))
    } finally {
      if (!token.signal.aborted) startWork(false)
    }
  }
  const I = modeIcon[q.mode]
  return (
    <Modal
      title="新建需求"
      icon={<Plus />}
      width={648}
      dismiss={() => dialog()}
      footer={
        <>
          <span className="pf-modelnote">
            {settings.model === 'local' ? '本地规则 · 无需密钥' : 'Astra 提案 · 调用一次'}
          </span>
          <Btn onClick={() => dialog()}>取消</Btn>
          <Btn kind="primary" icon={<I />} loading={busy} onClick={go}>
            {q.mode === 'auto' ? '立项并自动制作' : q.mode === 'director' ? '立项并生成原型' : '建立制作计划'}
          </Btn>
        </>
      }
    >
      <div className="pf-fields">
        <div className="pf-template">
          <img src={asset(portrait(note.design.hero))} alt="" />
          <div>
            <b>二次元动作冒险</b>
            <small>
              {selected?.lab
                ? '沿用 ' + letter(selected.n) + ' · ' + selected.lab.options[selected.n].name
                : parameters?.lab
                  ? '将根据这些参数另建主线，不带入预演规则'
                  : '云海场景 · 原创角色 · 4 种可组合的核心玩法'}
            </small>
          </div>
        </div>
        <label className="pf-field">
          项目名称
          <input
            placeholder="云海新章"
            value={q.title}
            maxLength={38}
            disabled={busy}
            onChange={e => patch({ title: e.target.value })}
          />
        </label>
        <label className="pf-field">
          想做一款什么游戏？
          <textarea
            data-focus
            placeholder={defaultRequest.brief}
            disabled={busy}
            rows={3}
            maxLength={600}
            value={q.brief}
            onChange={e => {
              const brief = e.target.value
              const { requested, negative } = briefIntent(brief)
              const count = q.branches
                ? q.count
                : requested || Math.min(q.count, Math.max(1, 4 - negative.length))
              patch({ brief, count })
            }}
          />
        </label>
        <div className="pf-examples">
          {starts.map(([title, brief]) => (
            <button
              disabled={busy}
              key={title}
              onClick={() => patch({ brief, first: 'auto', count: 4, branches: undefined })}
            >
              {title}
            </button>
          ))}
        </div>
        <div className="pf-formrow">
          <div className="pf-field">
            <span>并行玩法原型</span>
            <div className="pf-number">
              {[1, 2, 3, 4].map(n => (
                <button
                  key={n}
                  disabled={busy}
                  aria-pressed={q.count === n}
                  onClick={() => patch({ count: n, branches: undefined })}
                >
                  {n} 套
                </button>
              ))}
            </div>
          </div>
          <label className="pf-field">
            组合方式
            <select
              disabled={busy || q.count === 1}
              value={q.count === 1 ? 'main' : q.mix}
              onChange={e => patch({ mix: e.target.value as Request['mix'] })}
            >
              {Object.entries(direction).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="pf-suggest">
          <button onClick={() => show(!extra)} aria-expanded={extra}>
            <span>
              <GitBranch />
              {settings.model === 'local' || q.branches
                ? note.rank.map(k => playbooks[k].short).join(' / ')
                : '由模型规划分支'}
            </span>
            <b>
              选择玩法
              <ChevronRight />
            </b>
          </button>
          {extra && (
            <>
              <div className="pf-subhead pf-manual-head">
                <b>手选需要制作的原型</b>
                <button
                  className="pf-link"
                  disabled={busy}
                  onClick={() => patch({ branches: undefined, first: 'auto' })}
                >
                  制作人推荐
                </button>
              </div>
              <div className="pf-number pf-choose-verbs">
                {verbs.map(v => (
                  <button
                    key={v}
                    disabled={busy || (note.rank.includes(v) && note.rank.length === 1)}
                    aria-pressed={note.rank.includes(v)}
                    onClick={() => choose(v)}
                  >
                    {note.rank.includes(v) && <Check />}
                    {playbooks[v].name}
                  </button>
                ))}
              </div>
              <div className="pf-formrow">
                <label>
                  主玩法
                  <select
                    disabled={busy}
                    value={q.first}
                    onChange={e => patch({ first: e.target.value as Request['first'] })}
                  >
                    <option value="auto">制作人推荐</option>
                    {(q.branches || verbs).map(v => (
                      <option key={v} value={v}>
                        {playbooks[v].name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  首轮优先
                  <select
                    disabled={busy}
                    value={q.focus}
                    onChange={e => patch({ focus: e.target.value as Request['focus'] })}
                  >
                    <option value="auto">从需求提取</option>
                    {axisList.map(k => (
                      <option key={k} value={k}>
                        {axes[k]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
        </div>
        {settings.model === 'local' && note.unmet.length > 0 && (
          <div className="pf-warning">
            <TriangleAlert />
            <span>已标记到待补充清单　{note.unmet.join('、')}</span>
          </div>
        )}
        <div className="pf-field">
          创作模式
          <ModePicker mode={q.mode} pick={mode => patch({ mode })} disabled={busy} />
        </div>
        {q.mode === 'auto' && (
          <label className="pf-round-select">
            自动进化上限
            <select value={q.rounds} onChange={e => patch({ rounds: +e.target.value })}>
              {[1, 2, 3, 4, 5, 6].map(n => (
                <option key={n} value={n}>
                  {n} 轮
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="pf-fault" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
function OrderDialog() {
  const { p, dialog, fresh, d, inspect, reviewRound } = useWorkshop()
  const o = p.order
  const info = assignments(p, d)
  return (
    <Modal
      title="制作人立项"
      icon={<Clapperboard />}
      dismiss={() => dialog()}
      width={752}
      footer={
        <>
          <Btn onClick={() => fresh(p.q)} icon={<GitBranch />}>
            按此需求新建
          </Btn>
          <Btn kind="primary" icon={<ListChecks />} onClick={() => dialog('tasks')}>
            查看任务分派
          </Btn>
        </>
      }
    >
      <div className="pf-fields pf-out">
        <div className="pf-callout">
          <strong>{p.q.title}</strong>
          <p>{p.q.brief}</p>
        </div>
        <div className="pf-dl">
          <span>来源</span>
          <p>
            {o.source === 'local' ? '本地规则编排 · 未调用外部模型' : 'Astra 结构化立项 · 本地编排与验证'}
          </p>
          <span>目标玩家</span>
          <p>{o.audience}</p>
          <span>体验目标</span>
          <p>{o.goal}</p>
          <span>立项范围</span>
          <p>{o.scope}</p>
          <span>当前组合</span>
          <p className="pf-live-mix">
            <b>{info.title}</b>
            {info.current}
          </p>
          <span>优先复验</span>
          <p>{axes[o.focus]}</p>
        </div>
        <div>
          <div className="pf-routing-head">
            <b>主游戏设计师的验证问题</b>
            <small>立项 → {info.title}</small>
          </div>
          <div className="pf-routing">
            {info.rows.map(({ v, label, changed, evidence }) => (
              <div key={v} data-verb={v}>
                <button onClick={() => inspect(v)}>
                  <div>
                    <strong>
                      {playbooks[v].name}
                      <span className={changed ? 'pf-role-changed' : ''}>{label}</span>
                    </strong>
                    <small>{o.hypotheses[v]}</small>
                  </div>
                  {!evidence && <ChevronRight />}
                </button>
                {evidence && (
                  <button
                    className="pf-link"
                    onClick={() => reviewRound(evidence.round, evidence.axis, evidence.pick)}
                    aria-label={'查看' + playbooks[v].name + '第 ' + evidence.round + ' 轮复验'}
                  >
                    第 {evidence.round} 轮 · {evidence.version} <ArrowUpRight />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="pf-dl">
          <span>先验白模</span>
          <p>
            {d.story === 'letter'
              ? '确认主线每段能通过，检查重复按一个键能否通关。'
              : '让救援和直达路线跑通，排除单键解和跳不过去的断桥。'}
          </p>
          <span>再验实机</span>
          <p>检查角色与落点、分支事件、预警与背景分离。动画手感、画面偏好和叙事吸引力需要真人复玩。</p>
        </div>
        <div className="pf-callout">
          <strong>待补充与边界</strong>
          <p>
            {o.unmet.join('、') || '未匹配到明确超出范围的关键词。'}{' '}
            当前使用横版动作规则与项目内素材。超出原型库的要求不会自动实现。
          </p>
        </div>
      </div>
    </Modal>
  )
}
function Queue({ logs }: { logs: boolean }) {
  const { p, live, done, dialog, inspect, update, rewind } = useWorkshop()
  const nodes = graph(p.order),
    available = ready(p)
  const gateId = gate(p)
  return (
    <Modal
      title={logs ? '制作记录' : '任务分派'}
      icon={logs ? <History /> : <ListChecks />}
      dismiss={() => dialog()}
      width={765}
      footer={
        <>
          {!p.job && p.events.some(e => e.stage) && (
            <Btn kind="tint" onClick={rewind} icon={<Play />}>
              回看制作
            </Btn>
          )}
          <Btn onClick={() => dialog(logs ? 'tasks' : 'logs')}>{logs ? '任务分派' : '制作记录'}</Btn>
          <Action />
        </>
      }
    >
      <div className="pf-fields">
        <div className="pf-callout">
          <strong>{live?.status || p.stopped || p.issue || '制作人按依赖关系安排工作'}</strong>
          <p>
            {Object.keys(done).length} / {nodes.length} 项交付　
            {p.job
              ? '离开这个窗口后任务会继续。'
              : logs
                ? '按新到旧排列，选择记录查看当前节点。'
                : '点开任一项查看内容。专业模式可以执行已就绪的节点。'}
          </p>
        </div>
        <div className="pf-rows">
          {logs ? (
            p.events.length ? (
              p.events.map((e, i) => (
                <button key={i} onClick={() => inspect(e.nodes[0])}>
                  <small>{e.version ? ver(e.version) : '立项'}</small>
                  <div>
                    <strong>{e.name}</strong>
                    <small>{e.detail}</small>
                  </div>
                  <ArrowUpRight />
                </button>
              ))
            ) : (
              <p>还没有交付记录。</p>
            )
          ) : (
            nodes.map(t => {
              const I = nodeIcons[t.id],
                item = done[t.id],
                working = live?.nodes.includes(t.id),
                now = available.some(x => x.id === t.id)
              const needs = t.needs.map(k => nodes.find(x => x.id === k)?.name).join('、')
              return (
                <div className="pf-task" key={t.id}>
                  <button onClick={() => inspect(t.id)}>
                    <I />
                    <div>
                      <strong>
                        {t.name}　<em>{t.owner}</em>
                      </strong>
                      <small>{item?.text || t.purpose}</small>
                      <small>上游　{needs || '用户需求'}</small>
                    </div>
                  </button>
                  {p.q.mode === 'pro' && !p.job && now ? (
                    <Btn
                      kind="tint"
                      icon={<Play />}
                      onClick={() =>
                        update(x =>
                          start(x, t.id === 'rsi' ? { kind: 'study' } : { kind: 'one', node: t.id }),
                        )
                      }
                    >
                      执行
                    </Btn>
                  ) : (
                    <span>
                      {working ? <LoaderCircle className="spin" /> : item ? <CheckCircle2 /> : null}
                      {working
                        ? '执行中'
                        : item
                          ? gateId === t.id
                            ? '待确认'
                            : '已交付'
                          : now
                            ? '已就绪'
                            : '等待'}
                    </span>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </Modal>
  )
}
function ModeDialog() {
  const { dialog, p, update } = useWorkshop()
  const [mode, pick] = useState(p.q.mode)
  return (
    <Modal
      title="创作模式"
      icon={<SlidersHorizontal />}
      width={564}
      dismiss={() => dialog()}
      footer={
        <>
          <Btn onClick={() => dialog()}>取消</Btn>
          <Btn
            disabled={!!p.job}
            kind="primary"
            onClick={() => {
              if (update(b => changeMode(b, mode))) dialog()
            }}
          >
            使用此模式
          </Btn>
        </>
      }
    >
      <div className="pf-rows pf-modes">
        {(Object.keys(modes) as Mode[]).map(k => {
          const I = modeIcon[k]
          return (
            <button key={k} onClick={() => pick(k)} aria-pressed={k === mode} disabled={!!p.job}>
              <I />
              <div>
                <strong>{modes[k]}</strong>
                <p>{details[k]}</p>
              </div>
              {mode === k && <Check />}
            </button>
          )
        })}
        {p.job && <p>请先暂停制作，再切换模式。</p>}
      </div>
    </Modal>
  )
}
import { ModelSettings } from './MediaBench.tsx'
function Options() {
  const { dialog, p, update } = useWorkshop()
  const { settings, configure, boot } = useStudio()
  const [rounds, set] = useState(p.q.rounds)
  const [cfg, edit] = useState(settings)
  const ext = cfg.model === 'astra'
  return (
    <Modal
      title="制作设置"
      icon={<Settings2 />}
      width={560}
      dismiss={() => dialog()}
      footer={
        <>
          <Btn onClick={() => dialog()}>取消</Btn>
          <Btn
            kind="primary"
            disabled={ext && ((!cfg.token.trim() && !boot.connected) || boot.mode !== 'SQLite')}
            onClick={() => {
              if (rounds !== p.q.rounds && !update(x => ({ ...x, q: { ...x.q, rounds } }))) return
              configure({ ...cfg, token: ext ? cfg.token.trim() : '' })
              dialog()
            }}
          >
            保存设置
          </Btn>
        </>
      }
    >
      <div className="pf-fields">
        <b>立项来源</b>
        <div className="pf-number">
          <button aria-pressed={!ext} onClick={() => edit({ ...cfg, model: 'local' })}>
            本地规则
          </button>
          <button
            aria-pressed={ext}
            disabled={boot.mode !== 'SQLite'}
            onClick={() => edit({ ...cfg, model: 'astra' })}
          >
            {boot.producer && boot.producer !== 'gpt-6.3-astra' ? '在线模型' : 'Astra 6.3'}
          </button>
        </div>
        {ext ? (
          <>
            <p>
              {boot.producer} ·
              立项或请求新规则时发送需求、玩法库及输出约束，费用按模型服务计收。推演与选版在本机完成。
            </p>
            <label className="pf-field">
              API 密钥
              <input
                type="password"
                autoComplete="off"
                placeholder={boot.connected ? '已经配置服务端密钥，可以留空' : '只在页面内存中使用'}
                value={cfg.token}
                onChange={e => edit({ ...cfg, token: e.target.value })}
              />
            </label>
            <label className="pf-field">
              输出上限　{cfg.budget} tokens
              <input
                type="range"
                min="800"
                max="4500"
                step="100"
                value={cfg.budget}
                onChange={e => edit({ ...cfg, budget: +e.target.value })}
              />
            </label>
          </>
        ) : (
          <p>
            制作人在本地解析需求，用规则搜索玩法，编排剧情和美术。
            {boot.mode === 'SQLite' ? '模型设置仅对随后提交的需求生效。' : '用本机服务版可连接模型。'}
          </p>
        )}
        <ModelSettings choices={cfg.media} edit={media => edit({ ...cfg, media })} />
        <label className="pf-field">
          本项目自动轮数上限
          <select value={rounds} disabled={!!p.job} onChange={e => set(+e.target.value)}>
            {[1, 2, 3, 4, 5, 6].map(n => (
              <option key={n} value={n}>
                {n} 轮
              </option>
            ))}
          </select>
        </label>
        <p>
          未通过复验的候选会被保留在记录中。制作人可继续检查其他环节，遇到原通关输入失效或到达上限时停止。
        </p>
        <div className="pf-rows">
          <button onClick={() => dialog('storage')}>
            <Database />
            存储与恢复
            <ChevronRight />
          </button>
          <button onClick={() => dialog('tasks')}>
            <ListChecks />
            任务分派
            <ChevronRight />
          </button>
          <button onClick={() => dialog('projects')}>
            <Import />
            打开或导入项目
            <ChevronRight />
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Projects() {
  const { p, fresh, dialog, insert } = useWorkshop()
  const { w, canvas, pipeline, toast, workspace } = useStudio()
  const input = useRef<HTMLInputElement>(null)
  async function read(file: File) {
    try {
      if (file.size > 16000000) throw Error('文件过大。')
      const raw = JSON.parse(await file.text())
      if (raw?.schema === fleetFormat) {
        checkFleetProject(raw)
        const loaded = {...raw,id:fleetId()}
        workspace(space => insertFleet(space, loaded))
        dialog()
        pipeline(loaded.id)
        return
      }
      insert(importLine(raw))
    } catch (e) {
      toast(message(e))
    }
  }
  return (
    <Modal
      title="切换项目"
      icon={<FolderOpen />}
      width={580}
      dismiss={() => dialog()}
      footer={
        <>
          <Btn icon={<Import />} onClick={() => input.current?.click()}>
            导入多玩法项目
          </Btn>
          <Btn icon={<Plus />} kind="primary" onClick={() => fresh()}>
            新建需求
          </Btn>
        </>
      }
    >
      <input
        ref={input}
        type="file"
        hidden
        accept=".playfold,.json"
        onChange={e => {
          const f = e.currentTarget.files?.[0]
          if (f) void read(f)
          e.target.value = ''
        }}
      />
      <div className="pf-fields">
        <b>多玩法制作</b>
        <div className="pf-rows">
          {[...(w.fleet?.projects || []), ...(w.fleet?.projects.length ? [] : [{id:fleetKey,q:{title:'末日战役'},versions:[]}])].map(x=>
            <button key={x.id} onClick={()=>{dialog(); pipeline(x.id)}}>
              <FleetIcon style={{width:35,height:35,color:'#6b52d8',marginRight:6}}/>
              <div><strong>{x.q.title}</strong><small>3D 舰队对抗 · 3 套原型 · {x.versions.length?x.versions.length+' 个版本':'内置样板'}</small></div>
              <ChevronRight/>
            </button>
          )}
          {[spire, wind, example, voyage, ...(w.pipeline?.projects || [])].map(x => (
            <button
              key={x.id}
              onClick={() => {
                dialog()
                if (x !== p)
                  pipeline(
                    x === voyage
                      ? 'voyage'
                      : x === wind
                        ? 'wind'
                        : x === spire
                          ? 'spire'
                          : x === example
                            ? 'tide'
                            : x.id,
                  )
              }}
            >
              <img src={asset(portrait(x.d.hero))} alt="" />
              <div>
                <strong>{x.q.title}</strong>
                <small>
                  {x === voyage
                    ? '双船冒险样板　'
                    : x === wind
                      ? '风环动作样板　'
                      : x === spire
                        ? '星台解谜样板　'
                        : x === example
                          ? '内置样板　'
                          : ''}
                  {x.q.count} 套原型 · {x.versions.length} 个版本{x.job ? ' · 制作中' : ''}
                </small>
              </div>
              {p.id === x.id ? <Check /> : <ChevronRight />}
            </button>
          ))}
        </div>
        <b>已有工作台</b>
        <div className="pf-rows">
          <button onClick={() => canvas()}>
            <img alt="" src={asset('bellsun')} />
            <div>
              <strong>渡铃 · 连线画布</strong>
              <small>留影与拨弦 · 可从项目菜单进入原工作台</small>
            </div>
            <ChevronRight />
          </button>
          <button onClick={() => canvas('bell-auto')}>
            <img alt="" src={asset('bellnight')} />
            <div>
              <strong>月下回响</strong>
              <small>经典自动进化样板</small>
            </div>
            <ChevronRight />
          </button>
          {(w.desk?.books || [])
            .filter(x => x.id !== 'bell-auto')
            .map(x => (
              <button key={x.id} onClick={() => canvas(x.id)}>
                <Gamepad2 />
                <div>
                  <strong>{x.title}</strong>
                  <small>连线项目　{ver(x.head)}</small>
                </div>
                <ChevronRight />
              </button>
            ))}
        </div>
      </div>
    </Modal>
  )
}
const hints = {
  game: '完整玩法与全部素材，可单文件离线游玩。',
  kit: '含代码、场景与角色资产、可重建脚本和通关输入。',
  document: '立项、角色分工、玩法、剧情和关卡编排。',
  project: '可重新导入，含版本、进化记录和已提交的手动输入与备注。',
  data: '含每次改动、测试数据和选版结论。',
}
const icons = {
  game: Gamepad2,
  kit: PackageOpen,
  document: BookOpen,
  project: FileText,
  data: ChartNoAxesCombined,
}
function Release() {
  const { p, dialog } = useWorkshop()
  const [busy, send] = useState<Format>(),
    [error, fail] = useState(''),
    [sent, success] = useState<Format>()
  const handle = async (k: Format) => {
    try {
      send(k)
      fail('')
      await release(p, k)
      success(k)
    } catch (e) {
      fail(message(e))
    } finally {
      send(undefined)
    }
  }
  return (
    <Modal title="导出项目" icon={<Download />} width={562} dismiss={() => dialog()}>
      <div className="pf-fields">
        <div>
          <b>
            {p.q.title}　{head(p) ? ver(num(p)) : '待合成'}
          </b>
          <p>
            {dirty(p) && head(p)
              ? '草稿改动尚未完成合成，游戏导出采用上次正式版。'
              : '游戏文件不含手动试玩记录与模型密钥。'}
          </p>
        </div>
        <div className="pf-rows">
          {(Object.keys(formats) as Format[]).map(k => {
            const I = icons[k]
            return (
              <button
                key={k}
                onClick={() => void handle(k)}
                disabled={!!busy || (!head(p) && (k === 'game' || k === 'kit'))}
              >
                <I />
                <div>
                  <strong>{formats[k]}</strong>
                  <small>{hints[k]}</small>
                </div>
                {busy === k ? <LoaderCircle className="spin" /> : sent === k ? <Check /> : <Download />}
              </button>
            )
          })}
        </div>
        {error && (
          <p role="alert" className="pf-fault">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
function Storage() {
  const { dialog } = useWorkshop()
  const { saveStatus, error, retry, boot } = useStudio()
  return (
    <Modal
      title="存储与恢复"
      icon={<Cloud />}
      width={470}
      dismiss={() => dialog()}
      footer={
        <>
          <Btn onClick={() => dialog('export')}>导出备份</Btn>
          {error ? (
            <Btn onClick={retry} kind="primary">
              重试保存
            </Btn>
          ) : (
            <Btn onClick={() => dialog()} kind="primary">
              知道了
            </Btn>
          )}
        </>
      }
    >
      <div className="pf-fields">
        <strong>
          {boot.mode}　{saveStatus}
        </strong>
        {error && (
          <p role="alert" className="pf-fault">
            {error}
          </p>
        )}
        <p>
          {boot.mode === 'SQLite'
            ? '制作任务在本机服务中继续。服务重启后会从最后一次保存的任务恢复。'
            : boot.mode === 'IndexedDB'
              ? '保存到当前浏览器。离线制作需要页面保持打开，重新进入后可以继续。'
              : '此环境无法持久化，请及时导出项目。'}
        </p>
        <p>内置样板第一次修改时会自动复制到本机。切换模式不会删除旧版本。</p>
      </div>
    </Modal>
  )
}
export function Dialogs({ which }: { which: Dialog }) {
  if (which === 'new') return <Create />
  if (which === 'order') return <OrderDialog />
  if (which === 'projects') return <Projects />
  if (which === 'settings') return <Options />
  if (which === 'modes') return <ModeDialog />
  if (which === 'storage') return <Storage />
  if (which === 'export') return <Release />
  return <Queue logs={which === 'logs'} />
}
