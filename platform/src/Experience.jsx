// Inline summary, with room to read even when a game and a chat are both open.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ClipboardList, X } from 'lucide-react';
import { allExperiences } from '../../src/act/plays.js';

const labels = { gap: '缺口', risk: '留意', unknown: '待测', observed: '已知' };

// An optional, explicit wish, independent of the fields a generator returns.
export function Focus({ selected, select, disabled }) {
  return <details className="wish-focus">
    <summary>特别想保留的体验{selected.length ? ' · ' + selected.length + ' 项' : '（可选）'}</summary>
    <p>选中的内容会告诉生成器。缺少的部分会在试玩前标出。</p>
    <div>{allExperiences().map(({ id, name, first }) => {
      const on = selected.includes(id);
      return <button type="button" key={id} aria-pressed={on} disabled={disabled}
        onClick={() => select(on ? selected.filter((v) => id !== v) : [...selected, id])}>{name}{!first.length && '（首版暂不支持）'}</button>;
    })}</div>
  </details>;
}

function Review({ rows, close }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return createPortal(
    <dialog className="experience-review" aria-label="试玩前先看" ref={ref} onClose={close}>
      <header>
        <div>
          <h2>试玩前先看</h2>
          <p>{rows.some((e) => e.basis === '试跑') ? '自动试跑知道目标位置。' : '按这版配置检查，未沿用旧版试跑。'}带着问题试一局，看看是否合你心意。</p>
        </div>
        <button type="button" aria-label="关闭试玩提示" onClick={() => ref.current.close()}><X size={19} /></button>
      </header>
      <div className="review-scroll" tabIndex={0}>
        {rows.map((item) => <section key={item.id}>
          <h3><span data-state={item.status}>{labels[item.status]}</span>{item.name}<small>{item.expected && '想保留 · '}{item.basis}</small></h3>
          <p>{item.fact}</p>
          <p className="try-it">{item.ask}</p>
        </section>)}
      </div>
    </dialog>, document.body);
}

export function Experience({ review }) {
  const [open, show] = useState(false);
  if (!review || !(review.items.length || review.changes.length)) return null;
  const rows = Object.keys(labels).flatMap((key) => review.items.filter((item) => item.status === key));
  const gaps = rows.filter((item) => item.status === 'gap').map((item) => item.name);
  return <div className="experience-notes">
    {review.changes.map((s) => <p key={s}>{s}</p>)}
    {rows.length > 0 && <button type="button" aria-haspopup="dialog" onClick={() => show(true)}>
      <ClipboardList size={18} /><span><b>试玩前先看</b>{gaps.length ? '有缺口 · ' + gaps.join('、') : '这版值得试的地方'}</span><ChevronRight size={16} />
    </button>}
    {open && <Review rows={rows} close={() => show(false)} />}
  </div>;
}
