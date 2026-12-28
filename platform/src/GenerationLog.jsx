import { useEffect, useRef, useState } from 'react';

const duration=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');

export function GenerationLog({rows,start,running=false,recorded=false,resumed=false}){
  const [now,tick]=useState(Date.now);
  const [expanded,show]=useState(false);
  const list=useRef(null), follow=useRef(true);
  useEffect(()=>{
    if(!running)return;
    tick(Date.now());
    const timer=setInterval(()=>tick(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[running,start]);
  useEffect(()=>{
    if(!rows?.length)follow.current=true;
    if(running && follow.current && list.current)list.current.scrollTop=list.current.scrollHeight;
  },[running,rows]);
  const active=rows?.at(-1);
  if(!active)return null;
  const age=Math.max(0,Math.floor((now-start-active.ms)/1000));
  const session=rows.find(r=>r.command==='thread/started' && /^[a-f0-9-]{36}$/.test(r.threadId));
  const prompt=rows.find(r=>r.command==='prompt');
  const title=rows.find(r=>r.command==='thread/name/set');
  const design=rows.find(r=>r.command==='design');
  return <details className="gen-log" open={running}>
    <summary>
      <strong>{recorded?'回看这次生成':running?'Codex 正在创作':'查看生成过程'}</strong>
      <time>{duration(running?Math.max(active.ms,now-start):active.ms)}</time>
    </summary>
    {(session||prompt) && <div className="gen-session">
      {session && <>
        <div><strong>{session.model} · {session.effort}</strong>
          <a href={'codex://threads/'+session.threadId}>在 Codex 打开 ↗</a>
        </div>
        <div>{title?.detail || '桌面会话'}<small>{session.threadId}</small></div>
      </>}
      {prompt && <button type="button" aria-expanded={expanded} onClick={()=>show(!expanded)}>
        {expanded?'收起首轮原文':'查看首轮原文'}
      </button>}
      {expanded && prompt && <p>{prompt.detail}</p>}
    </div>}
    {resumed && <div className="gen-design">前 {resumed} 轮沿用创作台的原始回答，计时从续跑开始。</div>}
    {design && <div className="gen-design">{design.detail}</div>}
    <div className="gen-lines" tabIndex="0" aria-label="命令与返回结果" ref={list}
      onScroll={({currentTarget:e})=>{follow.current=e.scrollHeight-e.scrollTop-e.clientHeight<28;}}>
      {rows.map(({ms,command,detail},i)=><div className={command==='reject'?'rejected':''} key={i}>
        <time>{duration(ms)}</time>
        <div><code>{command}</code><div>{detail}</div></div>
      </div>)}
    </div>
    <div className="gen-foot">{running?(age?'上次更新在 '+age+' 秒前':'实时更新中'):'已记录 '+rows.length+' 条命令和结果'} · 仅显示公开信息</div>
  </details>;
}
