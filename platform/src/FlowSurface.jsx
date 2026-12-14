// The canvas (from Playfold 6.0's FlowSurface, playfold/src/pipeline/FlowSurface.tsx; that folder is deleted, in git history): nodes on a dotted board,
// wires between them; on a wide screen it pans (drag the board), zooms (the tools, or ctrl/⌘ + wheel) and the
// nodes move by their title bars; on a phone the nodes stand one under another and the page scrolls.
import { useState, useRef, useLayoutEffect, useEffect } from 'react';
import { Expand, Hand, Minus, MousePointer2, Plus, RotateCcw } from 'lucide-react';
import { IconBtn } from './ui.jsx';
import { broadWires, cards, initial, initialSize, narrowWires } from './flowMap.js';

function Lines({ links, height, width, hot }) {
  return (
    <svg className="wires" aria-hidden width={width} height={height}>
      {links.map(({ from, to, start, end, d, arrow }) => (
        <g key={`${from}-${to}`} className={(arrow ? 'is-back ' : '') + (hot.includes(to) ? 'is-on' : '')}>
          <path d={d} />
          {arrow && <path d={arrow} style={{ strokeDasharray: 'none' }} />}
          <circle cx={start.x} cy={start.y} r="4.1" />
          <circle cx={end.x} cy={end.y} r="4.1" />
        </g>
      ))}
    </svg>
  );
}

