import { useRef } from 'react'
import {
  Workflow,
  PanelsTopLeft,
  ChevronDown,
  Columns2,
  Repeat2,
  Orbit,
  History,
  Settings,
  Send,
  Download,
  Check,
  CloudCheck,
  Plus,
  FolderInput,
  Pencil,
  CloudOff,
  LoaderCircle,
} from 'lucide-react'
import { AutoButton } from './Automatic.tsx'
import { Logo, IconBtn, Btn, outside } from './ui.tsx'
import { useStudio, type Tab } from '../studio.tsx'
import { active } from '../core/project.ts'
import { labels } from '../core/spec.ts'
import { Picture } from '../runtime/Stage.tsx'

export function Navigation({ mobile = false }: { mobile?: boolean }) {
  const { tab, setTab, parallel, openParallel, go } = useStudio()
  const links: [Tab | 'parallel', string, React.ReactNode][] = [
    ['studio', '创作台', <PanelsTopLeft />],
    ['parallel', '平行试玩', <Columns2 />],
    ['lab', 'RSI 进化', <Repeat2 />],
    ['history', '版本记录', <History />],
  ]
  return (
    <nav
      className={mobile ? 'main-nav phone-nav' : 'main-nav'}
      aria-label={mobile ? '移动端主导航' : '主导航'}
    >
      {links.map(([key, name, icon]) => (
        <button
          key={key}
          aria-current={(parallel ? 'parallel' : tab) === key ? 'page' : undefined}
          onClick={() => {
            if (key === 'parallel') {
              openParallel()
              return
            }
            if (key === 'lab' && (parallel || tab !== 'lab')) go('evolve')
            setTab(key)
          }}
        >
          {icon}
          {name}
        </button>
      ))}
    </nav>
  )
}
export function Header() {
  const {
    p,
    w,
    open,
    changeProject,
    navOpen,
    menu,
    importFile,
    saveStatus,
    error,
    boot,
    busy,
    showcase,
    canvas,
  } = useStudio()
  const ref = outside<HTMLDivElement>(navOpen, () => menu(false)),
    input = useRef<HTMLInputElement>(null)
  return (
    <header className="topbar">
      <div className="brand-group">
        <Logo />
        <div className="bar-divider" />
        <div className="project-box" ref={ref}>
          <button
            className="project-title"
            title="切换或新建项目"
            onClick={() => menu(!navOpen)}
            aria-expanded={navOpen}
          >
            <strong>{p.name}</strong>
            <ChevronDown size={15} />
          </button>
          {navOpen && (
            <div className="popover project-popup">
              <div className="popup-label">
                <span>我的游戏</span>
                <IconBtn label="重命名项目" onClick={() => open('rename')}>
                  <Pencil />
                </IconBtn>
              </div>
              <button className="pop-action accent" onClick={() => canvas()}>
                <Workflow />
                渡铃 · 连线创作台
              </button>
              {w.desk?.books
                .filter(b => b.id !== 'bell-archipelago')
                .map(b => (
                  <button key={b.id} className="pop-action" onClick={() => canvas(b.id)}>
                    <Workflow />
                    {b.title}
                  </button>
                ))}
              <div className="project-list">
                {w.list.map(item => (
                  <button
                    className="project-item"
                    key={item.id}
                    disabled={!!busy}
                    onClick={() => changeProject(item.id)}
                  >
                    <Picture s={active(item).spec} images={w.library} width={120} />
                    <span>
                      <b>{item.name}</b>
                      <small>
                        {labels[active(item).spec.kind]} · {item.versions.length} 个版本
                      </small>
                    </span>
                    {p.id === item.id && <Check className="accent" size={16} />}
                  </button>
                ))}
              </div>
              <div className="rule" />
              <button
                className="pop-action"
                aria-label="新建空白游戏"
                disabled={!!busy}
                onClick={() => open('new')}
              >
                <Plus />
                新建游戏
              </button>
              <button className="pop-action" disabled={!!busy} onClick={showcase}>
                <Orbit />
                平行制作示例
              </button>
              <button className="pop-action" disabled={!!busy} onClick={() => input.current?.click()}>
                <FolderInput />
                导入项目
              </button>
            </div>
          )}
          <input
            hidden
            type="file"
            accept=".json,.playfold"
            ref={input}
            onChange={e => {
              const f = e.target.files?.[0]
              if (f) void importFile(f)
              e.target.value = ''
            }}
          />
        </div>
        <IconBtn label="新建游戏" className="create-game-head" onClick={() => open('new')} disabled={!!busy}>
          <Plus />
        </IconBtn>
        <button
          className={'saved-mark' + (error ? ' trouble' : '')}
          title={error || saveStatus + ' · ' + boot.mode}
          onClick={() => open('storage')}
        >
          {error || boot.mode === '内存' ? (
            <CloudOff />
          ) : saveStatus === '保存中' ? (
            <LoaderCircle className="spin" />
          ) : (
            <CloudCheck />
          )}
          <span>{saveStatus}</span>
        </button>
      </div>
      <Navigation />
      <div className="header-actions">
        <AutoButton />
        <IconBtn label="设置" onClick={() => open('settings')}>
          <Settings />
        </IconBtn>
        <span className="header-separator" />
        <Btn className="export-btn" icon={<Download />} onClick={() => open('export')} aria-label="导出">
          <span>导出</span>
        </Btn>
        <Btn kind="normal" className="publish-btn" icon={<Send />} onClick={() => open('publish')}>
          发布
        </Btn>
      </div>
    </header>
  )
}
