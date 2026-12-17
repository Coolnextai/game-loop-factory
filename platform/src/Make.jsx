// The main screen (plan SU.23; the user, 12-15: "不是面向用户而是面向agent的……我想尝试要自己找一行蓝色小字点进去才能
// 看到"). What a person making a game does every minute — see the game, try one part of it, turn a knob, go back to
// the whole — happens on one screen, in place: the game in the middle (the whole of it, or the stage of the part
// picked: stage.js, made from the part's own declaration), the parts beside it as cards (parts.js), each opening
// on a click to its switch, its few knobs for people and what this game changed of it. A part has no page and no
// link of its own: picking it is trying it. What the program and the AI need (the flow, the skeleton, the checkup,
// the base's lists, what the AI reads) is under 给开发者, not here. docs/27 says why, task by task.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, ChevronDown, CircleAlert, Puzzle, RotateCcw } from 'lucide-react';
import { IconBtn } from './ui.jsx';
import { DraftBar, Differs, PartKnobs, PartPick } from './Data.jsx';
import { editKey, writeEdits } from '../../src/act/edit.js';

let lsStore = null; try { lsStore = localStorage; } catch { /* no store: a stage opens on the game as kept */ }

/** Whether the game can be played to the end, in a person's words (the solver's run; its details are the developer's). */
export function canFinish(p) {
  const s = p.solve;
  if (!s || s.none) return null;
  if (s.done) return { ok: true, text: '能从头打到尾' };
  return { ok: false, text: `改坏了：${[...(s.stuck || []), ...(s.problems || [])][0] || '打不到头'}` };
}

/**
 * The game in the middle: the whole game, or the stage of the part picked. With changes waiting in the parts'
 * draft, a stage opens on the game as the draft has it (written under a name of its own: main.js fromGame <camp>~…),
 * so a number changed shows there before it is kept.
 */
