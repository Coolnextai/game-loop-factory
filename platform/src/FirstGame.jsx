// Start with a wish or an authored seed. An example the author has edited elsewhere is never the input.
import { published } from '../../src/act/release.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Play } from 'lucide-react';
import { useActivity } from './useActivity.js';
import { GenerationLog } from './GenerationLog.jsx';
import { DesktopLink } from './DesktopLink.jsx';
import { GraphInput, RegionMap } from './RegionMap.jsx';
import { WorldForm, blankWorld, planOf } from './WorldForm.jsx';
import { worldBrief } from '../../src/act/world-options.js';
import { IDEAS } from './ideas.js';
import { ORIGINAL } from './entries.js';
import { FIRST_STARTERS } from '../../src/act/first-example.js';
import { firstGame, keepFirst, keyStore, buildId } from './useChat.js';
import { Experience, Focus } from './Experience.jsx';

const samples = FIRST_STARTERS.map(({ data, text }) => ({ base: ORIGINAL.id, name: data.title, text }));
const openWish = '从零想一款内容充实、值得长时间玩的完整原创游戏，玩法完全由你决定。';

export function FirstGame({ games, open, first, inventions=[], developed=[] }) {
  const [desktop,setDesktop]=useState(()=>!!keyStore.get()?.desktop);
  const previous=inventions.filter(item=>!item.desktop);
  const launchDraft=item=><button type="button" key={item.id} disabled={!!step}
    onClick={()=>window.open(published('act/?level='+item.id),'_blank','noopener')}>
    <b>{item.title}{item.physics?' · 物理版':''}</b><span>{item.how||item.wish}</span><Play />
  </button>;
  const maps = games.filter((g) => g.starter);
  const [place, choose] = useState(maps[0]?.id);
  const [original, fromScratch] = useState(!!first);
  const [method, setMethod] = useState('invent');
  const [blueprint, writePlan] = useState('');
  const invent = original && method==='invent';
  const local = method==='preset';
  const [world, changeWorld] = useState(blankWorld);
  const base = original ? ORIGINAL.id : place;
  const [text, write] = useState('');
  const [name, rename] = useState('');
  const [key, enter] = useState('');
  const activity=useActivity();
  const [step, say] = useState('');
  const [error, warn] = useState('');
  const [draft, show] = useState(null);
  const [expected, select] = useState([]);
  const here = useRef(true);
  const pending = useRef(null);
  const list = useRef(null);
  const status=useRef(null), heading=useRef(null);
  const tracing=!!step && activity.rows.length>0;
  // Bring the stop control and commands into view once, without fighting a
  // creator who scrolls back up while later events arrive.
  useEffect(()=>{
    if(tracing)status.current?.scrollIntoView({block:'start'});
  },[tracing]);
  useEffect(()=>{
    if(draft)heading.current?.scrollIntoView({block:'start'});
  },[draft]);
  const ideas = [...IDEAS.filter((idea) => maps.some((g) => g.id === idea.base)), ...samples]
    .sort((a, b) => Number(b.base === base) - Number(a.base === base));
  useEffect(() => { here.current = true; return () => { here.current = false; pending.current?.abort(); }; }, []);
  const save = (title, wish, result, build) => {
    const w = keepFirst(title, wish, result, build);
    if (w.why) { warn(w.why); return; }
    open(w.work.id);
  };
  const start = async (idea) => {
    if (step) return;
    let plan = original && local && !idea ? planOf(world) : null;
    const useGraph = original && !idea && (method==='free' || method==='graph');
    if (useGraph && method==='graph') {
      try {
        const json=JSON.parse(blueprint);
        plan=json?.input ?? json;
        if(!plan?.graph) throw new Error();
      } catch { warn('需要含 graph 的完整区域蓝图。'); return; }
    }
    const wish = plan?.graph ? '按区域蓝图另建作品' : plan ? (world.from ? '从《'+world.from+'》的首版选择重规划，保持画风。' : '') + worldBrief(plan) : idea?.text || text.trim() || (invent ? openWish : '');
    if (!wish) return;
    if (!idea && !plan && !desktop && (key.trim() || !keyStore.get())) {
      if (!key.trim()) { warn('请连接本机 Codex 或填调用密钥，也可以直接试旁边的点子。'); return; }
      keyStore.set(key.trim());
      enter('');
      if (!keyStore.get()) { warn('浏览器没有保存权限，请检查站点设置。'); return; }
    }
    warn(''); show(null); activity.reset();
    const progress=s=>typeof s==='string'?say(s):activity.add(s);
    say(idea || plan ? '正在搭第一版…' : '正在读你的想法…');
    const project = idea?.base || base;
    const job = project === ORIGINAL.id ? new AbortController() : null;
    pending.current = job;
    const focus = original && !invent && !idea && !plan ? expected : [];
    const [r, build] = await Promise.all([firstGame(project, wish, idea?.name, progress, job?.signal, focus, plan, useGraph, invent && !idea), buildId()]);
    if (!here.current) return;
    pending.current = null;
    say('');
    if (r.cancelled || job?.signal.aborted) {
      if(desktop && !idea && !plan)activity.add({command:'abort',detail:'已停止本次请求'});
      warn(idea || plan ? '已停止生成，没有保存作品。' : '已停止，没有保存作品。已发出的在线请求仍可能收费。');
      return;
    }
    if(desktop && !idea && !plan)activity.add(r.why?{command:'reject',detail:r.why}:{command:'projectOf',detail:'试玩已准备好'});
    if (r.why) { warn([r.why, ...(r.cannot || [])].join('，')); return; }
    if (plan && local && world.from) r.report.replan = { from:world.from, keep:['artStyle'] };
    if (idea) { save(idea.name, wish, r, build); return; }
    rename(r.report ? r.game.camp.title : wish.slice(0, 18)); show({ wish, r, build });
  };
  return (
    <div className="firstgame">
      <div className="wishbox">
        {draft ? <>
          <h2 ref={heading}>第一版可以试玩了</h2>
          <label>作品名称<input value={name} maxLength={36} onChange={(e) => rename(e.target.value)} /></label>
          <div className="firstactions">
            <button type="button" className="btn" onClick={() => { show(null); warn(''); activity.reset(); }}>改一改想法</button>
            <button type="button" className="btn primary" disabled={!name.trim()} onClick={() => save(name, draft.wish, draft.r, draft.build)}><Play />存下并开玩</button>
          </div>
          {draft.r.report && <p className="wishbrief">你想做的游戏 · {draft.wish}</p>}
          {draft.r.said.map((s, i) => <p key={i}>{s}</p>)}
          {draft.r.report && <small>{draft.r.report.provider==='desktop'?'Codex 桌面版 · ':''}已检查场景和操作，玩法等你来试 · 生成用时 {(draft.r.report.ms / 1000).toFixed(1)} 秒 · 调用 {draft.r.report.calls} 次</small>}
          {draft.r.report?.world?.graph && <RegionMap graph={draft.r.report.world.graph}/>}
          {draft.r.report?.design && <details>
            <summary>对照 AI 的最初构思</summary>
            <p>{draft.r.report.design.play}</p><p>{draft.r.report.design.ending}</p>
            <p>它想查的能力 · {draft.r.report.design.needs.join('、')}</p>
            <p>实际查阅 · {draft.r.report.consulted.join('、')}</p>
          </details>}
          {draft.r.report?.tactics && <details>
            <summary>查看打法与花费</summary>
            {draft.r.report.tactics.connections.map(c=><p key={c.name}>{c.home} · {c.name}带来{c.basic}，可学{c.learn}{c.targets.length?'，克制'+c.targets.join('、'):''}</p>)}
            <p>开局 {draft.r.report.tactics.economy.initial} 金 · {draft.r.report.tactics.economy.fees.map(([n,x])=>n+' '+x+' 金').join(' · ')}</p>
            {draft.r.report.tactics.economy.income.map(({place,gold})=><p key={place}>{place}补给 · {gold} 金</p>)}
            {draft.r.report.tactics.gaps.map(g=><p className="gap" key={g}>{g}</p>)}
          </details>}
          <Experience review={draft.r.report?.experience || draft.r.project?.experience} />
          {draft.r.partial?.map((s, i) => <p className="gap" key={i}>做了一部分 · {s}</p>)}
          {draft.r.cannot.map((s, i) => <p className="gap" key={i}>还做不出来 · {s}</p>)}
        </> : <form onSubmit={(e) => { e.preventDefault(); start(); }}>
          <h2>你想做什么游戏？</h2>
          <p>选一个起点，写下你想玩的那一刻。
            <button type="button" className="seeideas" onClick={() => list.current?.scrollIntoView({ block: 'start' })}>
              没想好？试个现成点子，无需密钥<ArrowDown size={15} />
            </button>
          </p>
          <a className="lab-open" href={published('lab/live/')}>
            <strong>边玩边做 <ArrowRight size={18}/></strong>
            <span>从能走跑跳的白模开始，在游戏旁看开发，随时试一版、说一句、接着改。</span>
          </a>
          <div className="locations paths">
            <button type="button" aria-label="从头做一关" aria-pressed={original} disabled={!!step} onClick={() => { fromScratch(true); warn(''); }}>
              <b>从头做一关</b><small>自己想玩法或选现成的</small>
            </button>
            <button type="button" aria-label="从示例改" aria-pressed={!original} disabled={!!step} onClick={() => { fromScratch(false); warn(''); }}>
              <b>从示例改</b><small>选一张现成的地图</small>
            </button>
          </div>
          {original ? null : <div className="locations">{maps.map((g) => (
            <button type="button" key={g.id} aria-label={g.name} aria-pressed={g.id === base} disabled={!!step} onClick={() => choose(g.id)}>
              {g.img && <img alt="" src={published(g.img)} />}<b>{g.name}</b><small>{g.tag}</small>
            </button>
          ))}</div>}
          {original && <div className="world-method">
            {Object.entries({invent:'自由创作',free:'捉宠与守城',preset:'地形预设',graph:'导入蓝图',detail:'详细参数'}).map(([id,label])=>
              <button key={id} type="button" disabled={!!step} aria-pressed={method===id} onClick={()=>{setMethod(id);warn('');}}>{label}</button>)}
          </div>}
          {invent && <>
            <a className="lab-open" href={published('lab/')} target="_blank" rel="noopener">
              <strong>独立创作或接着改已有游戏 <ArrowRight size={18}/></strong>
              <span>从副本开始改，保留原作，随时查看开发过程和代码改动</span>
            </a>
            <p>也可以只用现有部件生成作品数据。写下你的想法，或留空让 AI 独立构思。</p>
          </>}
          {original && method==='free' && <p>说说想怎么探索、变强或布防。AI 会安排遭遇、收支和路线。地形预设和导入蓝图可免密钥使用。</p>}
          {original && method==='graph' ? <GraphInput value={blueprint} write={writePlan} busy={!!step}/> : original && local ? <WorldForm value={world} change={changeWorld} busy={!!step}/> : <>
          <textarea aria-label="我的游戏想法" rows="3" value={text} maxLength={800} disabled={!!step} onChange={(e) => write(e.target.value)}
            placeholder={invent ? openWish : ideas.find((idea) => idea.base === base)?.text} />
          {original && !invent && <Focus selected={expected} select={select} disabled={!!step} />}
          <DesktopLink busy={!!step} change={active=>{setDesktop(active);enter('');warn('');}}/>
          {!desktop && (!keyStore.get() || !!error || key) && <label>{keyStore.get() ? '更换调用密钥' : '或填调用密钥'} · 保存在这台设备上<input type="password" autoComplete="off" value={key} onChange={(e) => enter(e.target.value)} /></label>}
          <div className="firstactions">
            <small>{desktop?'占用桌面账号额度并保存会话':'在线生成可能收费'}{invent?'，最多调用 7 次':''}。确认后保存。</small>
            <button type="submit" className="btn primary" disabled={!!step || (!invent && !text.trim()) || !base}>
              {invent && !text.trim()?'交给 AI 创作':'做第一版'}<ArrowRight />
            </button>
          </div>
          </>}
        </form>}
        {step && <p role="status" ref={status}>{step} {pending.current && <button type="button" className="link" onClick={() => pending.current?.abort()}>停止</button>}</p>}
        <GenerationLog {...activity} running={!!step}/>
        {error && <p className="gap" role="alert">{error}</p>}
      </div>
      <div className="starter" ref={list}>
        {invent && developed.length>0 && <>
          <h2>从源码开发的作品</h2>
          <a className="lab-record" target="_blank" rel="noopener" href={published('lab/review/')}>对照独立构思，查看成品保留了哪些选择 ↗</a>
          {developed.filter(item=>!item.variantOf).map(item=><div key={item.key}>
            <button type="button" onClick={()=>window.open(published('lab/?play=1&work='+item.key),'_blank','noopener')}>
              <b>{item.title}</b><span>独立开发实录 · 点击试玩</span><Play/>
            </button>
            <a className="lab-record" target="_blank" rel="noopener" href={published('lab/?work='+item.key)}>查看命令与代码改动 ↗</a>
            {item.review && <>　<a className="lab-record" target="_blank" rel="noopener" href={published('lab/review/?report='+item.key)}>查看玩法与成品对照 ↗</a></>}
            {item.groups?.map(group=><a key={group.key} className="lab-record" target="_blank" rel="noopener" href={published('lab/?versions='+item.key+'&series='+encodeURIComponent(group.key))}>　{group.title} ↗</a>)}
            {developed.some(copy=>copy.variantOf===item.key) && <>　<a className="lab-record" target="_blank" rel="noopener" href={published('lab/?versions='+item.key)}>对照原作与修改副本 ↗</a></>}
          </div>)}
        </>}
        {invent && inventions.length>0 && <>
          <h2>试玩 AI 自己想的游戏</h2>
          <p>下面是自由创作的原始草稿，点开就能玩，无需密钥。</p>
          {inventions.filter(item=>item.desktop).map(item=><div key={item.id}>
            {launchDraft(item)}
            <GenerationLog recorded rows={item.activity} resumed={item.resumed}/>
            <details><summary>Codex 桌面版的构思和查过的 {item.consulted.length} 份说明</summary>
              <p>{item.idea}</p><p>{item.consulted.join('、')}</p>
            </details>
          </div>)}
          {previous.length>0&&<details><summary>早期原稿对照（{previous.length}）</summary>{previous.map(launchDraft)}</details>}
        </>}
        <h2>试一个现成的点子</h2>
        <p>点一下存成自己的作品，边玩边改。无需密钥。</p>
        {ideas.map((idea) => (
          <button key={idea.name} disabled={!!step || !!draft} onClick={() => start(idea)} type="button">
            <b>{idea.name}</b><span>{idea.text}</span><Play />
          </button>
        ))}
      </div>
    </div>
  );
}
