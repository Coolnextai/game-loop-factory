// The studio. SU.23 (the user, 12-15: "不是面向用户而是面向agent的……我想尝试要自己找一行蓝色小字点进去才能看到";
// docs/27 walks every task a person does here): one screen made of what a person making a game looks at — the
// game in the middle (the whole, or the stage of the part picked), the parts beside it, the conversation on the
// other side. Picking a part is trying it; a change waits under the parts and is kept with one 保存; 和改之前比
// shows up once something was changed. What the program and the AI need — the flow from wish to whitebox, the
// design skeleton and its checkup, the base's lists, what the AI reads — is under 给开发者.
// Before: Playfold 6.0's shell (SU.1) with five pages (canvas, skeleton, parts, play, compare) and the producer
// reporting the solver; machine play-testing was left out on purpose (whether a game is fun is the player's to say).
import { published } from '../../src/act/release.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Boxes, Check, ChevronDown, ChevronRight, CircleAlert, Columns2, KeyRound, LoaderCircle, MessageSquareText, Play, Puzzle, Undo2, Workflow } from 'lucide-react';
import { FlowSurface } from './FlowSurface.jsx';
import { blocksFor } from './Nodes.jsx';
import { Detail, SkeletonPage } from './Pages.jsx';
import { ComparePage } from './Compare.jsx';
import { BasePage } from './Base.jsx';
import { Differs, usePartDraft } from './Data.jsx';
import { canFinish, PartsPanel, Viewport } from './Make.jsx';
import { Btn, IconBtn, Logo } from './ui.jsx';
import { GenerationLog } from './GenerationLog.jsx';
import { DesktopLink } from './DesktopLink.jsx';
import { keyStore, useChat, studioStore } from './useChat.js';
import { asWork, workList } from './works.js';
import { WorkDialog } from './WorkDialog.jsx';
import { ENTRIES, ORIGINAL } from './entries.js';
import { StartPage } from './Start.jsx';
import { Experience } from './Experience.jsx';

const DEV = [
  { id: 'canvas', name: '制作过程' },
  { id: 'skeleton', name: '策划骨架和体检' },
  { id: 'base', name: '底座清单' },
  { id: 'ai', name: 'AI 读到的说明' },
];
// the old page names in a link passed on before SU.23
const OLD = { canvas: 'canvas', skeleton: 'skeleton', base: 'base' };

// where the studio is, in the address: ?p=<game>&part=<part>&view=<place>&dev=<tab>&cmp=1 (a link to it can be passed on);
// no game: the first screen, where a game starts (SU.21: gameplay cards, or an example game)
const readQuery = () => {
  const q = new URLSearchParams(location.search);
  const page = q.get('page');
  return {
    p: q.get('p') || '',
    first: q.get('start') === 'first',
    part: q.get('part') || '',
    view: q.get('view') || '',
    dev: DEV.some((x) => x.id === q.get('dev')) ? q.get('dev') : OLD[page] || '',
    cmp: q.get('cmp') === '1' || page === 'compare',
  };
};
const writeQuery = (s) => {
  const q = new URLSearchParams();
  if (s.p) q.set('p', s.p);
  else if (s.first && !s.dev) q.set('start', 'first');
  if (s.part) q.set('part', s.part);
  if (s.view) q.set('view', s.view);
  if (s.dev) q.set('dev', s.dev);
  if (s.cmp) q.set('cmp', '1');
  const u = `${location.pathname}${q.toString() ? `?${q}` : ''}`;
  if (u !== location.pathname + location.search) history.replaceState(null, '', u);
};

