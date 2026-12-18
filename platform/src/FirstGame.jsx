// Start with a wish or an authored seed. An example the author has edited elsewhere is never the input.
import { published } from '../../src/act/release.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Play } from 'lucide-react';
import { IDEAS } from './ideas.js';
import { ORIGINAL } from './entries.js';
import { FIRST_STARTERS } from '../../src/act/first-example.js';
import { firstGame, keepFirst, keyStore, buildId } from './useChat.js';
import { Experience, Focus } from './Experience.jsx';

const samples = FIRST_STARTERS.map(({ data, text }) => ({ base: ORIGINAL.id, name: data.title, text }));

function Trial({ report }) {
  const j = report.journey;
  const held = !!report.nights?.length;
  const result = held ? '一种布防方案已守过十夜' : j?.complete ? '试跑完成了收集与培养' : '只确认了通路与资源';
  const first = j?.timeline?.find((s) => !s.asleep && s.joinedAt != null);
  return <>
    {j && <p>共 {j.wild} 只野生伙伴，开场地图标出 {j.markers} 只，{j.unobstructed} 只与人之间没有地形遮挡。
      按已知位置试走，收下了 {j.caught} 种。
      {first && <>为捉{first.name}走了约 {Math.round(first.walked)} 米，开局第 {Math.ceil(first.joinedAt)} 秒入队。</>}</p>}
    <small>{result} · 生成和试跑用时 {(report.ms / 1000).toFixed(1)} 秒 · 调用 {report.calls} 次</small>
  </>;
}

export function FirstGame({ games, open, first }) {
  const maps = games.filter((g) => g.starter);
  const [place, choose] = useState(maps[0]?.id);
  const [original, fromScratch] = useState(!!first);
  const base = original ? ORIGINAL.id : place;
  const [text, write] = useState('');
  const [name, rename] = useState('');
  const [key, enter] = useState('');
  const [step, say] = useState('');
  const [error, warn] = useState('');
  const [draft, show] = useState(null);
  const [expected, select] = useState([]);
  const here = useRef(true);
  const pending = useRef(null);
  const list = useRef(null);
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
    const wish = idea?.text || text.trim();
    if (!wish) return;
    if (!idea && (key.trim() || !keyStore.get())) {
      if (!key.trim()) { warn('请先填调用密钥，也可以直接试旁边的点子。'); return; }
      keyStore.set(key.trim());
      enter('');
      if (!keyStore.get()) { warn('浏览器没有保存权限，请检查站点设置。'); return; }
    }
    warn(''); show(null);
    say(idea ? '正在搭第一版…' : '正在读你的想法…');
    const project = idea?.base || base;
    const job = project === ORIGINAL.id ? new AbortController() : null;
    pending.current = job;
    const focus = original && !idea ? expected : [];
    const [r, build] = await Promise.all([firstGame(project, wish, idea?.name, say, job?.signal, focus), buildId()]);
    if (!here.current) return;
    pending.current = null;
    say('');
    if (r.cancelled || job?.signal.aborted) {
      warn(idea ? '已停止试跑，没有保存作品。' : '已停止，没有保存作品。已发出的在线请求仍可能收费。');
      return;
    }
    if (r.why) { warn([r.why, ...(r.cannot || [])].join('，')); return; }
    if (idea) { save(idea.name, wish, r, build); return; }
    rename(r.report ? r.game.camp.title : wish.slice(0, 18)); show({ wish, r, build });
  };
  return (
    <div className="firstgame">
      <div className="wishbox">
        {draft ? <>
          <h2>第一版会这样玩</h2>
          {draft.r.report && <p className="wishbrief">你想做的游戏 · {draft.wish}</p>}
          {draft.r.said.map((s, i) => <p key={i}>{s}</p>)}
          {draft.r.report && <Trial report={draft.r.report} />}
          <Experience review={draft.r.report?.experience || draft.r.project?.experience} />
          {draft.r.partial?.map((s, i) => <p className="gap" key={i}>做了一部分 · {s}</p>)}
          {draft.r.cannot.map((s, i) => <p className="gap" key={i}>还做不出来 · {s}</p>)}
          <label>作品名称<input value={name} maxLength={36} onChange={(e) => rename(e.target.value)} /></label>
          <div className="firstactions">
            <button type="button" className="btn" onClick={() => { show(null); warn(''); }}>改一改想法</button>
            <button type="button" className="btn primary" disabled={!name.trim()} onClick={() => save(name, draft.wish, draft.r, draft.build)}><Play />存下并开玩</button>
          </div>
        </> : <form onSubmit={(e) => { e.preventDefault(); start(); }}>
          <h2>你想做什么游戏？</h2>
          <p>选一个起点，写下你想玩的那一刻。
            <button type="button" className="seeideas" onClick={() => list.current?.scrollIntoView({ block: 'start' })}>
              没想好？试个现成点子，无需密钥<ArrowDown size={15} />
            </button>
          </p>
          <div className="locations paths">
            <button type="button" aria-label="从头做一关" aria-pressed={original} disabled={!!step} onClick={() => { fromScratch(true); warn(''); }}>
              <b>从头做一关</b><small>捉宠、塔防或组合</small>
            </button>
            <button type="button" aria-label="从示例改" aria-pressed={!original} disabled={!!step} onClick={() => { fromScratch(false); warn(''); }}>
              <b>从示例改</b><small>选一张现成的地图</small>
            </button>
          </div>
          {original ? <p>想要开场就能交手，还是先循着线索去找？可以只捉宠、只守城，也能带伙伴一起守。</p> : <div className="locations">{maps.map((g) => (
            <button type="button" key={g.id} aria-label={g.name} aria-pressed={g.id === base} disabled={!!step} onClick={() => choose(g.id)}>
              {g.img && <img alt="" src={published(g.img)} />}<b>{g.name}</b><small>{g.tag}</small>
            </button>
          ))}</div>}
          <textarea aria-label="我的游戏想法" rows="3" value={text} maxLength={800} disabled={!!step} onChange={(e) => write(e.target.value)}
            placeholder={ideas.find((idea) => idea.base === base)?.text} />
          {original && <Focus selected={expected} select={select} disabled={!!step} />}
          {(!keyStore.get() || !!error || key) && <label>{keyStore.get() ? '更换调用密钥' : '调用密钥'} · 保存在这台设备上<input type="password" autoComplete="off" value={key} onChange={(e) => enter(e.target.value)} /></label>}
          <div className="firstactions">
            <small>在线生成可能收费，最多调用 3 次。确认后保存。</small>
            <button type="submit" className="btn primary" disabled={!!step || !text.trim() || !base}>做第一版<ArrowRight /></button>
          </div>
        </form>}
        {step && <p role="status">{step} {pending.current && <button type="button" className="link" onClick={() => pending.current?.abort()}>停止</button>}</p>}
        {error && <p className="gap" role="alert">{error}</p>}
      </div>
      <div className="starter" ref={list}>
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
