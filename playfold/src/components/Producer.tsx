import { useEffect, useState, useRef, useMemo } from 'react'
import {
  ArrowUp,
  Workflow,
  FileText,
  Sparkles,
  PenTool,
  ChevronDown,
  ChevronRight,
  Paperclip,
  Square,
  Plus,
  RefreshCw,
  X,
  Check,
  History,
  Cpu,
  MapPin,
  GitFork,
  Settings2,
} from 'lucide-react'
import { type Post, lookup, shortName } from '../core/project.ts'
import { clock } from '../core/replay.ts'
import { circuitExamples } from '../core/logic.ts'
import { changes, localAnswer, proposal } from '../core/producer.ts'
import { labels, styleOf } from '../core/spec.ts'
import { useStudio } from '../studio.tsx'
import { Pico, IconBtn, outside } from './ui.tsx'
import { Pipeline } from './Pipeline.tsx'
import { Design } from './Design.tsx'
import { witness } from '../core/route.ts'

export function Sidebar() {
  const ui = useStudio()
  const { panel, setPanel } = ui
  return (
    <aside className="sidebar">
      <div className="side-tabs">
        <button className="side-tab" aria-pressed={panel === 'flow'} onClick={() => setPanel('flow')}>
          <Workflow size={16} />
          制作流程
        </button>
        <button className="side-tab" aria-pressed={panel === 'producer'} onClick={() => setPanel('producer')}>
          <Sparkles size={17} />
          AI 制作人
        </button>
        <button className="side-tab" aria-pressed={panel === 'design'} onClick={() => setPanel('design')}>
          <PenTool size={17} />
          AI 游戏设计师
        </button>
        <div className="flex-gap" />
        <IconBtn
          label={panel === 'producer' ? '查看创作记录' : '编辑项目简报'}
          onClick={() => ui.open(panel === 'producer' ? 'history' : 'info')}
        >
          {panel === 'producer' ? <History /> : <Settings2 />}
        </IconBtn>
      </div>
      {panel === 'flow' ? <Pipeline /> : panel === 'producer' ? <Conversation /> : <Design />}
    </aside>
  )
}
function PostRow({ m }: { m: Post }) {
  const { p, s, v, setPanel, select } = useStudio()
  const link = m.link ? lookup(p, m.link) : undefined
  if (m.speaker === 'you')
    return (
      <div className="user-bubble">
        {m.mark && (
          <div className="mark-copy">
            <MapPin size={13} />
            {clock(s, m.mark.frame, true)} · {m.mark.location}
          </div>
        )}
        {m.text}
      </div>
    )
  const preview = link?.spec
  const failed = useMemo(() => !!preview && link?.id === v.id && !witness(preview).proof, [preview, v.id])
  const title =
    m.origin === 'AI 游戏设计师'
      ? 'AI 游戏设计师'
      : m.origin === 'Astra'
        ? 'Astra 6.3'
        : m.kind === 'issue'
          ? '制作人提示'
          : 'AI 制作人'
  return (
    <div className="producer-block">
      <div className="agent-label">
        <Pico size={30} />
        <b>{title}</b>
        {m.tokens !== undefined && <span>{m.tokens} tokens</span>}
      </div>
      <div className="answer-copy">{m.text}</div>
      {m.kind === 'intro' && preview && (
        <button className="artifact" onClick={() => setPanel('design')}>
          <div className="artifact-top">
            <span className="doc-icon">
              <FileText size={19} />
            </span>
            <div>
              <b>{p.name} · 玩法提案与设计稿</b>
              <small>
                {labels[s.kind]}
                <em />
                {styleOf(s.kind)}
                <em />
                {s.kind === 'space'
                  ? s.length + ' 座中继站'
                  : s.kind === 'jump'
                    ? s.length + ' 座浮岛'
                    : s.kind === 'rally'
                      ? s.length + ' 圈'
                      : s.length + ' 天'}
              </small>
            </div>
            <ChevronRight size={16} />
          </div>
        </button>
      )}
      {m.kind === 'intro' && !!link?.unmet.length && <p className="minor-note">{link.unmet.join('。')}</p>}
      {m.kind !== 'intro' && link && (
        <button
          className="artifact mini"
          onClick={() => {
            select(link.id)
          }}
        >
          <div className="artifact-top">
            <span className="doc-icon">
              <GitFork size={19} />
            </span>
            <div>
              <b>{shortName(link)}</b>
              <small>{link.id === v.id ? '正在预览' : '切换到此分支'}</small>
            </div>
            <ChevronRight size={16} />
          </div>
        </button>
      )}
      {failed && (
        <p className="minor-note">
          三种脚本在当前地图都没能达成目标。可以试试降低难度，或在「RSI 进化」的模拟报告中检查卡点。
        </p>
      )}
    </div>
  )
}
function Conversation() {
  const ui = useStudio()
  const { p, s, runner, ask, promptRef, mark, tag, settings, configure, busy, open, boot } = ui
  const [text, setText] = useState(''),
    [start, setStart] = useState(0),
    [options, setOptions] = useState(false)
  const feed = useRef<HTMLDivElement>(null),
    menu = outside<HTMLDivElement>(options, () => setOptions(false))
  const input = promptRef
  useEffect(() => {
    const f = feed.current
    if (f) f.scrollTop = f.scrollHeight
  }, [p.chat.length, busy])
  useEffect(() => {
    const el = input.current
    if (el) {
      el.style.height = '0'
      el.style.height = Math.max(50, Math.min(el.scrollHeight, 115)) + 'px'
    }
  }, [text])
  const send = () => {
    const q = text.trim()
    if (q && !busy) {
      setText('')
      void ask(q)
    }
  }
  const list = useMemo(
    () =>
      [...changes[s.kind], circuitExamples[s.kind]].filter(
        q => !!localAnswer(proposal(q, s.kind, s, p.locks)).idea,
      ),
    [s, p.locks],
  )
  const choices = Array.from({ length: Math.min(list.length, 3) }, (_, i) => list[(start + i) % list.length])
  function models(m: 'local' | 'astra') {
    setOptions(false)
    if (m === 'astra' && ((!boot.connected && !settings.token) || boot.mode !== 'SQLite')) open('settings')
    else configure({ model: m })
  }
  return (
    <>
      <div className="chat-feed" ref={feed} role="log" aria-label="创作对话">
        {p.chat.map(m => (
          <PostRow key={m.id} m={m} />
        ))}
        {busy && (
          <div className="agent-label working">
            <Pico size={28} />
            <span>{busy}</span>
            <i />
            <i />
            <i />
          </div>
        )}
        {!busy && !!choices.length && (
          <section className="suggestions">
            <div className="suggest-title">
              <span>试试这些改动</span>
              {list.length > 3 && (
                <button onClick={() => setStart(i => (i + Math.min(3, list.length - 1)) % list.length)}>
                  <RefreshCw size={13} />
                  换一组
                </button>
              )}
            </div>
            <div className="chips">
              {choices.map(x => (
                <button key={x} onClick={() => void ask(x)}>
                  <Plus size={14} />
                  {x}
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <div className="composer-area">
        {mark && (
          <div className="mark-bar">
            <MapPin size={16} />
            <div>
              <b>
                {mark.pos ? '选中位置' : '定格画面'} · {clock(s, mark.frame, true)}
              </b>
              <span>{mark.location}</span>
            </div>
            <IconBtn label="取消定格" onClick={() => tag()}>
              <X />
            </IconBtn>
          </div>
        )}
        <div className="composer">
          <textarea
            rows={2}
            maxLength={1400}
            aria-label="给制作人的描述"
            ref={input}
            value={text}
            disabled={!!busy}
            placeholder={mark ? '想在这一帧改些什么？' : '描述你的想法，或修改当前游戏…'}
            onFocus={() => runner.current?.pause()}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && innerWidth >= 760) {
                e.preventDefault()
                send()
              }
            }}
          />
          <div className="compose-tools">
            <IconBtn label="上传背景图片" onClick={() => open('art')} disabled={!!busy}>
              <Paperclip />
            </IconBtn>
            <span className="tiny-vline" />
            <div className="model-menu" ref={menu}>
              <button
                type="button"
                className="model-trigger"
                title="选择生成引擎"
                onClick={() => {
                  runner.current?.pause()
                  setOptions(!options)
                }}
              >
                {settings.model === 'astra' ? <Sparkles size={15} /> : <Cpu size={15} />}
                {settings.model === 'astra' ? 'Astra 6.3' : '本地引擎'}
                <ChevronDown size={13} />
              </button>
              {options && (
                <div className="popover model-popup">
                  <button onClick={() => models('local')}>
                    <Cpu />
                    <span>
                      <b>本地引擎</b>
                      <small>内置规则解析 · 离线可用</small>
                    </span>
                    {settings.model === 'local' && <Check />}
                  </button>
                  <button onClick={() => models('astra')}>
                    <Sparkles />
                    <span>
                      <b>GPT-6.3 Astra</b>
                      <small>
                        {boot.mode !== 'SQLite'
                          ? '请使用服务版'
                          : boot.connected || settings.token
                            ? '按请求调用模型'
                            : '需连接 API 密钥'}
                      </small>
                    </span>
                    {settings.model === 'astra' && <Check />}
                  </button>
                </div>
              )}
            </div>
            <div className="flex-gap" />
            {busy ? (
              <button aria-label="取消生成" className="send" onClick={ui.cancel}>
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="发送"
                title="发送 (Enter)"
                aria-disabled={!text.trim()}
                className={'send' + (text.trim() ? ' ready' : '')}
                onClick={() => {
                  if (text.trim()) send()
                  else input.current?.focus()
                }}
              >
                <ArrowUp strokeWidth={2.5} />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