const useWide = () => {
  const [wide, set] = useState(() => matchMedia('(min-width: 1100px)').matches);
  useEffect(() => { const m = matchMedia('(min-width: 1100px)'); const f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return wide;
};

const startSide = () => matchMedia('(pointer: coarse)').matches ? 'play' : 'parts';

export function Studio() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(null);
  const [state, setState] = useState(readQuery);
  const [myWorks, setMyWorks] = useState(() => workList(studioStore));
  const [workMode, setWorkMode] = useState('');
  const [scene, setScene] = useState(null);
  const [at, setAt] = useState(null); // a section of the skeleton to scroll to
  const [detail, setDetail] = useState(null);
  const [side, setSide] = useState(startSide);
  const wide = useWide();
  const input = useRef(null);
  useEffect(() => { fetch(published('studio/data.json')).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(setData).catch((e) => setFailed(String(e))); }, []);
  useEffect(() => writeQuery(state), [state]);
  const projects = useMemo(() => data ? [
    ...myWorks.flatMap((w) => {
      const src = w.base === ORIGINAL.id ? { ...ORIGINAL, parts: [], opening: true } : data.projects.find((x) => x.id === w.base);
      return src ? [asWork(src, w)] : [];
    }), ...data.projects,
  ] : [], [data, myWorks]);
  const built = projects.find((x) => x.id === state.p) || projects.find((x) => x.id === ENTRIES[0].id);
  const missing = state.p.includes('~work-') && built?.id !== state.p;
  const starting = !state.p && !state.dev;
  // the game as the chat changed it (SU.2): worked out again by the same checks; else as built
  const chat = useChat(missing ? null : built);
  const p = useMemo(() => {
    if (!built || !chat.live) return built;
    const current = { ...chat.live, img: built.img, talked: chat.history.map((h) => h.text) };
    return built.work ? asWork(current, built.work) : current;
  }, [built, chat.live, chat.history]);
  const d = usePartDraft(!missing && p ? p : { id: '', parts: [] }, chat);
  const set = useCallback((o) => setState((s) => ({ ...s, ...o })), []);
  const pick = useCallback((id) => { setState((s) => ({ ...s, p: id, first: false, part: '', view: '', cmp: false })); setDetail(null); setScene(null); setSide(startSide()); }, []);
  const choose = useCallback((part) => set({ part }), [set]);
  // the links in the developer's flow: to a part means the main screen with that part picked
  const partFor = (id) => (p?.parts || []).find((x) => x.id === id || x.components.includes(id))?.id || '';
  const go = (page, section = null) => {
    if (page === 'skeleton' || page === 'base' || page === 'canvas') { set({ dev: page, cmp: false }); setAt(section); return; }
    if (page === 'compare') { set({ cmp: true, dev: '' }); return; }
    set({ dev: '', cmp: false, part: page === 'data' ? partFor(section) : '' });
    if (page === 'data' && !wide) setSide('parts');
  };
  const ask = () => { set({ dev: '', cmp: false }); if (!wide) setSide('talk'); setTimeout(() => input.current?.focus(), 50); };

  if (failed) return <div className="fatal">创作台的数据没读到（{failed}）。先跑 <code>node scripts/platform-build.mjs site --serve</code>。</div>;
  if (!data || !p) return <div className="loading"><Logo />读取中…</div>;
  if (p.opening && !starting) return <div className="loading"><Logo />
    {chat.opening ? '正在打开「' + p.name + '」…' : (chat.talk.at(-1)?.them || '这份作品已移除，可以从文件重新导入。')}
    <a href="./">回到工坊</a>
  </div>;
  const part = (p.parts || []).find((x) => x.id === state.part) || null;
  const changed = chat.history.length > 0;
  const compare = () => set({ cmp: true, dev: '' });
  const view = <Viewport key={"game-" + p.id} p={p} part={part} back={() => choose('')} draftGame={d.draftGame} rev={chat.rev} view={state.view} setView={(v) => set({ view: v })} onScene={(s) => { setScene(s); if (s && !wide) setSide('talk'); }} />;
  const parts = <PartsPanel p={p} d={d} chat={chat} sel={state.part} pick={choose} compare={compare} />;
  const rail = <Rail key={p.id} p={p} chat={chat} input={input} compare={compare} wide={wide} visible={wide || side === 'talk'} direction={() => setWorkMode('brief')} scene={scene} clearScene={() => setScene(null)} />;
  let body;
  const created = (id) => { setMyWorks(workList(studioStore)); pick(id); };
  if (starting) body = <StartPage data={data} wide={wide} open={pick} created={created} first={state.first} />;
  else if (missing) body = <div className="loading" role="alert">
    这台设备上找不到这份作品。请从左上角导入作品文件，或打开作者分享的盲测链接。
  </div>;
  else if (state.cmp) body = <main className="main"><ComparePage p={p} rev={chat.rev} wide={wide} back={() => set({ cmp: false })} /></main>;
  else if (state.dev) body = <DevPage p={p} d={d} chat={chat} tab={state.dev} setTab={(dev) => set({ dev })} at={at} blocks={blocksFor(p, { go, playAt: (v) => { set({ dev: '', part: '', view: v || '' }); }, view: state.view, setView: (v) => set({ view: v }), ask, show: (...w) => setDetail(w) })} state={state} set={set} showDetail={setDetail} />;
  else if (wide) body = <div className="make">{rail}{view}{parts}</div>;
  else body = (
    <div className="make narrow" data-side={side}>
      {view}
      <div className="seg sidepick" role="tablist">
        <button type="button" role="tab" aria-selected={side === 'play'} onClick={() => setSide('play')}><Play />试玩</button>
        <button type="button" role="tab" aria-selected={side === 'parts'} onClick={() => setSide('parts')}><Puzzle />部件{d.changes.length > 0 && <i className="dot">{d.changes.length}</i>}</button>
        <button type="button" role="tab" aria-selected={side === 'talk'} onClick={() => setSide('talk')}><MessageSquareText />说一句改它{chat.busy && <LoaderCircle className="spin" />}</button>
      </div>
      {side === 'parts' && <div className="under">{parts}</div>}
      <div className="under" hidden={side !== 'talk'}>{rail}</div>
    </div>
  );
  return (
    <div className={`shell${wide ? '' : ' narrow'}${state.dev ? ' dev' : ''}${state.cmp ? ' page-compare' : ''}`}>
      <header className="top">
        <div className="brand">
          <a className="logo" href="./" aria-label="玩法工坊"><Logo /><b>玩法工坊</b></a>
          <span className="sep" />
          <ProjectMenu projects={projects} p={starting || missing ? null : p} pick={pick} start={() => set({ p: '', first: false, dev: '', part: '', view: '', cmp: false })} action={setWorkMode} busy={chat.busy || !!chat.pending} />
        </div>
        {!missing && <div className="tools">
          {changed && !state.cmp && !starting && <button type="button" className="btn" onClick={compare}><Columns2 /><span>{wide ? '和改之前比' : '比'}</span></button>}
          {!starting && <button type="button" className="devlink" aria-pressed={!!state.dev} onClick={() => set({ dev: state.dev ? '' : 'canvas', cmp: false })} title="制作过程、策划骨架、底座清单、AI 读到的说明：给开发者看的，做游戏用不到"><Boxes /><span>{state.dev ? '回到游戏' : '给开发者'}</span></button>}
          {wide && !starting && <a className="btn dark" href={p.play} target="_blank" rel="noreferrer"><Play /><span>新窗口玩</span></a>}
        </div>}
      </header>
      <div className="body">{body}</div>
      {workMode && <WorkDialog mode={workMode} p={p} chat={chat} close={() => setWorkMode('')} open={created} />}
      {detail && <Detail what={detail} p={p} close={() => setDetail(null)} />}
    </div>
  );
}

/** For developers: how the game was made, its skeleton and checkup, the base's lists, what the AI reads. */
function DevPage({ p, d, chat, tab, setTab, at, blocks, state, set, showDetail }) {
  const fin = canFinish(p);
  const allOk = (!p.checkup || !p.checkup.bad.length) && !p.sources.homeless.length && (!p.solve || p.solve.none || p.solve.done);
  const status = (
    <div className="status">
      <button type="button" onClick={() => showDetail(['solve'])}>
        {allOk ? <Check className="okc" /> : <CircleAlert className="badc" />}
        <span>{!allOk ? '有没过的检查' : p.solve?.done ? '检查和求解都过' : '基础检查通过'}</span>
        <ChevronRight />
      </button>
    </div>
  );
  return (
    <main className="main devpage">
      <div className="devtabs">
        <nav className="seg">{DEV.map((x) => <button type="button" key={x.id} aria-pressed={tab === x.id} onClick={() => setTab(x.id)}>{x.name}</button>)}</nav>
        <small className="muted">给开发者：程序和 AI 用的东西，做游戏用不到{fin ? ` · ${fin.text}` : ''}</small>
      </div>
      <div className="devbody">
        {tab === 'canvas' && <FlowSurface blocks={blocks} status={status} />}
        {tab === 'skeleton' && <SkeletonPage p={p} at={at} />}
        {tab === 'base' && <BasePage view={state.view} setView={(v) => set({ view: v })} />}
        {tab === 'ai' && (
          <div className="scroll"><div className="page">
            <h1>AI 读到的说明</h1>
            <p className="lead">在聊天里说一句话，AI 先读这些：每个部件能改什么、改了会怎样。人在部件卡片里只看得到放开给人的几个。</p>
            {!p.chat && <div className="empty">「{p.name}」不能用一句话改，没有给 AI 的说明。</div>}
            {d.failed && <div className="empty">没读到：{d.failed}</div>}
            {d.full && <Differs full={d.full} draft={d.draft} set={d.set} busy={chat.busy} />}
            {d.ai && <pre className="aitext">{d.ai}</pre>}
          </div></div>
        )}
      </div>
    </main>
  );
}

function ProjectMenu({ projects, p, pick, start, action, busy }) {
  const [open, set] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) set(false); };
    addEventListener('pointerdown', off);
    return () => removeEventListener('pointerdown', off);
  }, [open]);
  // a gameplay alone is tried on its stage inside a game now (SU.23), so the menu holds games
  const groups = [['我的作品', projects.filter((x) => x.work)], ['示例游戏', projects.filter((x) => x.kind === 'game' && !x.work)], ['给开发者', projects.filter((x) => x.kind === 'base')]];
  const run = (v) => { set(false); action(v); };
  return (
    <div className="projmenu" ref={ref}>
      <button type="button" className="proj" aria-expanded={open} onClick={() => set(!open)}><b>{p ? p.name : '新游戏'}</b><ChevronDown /></button>
      {open && (
        <div className="menu" role="menu">
          <div>
            <button type="button" role="menuitem" aria-current={!p} onClick={() => { start(); set(false); }}><span>做一个新游戏：先挑玩法</span></button>
            {p?.kind === 'game' && <>
              <button type="button" role="menuitem" disabled={busy} onClick={() => run('copy')}>另存为我的作品</button>
              <button type="button" role="menuitem" disabled={busy} onClick={() => run('export')}>导出作品</button>
            </>}
            <button type="button" role="menuitem" disabled={busy} onClick={() => run('import')}>导入作品</button>
          </div>
          {groups.map(([name, xs]) => xs.length > 0 && (
            <div key={name}>
              <h4>{name}</h4>
              {xs.map((x) => (
                <button type="button" role="menuitem" key={x.id} aria-current={x.id === p?.id} onClick={() => { pick(x.id); set(false); }}>
                  <span>{x.name}</span>
                  {x.kind === 'game' && <em className={`tag${x.tag === '一句话加的' ? ' add' : ''}`}>{x.tag}</em>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the producer says about this game, in a player's words: what it is, whether it can be finished, what to do. */
function producerSays(p, wide) {
  const out = [];
  // the gameplays are the parts that say they are one (parts.js group), not every module the game runs
  const plays = p.playNames?.length ? p.playNames : (p.parts || []).filter((x) => x.group === 'play' && x.state !== 'none' && x.state !== 'off').map((x) => x.name);
  out.push(`这是「${p.name}」${plays.length ? `，玩法有${plays.join('、')}` : ''}。`);
  if (p.talked?.length) out.push(`你说过 ${p.talked.length} 句，改了：${p.changes.join('；')}。`);
  const fin = canFinish(p);
  if (fin) out.push(fin.ok && p.nights ? '通关路线可达。能不能守住，进游戏试试。' : `${fin.text}。`);
  if (p.chat === 'model') out.push(`${wide ? '点右边' : '点「部件」里'}的一个部件，${wide ? '中间' : '上面'}就只放它，单独试；想改哪里，在下面说一句。`);
  return out;
}

function Rail({ p, chat, input, compare, wide, visible, direction, scene, clearScene }) {
  const [text, setText] = useState('');
  const [desktop,setDesktop]=useState(()=>!!keyStore.get()?.desktop);
  const [askKey, setAskKey] = useState(false);
  const [keyText, setKeyText] = useState('');
  const talk = useRef(null);
  const hints = p.chat === 'model' ? p.hints || [] : []; // made from the game (remake.js hintsOf)
  const can = p.chat === 'model';
  useEffect(() => { if (visible) talk.current?.scrollTo({ top: talk.current.scrollHeight, behavior: 'smooth' }); }, [chat.talk.length, chat.step, !!chat.activity?.rows.length, visible]);
  useEffect(() => { if (chat.talk.at(-1)?.key) setAskKey(true); }, [chat.talk]);
  const send = (t) => {
    const v = (t ?? text).trim();
    if (!v || chat.busy || chat.pending || !can) return;
    chat.send(v, { scene });
    if (keyStore.get()) clearScene();
    setText('');
  };
  const resumeChat=()=>{
    setKeyText(''); setAskKey(false);
    const waiting = chat.talk.at(-1)?.key; // a sentence was waiting for the key: carry on with it
    if (waiting) {
      chat.send(waiting, { again: true, scene });
      if (keyStore.get()) clearScene();
    }
  };
  const why = p.kind === 'base' ? '这是动作底座的测试场，没有一整局可以改。' : '这里不能用一句话改，去一个游戏里说。';
  return (
    <aside className={`rail${wide ? '' : ' inline'}`}>
      {wide && (
        <div className="railhead">
          <span className="who"><Workflow /></span>
          <b>制作人</b>
        </div>
      )}
      <div className="talk" ref={talk}>
        <div className="me">{chat.direction || p.said || (p.kind === 'base' ? '看看底座能做什么' : p.wish)}</div>
        <div className="them">
          {producerSays(p, wide).map((x) => <p key={x}>{x}</p>)}
          <Experience review={chat.initialReview || p.experience} />
          <GenerationLog recorded rows={chat.firstActivity}/>
          {chat.first?.length > 0 && <details><summary>看看最初做了什么</summary>{chat.first.map((s, i) => <p key={i}>{s}</p>)}</details>}
        </div>
        {chat.talk.map((x, i) => (x.me ? <div className="me" key={i}>{x.me}</div> : (
          <div className={`them${x.failed ? ' failed' : ''}`} key={i}>
            {[].concat(x.them).map((l) => <p key={l}>{l}</p>)}
            {x.cannot?.length > 0 && <p className="cannot">还做不出来：{x.cannot.join('；')}</p>}
            {x.failed && <p className="muted">游戏没变。</p>}
            {x.saved && <p className="muted">已保存，{wide ? '中间' : '上面'}可以直接试。</p>}
            {x.saved && <div className="links"><button type="button" className="link" onClick={compare}>和改之前比 <ChevronRight /></button></div>}
          </div>
        )))}
        <GenerationLog {...chat.activity} running={chat.busy}/>
        {chat.busy && <div className="them working"><p><LoaderCircle className="spin" />{chat.step || '在改…'}</p><p className="muted">这期间可以接着玩。</p></div>}
      </div>
      <div className="compose">
        {scene && <div className="scene-note"><span>随下句话发送 · {scene.text}</span><button type="button" onClick={clearScene}>移除</button></div>}
        {chat.pending ? <div className="review-change">
          <div className="summary" role="status">
            <b>将修改{chat.pending.titles.join('、')}</b>
            {chat.pending.said.map((s, i) => <p key={i}>{s}</p>)}
            <Experience review={chat.pending.project?.experience} />
            {chat.pending.cannot.map((s, i) => <p key={i} className="gap">还做不出来 · {s}</p>)}
          </div>
          <div className="row"><Btn onClick={chat.cancel} disabled={chat.busy}>保留原版</Btn><Btn kind="primary" onClick={chat.accept} disabled={chat.busy}>应用改动</Btn></div>
        </div> : <>
        {chat.history.length > 0 && !chat.busy && (
          <div className="undo">
            <span>改了 {chat.history.length} 句，最后一句“{chat.history.at(-1).text}”</span>
            <button type="button" onClick={chat.undo}><Undo2 />撤销这一句</button>
          </div>
        )}
        {can && hints.length > 0 && <div className="hints">{hints.map((h) => <button type="button" key={h} disabled={chat.busy} onClick={() => send(h)}>{h}</button>)}</div>}
        {can&&<DesktopLink busy={chat.busy} change={active=>{setDesktop(active);if(active)resumeChat();}}/>}
        {askKey && !desktop ? (
          <form className="box-in key" onSubmit={(e) => { e.preventDefault(); if(keyText.trim()){keyStore.set(keyText.trim());resumeChat();} }}>
            <label><KeyRound /><input type="password" autoComplete="off" value={keyText} placeholder="DeepSeek 的 key（sk-…）" onChange={(e) => setKeyText(e.target.value)} /></label>
            <div className="inrow">
              <span>只存在这台设备的浏览器里，只发给 api.deepseek.com</span>
              <Btn kind="primary" type="submit" disabled={!keyText.trim()}>存</Btn>
              <Btn type="button" onClick={() => setAskKey(false)}>不填</Btn>
            </div>
          </form>
        ) : (
          <div className="box-in">
            <textarea ref={input} rows={wide ? 3 : 2} value={text} disabled={!can} placeholder={can ? (chat.busy ? '正在改上一句…' : '说一句想怎么改…') : why} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <div className="inrow">
              <span>{can && <>{!desktop&&<><button type="button" className="keylink" onClick={() => setAskKey(true)}>{keyStore.get() ? '换 key' : '填 key'}</button> · </>}<button type="button" className="keylink" disabled={chat.busy} onClick={direction}>创作方向</button></>}</span>
              <IconBtn label="发送" className="send" disabled={!text.trim() || chat.busy || !can} onClick={() => send()}><ArrowUp /></IconBtn>
            </div>
          </div>
        )}
        </>}
      </div>
    </aside>
  );
}
