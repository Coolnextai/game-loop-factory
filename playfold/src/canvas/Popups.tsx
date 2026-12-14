import { useState, useEffect, useRef } from 'react'
import {
  ArrowRight,
  Check,
  FileDown,
  Download,
  BookOpen,
  Activity,
  ArrowUpRight,
  ChevronRight,
  PackageOpen,
  Workflow,
  Settings2,
  FolderPlus,
  Share2,
  Gamepad2,
} from 'lucide-react'
import { useStudio } from '../studio.tsx'
import { Btn, Modal, fmtTime, message } from '../components/ui.tsx'
import { api } from '../storage.ts'
import {
  checkpoints,
  modes,
  modeDetails,
  defaultBrief,
  team,
  duty,
  nodeOrder,
  nodeTitle,
  nextNode,
  begin,
  ver,
  isDraft,
  newBook,
  setMode,
  getMain,
  fromBrief,
  type Mode,
} from './flow.ts'
import { AimPick } from './Inspector.tsx'
import { nodeIcon, modeIcon, type Pop, useLine } from './context.tsx'
import { asset } from '../bell/art.ts'
import type { Aim } from '../bell/review.ts'
import { release, type Product } from './release.ts'
import { interpret } from './brief.ts'
const prompts = [
  '白发传铃使在云海群岛穿过双铃，以回身和拨弦唤醒沉睡的鲸。',
  '黑发男主穿过月下长桥，每一组铃都需要合拍收弦。',
  '日落时在断桥间跳跃，给新手更长的留影时间，自由选择下一次落点。',
]
const labels: Record<Pop, string> = {
  create: '新建游戏',
  settings: '制作设置',
  export: '导出与分享',
  process: '制作记录',
  history: '创作记录',
  instructions: '连线画布',
  modes: '三种创作模式',
  storage: '本机存储',
}
function NewBook() {
  const { b, classic, insert, dialog } = useLine(),
    { settings, pipeline } = useStudio()
  const [q, type] = useState(''),
    [title, name] = useState(''),
    [goal, pick] = useState<Aim>()
  const [mode, select] = useState<Mode>(b.mode)
  const [busy, start] = useState(false),
    [err, error] = useState('')
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])
  const current = goal || fromBrief(q).goal
  const go = async () => {
    start(true)
    error('')
    try {
      const brief = q.trim() || defaultBrief
      const fresh = newBook(title || '云海新章', brief, mode, current)
      const ctl = new AbortController()
      ctrl.current = ctl
      const fields = await interpret(fresh, brief, settings, ctl.signal)
      if (ctl.signal.aborted) return
      const built = { ...fresh, ...fields }
      insert(mode === 'pro' ? built : begin(built))
    } catch (e) {
      if (!ctrl.current?.signal.aborted) error(message(e))
    } finally {
      start(false)
    }
  }
  const I = modeIcon[mode]
  return (
    <Modal
      title={labels.create}
      icon={<FolderPlus />}
      width={614}
      dismiss={() => dialog()}
      footer={
        <>
          <Btn onClick={() => dialog()}>取消</Btn>
          <Btn kind="primary" icon={<I />} loading={busy} onClick={go}>
            {mode === 'auto' ? '开始全自动制作' : mode === 'director' ? '生成首轮提案' : '进入专业画布'}
          </Btn>
        </>
      }
    >
      <div className="fl-modal fl-fields">
        <button
          type="button"
          className="fl-next-pipeline"
          disabled={busy}
          onClick={() => pipeline('tide', { title, brief: q, mode })}
        >
          <Workflow />
          <span>
            <b>交给 AI 制作人立项</b>
            <small>并行设计多个玩法，安排剧情、NPC 和敌人</small>
          </span>
          <ArrowUpRight />
        </button>
        <div className="fl-template">
          <img src={asset('bellportrait')} alt="传铃使" />
          <div>
            <strong>二次元动作冒险</strong>
            <p>连线创作 · 留影与拨弦玩法</p>
          </div>
          <button className="fl-link" disabled={busy} onClick={() => classic(undefined, true)}>
            其他类型
            <ArrowUpRight />
          </button>
        </div>
        <label>
          项目名称
          <input
            maxLength={38}
            placeholder="云海新章"
            value={title}
            onChange={e => name(e.target.value)}
            disabled={busy}
          />
        </label>
        <label>
          创意
          <textarea
            data-focus
            maxLength={600}
            rows={3}
            value={q}
            placeholder={defaultBrief}
            onChange={e => type(e.target.value)}
            disabled={busy}
          />
        </label>
        <div className="fl-chips">
          {['云海双铃', '月下合拍', '轻松探索'].map((t, i) => (
            <button
              key={t}
              disabled={busy}
              onClick={() => {
                type(prompts[i])
                pick(undefined)
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <b>优先体验</b>
        <AimPick goal={current} set={pick} disabled={busy} />
        <b>创作模式</b>
        <div className="fl-options">
          {(Object.keys(modes) as Mode[]).map(k => (
            <button disabled={busy} aria-pressed={mode === k} key={k} onClick={() => select(k)}>
              <span>{modes[k]}</span>
            </button>
          ))}
        </div>
        <p>{modeDetails[mode]}</p>
        <p className="fl-note">
          {settings.model === 'astra'
            ? '将把简报与规则发送给已连接的 Astra 生成一次结构化提案，按服务用量计费。'
            : '本地规则会识别主角、场景、收弦方式与难度，在现有动作系统和素材库中组合。'}
        </p>
        {err && <div className="fl-warn">{err}</div>}
      </div>
    </Modal>
  )
}
function Configuration() {
  const { b, edit, dialog } = useLine()
  const { settings, configure, boot } = useStudio()
  const [model, source] = useState(settings.model),
    [token, key] = useState(settings.token),
    [budget, limit] = useState(settings.budget),
    [rounds, times] = useState(b.rounds)
  const optional = model === 'astra'
  const disabled = optional && ((!token.trim() && !boot.connected) || boot.mode !== 'SQLite')
  return (
    <Modal
      title={labels.settings}
      icon={<Settings2 />}
      width={510}
      dismiss={() => dialog()}
      footer={
        <>
          <Btn onClick={() => dialog()}>取消</Btn>
          <Btn
            disabled={disabled}
            kind="primary"
            onClick={() => {
              if (b.rounds !== rounds) edit(v => ({ ...v, rounds }))
              configure({ model, token: optional ? token.trim() : '', budget })
              dialog()
            }}
          >
            保存设置
          </Btn>
        </>
      }
    >
      <div className="fl-modal fl-fields">
        <b>简报提案来源</b>
        <div className="fl-options">
          <button onClick={() => source('local')} aria-pressed={!optional}>
            <span>本地规则</span>
          </button>
          <button onClick={() => source('astra')} aria-pressed={optional} disabled={boot.mode !== 'SQLite'}>
            <span>Astra 6.3</span>
          </button>
        </div>
        {optional ? (
          <>
            <p>
              创建或应用简报时调用一次模型，发送简报、目标和规则。需有对应接口访问权限，费用由模型服务计收。角色职责按同一份结构化提案组织。
            </p>
            <label>
              API 密钥
              <input
                type="password"
                autoComplete="off"
                value={token}
                placeholder={boot.connected ? '已配置服务端密钥，可留空' : '仅保留在本次页面内存'}
                onChange={e => key(e.target.value)}
              />
            </label>
            <label>
              单次输出上限　{budget} tokens
              <input
                type="range"
                min="800"
                max="4500"
                step="100"
                value={budget}
                onChange={e => limit(+e.target.value)}
              />
            </label>
          </>
        ) : (
          <p>
            无需联网或密钥。由规则解析创意，在当前玩法与素材范围内构建。
            {boot.mode !== 'SQLite' ? '使用本机服务版可连接模型。' : ''}
          </p>
        )}
        <label className="fl-select">
          全自动复验上限
          <select value={rounds} disabled={!!b.job} onChange={e => times(+e.target.value)}>
            {[1, 2, 3, 4, 5].map(i => (
              <option key={i} value={i}>
                {i} 轮
              </option>
            ))}
          </select>
        </label>
        <p>
          全自动由本地脚本试玩、调参和复验，连续两轮没有提升会提前结束。切换模式不会自行发起付费调用。
          {boot.mode === 'SQLite'
            ? '关闭页面后，本机服务仍可完成已提交的任务。'
            : '离线版需保持页面打开，重开后从上次保存的设计继续。'}
        </p>
        <div className="fl-note">提案来源与原工作台共用设置。工作台不会导出密钥，也不会自动发布。</div>
      </div>
    </Modal>
  )
}
function Export() {
  const { b, dialog, edit } = useLine(),
    { boot, toast, saveStatus, w, error, flush } = useStudio()
  const [busy, start] = useState(''),
    [err, warn] = useState('')
  const [links, set] = useState<{ id: string; rid: string; name: string; created: number }[]>([])
  const [confirm, ask] = useState('')
  const main = getMain(b),
    local = boot.mode === 'SQLite'
  const items = [
    ['game', '独立游戏 HTML', '直接在浏览器中离线游玩', Gamepad2],
    ['kit', '游戏源码与素材', '含独立版、规则和回放验证脚本', PackageOpen],
    ['project', '创作项目', '含草稿、画布与版本，排除真人按键和盲测答卷', Workflow],
    ['design', '游戏设计文档', '制作目标、玩法、关卡与评审', BookOpen],
    ['audit', '复验记录', '每轮候选、复验、采纳与盲测摘要', Activity],
  ] as const
  async function save(type: Product) {
    start(type)
    warn('')
    try {
      await release(b, type)
      toast('已生成导出文件')
    } catch (e) {
      warn(message(e))
    } finally {
      start('')
    }
  }
  useEffect(() => {
    if (local)
      void api('releases?project=' + encodeURIComponent(b.id))
        .then(r => set(r.releases ?? r))
        .catch(e => warn(message(e)))
  }, [])
  async function publish() {
    start('publish')
    warn('')
    try {
      if (!w.desk?.books.some(f => f.id === b.id)) {
        edit(p => ({ ...p }))
        await flush()
      }
      const added = await api('releases', 'POST', { project: b.id, revision: 'bell-' + main!.num })
      set(rows => [added, ...rows])
    } catch (e) {
      warn(message(e))
    } finally {
      start('')
    }
  }
  return (
    <Modal title={labels.export} width={532} icon={<Download />} dismiss={() => dialog()}>
      <div className="fl-modal fl-exportroom">
        <p>
          {main
            ? '游戏导出使用已合成的 ' + ver(main.num) + (isDraft(b) ? '。草稿有未合成修改。' : '。')
            : '请先完成合成，再导出可玩版本。'}
        </p>
        {items.map(([key, name, note, I]) => (
          <button
            key={key}
            disabled={
              !!busy || ((key === 'game' || key === 'kit') && !main) || (key === 'audit' && !b.reviews.length)
            }
            onClick={() => save(key)}
          >
            <I />
            <div>
              <b>{name}</b>
              <p>{note}</p>
            </div>
            <FileDown />
          </button>
        ))}
        {local && (
          <div className="fl-local">
            <h3>本机试玩链接</h3>
            <p>生成固定快照。仅这台电脑上运行服务时可用。</p>
            <Btn
              icon={<Share2 />}
              disabled={!main || !!busy || !!error || saveStatus === '保存中'}
              kind="tint"
              onClick={publish}
            >
              生成本机链接
            </Btn>
            {Array.isArray(links) &&
              links.map(l => (
                <div key={l.id}>
                  <a href={'/play/' + l.id} target="_blank" rel="noreferrer">
                    {l.rid.replace('bell-', 'V')} · {fmtTime(l.created)} <ArrowUpRight />
                  </a>
                  <button
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(location.origin + '/play/' + l.id)
                        .then(() => toast('链接已复制'))
                        .catch(() => warn('可右键复制链接。'))
                    }}
                  >
                    复制
                  </button>
                  <button
                    onClick={async () => {
                      if (confirm !== l.id) {
                        ask(l.id)
                        return
                      }
                      try {
                        await api('releases/' + l.id, 'DELETE')
                        set(rows => rows.filter(f => f.id !== l.id))
                      } catch (e) {
                        warn(message(e))
                      }
                    }}
                  >
                    {confirm === l.id ? '确定撤回' : '撤回'}
                  </button>
                </div>
              ))}
          </div>
        )}
        {err && <div className="fl-warn">{err}</div>}
      </div>
    </Modal>
  )
}
export function Popups({ which }: { which: Pop }) {
  const { b, edit, dialog, inspect, live, watch } = useLine()
  const { boot, saveStatus, error, retry } = useStudio()
  if (which === 'create') return <NewBook />
  if (which === 'settings') return <Configuration />
  if (which === 'export') return <Export />
  return (
    <Modal title={labels[which]} icon={<Workflow />} width={568} dismiss={() => dialog()}>
      <div className="fl-modal">
        {which === 'modes' && (
          <div className="fl-column">
            {(Object.keys(modes) as Mode[]).map(k => {
              const I = modeIcon[k]
              return (
                <button
                  key={k}
                  className="fl-pick"
                  aria-pressed={b.mode === k}
                  onClick={() => {
                    edit(v => setMode(v, k))
                    dialog()
                  }}
                >
                  <I />
                  <div>
                    <b>{modes[k]}</b>
                    <p>{modeDetails[k]}</p>
                  </div>
                  {b.mode === k ? <Check /> : <ArrowRight />}
                </button>
              )
            })}
            <p>{b.job ? '切换模式会停止当前批次。' : ''}切换保留所有已保存构建与参数锁。</p>
          </div>
        )}
        {which === 'instructions' && (
          <>
            <div className="fl-column">
              <p>
                点开节点看产物与负责人。拖动节点重新编排，拖动空白处平移。用缩放按钮、触控板双指捏合或 Ctrl
                加滚轮缩放。
              </p>
              <p>
                实线表示制作输入。虚线表示将试玩结果交回设计。改动只标记受影响的下游，合成成功前会保留上一版。
              </p>
              <h3>在画布上打磨玩法</h3>
              <p>
                点「聚焦玩法」，再点留影、拉弦、收弦或共鸣。左侧白模与右侧实机定位到同一帧。拖动时间轴，点任一画面就能接管。
              </p>
              <p>
                「两种落点」只改一次收弦。「同键比版」让同一串按键跑过不同规则。在自动进化的结论旁可以打开对应的输入证据。
              </p>
              <p>
                点候选条或切换规则先预览。对测只比较当前设计和试案。导演选规则，专业模式还能试调并锁定数值。按
                Esc 退出预览。
              </p>
              <p>
                选择全自动轮数并运行后，符合条件的方案会生成新版本。点轮次回看当时的规则和证据。目标分来自脚本复验，真人反馈需单独收集。
              </p>
              <p>键盘可用 Tab 选择节点，方向键移动，回车查看。试玩中按 B 切换白模，G 显示路线。</p>
            </div>
          </>
        )}
        {(which === 'modes' || which === 'instructions') && (
          <>
            <h3>职责与交接</h3>
            {nodeOrder.map(k => {
              const I = nodeIcon[k]
              return (
                <button
                  key={k}
                  className="fl-role"
                  onClick={() => {
                    dialog()
                    inspect(k)
                  }}
                >
                  <I />
                  <div>
                    <b>
                      {team[k]} · {nodeTitle[k]}
                    </b>
                    <p>{duty[k]}</p>
                  </div>
                  <ChevronRight />
                </button>
              )
            })}
          </>
        )}
        {which === 'storage' && (
          <div className="fl-column">
            <b>
              {boot.mode} · {saveStatus}
            </b>
            <p>{error || '样板在编辑后写入工作区。创作过程与本机输入可保存，导出项目不包含真人按键。'}</p>
            {error && <Btn onClick={retry}>重试保存</Btn>}
            <Btn onClick={() => dialog('export')}>导出项目</Btn>
          </div>
        )}
        {(which === 'process' || which === 'history') && (
          <>
            {live && (
              <p className="fl-note">
                {live.step} · {live.tests} 局
              </p>
            )}
            {!!checkpoints(b).length && (
              <Btn className="fl-log-start" kind="tint" icon={<Workflow />} onClick={() => watch()}>
                在画布上回放制作过程
              </Btn>
            )}
            {!b.events.length && <p>还没有制作记录。可以从{nodeTitle[nextNode(b)]}开始。</p>}
            {b.events.map((e, i) => (
              <button
                key={i}
                className="fl-role fl-log"
                onClick={() => {
                  if (e.frame) watch(checkpoints(b).indexOf(e as ReturnType<typeof checkpoints>[number]))
                  else {
                    dialog()
                    inspect(e.node)
                  }
                }}
              >
                <div>
                  <small>
                    {team[e.node]}　·　
                    {b.origin === 'sample' && e.at === Date.UTC(2026, 11, 13) ? '内置样板' : fmtTime(e.at)}
                  </small>
                  <b>{e.caption}</b>
                  <p>{e.detail}</p>
                </div>
                <ChevronRight />
              </button>
            ))}
          </>
        )}
      </div>
    </Modal>
  )
}
