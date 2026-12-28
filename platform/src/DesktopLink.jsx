import { useState } from 'react';
import { Monitor, Unplug } from 'lucide-react';
import { connectedDesktop, DESKTOP, disconnectDesktop, pairDesktop } from '../../src/act/desktop.js';

export function DesktopLink({busy,change}){
  const [paired,setPaired]=useState(()=>!!connectedDesktop());
  const [pending,setPending]=useState(false);
  const [problem,setProblem]=useState('');
  const local=location.origin===DESKTOP;
  async function toggle(){
    setProblem('');setPending(true);
    try{
      if(paired)disconnectDesktop();else await pairDesktop();
      setPaired(!paired);change(!paired);
    }catch(e){setProblem(e.message);}
    finally{setPending(false);}
  }
  return <div className="desktop-link">
    <div>
      {paired?<strong><Monitor size={16}/> 已连接 Codex 桌面版</strong>:<button type="button" className="btn" onClick={toggle} disabled={busy||pending}>
        <Monitor size={16}/>{pending?'请在本机窗口确认':'连接本机 Codex'}</button>}
      {paired&&!local&&<button type="button" className="keylink" onClick={toggle} disabled={busy}><Unplug size={14}/>断开</button>}
    </div>
    {!paired&&<small>先在电脑的工坊目录运行 <code>npm run desktop</code>，也可<a href={DESKTOP+'/?start=first'} target="_blank" rel="noopener noreferrer">直接打开本机创作台</a>。</small>}
    {problem&&<small role="alert">{problem}</small>}
  </div>;
}