// on a phone: read where the stacked nodes really are, so the line stays on them whatever their heights
function StackedLines({ diagram, hot }) {
  const [map, set] = useState();
  useLayoutEffect(() => {
    const node = diagram.current;
    if (!node) return undefined;
    const nodes = cards.map((k) => node.querySelector(`.unit[data-key="${k}"]`));
    let prev = '';
    const measure = () => {
      if (!node.clientWidth || nodes.some((n) => !n?.offsetWidth)) return;
      const rects = Object.fromEntries(nodes.map((n, i) => [cards[i], { x: n.offsetLeft, y: n.offsetTop, w: n.offsetWidth, h: n.offsetHeight }]));
      const id = JSON.stringify([rects, node.clientWidth, node.clientHeight]);
      if (id === prev) return;
      prev = id;
      set({ width: node.clientWidth, height: node.clientHeight, links: narrowWires(rects) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    for (const n of nodes) if (n) ro.observe(n);
    return () => ro.disconnect();
  }, [diagram]);
  return map ? <Lines {...map} hot={hot} /> : null;
}

const LAYOUT_KEY = 'glf-studio-layout';
const readLayout = () => { try { return JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null') || undefined; } catch { return undefined; } };
const writeLayout = (l) => { try { if (l) localStorage.setItem(LAYOUT_KEY, JSON.stringify(l)); else localStorage.removeItem(LAYOUT_KEY); } catch { /* a sandbox */ } };

export function FlowSurface({ blocks, status, hot = [] }) {
  const outer = useRef(null);
  const diagram = useRef(null);
  const [size, resize] = useState({ x: 1440, y: 760 });
  const [zoom, scale] = useState(1);
  const [pan, move] = useState({ x: 0, y: 0 });
  const [hand, touch] = useState(false);
  const [drag, dragging] = useState();
  const [delta, offset] = useState();
  const [layout, setLayout] = useState(readLayout);
  const onLayout = (l) => { setLayout(l); writeLayout(l); };
  const mobile = size.x < 948 || size.y < 511;
  useLayoutEffect(() => {
    const el = outer.current;
    const measure = () => resize({ x: el.clientWidth, y: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const rects = Object.fromEntries(cards.map((k) => [k, { ...initial[k], ...layout?.[k], ...(drag?.id === k && delta ? delta : {}) }]));
  const left = Math.min(...cards.map((k) => rects[k].x));
  const top = Math.min(...cards.map((k) => rects[k].y));
  const width = Math.max(...cards.map((k) => rects[k].x + rects[k].w)) - left;
  const height = Math.max(...cards.map((k) => rects[k].y + rects[k].h)) - top;
  const { w, h } = initialSize;
  const fit = Math.max(0.52, Math.min(1.32, (size.x - (size.x < 1100 ? 38 : 68)) / w, (size.y - 72) / h));
  const factor = fit * zoom;
  const pos = { x: (size.x - w * factor) * 0.5 + pan.x, y: (size.y - h * factor) * 0.5 - 23 + pan.y };
  const grip = (e) => {
    if (mobile || e.button > 1 || !e.isPrimary || !(e.target instanceof Element) || e.target.closest('button,select,input,textarea,a,label,.boardfoot')) return;
    const anchor = e.target.closest('[data-grab]');
    if (!anchor && e.target.closest('.unit') && !hand) return;
    const id = hand ? undefined : anchor?.closest('.unit')?.dataset.key;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragging({ id, x: e.clientX, y: e.clientY, dx: id ? rects[id].x : pan.x, dy: id ? rects[id].y : pan.y });
  };
  const track = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x; const dy = e.clientY - drag.y;
    if (drag.id) offset({ x: Math.max(-1700, Math.min(2600, Math.round(drag.dx + dx / factor))), y: Math.max(-900, Math.min(1500, Math.round(drag.dy + dy / factor))) });
    else move({ x: drag.dx + dx, y: drag.dy + dy });
  };
  const drop = () => {
    if (drag?.id && delta) onLayout({ ...layout, [drag.id]: delta });
    dragging(undefined);
    offset(undefined);
  };
  const home = () => {
    if (layout) {
      const val = Math.max(0.2, Math.min(1.32, (size.x - 62) / width, (size.y - 72) / height));
      scale(val / fit);
      move({ x: (w / 2 - left - width / 2) * val, y: (h / 2 - top - height / 2) * val });
    } else { move({ x: 0, y: 0 }); scale(1); }
  };
  const reset = () => { if (layout) onLayout(undefined); move({ x: 0, y: 0 }); scale(1); touch(false); };
  useEffect(() => {
    const wheel = (e) => {
      if (mobile || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      scale((z) => Math.max(0.45, Math.min(2.4, z * Math.exp(-e.deltaY * 0.005))));
    };
    const el = outer.current;
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [mobile]);
  return (
    <div
      ref={outer}
      className={`board${mobile ? ' is-stack' : ''}${hand ? ' is-hand' : ''}${drag ? ' dragging' : ''}`}
      role="region"
      aria-label="制作过程画布"
      data-layout={mobile ? 'stack' : 'wide'}
      onPointerDown={grip}
      onPointerMove={track}
      onPointerUp={drop}
      onLostPointerCapture={drop}
    >
      <div className="diagram" ref={diagram} style={mobile ? {} : { transform: `translate(${pos.x}px,${pos.y}px) scale(${factor})` }}>
        {mobile ? <StackedLines diagram={diagram} hot={hot} /> : <Lines links={broadWires(rects)} height={h} width={w} hot={hot} />}
        {cards.map((k) => {
          const r = rects[k];
          return (
            <div key={k} className={`unit unit-${k}${hot.includes(k) ? ' active' : ''}${drag?.id === k ? ' moving' : ''}`} data-key={k} style={mobile ? {} : { left: r.x, top: r.y, width: r.w, height: r.h }}>
              {blocks[k]}
            </div>
          );
        })}
      </div>
      <div className="boardfoot">
        {!mobile && (
          <div className="cam">
            <IconBtn label="选择节点" aria-pressed={!hand} onClick={() => touch(false)}><MousePointer2 /></IconBtn>
            <IconBtn label="平移画布" aria-pressed={hand} onClick={() => touch(true)}><Hand /></IconBtn>
            <i />
            <IconBtn label="缩小画布" onClick={() => scale((z) => Math.max(0.45, z - 0.15))}><Minus /></IconBtn>
            <button type="button" className="zoom" onClick={home} title="适应画布">{Math.round(factor * 100)}%</button>
            <IconBtn label="放大画布" onClick={() => scale((z) => Math.min(2.4, z + 0.15))}><Plus /></IconBtn>
            <IconBtn label="全部可见" onClick={home}><Expand /></IconBtn>
            <IconBtn label="恢复布局" onClick={reset}><RotateCcw /></IconBtn>
          </div>
        )}
        {status}
      </div>
    </div>
  );
}
