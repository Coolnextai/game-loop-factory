import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Paperclip,
  ArrowUpRight,
  Check,
  ChevronDown,
  Download,
  LoaderCircle,
  Play,
  RotateCcw,
  Sparkles,
  X,
  Undo2,
} from 'lucide-react'
import { useWorkshop, nodeIcons } from './context.tsx'
import { useStudio } from '../studio.tsx'
import { api } from '../storage.ts'
import { uid, ver } from '../canvas/flow.ts'
import { message } from '../components/ui.tsx'
import { useQuick, mediaBase } from './quickContext.tsx'
import {
  isModule,
  moduleGroups,
  nodeOptions,
  defaultOption,
  isMedium,
  moduleNames,
  nodeFor,
  commitCandidate,
  nodeCandidate,
  onlineRequest,
  supportsProducer,
  snapshot,
  type ModuleKey,
  type NodeCandidate,
  type NodeKey,
} from './modulePlan.ts'
import { voiceLine, voiceMatches } from '../tide/voice.ts'
import { type FileAsset, type Medium, assetExt, bytesOf } from '../tide/media.ts'
import { cast, fingerprint, options, type Design } from '../tide/design.ts'
import { asset, portrait, sky } from '../bell/art.ts'
import { graphic } from '../tide/art.ts'
import { take, approaches, type Take } from '../tide/pilot.ts'
import { Film } from '../tide/Film.tsx'
import { useCatalog, save, hints, FileView } from './MediaBench.tsx'
import { generateFile, importAsset } from './mediaTools.ts'
import { materialChange, pickTool } from './materials.ts'
import { AnimationClip, mediaIcons } from './ClipPreview.tsx'
import { complete, pending } from './line.ts'
import { labCompare, offersOf } from './concepts.ts'
import { description } from './plan.ts'
import './quickEditor.css'

function DraftFilm({ d, kind, trial }: { d: Design; kind: NodeKey; trial?: NodeCandidate }) {
  const { play } = useWorkshop()
  const white = kind === 'box' || kind === 'map'
  const entry = white && d.voyage && !trial?.detail.includes('双船') ? { room: 1 } : {}
  const a = useMemo(() => take(d, 'keeper', 17, entry), [fingerprint(d), entry.room])
  const b = useMemo(
    () => (trial?.strategy ? take(d, trial.strategy, 17) : undefined),
    [fingerprint(d), trial?.strategy],
  )
  const clip = (reel: Take, label: string) => (
    <Film
      reel={reel}
      frame={Math.min(86, reel.trace.length)}
      width={520}
      options={{ compact: true, box: white }}
      label={label}
    />
  )
  if (b)
    return (
      <div className="qe-pair">
        {[a, b].map(t => (
          <div key={t.style}>
            {clip(t, approaches[t.style])}
            <small>
              {approaches[t.style]} ·{' '}
              {t.game.screen === 'won' ? '通关' : t.game.screen === 'lost' ? '失败' : '未通关'}
            </small>
          </div>
        ))}
      </div>
    )
  return (
    <button
      type="button"
      className="qe-film"
      aria-label="试玩当前预览"
      onClick={() => play({ d, title: moduleNames[kind] + '预览', white, rehearsal: true, entry })}
    >
      {clip(a, moduleNames[kind] + '缩略图')}
      <span>
        <Play />
        试玩
      </span>
    </button>
  )
}
function DesignView({ kind, trial }: { kind: NodeKey; trial?: NodeCandidate }) {
  const { p } = useWorkshop()
  const d = trial?.d || p.d
  const text = trial?.title || description(d, kind, p.order)
  if (kind === 'producer' || kind === 'rsi' || kind === 'narrative') {
    const title =
      trial?.title ||
      (kind === 'narrative'
        ? d.episode?.title || options.story[d.story]
        : kind === 'producer'
          ? p.order.audience
          : '持续优化')
    const body =
      kind === 'narrative'
        ? trial?.detail || d.episode?.ask || d.lines.ask
        : trial?.detail ||
          (kind === 'producer'
            ? p.order.goal
            : p.rounds[0]?.reason || '选择想改进的方向，比较新方案和当前版本。')
    return (
      <div className="qe-excerpt">
        <strong>{title}</strong>
        <p title={body}>{body}</p>
      </div>
    )
  }
  const art =
    kind === 'cast'
      ? asset(portrait(d.hero))
      : kind === 'enemies'
        ? graphic(d.foe === 'ray' ? 'tideray' : 'tidemoth')
        : kind === 'quest'
          ? graphic('tidesmith')
          : null
  if (art)
    return (
      <div className="qe-avatar">
        <img src={art} alt={moduleNames[kind]} />
        <span>{kind === 'cast' ? cast[d.hero] + ' · ' + d.lines.sender : text}</span>
      </div>
    )
  return (
    <>
      <DraftFilm d={d} kind={kind} trial={trial} />
      {trial && !trial.strategy && <small className="qe-desc">{trial.title}</small>}
    </>
  )
}
function MediaView({ kind, file }: { kind: Medium; file?: FileAsset }) {
  const { p, pausedUI } = useWorkshop()
  const [example, show] = useState<FileAsset>()
  const active = (k: Medium) => p.media?.find(f => f.id === p.d.materials?.[k])
  useEffect(() => {
    if (file || kind === 'voice' || kind === 'motion' || kind === 'fx' || kind === 'scene') return
    const ctrl = new AbortController()
    const sample = pickTool(kind, hints[kind])
    generateFile(sample, hints[kind], ctrl.signal)
      .then(f => {
        if (!ctrl.signal.aborted) show(f)
      })
      .catch(() => {})
    return () => ctrl.abort()
  }, [kind, !!file])
  if (kind === 'voice') {
    const line = voiceLine(p.d)
    const current = file && voiceMatches(bytesOf(file.data), line)
    return (
      <div className="qe-voice">
        <div className="qe-excerpt">
          <strong>{line ? line.speaker + ' · 首句对白' : '暂时没有对白'}</strong>
          <p title={line?.text}>{line?.text || '先在剧情分支添加支线、救援或工坊。'}</p>
        </div>
        {current ? (
          <FileView key={file.id} file={file!} />
        ) : file ? (
          <p className="qe-error">原台词已改动，旧录音已静音，请重新配音。</p>
        ) : null}
      </div>
    )
  }
  if (file) return <FileView key={file.id} file={file} />
  if (kind === 'motion' || kind === 'fx')
    return (
      <AnimationClip kind={kind} d={p.d} motion={active('motion')} effect={active('fx')} stop={pausedUI} />
    )
  if (kind === 'scene') return <img src={asset(sky(p.d.sky))} alt={options.sky[p.d.sky]} />
  if (example?.kind === kind) return <FileView file={example} />
  return <span className="qe-wait">正在准备示例…</span>
}

