import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Sparkles, RotateCcw } from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { voiceLine } from '../tide/voice.ts'
import { useQuick } from './quickContext.tsx'
import { useWorkshop } from './context.tsx'
import { Btn, IconBtn, message } from '../components/ui.tsx'
import { download } from '../delivery.ts'
import {
  assetExt,
  assetMime,
  isAudio,
  bytesOf,
  defaults,
  slots,
  sourceOf,
  type Tool,
  type Medium,
  type FileAsset,
} from '../tide/media.ts'
import { readMesh, renderMesh } from '../tide/mesh.ts'
import { catalog, generateFile } from './mediaTools.ts'
import { kinds, materialChange, pickTool, type ModelChoice } from './materials.ts'
import './mediaBench.css'

import { AnimationClip, AudioClip, mediaIcons } from './ClipPreview.tsx'
export const hints: Record<Medium, string> = {
  motion: '转向更利落，侧倾 32 度，落地缓冲 5 帧',
  fx: '一条细长的蓝色拖尾，星光慢慢散开',
  music: '空灵明亮的星夜旋律，96 BPM，节奏轻一点',
  voice: '沉稳从容，语速慢一些',
  sfx: '拾取时清脆的高音，短促干净',
  scene: '远处有云海和星轨，留出清晰的前景',
  prop: '一盏金色的引航灯，切面清晰，轻盈悬浮',
}
export function useCatalog() {
  const [list, set] = useState(defaults)
  const [error, fail] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    catalog(ctrl.signal)
      .then(set)
      .catch(e => {
        if (!ctrl.signal.aborted) fail(message(e))
      })
    return () => ctrl.abort()
  }, [])
  return { list, error }
}
function SelectTool({
  tool,
  choose,
  list,
  kind,
  disabled,
  optional,
}: {
  tool?: Tool
  choose: (tool?: Tool) => void
  list: Tool[]
  kind: Medium
  disabled?: boolean
  optional?: boolean
}) {
  const missing = tool && !list.some(x => x.id === tool.id)
  return (
    <label className="pf-field">
      {slots[kind]}
      {optional ? '默认来源' : '来源'}
      <select
        disabled={disabled}
        aria-label={slots[kind] + (optional ? '默认来源' : '来源')}
        value={tool?.id || ''}
        onChange={e => choose(list.find(x => x.id === e.target.value))}
      >
        {optional && <option value="">制作人按描述选择本地工具</option>}
        {missing && (
          <option disabled value={tool.id}>
            当前不可用 · {tool.label}
          </option>
        )}
        {list
          .filter(x => x.kind === kind)
          .map(t => (
            <option value={t.id} key={t.id}>
              {t.label}
              {t.remote ? ' · 外部服务' : ''}
            </option>
          ))}
      </select>
    </label>
  )
}
export function ModelSettings({
  choices = {},
  edit,
}: {
  choices?: ModelChoice
  edit: (choices: ModelChoice) => void
}) {
  const { list, error } = useCatalog()
  const enabled = list.filter(t => t.remote).length
  const sources = kinds.map(k => (
    <SelectTool
      key={k}
      optional
      list={list}
      kind={k}
      tool={choices[k]}
      choose={t => edit({ ...choices, [k]: t })}
    />
  ))
  return (
    <section className="mb-settings" aria-label="内容模型">
      <b>内容生成</b>
      {sources.slice(0, 2)}
      <details>
        <summary>动作、特效与声音</summary>
        {sources.slice(2)}
      </details>
      <p>设置仅在当前页面有效。试着对制作人说「生成 2D 星空背景和 3D 水晶道具」。</p>
      {kinds.some(k => choices[k]?.remote) ? (
        <p className="pf-warning">
          指定外部服务后，明确要求生成对应素材时，会发送本条完整需求并可能计费。每类素材请求一次，持续优化不会调用外部服务。
        </p>
      ) : (
        <p>
          {enabled
            ? '服务端已接入 ' + enabled + ' 个内容模型。'
            : '本地可生成图像、网格、动作、特效和声音。服务版可额外配置外部模型。'}
        </p>
      )}
      {error && (
        <p className="pf-fault" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
export function Model({ file }: { file: FileAsset }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [turn, spin] = useState(25)
  const shape = useMemo(() => readMesh(bytesOf(file.data)), [file.data])
  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (!c) return
    c.clearRect(0, 0, 620, 350)
    c.save()
    c.translate(310, 175)
    renderMesh(c, shape, (turn * Math.PI) / 180, 276)
    c.restore()
  }, [shape, turn])
  return (
    <div className="mb-model">
      <canvas width={620} height={350} ref={canvas} aria-label="立体网格预览" />
      <label>
        <span>旋转</span>
        <input
          aria-label="旋转模型"
          type="range"
          min={0}
          max={360}
          value={turn}
          onChange={e => spin(+e.target.value)}
        />
        <span>{turn}°</span>
      </label>
      <small>GLB · {shape.indices.length / 3} 三角面 · 静态几何</small>
    </div>
  )
}
export function save(file: FileAsset) {
  download(file.id + assetExt[file.kind], new Blob([bytesOf(file.data)], { type: assetMime[file.kind] }))
}
function MediumIcon({ kind }: { kind: Medium }) {
  const Icon = mediaIcons[kind]
  return <Icon />
}
export function FileView({ file, stop = false }: { file: FileAsset; stop?: boolean }) {
  const { p, pausedUI } = useWorkshop()
  const saved = (k: Medium) => p.media?.find(f => f.id === p.d.materials?.[k])
  if (file.kind === 'scene') return <img src={sourceOf(file)} alt="生成场景预览" />
  if (file.kind === 'prop') return <Model file={file} />
  if (isAudio(file.kind)) return <AudioClip file={file} stop={stop || pausedUI} />
  return (
    <AnimationClip
      d={p.d}
      motion={file.kind === 'motion' ? file : saved('motion')}
      effect={file.kind === 'fx' ? file : saved('fx')}
      kind={file.kind}
      stop={stop || pausedUI}
    />
  )
}
export function MediaBench({ dirty, lock }: { dirty: boolean; lock: React.ReactNode }) {
  const { p, update, materialDraft, stageMaterial } = useWorkshop()
  const { settings, toast } = useStudio()
  const { list, error } = useCatalog()
  const quick = useQuick()
  const first = quick.initial || 'scene'
  const [kind, focus] = useState<Medium>(first)
  const [chosen, choose] = useState<ModelChoice>(settings.media || {})
  const [text, write] = useState(hints)
  const [preview, show] = useState<Partial<Record<Medium, FileAsset>>>({})
  const [busy, wait] = useState(false)
  const [issue, fail] = useState('')
  const ctrl = useRef<AbortController | undefined>(undefined)
  const tool = chosen[kind] || defaults.find(t => t.kind === kind)!
  const files = p.media?.filter(x => x.kind === kind) || []
  const active = files.find(x => x.id === p.d.materials?.[kind])
  const file = preview[kind] || active
  const fixed = p.locks.includes('materials')
  const disabled = busy || !!p.job || dirty || fixed
  useEffect(() => () => ctrl.current?.abort(), [])
  useEffect(() => {
    if (!materialDraft) return
    const { prompt, files, wanted } = materialDraft
    // A chat preview is page-local. Never persist it until the creator applies it.
    ctrl.current?.abort()
    ctrl.current = undefined
    wait(false)
    fail('')
    focus(quick.initial || wanted[0])
    choose(Object.fromEntries(wanted.map(k => [k, pickTool(k, prompt, settings.media)])))
    show(Object.fromEntries(files.map(f => [f.kind, f])))
    write({ ...hints, ...Object.fromEntries(wanted.map(k => [k, prompt])) })
  }, [materialDraft])
  useEffect(() => {
    if (!quick.initial) return
    const k = quick.initial
    const scratch = quick.scratch[k]
    if (!scratch) return
    const tool = list.find(t => t.id === scratch.tool && t.kind === k)
    if (tool) choose(x => ({ ...x, [k]: tool }))
    if (scratch.text) write(x => ({ ...x, [k]: scratch.text! }))
    if (scratch.file) show(x => ({ ...x, [k]: scratch.file }))
  }, [quick.initial, list])
  async function generate() {
    if (busy || ctrl.current) return
    stageMaterial()
    const ac = new AbortController()
    ctrl.current = ac
    fail('')
    wait(true)
    try {
      const out = await generateFile(tool, text[kind], ac.signal, p.d)
      if (!ac.signal.aborted) show({ ...preview, [kind]: out })
    } catch (e) {
      if (!ac.signal.aborted) fail(message(e))
    } finally {
      if (ctrl.current === ac) {
        ctrl.current = undefined
        wait(false)
      }
    }
  }
  function apply(remove = false) {
    if (disabled || !file) return
    const ok = update(line => materialChange(line, remove ? [] : [file], remove ? kind : undefined))
    if (ok) {
      stageMaterial()
      fail('')
      show({ ...preview, [kind]: undefined })
      toast(
        (remove ? '已恢复默认素材' : '已应用' + slots[kind]) +
          (p.q.mode === 'pro' ? '，请执行受影响的节点。' : '，制作人已更新管线。'),
      )
    }
  }
  return (
    <section className="mb-panel" aria-label="生成素材">
      <div className="mb-title">
        <b>生成素材</b>
        {lock}
      </div>
      <div className="mb-tabs" role="group" aria-label="素材类型">
        {kinds.map(k => (
          <button
            key={k}
            aria-pressed={kind === k}
            disabled={busy}
            onClick={() => {
              focus(k)
              fail('')
            }}
          >
            <MediumIcon kind={k} />
            {slots[k]}
            {p.d.materials?.[k] && <i aria-label="已应用" />}
          </button>
        ))}
      </div>
      {kind === 'voice' && <p>{voiceLine(p.d)?.text || '请先添加支线、救援或工坊。'}</p>}
      <SelectTool
        kind={kind}
        list={list}
        tool={tool}
        disabled={busy}
        choose={t => choose({ ...chosen, [kind]: t })}
      />
      <label className="pf-field">
        素材描述
        <textarea
          aria-label="素材描述"
          rows={2}
          disabled={busy}
          value={text[kind]}
          maxLength={600}
          onChange={e => write({ ...text, [kind]: e.target.value })}
        />
      </label>
      <p>
        {tool.remote
          ? kind === 'voice'
            ? '将首句对白和修改描述发送到外部服务，可能计费。'
            : '本次会将素材描述发送到外部服务，可能产生费用。停止等待后仍可能计费。'
          : kind === 'scene'
            ? '本地按描述选择色调与构图，输出 1280 × 720 的 JPG。'
            : kind === 'prop'
              ? '本地根据描述调整几何参数。实机以简化材质显示，可下载原始 GLB。'
              : kind === 'music'
                ? '支持 56–184 BPM，导出四小节循环 WAV。'
                : kind === 'sfx'
                  ? '替换跳跃、拾取和连击提示音，保留危险预警。'
                  : kind === 'voice'
                    ? '仅首句对白。系统朗读会读出原文，本地拟声只生成角色语气。'
                    : kind === 'motion'
                      ? '调整角色步频、收势和船只转向，保留物理规则。'
                      : '调整粒子颜色、密度、形态和轨迹。'}
      </p>
      {kind === 'prop' && tool.remote && (
        <p>仅支持 4.2 MB、12,000 三角面以内的静态 GLB。实机以简化的材质显示。</p>
      )}
      <div className="mb-actions">
        <Btn
          kind="tint"
          disabled={fixed || !text[kind].trim() || !list.some(x => x.id === tool.id)}
          loading={busy}
          icon={<Sparkles />}
          onClick={generate}
        >
          {busy ? '生成中…' : tool.remote ? '调用模型并预览' : '生成预览'}
        </Btn>
        {busy && (
          <Btn
            onClick={() => {
              ctrl.current?.abort()
              ctrl.current = undefined
              wait(false)
            }}
          >
            停止等待
          </Btn>
        )}
        {active && !busy && (
          <button className="pf-link" disabled={disabled} onClick={() => apply(true)}>
            <RotateCcw />
            恢复内置
          </button>
        )}
      </div>
      {(issue || error) && (
        <p className="pf-fault" role="alert">
          {issue || error}
        </p>
      )}
      {files.length > 0 && (
        <label className="pf-field">
          项目素材
          <select
            aria-label="项目素材"
            disabled={busy}
            value={file && files.includes(file) ? file.id : ''}
            onChange={e => {
              stageMaterial()
              show({ ...preview, [kind]: files.find(x => x.id === e.target.value) })
            }}
          >
            <option value="" disabled>
              {file ? '本次预览' : '选择已有素材'}
            </option>
            {files.map((f, i) => (
              <option key={f.id} value={f.id}>
                {i + 1} · {f.model}
                {active === f ? ' · 已应用' : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {file && (
        <div className="mb-preview">
          <FileView file={file} />
          <div className="mb-title">
            <small>
              {file.model} · {active?.id === file.id ? '已应用' : '仅预览'}
            </small>
            <IconBtn
              label={'下载 ' + assetExt[kind].split('.').at(-1)!.toUpperCase()}
              onClick={() => save(file)}
            >
              <Download />
            </IconBtn>
          </div>
          {file.id !== active?.id && (
            <Btn kind="primary" disabled={disabled} onClick={() => apply()}>
              {p.q.mode === 'pro' ? '应用素材' : '应用素材并重建'}
            </Btn>
          )}
          {dirty && <p>请先提交或撤销本页的其他修改。</p>}
        </div>
      )}
      {fixed && <p>生成素材已锁定。</p>}
      {p.d.materials?.scene && (
        <p>自定义场景覆盖各章背景。画面指标沿用内置标定，请在实机中检查对比度和遮挡。</p>
      )}
    </section>
  )
}