export function Viewport({ p, part, back, draftGame, rev, view, setView }) {
  const [n, again] = useState(0);
  const frame = useRef(null);
  const stage = part && part.stage && part.state !== 'off' && part.state !== 'none' && p.level ? part : null;
  const [tab] = useState(() => Math.random().toString(36).slice(2, 9));
  const draftAs = `${p.game}~stage-${tab}`;
  const [preview, setPreview] = useState(null);
  const gameKey = useMemo(() => draftGame ? Math.random().toString(36).slice(2) : '', [draftGame]);
  useEffect(() => {
    if (!draftGame || !stage) { setPreview(null); return undefined; }
    const saved = writeEdits(lsStore, draftAs, { game: draftGame, history: [] });
    setPreview({ key: gameKey, saved });
    return () => { try { lsStore?.removeItem(editKey(draftAs)); } catch { /* unavailable */ } };
  }, [draftAs, draftGame, gameKey, stage?.id]);
  const waiting = stage && draftGame && preview?.key !== gameKey;
  const unavailable = stage && draftGame && !waiting && !preview.saved;
  let src;
  if (stage) {
    const as = draftGame ? draftAs : p.game !== p.level ? p.game : '';
    src = `act/?level=${encodeURIComponent(p.level)}&stage=${encodeURIComponent(stage.id)}${as ? `&as=${encodeURIComponent(as)}` : ''}${stage.name !== stage.base ? `&name=${encodeURIComponent(stage.name)}` : ''}`;
  } else src = view ? `${p.play}${p.play.includes('?') ? '&' : '?'}view=${encodeURIComponent(view)}` : p.play;
  useEffect(() => { const t = setTimeout(() => frame.current?.focus(), 400); return () => clearTimeout(t); }, [src, n]);
  const fin = canFinish(p);
  return (
    <section className="viewport" aria-label="游戏">
      <div className="vphead">
        {part ? (
          <>
            <button type="button" className="back" onClick={back}><ArrowLeft />整局</button>
            <b>{part.name}</b>
            <span className="muted">{stage ? stage.stageName : part.state === 'off' ? '关着，下面是整局' : part.state === 'none' ? '这个游戏还没有它，下面是整局' : '它在整局里看'}</span>
          </>
        ) : (
          <>
            <b>{p.name}</b>
            {p.views.length > 1 && (
              <label className="from">
                <span>从</span>
                <select value={view || ''} onChange={(e) => setView(e.target.value)} aria-label="从哪里开始">
                  <option value="">开局的地方</option>
                  {p.views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                </select>
                <span>开始</span>
              </label>
            )}
          </>
        )}
        <div className="grow" />
        <IconBtn label="重来" onClick={() => again((x) => x + 1)}><RotateCcw /></IconBtn>
        <a className="iconbtn" href={src} target="_blank" rel="noreferrer" aria-label="新窗口打开" title="新窗口打开"><ArrowUpRight /></a>
      </div>
      {waiting || unavailable ? <div role="status" className="game empty">{waiting ? '准备预览…' : '这台设备存不下预览，原版没有变化。'}</div> :
        <iframe key={`${src}#${stage ? gameKey : ''}#${n}#${rev}`} ref={frame} className="game" src={src} title={stage ? `${part.name}的展台` : `${p.name}`} allow="fullscreen; gamepad; autoplay" />}
      <div className="vpfoot">
        {fin && <span className={fin.ok ? 'ok' : 'bad'}>{fin.ok ? <Check /> : <CircleAlert />}{fin.text}</span>}
        {stage && draftGame && !unavailable && !waiting && <span className="wait">按还没存的改动开着</span>}
        <span className="muted">{stage ? '' : '点一下画面再按键；游戏里的“菜单”能看按键'}</span>
      </div>
    </section>
  );
}

const STATE = { on: ['开着', 'info'], off: ['关着', 'warn'], picked: ['', 'info'], always: ['', ''], none: ['', ''] };

/** The parts beside the game: a card each, grouped; the one picked opens. The ones the game has not got are folded. */
export function PartsPanel({ p, d, chat, sel, pick, compare }) {
  const parts = p.parts || [];
  const has = parts.filter((x) => x.state !== 'none');
  const not = parts.filter((x) => x.state === 'none');
  // the gameplays first: a game is chosen by what is played in it, then by the parts (docs/20 §1.1 steps 2, 3)
  const order = [...new Set(['play', ...has.map((x) => x.group)])];
  const groups = order.map((g) => has.filter((x) => x.group === g)).filter((xs) => xs.length).map((xs) => [xs[0].groupName, xs]);
  return (
    <aside className="partspanel" aria-label="部件">
      <div className="pphead"><b>部件</b><small>点一个，中间就只放它，单独试</small></div>
      <div className="pplist">
        {!parts.length && <p className="muted">「{p.name}」没有部件可看。</p>}
        {d.failed && <p className="muted">能调的东西没读到：{d.failed}</p>}
        {groups.map(([g, xs]) => (
          <div className="ppgroup" key={g}>
            <h4>{g}</h4>
            {xs.map((r) => <PartCard key={r.id} r={r} p={p} d={d} chat={chat} open={sel === r.id} pick={pick} />)}
          </div>
        ))}
        {not.length > 0 && (
          <details className="ppnot">
            <summary>这个游戏还没有的（{not.length}）<ChevronDown /></summary>
            <p className="muted">要加，在聊天里说加什么、加在哪：{not.map((x) => x.name).join('、')}。</p>
          </details>
        )}
      </div>
      <DraftBar d={d} chat={chat} compare={compare} />
    </aside>
  );
}

function PartCard({ r, p, d, chat, open, pick }) {
  const n = d.mine(r);
  const [pill, tone] = STATE[r.state] || ['', ''];
  const label = r.state === 'picked' ? r.stateText : pill;
  return (
    <div className={`pcard${open ? ' open' : ''}${r.state === 'off' ? ' dim' : ''}`}>
      <button type="button" className="pchead" aria-expanded={open} onClick={() => pick(open ? '' : r.id)}>
        <span className="pcname">{r.module && <Puzzle />}<b>{r.name}</b></span>
        {label && <i className={`tagpill ${tone}`}>{label}</i>}
        {n > 0 && <i className="tagpill warn">改了 {n}</i>}
        <small className="pcabout">{r.about}</small>
      </button>
      {open && (
        <div className="pcbody">
          <PartPick r={r} draft={d.draft} setPart={d.setPart} busy={chat.busy || !p.chat} />
          {r.state !== 'off' && <PartKnobs r={r} full={d.full} shown={d.shown} draft={d.draft} set={d.set} busy={chat.busy} focus={d.focus} setFocus={d.setFocus} chat={!!p.chat} />}
          {d.full && <Differs full={d.full} draft={d.draft} set={d.set} busy={chat.busy} only={r.components} />}
        </div>
      )}
    </div>
  );
}