export function QuickEditor({
  planned,
}: {
  planned?: (note: string, previous?: string) => string | undefined
}) {
  const { active } = useQuick()
  return active ? <ModuleEditor key={active} kind={active} planned={planned} /> : null
}
function ModuleEditor({
  kind,
  planned,
}: {
  kind: ModuleKey
  planned?: (note: string, previous?: string) => string | undefined
}) {
  const w = useWorkshop(),
    { p } = w
  const q = useQuick(),
    { settings, toast, boot } = useStudio()
  const { list, error: catalogError } = useCatalog()
  const saved = q.scratch[kind] || {}
  const [issue, fail] = useState('')
  const [busy, wait] = useState(false)
  const ctrl = useRef<AbortController | undefined>(undefined)
  const root = useRef<HTMLElement>(null)
  const currentMode = isMedium(kind) ? undefined : defaultOption(kind, p.d)
  const choices = isMedium(kind) ? list.filter(t => t.kind === kind) : []
  const applied = isMedium(kind) ? p.media?.find(f => f.id === p.d.materials?.[kind]) : undefined
  // A restored project may name a paid source. Only recall local tools implicitly.
  const previousTool =
    isMedium(kind) && !settings.media?.[kind]
      ? choices.find(t => !t.remote && t.label === applied?.model)
      : undefined
  const selectedID =
    saved.tool ||
    previousTool?.id ||
    (kind === 'voice' && !settings.media?.voice && choices.some(t => t.id === 'system-tingting')
      ? 'system-tingting'
      : isMedium(kind)
        ? pickTool(kind, hints[kind], settings.media).id
        : currentMode?.id)
  const external = boot.mode === 'SQLite' && !!(boot.connected || settings.token.trim())
  const modes = isMedium(kind) ? [] : nodeOptions(kind)
  const selected = choices.find(t => t.id === selectedID)
  const remote = !!selected?.remote || selectedID === 'online'
  const source = selected || modes.find(m => m.id === selectedID)
  const prompt = saved.text ?? ''
  const option = modes.find(o => o.id === selectedID)
  const hint = isMedium(kind) ? hints[kind] : option?.hint || currentMode?.hint || ''
  const request = prompt.trim() || hint
  const file = saved.before ? applied : saved.file || applied
  const same = !!saved.file && saved.file.id === applied?.id
  const proposal = !!(saved.design || saved.file) && !same
  const stale =
    proposal &&
    (saved.design ? saved.design.base !== snapshot(p) : isMedium(kind) && saved.base !== mediaBase(p.d, kind))
  const locked = isMedium(kind) && p.locks.includes('materials')
  const running = busy || (!!p.job && !planned)
  const sample = !file && (kind === 'music' || kind === 'sfx' || kind === 'prop')
  const Icon = isMedium(kind) ? mediaIcons[kind] : nodeIcons[kind]
  const label = moduleNames[kind]
  const settingsMissing = !source && selectedID !== 'online'
  const editable = !running && !locked && !w.pausedUI
  const canSubmit = editable && (!settingsMissing || proposal) && !(kind === 'voice' && !voiceLine(p.d))
  const chooser = useRef<HTMLInputElement>(null)
  async function importFile(file: File) {
    if (!isMedium(kind) || !canSubmit || ctrl.current) return
    const active = new AbortController()
    ctrl.current = active
    wait(true)
    fail('')
    try {
      const asset = await importAsset(kind, file, p.d, active.signal)
      active.signal.throwIfAborted()
      q.store(kind, { ...saved, base: mediaBase(p.d, kind), file: asset, before: false })
    } catch (e) {
      if (!active.signal.aborted) fail(message(e))
    } finally {
      if (ctrl.current === active) {
        ctrl.current = undefined
        wait(false)
      }
    }
  }
  const blocked = kind === 'rsi' && proposal && !planned && (!complete(p) || !!pending(p))
  const problems =
    issue ||
    (blocked
      ? pending(p)
        ? '请先在详细编辑中决定是否采用上一轮候选。'
        : '请先完成实机合成和推演。'
      : !planned && p.job
        ? '制作中，完成后可以编辑。'
        : locked
          ? '已锁定，请先在详细编辑中解锁。'
          : stale
            ? '主线已更新，请重新生成预览。'
            : settingsMissing
              ? '所选模型不可用，请重新选择。'
              : same
                ? '生成结果与当前版本相同。'
                : isMedium(kind) && catalogError
                  ? catalogError
                  : '')
  useEffect(() => {
    const panel = root.current
    panel?.focus({ preventScroll: true })
    if (panel && getComputedStyle(panel).position !== 'fixed')
      panel.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return () => {
      ctrl.current?.abort()
    }
  }, [])
  function reset() {
    fail('')
    q.store(kind, { tool: saved.tool, text: saved.text })
  }
  function detail() {
    q.close(false)
    if (planned && q.detail) q.detail()
    else if (planned) w.inspect(nodeFor(kind))
    else if (isMedium(kind)) {
      q.expand(kind)
      w.inspect('visual')
    } else if (q.detail) q.detail()
    else if (kind === 'mix') w.go(offersOf(p).length ? 'lab' : 'mechanics')
    else if (kind === 'trial') {
      const pair = labCompare(p, w.index)
      if (pair) w.compare(pair)
      else w.inspect('trial')
    } else w.inspect(nodeFor(kind))
  }
  async function generate() {
    if (!canSubmit || !selectedID || ctrl.current) return
    if (remote && !prompt.trim()) {
      fail('请输入要发给外部模型的修改描述。')
      return
    }
    const active = new AbortController()
    ctrl.current = active
    wait(true)
    fail('')
    const { signal } = active
    try {
      const update = {
        tool: selectedID,
        text: request,
        base: isMedium(kind) ? mediaBase(p.d, kind) : fingerprint(p.d),
      }
      if (isMedium(kind)) {
        if (!selected) throw Error('请重新选择模型。')
        const media = await generateFile(selected, request, signal, p.d)
        signal.throwIfAborted()
        q.store(kind, { ...update, file: media })
      } else {
        let order
        if (selectedID === 'online') {
          if (!external) throw Error('请先配置制作人模型。')
          const data = await api(
            'produce',
            'POST',
            {
              request: uid(),
              task: { kind: 'tide', q: onlineRequest(p, kind, request) },
              budget: settings.budget,
            },
            signal,
            settings.token ? { 'X-Playfold-Key': settings.token } : undefined,
          )
          order = data.order
        }
        const design = await nodeCandidate(p, kind, selectedID, request, signal, order)
        signal.throwIfAborted()
        q.store(kind, { ...update, design })
      }
    } catch (e) {
      if (!signal.aborted) fail(message(e))
    } finally {
      if (ctrl.current === active) {
        ctrl.current = undefined
        wait(false)
      }
    }
  }

  function apply(remove = false) {
    if (remove ? !editable : !canSubmit || stale) return
    if (planned) {
      const note = '生成' + label + '，' + request
      const err = planned(note, saved.file ? q.prepared[saved.file.kind]?.trigger : undefined)
      if (err) {
        fail(err)
        return
      }
      if (saved.file) q.stage(saved.file, note)
      q.close(false)
      return
    }
    if (saved.design?.strategy) {
      const pair = labCompare(p, w.index)
      const choice = p.versions[0] ? ver(p.versions[0].no) : pair?.a || 'verb-' + p.d.main
      w.compare({ a: choice, b: choice, strategy: 'keeper', second: saved.design.strategy, seed: 17 })
      q.close(false)
      return
    }
    const ok = w.update(line => {
      if (isMedium(kind)) {
        if (!remove && (!saved.file || saved.base !== mediaBase(line.d, kind)))
          throw Error('项目已更新，请重新预览。')
        return materialChange(line, !remove && saved.file ? [saved.file] : [], remove ? kind : undefined)
      }
      if (!saved.design) throw Error('请先生成预览。')
      return commitCandidate(line, saved.design)
    })
    if (!ok) return
    if (w.sample) q.preserveOnFork()
    if (w.materialDraft?.wanted.includes(kind as Medium)) w.stageMaterial()
    q.store(kind, { tool: saved.tool, text: saved.text })
    q.close()
    toast(
      remove
        ? '已恢复内置' + label
        : kind === 'rsi'
          ? '已开始复验'
          : kind === 'producer'
            ? '制作目标已更新'
            : p.q.mode === 'pro'
              ? label + '已应用，请执行下游节点。'
              : label + '已应用，正在更新实机。',
    )
  }
  const title = busy
    ? '生成中…'
    : proposal && !stale
      ? planned
        ? '加入需求'
        : kind === 'trial'
          ? '展开对照试玩'
          : kind === 'rsi'
            ? '开始优化'
            : kind === 'producer'
              ? '更新目标'
              : saved.before
                ? '采用候选'
                : '应用到游戏'
      : kind === 'trial'
        ? '运行推演'
        : kind === 'rsi'
          ? '预览优化计划'
          : remote
            ? '调用模型并预览'
            : '生成预览'
  function submit() {
    if (!canSubmit || blocked) return
    if (proposal && !stale) apply()
    else void generate()
  }
  return (
    <aside
      className="qe-panel"
      data-side={q.side}
      tabIndex={-1}
      aria-label={label + '快速编辑'}
      data-module={kind}
      ref={root}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.stopPropagation()
          e.preventDefault()
          submit()
        }
      }}
    >
      <header className="qe-head">
        <label className="qe-kind">
          <Icon />
          <strong>{label}</strong>
          <ChevronDown />
          <select
            aria-label="切换制作模块"
            value={kind}
            onChange={e => {
              if (isModule(e.target.value)) q.open(e.target.value)
            }}
          >
            {Object.entries(moduleGroups).map(([group, items]) => (
              <optgroup key={group} label={group}>
                {items.map(k => (
                  <option value={k} key={k}>
                    {moduleNames[k]}
                    {q.scratch[k]?.file || q.scratch[k]?.design ? ' · 草稿' : ''}
                  </option>
                ))}
              </optgroup>
            ))}
            <optgroup label="玩法分支">
              {p.order.rank.map(k => (
                <option value={k} key={k}>
                  {moduleNames[k]}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <button className="qe-detail" title="详细编辑" aria-label="详细编辑" onClick={detail}>
          <span>详细编辑</span>
          <ArrowUpRight />
        </button>
        <button aria-label="关闭节点编辑" title="关闭节点编辑" className="qe-icon" onClick={() => q.close()}>
          <X />
        </button>
      </header>
      <div className="qe-scroll">
        <div className="qe-preview">
          {isMedium(kind) ? (
            <MediaView kind={kind} file={file} />
          ) : (
            <DesignView kind={kind} trial={saved.before ? undefined : saved.design} />
          )}
        </div>
        <div className="qe-status" aria-live="polite">
          {proposal ? (
            <button
              className="qe-toggle"
              aria-label="对比修改前后"
              aria-pressed={!!saved.before}
              onClick={() => q.store(kind, { ...saved, before: !saved.before })}
            >
              {saved.before ? '查看候选' : '查看原版'}
            </button>
          ) : null}
          <span title={file?.model ? '素材来源 · ' + file.model : undefined}>
            {saved.before
              ? '原版'
              : file?.model === '本地导入' && proposal
                ? '导入预览'
                : proposal
                  ? kind === 'trial'
                    ? '脚本结果'
                    : stale
                      ? '已过期'
                      : '未应用'
                  : sample
                    ? '本地示例'
                    : applied
                      ? '已应用'
                      : planned
                        ? '立项预演'
                        : '当前版本'}
          </span>
          <div />
          {isMedium(kind) && (
            <>
              <input
                type="file"
                ref={chooser}
                hidden
                accept={
                  kind === 'scene'
                    ? '.jpeg,.jpg,.png,.webp'
                    : kind === 'prop'
                      ? '.glb'
                      : kind === 'motion' || kind === 'fx'
                        ? '.json'
                        : '.wav'
                }
                onChange={e => {
                  const item = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (item) void importFile(item)
                }}
              />
              <button
                className="qe-icon"
                aria-label={'导入' + label + '文件'}
                title={
                  '导入 ' +
                  (kind === 'scene' ? 'JPEG / PNG / WebP' : assetExt[kind].split('.').at(-1)!.toUpperCase())
                }
                disabled={!canSubmit}
                onClick={() => chooser.current?.click()}
              >
                <Paperclip />
              </button>
            </>
          )}
          {applied && !proposal && !planned && (
            <button
              disabled={!editable}
              className="qe-reset"
              aria-label={'恢复内置' + label}
              title={'恢复内置' + label}
              onClick={() => apply(true)}
            >
              <RotateCcw />
              恢复
            </button>
          )}
          {file && (
            <button
              onClick={() => save(file)}
              title={'下载 ' + assetExt[file.kind].split('.').at(-1)!.toUpperCase()}
              aria-label={'下载' + label + '文件'}
              className="qe-icon"
            >
              <Download />
            </button>
          )}
        </div>
        <div className="qe-choice">
          <label htmlFor="quick-model">{isMedium(kind) ? '生成模型' : '生成方式'}</label>
          <div>
            <select
              id="quick-model"
              aria-label="选择模型"
              value={selectedID}
              disabled={busy}
              onChange={e => {
                fail('')
                const next = e.target.value
                q.store(kind, { tool: next, text: prompt === hint ? '' : prompt })
              }}
            >
              {settingsMissing && (
                <option value={selectedID} disabled>
                  暂不可用
                </option>
              )}
              {choices.map(t => (
                <option key={t.id} value={t.id}>
                  {t.label}
                  {t.remote ? ' · 外部' : ''}
                </option>
              ))}
              {modes.map(t => (
                <option key={t.id} value={t.id}>
                  {t.label}
                  {t.id === 'auto' ? '' : ' · 本地'}
                </option>
              ))}
              {!isMedium(kind) && supportsProducer(kind) && external && (
                <option value="online">{boot.producer || '制作人模型'} · 外部</option>
              )}
            </select>
            <ChevronDown />
          </div>
        </div>
        <label className="qe-input">
          修改描述
          <textarea
            rows={3}
            disabled={busy}
            value={prompt}
            aria-label="修改描述"
            placeholder={remote ? '描述想要的修改…' : hint}
            maxLength={600}
            onChange={e => {
              fail('')
              q.store(kind, { text: e.target.value, tool: saved.tool })
            }}
          />
        </label>
        {problems ? (
          <p className="qe-error" role="alert">
            {problems}
          </p>
        ) : remote && !proposal ? (
          <p className="qe-cost">
            {kind === 'voice' ? '发送对白和描述到外部服务，可能计费。' : '发送到外部服务，可能计费。'}
          </p>
        ) : null}
      </div>
      <footer className="qe-actions">
        {busy ? (
          <button
            className="qe-secondary"
            onClick={() => {
              ctrl.current?.abort()
              ctrl.current = undefined
              wait(false)
            }}
          >
            取消
          </button>
        ) : proposal ? (
          <button className="qe-secondary" title="放弃本次预览" onClick={reset}>
            <Undo2 />
            放弃
          </button>
        ) : null}
        <button className="qe-submit" disabled={!canSubmit || blocked} onClick={submit}>
          {busy ? <LoaderCircle className="spin" /> : proposal && !stale ? <Check /> : <Sparkles />}
          {title}
        </button>
      </footer>
    </aside>
  )
}
