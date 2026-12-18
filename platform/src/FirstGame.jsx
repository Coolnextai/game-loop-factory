// Start with a wish or an authored seed. An example the author has edited elsewhere is never the input.
import { published } from '../../src/act/release.js';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Play } from 'lucide-react';
import { IDEAS } from './ideas.js';
import { firstGame, keepFirst, keyStore } from './useChat.js';
import { buildId } from './WorkDialog.jsx';

export function FirstGame({ games, open }) {
  const maps = games.filter((g) => g.starter);
  const [base, choose] = useState(maps[0]?.id);
  const [text, write] = useState('');
  const [name, rename] = useState('');
  const [key, enter] = useState('');
  const [step, say] = useState('');
  const [error, warn] = useState('');
  const [draft, show] = useState(null);
  const here = useRef(true);
  const list = useRef(null);
  const ideas = IDEAS.filter((idea) => maps.some((g) => g.id === idea.base))
    .sort((a, b) => Number(b.base === base) - Number(a.base === base));
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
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
    const [r, build] = await Promise.all([firstGame(idea?.base || base, wish, idea?.name, say), buildId()]);
    if (!here.current) return;
    say('');
    if (r.why) { warn([r.why, ...(r.cannot || [])].join('，')); return; }
    if (idea) { save(idea.name, wish, r, build); return; }
    rename(wish.slice(0, 18)); show({ wish, r, build });
  };
  return (
    <div className="firstgame">
      <div className="wishbox">
        {draft ? <>
          <h2>第一版会这样玩</h2>
          {draft.r.said.map((s, i) => <p key={i}>{s}</p>)}
          {draft.r.cannot.map((s, i) => <p className="gap" key={i}>还做不出来 · {s}</p>)}
          <label>作品名称<input value={name} maxLength={36} onChange={(e) => rename(e.target.value)} /></label>
          <div className="firstactions">
            <button type="button" className="btn" onClick={() => { show(null); warn(''); }}>改一改想法</button>
            <button type="button" className="btn primary" disabled={!name.trim()} onClick={() => save(name, draft.wish, draft.r, draft.build)}><Play />存下并开玩</button>
          </div>
        </> : <form onSubmit={(e) => { e.preventDefault(); start(); }}>
          <h2>你想做什么游戏？</h2>
          <p>先选一个起点，再说说想怎么改。<span className="wishintro">可以带着伙伴守城，也可以只去野外捉宠。</span>
            <button type="button" className="seeideas" onClick={() => list.current?.scrollIntoView({ block: 'start' })}>
              没想好？试个现成点子，无需密钥<ArrowDown size={15} />
            </button>
          </p>
          <div className="locations">{maps.map((g) => (
            <button type="button" key={g.id} aria-label={g.name} aria-pressed={g.id === base} disabled={!!step} onClick={() => choose(g.id)}>
              {g.img && <img alt="" src={published(g.img)} />}<b>{g.name}</b><small>{g.tag}</small>
            </button>
          ))}</div>
          <textarea aria-label="我的游戏想法" rows="3" value={text} maxLength={800} disabled={!!step} onChange={(e) => write(e.target.value)}
            placeholder={ideas.find((idea) => idea.base === base)?.text} />
          {(!keyStore.get() || !!error || key) && <label>{keyStore.get() ? '更换调用密钥' : '调用密钥'} · 保存在这台设备上<input type="password" autoComplete="off" value={key} onChange={(e) => enter(e.target.value)} /></label>}
          <div className="firstactions">
            <small>在线生成可能产生费用，确认后才存成作品</small>
            <button type="submit" className="btn primary" disabled={!!step || !text.trim() || !base}>做第一版<ArrowRight /></button>
          </div>
        </form>}
        {step && <p role="status">{step}</p>}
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
