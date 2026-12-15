import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import { App } from './App.tsx'
import { boot } from './storage.ts'
import { Logo, Btn, message } from './components/ui.tsx'
import './studio.css'
import './panels.css'
import './labs.css'
import './responsive.css'
import './next.css'
import './production.css'

const root = createRoot(document.getElementById('root')!)
boot()
  .then(initial => root.render(<App initial={initial} />))
  .catch(e => {
    root.render(
      <div className="boot-error">
        <Logo />
        <h1>工作区未能打开</h1>
        <p>{message(e)}</p>
        <p>请确认本机服务仍在运行。已有数据不会被覆盖。</p>
        <Btn kind="primary" onClick={() => location.reload()}>
          重新加载
        </Btn>
      </div>,
    )
  })
