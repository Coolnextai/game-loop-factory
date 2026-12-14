import { useState, useRef, useEffect, useMemo } from 'react'
import {
  Check,
  Settings,
  Cpu,
  Sparkles,
  Plus,
  ChevronRight,
  Link as LinkIcon,
  ExternalLink,
  ImagePlus,
  Download,
  FileText,
  FileJson,
  Copy,
  History,
  HardDrive,
  Shuffle,
  GitFork,
  Keyboard,
  SlidersHorizontal,
  Package,
  MonitorPlay,
  Send,
  Lightbulb,
  ShieldCheck,
} from 'lucide-react'
import { type Dialog, useStudio } from '../studio.tsx'
import {
  type Kind,
  baseMission,
  missionKinds,
  missions,
  kinds,
  makeSpec,
  labels,
  goal,
  tips,
  has,
  diff,
  verifyChange,
} from '../core/spec.ts'
import {
  direction,
  defaultGoal,
  idea,
  lookup,
  refName,
  shortName,
  isolate as single,
  uid,
  act,
} from '../core/project.ts'
import { examples, inferKind } from '../core/producer.ts'
import { Picture } from '../runtime/Stage.tsx'
import { resizeArt } from '../runtime/art.ts'
import { compileCampaign } from '../core/campaign.ts'
import { deliver, releases, link, withdraw, publish, type Published } from '../delivery.ts'
import { Badge, Btn, IconBtn, Modal, Note, Switch, fmtTime, message, RevisionSelect } from './ui.tsx'
import { ExploreDialog, ProductionDialog } from './Pipeline.tsx'
import { reframe, pitch } from '../core/branches.ts'
import { aimFor } from '../core/production.ts'
import { SceneStill } from './Workbench.tsx'
import { AutoDialog } from './Automatic.tsx'
import { witness } from '../core/route.ts'
import { cast } from '../core/planner.ts'
import { pct, goals, type Goal } from '../core/evaluate.ts'
import { clock } from '../core/replay.ts'
function NewGame() {
  const { open, create, settings, w, busy, cancel, canvas } = useStudio()
  const [kind, kindSet] = useState<Kind>('space'),
    [q, input] = useState(''),
    [name, rename] = useState('')
  const [error, issue] = useState(''),
    [sample, shift] = useState(0)
  const [audience, people] = useState(''),
    [intent, aim] = useState(''),
    [priority, prioritize] = useState<Goal>(),
    [controlled, isolate] = useState(false)
  const [fixed, keep] = useState(false)
  const [automatic, autopilot] = useState(true)
  const [preference, prefer] = useState('')
  const directions = [baseMission[kind], ...missionKinds[kind].map(m => missions[m])]
  const chosen = directions.find(d => d[0] === preference)
  const suggestion = chosen ? labels[kind] + '，' + chosen[1] + '。' : examples[kind][0]
  const defaults = direction(kind)
  const aimChoice = priority || aimFor(q) || defaults.priority
  const nameFor = (k: Kind) =>
    ({ space: '静默轨道', jump: '远方的来信', rally: '风湾竞速', grow: '果园日记' })[k]
  const start = async () => {
    issue('')
    try {
      const brief = (chosen ? '指定玩法「' + chosen[0] + '」。' : '') + (q.trim() || suggestion)
      await create(
        kind,
        name.trim() || nameFor(kind),
        brief,
        {
          audience: audience.trim(),
          intent: intent.trim(),
          priority: aimChoice,
          controlled,
        },
        automatic,
      )
    } catch (e) {
      issue(e instanceof Error && e.name === 'AbortError' ? '生成已取消。' : message(e))
    }
  }
  const dismiss = () => {
    if (busy) cancel()
    open()
  }
  return (
    <Modal
      title="AI 制作新游戏"
      icon={<Sparkles />}
      width={652}
      dismiss={dismiss}
      footer={
        <>
          <span className="foot-info">
            {settings.model === 'astra' ? <Sparkles /> : <Cpu />}
            {settings.model === 'astra' ? 'Astra 6.3 · 按量调用' : '本地引擎 · 离线生成'}
          </span>
          <Btn onClick={dismiss}>{busy ? '取消生成' : '取消'}</Btn>
          <Btn kind="primary" icon={<Sparkles />} loading={!!busy} onClick={start}>
            {busy ? '制作中' : automatic ? '开始全自动制作' : '生成三个版本'}
          </Btn>
        </>
      }
    >
      <div className="form-stack make-form">
        <button
          type="button"
          disabled={!!busy}
          className="text-action accent"
          onClick={() => canvas(undefined, true)}
        >
          <Sparkles />
          二次元动作冒险 · 使用连线画布新建
        </button>
        <div className="control">
          <div className="split">
            <label htmlFor="game-query">描述你的创意</label>
            <button
              className="text-action accent"
              onClick={() => {
                prefer('')
                input(examples[kind][sample % 2])
                shift(sample + 1)
              }}
            >
              <Shuffle />
              填入灵感
            </button>
          </div>
          <textarea
            id="game-query"
            data-focus
            rows={3}
            value={q}
            maxLength={1200}
            onChange={e => {
              input(e.target.value)
              if (!fixed) kindSet(inferKind(e.target.value, kind))
            }}
            placeholder={suggestion}
          />
          <small>
            {chosen
              ? '按「' + chosen[0] + '」制作主线，另两条路线保留为备选。'
              : '留空时使用示例创意。也可以在下方指定主线玩法。'}
          </small>
        </div>
        <div>
          <h4>玩法起点</h4>
          <div className="project-choices">
            {kinds.map((k, i) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => {
                  kindSet(k)
                  if (k !== kind) prefer('')
                  keep(true)
                  if (Object.values(examples).flat().includes(q)) input('')
                }}
              >
                <Picture
                  s={{ ...makeSpec(k), theme: (['sky', 'sunset', 'moon', 'sky'] as const)[i] }}
                  images={w.library}
                />
                <b>
                  {labels[k]}
                  {kind === k && <Check size={15} />}
                </b>
              </button>
            ))}
          </div>
          <div className="mission-choices" role="group" aria-label="指定主线玩法">
            <button
              aria-pressed={!chosen}
              onClick={() => prefer('')}
              type="button"
              title="从创意和试玩结果选定主线"
            >
              随创意
            </button>
            {directions.map(([name, text]) => (
              <button
                key={name}
                type="button"
                title={text}
                aria-pressed={name === chosen?.[0]}
                onClick={() => {
                  prefer(name === chosen?.[0] ? '' : name)
                  keep(true)
                  if (Object.values(examples).flat().includes(q)) input('')
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <div className="production-mode">
          <div role="group" className="segment">
            <button aria-pressed={automatic} onClick={() => autopilot(true)}>
              <Sparkles size={15} />
              全自动制作
            </button>
            <button aria-pressed={!automatic} onClick={() => autopilot(false)}>
              <SlidersHorizontal size={15} />
              由我选版
            </button>
          </div>
          <p>
            {automatic
              ? '制作人定方向 → 设计师出三版 → 平行试玩选版 → RSI 复验并交付'
              : '生成三版，完成脚本试玩后由你决定主版本。自动优化保持关闭。'}
          </p>
          {automatic && (
            <small>通过两组复验才自动换版。收到新试玩或盲测后继续优化，可随时暂停。不会自动发布。</small>
          )}
        </div>
        <label className="control game-title-control">
          游戏名称
          <input
            value={name}
            placeholder={nameFor(kind)}
            maxLength={46}
            onChange={e => rename(e.target.value)}
          />
        </label>
        <details className="creation-goals">
          <summary>
            <ChevronRight size={14} />
            <b>制作人简报</b>
            <span>
              {goals[aimChoice]}
              {controlled ? ' · 单变量对照' : ''}
            </span>
          </summary>
          <label className="control">
            目标受众
            <input
              maxLength={140}
              placeholder={defaults.audience}
              value={audience}
              onChange={e => people(e.target.value)}
            />
          </label>
          <label className="control">
            希望玩家获得的体验
            <textarea
              maxLength={450}
              rows={2}
              placeholder={defaults.intent}
              value={intent}
              onChange={e => aim(e.target.value)}
            />
          </label>
          <label className="control">
            优先验证
            <select value={aimChoice} onChange={e => prioritize(e.target.value as Goal)}>
              {Object.entries(goals).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="help">受众和体验写入设计稿并传给已启用的模型。优先目标决定首次优化的默认方向。</p>
          <div className="switch-line">
            <div>
              <b>单变量对照</b>
              <p className="help">每个平行版本只改一项机制，保留地图和视听。</p>
            </div>
            <Switch label="单变量对照" on={controlled} toggle={isolate} />
          </div>
        </details>
        {busy && (
          <div role="status" className="make-busy">
            {busy}
          </div>
        )}
        {error && <Note warn>{error}</Note>}
      </div>
    </Modal>
  )
}
function ProjectInfo({ renameOnly = false }: { renameOnly?: boolean }) {
  const { p, open, patch } = useStudio()
  const [name, setName] = useState(p.name),
    [brief, input] = useState(p.brief),
    [audience, people] = useState(p.audience),
    [intent, setIntent] = useState(p.intent)
  const [priority, prioritize] = useState<Goal>(p.priority || defaultGoal[p.versions[0].spec.kind])
  const save = () => {
    patch(x => ({
      ...x,
      name: name.trim(),
      priority,
      brief: brief.trim(),
      audience: audience.trim(),
      intent: intent.trim(),
      events: [act(renameOnly ? '重命名游戏' : '更新制作人简报', name.trim(), x.active), ...x.events],
    }))
    open()
  }
  return (
    <Modal
      title={renameOnly ? '重命名游戏' : '编辑制作人简报'}
      dismiss={() => open()}
      footer={
        <>
          <Btn onClick={() => open()}>取消</Btn>
          <Btn
            kind="primary"
            disabled={!name.trim() || !brief.trim() || !audience.trim() || !intent.trim()}
            onClick={save}
          >
            保存
          </Btn>
        </>
      }
    >
      <div className="form-stack">
        <label className="control">
          游戏名称
          <input value={name} maxLength={46} onChange={e => setName(e.target.value)} data-focus />
        </label>
        {!renameOnly && (
          <>
            <label className="control">
              创意简报
              <textarea value={brief} rows={3} maxLength={1400} onChange={e => input(e.target.value)} />
            </label>
            <label className="control">
              目标受众
              <input value={audience} maxLength={140} onChange={e => people(e.target.value)} />
            </label>
            <label className="control">
              希望玩家获得的体验
              <textarea value={intent} maxLength={450} rows={3} onChange={e => setIntent(e.target.value)} />
            </label>
            <label className="control">
              优先验证
              <select value={priority} onChange={e => prioritize(e.target.value as Goal)}>
                {Object.entries(goals).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <Note>这份简报会写入设计稿，并随下一次模型请求交给制作人。已生成的版本保持原样。</Note>
          </>
        )}
      </div>
    </Modal>
  )
}
function Preferences() {
  const { settings: s, configure, open, boot, toast, w } = useStudio()
  const [model, mode] = useState(s.model),
    [token, change] = useState(s.token),
    [budget, limit] = useState(s.budget)
  const [sound, mute] = useState(s.sound),
    [touch, toggle] = useState(s.touch)
  const available = boot.mode === 'SQLite'
  const valid = model === 'local' || (available && (boot.connected || token.trim().length >= 12))
  const save = () => {
    configure({ model, token: token.trim(), budget, sound, touch })
    open()
    toast('偏好已在当前会话生效')
  }
  return (
    <Modal
      title="工作台设置"
      icon={<Settings />}
      width={522}
      dismiss={() => open()}
      footer={
        <>
          <Btn onClick={() => open()}>取消</Btn>
          <Btn kind="primary" onClick={save} disabled={!valid}>
            应用设置
          </Btn>
        </>
      }
    >
      <div className="form-stack">
        <div>
          <h4>制作人引擎</h4>
          <div className="segment model-segment">
            <button aria-pressed={model === 'local'} onClick={() => mode('local')}>
              <Cpu />
              本地引擎
            </button>
            <button aria-pressed={model === 'astra'} onClick={() => mode('astra')}>
              <Sparkles />
              GPT-6.3 Astra
            </button>
          </div>
        </div>
        {model === 'local' ? (
          <Note>本地模式用内置规则解析描述，支持三种游戏、预设美术和音乐。不会调用在线模型。</Note>
        ) : available ? (
          <>
            <label className="control">
              OpenAI API 密钥
              <input
                type="password"
                autoComplete="off"
                value={token}
                onChange={e => change(e.target.value)}
                placeholder={boot.connected ? '已检测到服务端环境变量，可留空' : 'sk-…'}
              />
              <small>此处输入的密钥仅在当前标签页内存中保存。也可在启动服务前配置 OPENAI_API_KEY。</small>
            </label>
            <label className="control">
              单次输出上限
              <select value={budget} onChange={e => limit(+e.target.value)}>
                {[1000, 1800, 3000, 4500].map(value => (
                  <option key={value} value={value}>
                    {value} tokens
                  </option>
                ))}
              </select>
            </label>
            <Note>
              启用后，提交创意会发送简报、当前规则和必要的测试摘要给 OpenAI，API
              可能产生费用。不会发送背景图片或盲测原文。模拟和迭代仍在本地运行。
            </Note>
          </>
        ) : (
          <Note warn>
            当前是离线单文件版。请在完整项目中启动本机服务后连接模型。API 密钥仅通过本机服务使用。
          </Note>
        )}
        <div className="switch-line">
          <span>背景音乐与音效</span>
          <Switch label="背景音乐与音效" on={sound} toggle={mute} />
        </div>
        <div className="switch-line">
          <span>始终显示触控按键</span>
          <Switch label="始终显示触控按键" on={touch} toggle={toggle} />
        </div>
        <div className="settings-links">
          <button onClick={() => open('hotkeys')}>
            <Keyboard />
            操作说明
            <ChevronRight />
          </button>
          <button onClick={() => open('memory')}>
            <Lightbulb />
            跨项目经验库 <Badge>{w.memory.length}</Badge>
            <ChevronRight />
          </button>
          <button onClick={() => open('storage')}>
            <HardDrive />
            保存与数据 <Badge>{boot.mode}</Badge>
            <ChevronRight />
          </button>
        </div>
      </div>
    </Modal>
  )
}
function StorageInfo() {
  const { open, boot, w, p, saveStatus, error, retry } = useStudio()
  const [confirm, set] = useState(false)
  const { patch, toast } = useStudio()
  return (
    <Modal
      title="保存与数据"
      icon={<HardDrive />}
      dismiss={() => open()}
      footer={
        <>
          <Btn onClick={() => open('export')}>导出备份</Btn>
          <Btn
            kind="primary"
            onClick={() => {
              if (error) retry()
              open()
            }}
          >
            {error ? '重试保存' : '完成'}
          </Btn>
        </>
      }
    >
      <div className="form-stack">
        <div className="summary-block">
          <h3>{saveStatus}</h3>
          <p>
            {boot.mode} · {w.list.length} 个项目 · 当前项目 {p.versions.length} 个版本
          </p>
        </div>
        {error ? (
          <Note warn>{error}</Note>
        ) : (
          <p className="body-copy">
            {boot.mode === 'SQLite'
              ? '数据保存在本机服务的 data 目录中，默认不会上传到云端。'
              : boot.mode === 'IndexedDB'
                ? '项目保存在当前浏览器的 IndexedDB。移动文件、更换浏览器或清理站点数据可能影响读取，请定期导出备份。'
                : '浏览器不允许持久化。关闭前请先导出项目。'}
          </p>
        )}
        <div className="switch-line">
          <div>
            <b>作者回放与盲测数据</b>
            <p className="help">
              {p.runs.length} 条回放，{p.votes.length} 条盲测记录
            </p>
          </div>
          <Btn
            className="slim"
            kind={confirm ? 'danger' : 'normal'}
            disabled={!p.runs.length && !p.votes.length}
            onClick={() => {
              if (!confirm) {
                set(true)
                return
              }
              patch(p => ({ ...p, runs: [], votes: [] }))
              toast('已移除当前项目的作者回放和盲测数据')
              set(false)
            }}
          >
            {confirm ? '确认清除' : '清除'}
          </Btn>
        </div>
        <p className="help">已用于分支的定格片段随设计版本保留。导出游戏不会包含这些数据。</p>
      </div>
    </Modal>
  )
}
function Hotkeys() {
  const { open, s } = useStudio()
  const rows =
    s.mission === 'flight'
      ? [
          ['A / D 或 ← / →', '转向'],
          ['W / S 或 ↑ / ↓', '升高 / 降低'],
          ['E', '按住减速'],
          ...(has(s, 'impulse') ? [['Shift 或 X', '推进']] : []),
          ...(has(s, 'compass') ? [['Q', '查看航迹与蓝环收益']] : []),
        ]
      : s.kind === 'space'
        ? [
            ['WASD 或方向键', '在甲板上移动'],
            ['Space', has(s, 'jets') ? '跳跃，空中再次点火' : '跨越断口'],
            ...(has(s, 'impulse') ? [['Shift 或 X', '沿移动方向推进']] : []),
            ...(s.mission === 'escape' ? [] : [['E', '靠近中继环接通，或启动星门']]),
            ...(has(s, 'compass') ? [['Q', '显示补给和侧翼路线']] : []),
            ...(has(s, 'service') ? [['F', '用 8 秒氧气维修一格受损装甲并接通中继站']] : []),
          ]
        : s.kind === 'grow'
          ? [['1 – 4', '选择每日行动']]
          : [
              ['A / D 或 ← / →', s.kind === 'jump' ? '左右移动' : '控制方向'],
              [
                'Space 或 ↑',
                s.kind === 'jump'
                  ? '跳跃' + (has(s, 'double') ? '，空中再次按下可二段跳' : '')
                  : '使用能量加速',
              ],
              ...(has(s, 'dash') ? [['X', '向前冲刺']] : []),
              ...(s.kind === 'rally' ? [['S 或 ↓', '减速']] : []),
            ]
  return (
    <Modal
      title="操作说明"
      icon={<Keyboard />}
      dismiss={() => open()}
      footer={
        <Btn kind="primary" onClick={() => open()}>
          知道了
        </Btn>
      }
    >
      <div className="form-stack">
        <div className="summary-block">
          <h3>{goal(s)}</h3>
          <p>{tips(s)}</p>
        </div>
        <div className="hotkeys">
          {[...rows, ['P', '试玩或暂停'], ['R', '重新开始'], ['Esc', '退出全屏或恢复编辑']].map(
            ([key, text]) => (
              <div key={key}>
                <span>{text}</span>
                <kbd>{key}</kbd>
              </div>
            ),
          )}
        </div>
        <Note>
          在试玩中点「定格修改」，选中画面位置后描述想改的内容。点「平行试玩」，可以把同一次操作放进两个版本里对照。
        </Note>
      </div>
    </Modal>
  )
}
function Branch() {
  const { s, p, v, open, branch } = useStudio()
  const [name, input] = useState(''),
    [mode, set] = useState(0)
  const [a, b] = useMemo(
    () =>
      [1, 2].map(n => (p.controlled ? single(s, n as 1 | 2) : reframe(s, n as 1 | 2, [], p.versions.length))),
    [s, p.controlled, p.versions.length],
  )
  const choices = [s, a, b],
    next = choices[mode],
    defaultName = mode
      ? p.controlled
        ? diff(s, next)[0]
        : pitch(next).title
      : v.title.slice(0, 15) + ' · 分支'
  let issue = ''
  try {
    verifyChange(s, next, p.locks)
  } catch (e) {
    issue = message(e)
  }
  const changes = diff(s, next)
  return (
    <Modal
      title="新建平行分支"
      icon={<GitFork />}
      dismiss={() => open()}
      width={558}
      description={'从 ' + shortName(v) + ' 出发，保留现有版本。'}
      footer={
        <>
          <Btn onClick={() => open()}>取消</Btn>
          <Btn
            kind="primary"
            disabled={!!issue}
            onClick={() =>
              branch(
                idea(
                  next,
                  name.trim() || defaultName,
                  changes.join('，') || '从 ' + shortName(v) + ' 复制规则，供继续编辑。',
                ),
                '手动分支',
              )
            }
          >
            创建分支
          </Btn>
        </>
      }
    >
      <div className="form-stack">
        <div className="project-choices branch-choices">
          {choices.map((spec, i) => (
            <button key={i} aria-pressed={i === mode} onClick={() => set(i)}>
              <SceneStill s={spec} />
              <b>
                {i === 0 ? '复制当前版本' : p.controlled ? diff(s, spec)[0] : pitch(spec).title}
                {i === mode && <Check size={14} />}
              </b>
            </button>
          ))}
        </div>
        <div className="summary-block">
          {mode === 0 ? '沿用现有玩法、参数和视听设置。' : changes.join('，')}
        </div>
        <label className="control">
          分支名称
          <input
            maxLength={26}
            data-focus
            value={name}
            placeholder={defaultName}
            onChange={e => input(e.target.value)}
          />
        </label>
        {issue && <Note warn>{issue}</Note>}
      </div>
    </Modal>
  )
}
function Art() {
  const { s, open, p, branch } = useStudio()
  const [art, load] = useState(''),
    [busy, wait] = useState(false),
    [issue, error] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  const locked = p.locks.includes('theme')
  async function choose(f?: File) {
    if (!f) return
    try {
      wait(true)
      load('')
      error('')
      const source = await resizeArt(f)
      if (source.length > 3500000) throw new Error('图片太大，请降低分辨率。')
      load(source)
    } catch (e) {
      error(message(e))
    } finally {
      wait(false)
    }
  }
  const use = () => {
    const id = uid()
    branch(idea({ ...s, art: id }, '自定义场景', '使用创作者上传的场景背景，保留当前玩法。'), '设计稿', {
      art: { [id]: art },
    })
  }
  return (
    <Modal
      title="导入场景背景"
      icon={<ImagePlus />}
      dismiss={() => open()}
      footer={
        <>
          <Btn onClick={() => open()}>取消</Btn>
          <Btn kind="primary" disabled={!art || locked} loading={busy} onClick={use}>
            生成场景分支
          </Btn>
        </>
      }
    >
      <div className="form-stack">
        <input
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          ref={ref}
          onChange={e => {
            void choose(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        <button
          className="drop-area"
          disabled={busy || locked}
          onClick={() => ref.current?.click()}
          onDragOver={e => e.preventDefault()}
          onDrop={e => {
            e.preventDefault()
            if (!locked && !busy) void choose(e.dataTransfer.files[0])
          }}
        >
          {art ? (
            <img src={art} alt="背景预览" />
          ) : (
            <>
              <ImagePlus />
              <b>选择图片或拖到这里</b>
              <span>PNG、JPEG 或 WebP · 最大 12 MB</span>
            </>
          )}
        </button>
        <p className="help">
          图片会居中裁切至
          16∶9，作为游戏远景。请使用有权使用的素材。背景只保存在本机，发布和导出时随游戏一起打包。
        </p>
        {(locked || issue) && (
          <Note warn>{locked ? '场景已锁定，请先在 AI 游戏设计师的视听页解锁。' : issue}</Note>
        )}
      </div>
    </Modal>
  )
}
function Versions() {
  const { p, v, w, open, select, main, compare } = useStudio()
  return (
    <Modal
      title="平行版本"
      icon={<GitFork />}
      width={602}
      dismiss={() => open()}
      footer={
        <Btn kind="primary" icon={<Plus />} onClick={() => open('branch')}>
          新建分支
        </Btn>
      }
    >
      <div className="version-list">
        {[...p.versions].reverse().map(r => (
          <div key={r.id} className={'rev-row' + (r.id === v.id ? ' viewing' : '')}>
            <button className="rev-preview" onClick={() => select(r.id)}>
              <Picture s={r.spec} images={w.library} />
              <div>
                <b>{shortName(r)}</b>
                <p>{r.note}</p>
              </div>
            </button>
            <div>
              {p.head === r.id ? (
                <Badge tone="purple">主版本</Badge>
              ) : (
                <Btn className="slim" onClick={() => main(r.id)}>
                  设为主版
                </Btn>
              )}
              {v.id !== r.id ? (
                <Btn kind="ghost" className="slim" onClick={() => compare({ a: v.id, b: r.id })}>
                  对比
                </Btn>
              ) : (
                <Badge tone="green">预览中</Badge>
              )}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
function ActivityLog() {
  const { p, select, open } = useStudio()
  return (
    <Modal title="创作记录" icon={<History />} width={510} dismiss={() => open()}>
      <div className="activity-list">
        {p.events.map(x => (
          <button key={x.id} onClick={() => select(x.to, true)}>
            <div>
              <b>{x.title}</b>
              <p>{x.note}</p>
            </div>
            <time>{fmtTime(x.at)}</time>
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
    </Modal>
  )
}
function Memories() {
  const { w, workspace, open } = useStudio()
  return (
    <Modal title="跨项目经验库" icon={<Lightbulb />} dismiss={() => open()}>
      <div className="form-stack">
        <Note>
          仅记录你已授权的机制变化。新项目可选择优先测试这些机制，并用同样预算对照原搜索顺序。不会自动更改主版本，也不会训练模型。
        </Note>
        {!w.memory.length ? (
          <p className="empty-line">还没有授权经验。采纳实验版本后，可在版本记录中保存经盲测支持的机制。</p>
        ) : (
          w.memory.map(m => (
            <div key={m.id} className="switch-line">
              <div>
                <b>
                  {labels[m.kind]} · {m.note}
                </b>
                <p className="help">{fmtTime(m.at)}</p>
              </div>
              <Btn
                className="slim"
                onClick={() => workspace(w => ({ ...w, memory: w.memory.filter(x => x.id !== m.id) }))}
              >
                移除
              </Btn>
            </div>
          ))
        )}
      </div>
    </Modal>
  )
}
const exportKinds = [
  ['game', '可玩游戏', '独立 HTML，下载后用浏览器打开。', MonitorPlay],
  ['project', '可编辑项目', 'JSON 格式，含版本、设计对话、规则及模拟报告。', FileJson],
  ['design', '游戏设计稿', 'Markdown 文档，含目标、机制、参数与验证假设。', FileText],
  ['kit', '完整游戏源码', 'ZIP 压缩包，含源码、素材、设计稿和重建脚本。', Package],
  ['journey', '多章冒险', '按章节编排生成独立 HTML，含装备选择与两种结局。', MonitorPlay],
  ['journey-kit', '多章冒险源码', 'ZIP 含全部章节、素材、逐章回放及重建脚本。', Package],
  ['report', '实验报告', 'JSON 格式，含模拟样本与匿名盲测汇总。', SlidersHorizontal],
] as const
function Export() {
  const { p, v, w, open, toast, panel } = useStudio()
  const [type, select] = useState<(typeof exportKinds)[number][0]>(panel === 'design' ? 'design' : 'game')
  const [busy, wait] = useState(false),
    [issue, error] = useState('')
  const go = async () => {
    wait(true)
    error('')
    try {
      await deliver(type, p, v, w.library)
      open()
      toast('已生成下载文件。')
    } catch (e) {
      error(message(e))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal
      title="导出"
      icon={<Download />}
      description={p.name + ' / ' + shortName(v)}
      width={530}
      dismiss={() => open()}
      footer={
        <>
          <Btn onClick={() => open()}>取消</Btn>
          <Btn kind="primary" loading={busy} icon={<Download />} onClick={go}>
            下载{exportKinds.find(x => x[0] === type)?.[1]}
          </Btn>
        </>
      }
    >
      <div className="form-stack">
        <div className="delivery-choices">
          {exportKinds
            .filter(([id]) => v.spec.kind === 'space' || !id.startsWith('journey'))
            .map(([id, title, desc, Icon]) => (
              <button aria-pressed={type === id} key={id} onClick={() => select(id)}>
                <Icon />
                <div>
                  <b>{title}</b>
                  <p>{desc}</p>
                </div>
                {id === type ? <Check className="accent" /> : <span />}
              </button>
            ))}
        </div>
        {type === 'project' && (
          <Note>在顶栏项目菜单中可以重新导入。项目包含你的创意和对话，请仅与可信协作者共享。</Note>
        )}
        {issue && <Note warn>{issue}</Note>}
      </div>
    </Modal>
  )
}
function Publish() {
  const { p, v, w, open, boot, toast, track, saveStatus } = useStudio()
  const [id, set] = useState(v.id),
    [busy, wait] = useState(''),
    [issue, error] = useState('')
  const [links, list] = useState<Published[]>([]),
    [ask, setAsk] = useState('')
  const rev = lookup(p, id)!,
    hosted = boot.mode === 'SQLite'
  const [journey, tour] = useState(false)
  const campaign = useMemo(() => (journey ? compileCampaign(p) : undefined), [journey, p])
  const trials = useMemo(() => campaign?.episodes.map(x => witness(x.spec)), [campaign])
  const audit = useMemo(() => witness(rev.spec), [rev.spec])
  const label = campaign ? campaign.episodes.length + ' 章远征' : shortName(rev)
  useEffect(() => {
    if (hosted)
      releases(p)
        .then(list)
        .catch(e => error(message(e)))
  }, [])
  const go = async (mode: 'local' | 'portable') => {
    wait(mode)
    error('')
    try {
      if (mode === 'local') {
        const release = await publish(p, rev, journey)
        list(x => [release, ...x])
        track(act('发布本机试玩', label, rev.id))
        toast('已生成本机试玩链接')
      } else {
        await deliver(journey ? 'journey' : 'game', p, rev, w.library)
        track(act('生成离线游戏', label, rev.id))
        toast('已生成独立 HTML 文件')
      }
    } catch (e) {
      error(message(e))
    } finally {
      wait('')
    }
  }
  async function revoke(id: string) {
    if (ask !== id) {
      setAsk(id)
      return
    }
    try {
      await withdraw(id)
      list(links.filter(x => x.id !== id))
      setAsk('')
      toast('已撤回本机链接')
    } catch (e) {
      error(message(e))
    }
  }
  return (
    <Modal title="发布游戏" icon={<Send />} width={526} dismiss={() => open()}>
      <div className="form-stack">
        {v.spec.kind === 'space' && (
          <div className="auto-field">
            <b>发布完整多章远征</b>
            <Switch label="发布完整多章远征" on={journey} toggle={tour} disabled={!!busy} />
          </div>
        )}
        <div className="release-card">
          <Picture s={campaign?.episodes[0].spec || rev.spec} images={w.library} width={360} />
          <div>
            <h3>{p.name}</h3>
            {campaign ? (
              <p className="help">{campaign.episodes.map(x => x.title).join(' → ')}</p>
            ) : (
              <RevisionSelect versions={p.versions} value={id} onChange={set} label="要发布的版本" />
            )}
          </div>
        </div>
        {trials ? (
          trials.every(x => !!x.proof) ? (
            <div className="proof-line">
              <ShieldCheck size={17} />
              <span>{trials.length} 章均有脚本可通关 · 按章节基础配置，未使用额外装备。</span>
            </div>
          ) : (
            <Note warn>
              第 {trials.flatMap((x, i) => (x.proof ? [] : [i + 1])).join('、')} 章暂无通关记录，建议先试玩。
            </Note>
          )
        ) : audit.proof ? (
          <div className="proof-line">
            <ShieldCheck size={17} />
            <span>
              此地图已通过脚本试玩 · {cast(rev.spec)[audit.proof.policy]} ·{' '}
              {clock(rev.spec, audit.proof.frames, true)}
            </span>
          </div>
        ) : (
          <Note warn>
            当前地图的三种脚本均未达成目标，最高进度 {pct(audit.furthest)}
            。建议先自行通关，或在实验室降低挫败。
          </Note>
        )}
        <div className="delivery-text">
          <b>发送给其他人</b>
          <p>下载一个独立文件，直接发给朋友即可离线试玩。文件中不含工作台、编辑对话和测试记录。</p>
        </div>
        <Btn
          kind="primary"
          icon={<Download />}
          loading={busy === 'portable'}
          disabled={!!busy}
          onClick={() => go('portable')}
        >
          下载可分享的 HTML
        </Btn>
        {hosted && (
          <>
            <div className="rule" />
            <div className="delivery-text">
              <b>本机展示</b>
              <p>链接仅在本机服务运行时有效，其他设备无法直接访问。每个链接对应一个发布时的版本快照。</p>
            </div>
            <Btn
              icon={<LinkIcon />}
              disabled={!!busy || saveStatus !== '已保存'}
              loading={busy === 'local'}
              onClick={() => go('local')}
            >
              生成本机试玩链接
            </Btn>
            {links.map(x => (
              <div key={x.id} className="link-line">
                <div>
                  <a href={link(x.id)} target="_blank" rel="noreferrer">
                    {x.name} ·{' '}
                    {x.rid === '@journey' ? '多章远征' : lookup(p, x.rid) && refName(lookup(p, x.rid)!)}{' '}
                    <ExternalLink size={12} />
                  </a>
                  <small>{fmtTime(x.created)}</small>
                </div>
                <IconBtn
                  label="复制链接"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(link(x.id))
                      .then(() => toast('已复制本机链接'))
                      .catch(() => error(link(x.id)))
                  }
                >
                  <Copy />
                </IconBtn>
                <Btn className="slim" kind={ask === x.id ? 'danger' : 'ghost'} onClick={() => revoke(x.id)}>
                  {ask === x.id ? '确认撤回' : '撤回'}
                </Btn>
              </div>
            ))}
          </>
        )}
        {issue && <Note warn>{issue}</Note>}
      </div>
    </Modal>
  )
}
export function Dialogs({ dialog }: { dialog: Dialog }) {
  switch (dialog) {
    case 'reframe':
      return <ExploreDialog />
    case 'production':
      return <ProductionDialog />
    case 'auto':
      return <AutoDialog />
    case 'new':
      return <NewGame />
    case 'info':
    case 'rename':
      return <ProjectInfo renameOnly={dialog === 'rename'} />
    case 'settings':
      return <Preferences />
    case 'export':
      return <Export />
    case 'publish':
    case 'share':
      return <Publish />
    case 'branch':
      return <Branch />
    case 'versions':
      return <Versions />
    case 'hotkeys':
      return <Hotkeys />
    case 'art':
      return <Art />
    case 'history':
      return <ActivityLog />
    case 'storage':
      return <StorageInfo />
    case 'memory':
      return <Memories />
    default:
      return null
  }
}
