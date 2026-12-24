// The field remains visible while deciding. Highlight only the road sections
// inside the selected radius. Sample terrain for the projection, never for damage.
function trace(plan, row, project, ground, decorated) {
  const [x, , z] = plan.at;
  const xy = (a, b) => project([a, (ground?.(a, b) ?? 0) + .12, b], true)?.map(v => v.toFixed(1)).join(' ');
  const ring = r => Array.from({ length: 80 }, (_, i) => {
    const a = i * Math.PI / 40;
    return xy(x + r * Math.cos(a), z + r * Math.sin(a));
  });
  const path = (points, closed = false) => points.every(Boolean) ? 'M' + points.join('L') + (closed ? 'Z' : '') : '';
  const color = { frost:'#9beaff', fire:'#ffb371', wall:'#ffda90', paw:'#81f3b7' }[row.mark] || '#79f5dc';
  let html = '';
  if (row.prev && row.prev !== row.r) html += `<path d="${path(ring(row.prev), true)}" fill="none" stroke="#fff4d0" stroke-dasharray="5 6" stroke-width="1.6"/>`;
  if (row.r) {
    const rim = path(ring(row.r), true);
    if(decorated){
      // Bracket the firing sectors in world coordinates so the notches
      // agree with road crossings even at a shallow camera angle.
      const ticks=ring(row.r),inner=ring(row.r*.952),point=ring(row.r*.89);
      const marks=ticks.map((p,i)=>i%10===0?path([inner[(i+79)%80],p,inner[(i+1)%80],point[i]],true):
        i%2===0?path([p,inner[i]]):'').join('');
      html += `<path d="${rim}" fill="${color}" fill-opacity=".074" stroke="#122633" stroke-opacity=".73" stroke-width="5"/>
        <path d="${rim}" fill="none" stroke="${color}" stroke-width="2.4"/>
        <path d="${path(inner,true)}" fill="none" stroke="#fff8d2" stroke-dasharray="14 7"/>
        <path d="${marks}" fill="#ffc45c" stroke="#15283b" stroke-width="3"/>
        <path d="${marks}" fill="#ffc45c" stroke="#fff6cb" stroke-width="1.3"/>`;
    }else html += `<path d="${rim}" fill="${color}" fill-opacity=".13" stroke="#153843" stroke-width="4" stroke-opacity=".55"/>
      <path d="${rim}" fill="none" stroke="${color}" stroke-width="2"/>`;
    for (const road of row.roads) for (const [a,b] of road.segments) {
      const n = Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1]));
      if (!n) continue;
      const d = path(Array.from({length:n+1}, (_,i) => xy(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n)));
      html += `<path d="${d}" stroke="#143839" stroke-opacity=".76" stroke-width="9"/>
        <path d="${d}" stroke="#ffda76" stroke-width="5" stroke-dasharray="10 5"/>`;
    }
  }
  const dot = xy(x, z);
  if (dot && row.span && !row.edge) {
    const c=Math.cos(plan.yaw),s=Math.sin(plan.yaw);
    const corner=(u,v)=>xy(x+c*u+s*v,z-s*u+c*v);
    const w=row.span[0]/2,d=row.span[1]/2;
    const invalid=row.pay.some(p=>p.reason && !p.reason.startsWith('差 '));
    html+='<path d="'+path([corner(-w,-d),corner(w,-d),corner(w,d),corner(-w,d)],true)+
      '" fill="'+(invalid?'#ef6259':color)+'" fill-opacity=".76" stroke="white" stroke-width="2"/>'+
      '<path d="'+path([corner(-.56,d+.22),corner(0,d+1.1),corner(.56,d+.22)],true)+'" fill="#ffe393" stroke="#213e45" stroke-width="1.5"/>';
    return html;
  }
  if (dot && plan.ground) html += `<path d="${path(ring(row.foot),true)}" fill="${color}" fill-opacity=".45" stroke="white" stroke-width="2"/>`;
  if (dot) html += `<g transform="translate(${dot}) translate(0 ${plan.ground ? 0 : -18})" stroke="#fff2b1" stroke-width="2" fill="#143539">
    <path d="M0 -12 L-11 -26 0 -37 11 -26 Z"/><circle cy="-26" r="3" fill="#ffda76"/></g>`;
  return html;
}

function coverage(plan, row) {
  if (row.edge) return '立在格子边上 · 自己找方向';
  if (row.span) return row.span.join(" × ")+" 米 · 朝"+["北","西北","西","西南","南","东南","东","东北"][(Math.round(plan.yaw*4/Math.PI)+8)%8];
  if (!row.r) return '占地直径 ' + row.foot * 2 + ' 米 · 须留通路';
  const dist = (row.prev && row.prev !== row.r ? row.prev + ' → ' : '') + row.r + ' 米';
  const roads = row.roads.map(s => s.name).join('、');
  const wave = plan.incoming ? '下波' : '当前';
  return dist + ' · ' + (roads ? wave + ' ' + roads : '未覆盖' + wave + '来路');
}

export function createDefenseView(box, { esc, icon, preview, coarse, ground, decorated }) {
  let plan, overlay, selected, width, height, fromAbove, project;
  const inlineGap = p => !p.item && p.reason.startsWith('差 ');
  function payButton(r, p) {
    const label = (p.each ? '每段 ' : '') + [p.item && p.item + ' ×' + p.n, p.cost && p.cost + ' 金'].filter(Boolean).join(' ＋ ') || '驻守';
    const key = coarse || p.i > 8 ? '' : `<kbd>${p.i + 1}</kbd>`;
    return `<button data-i="${p.i}" ${p.reason ? 'disabled' : ''} aria-label="${esc(r.name + ' ' + label + (p.reason ? '，' + p.reason : ''))}">
      ${key}<div>${esc(label)}${inlineGap(p) ? '<small>' + esc(p.reason) + '</small>' : ''}</div></button>`;
  }
  function card(r, i) {
    const why = r.pay.filter(p => !inlineGap(p)).map(p => p.reason).filter(s => s && s !== plan.material?.reason).join(' · ');
    const payment = r.pay.map(p => payButton(r, p)).join('<small>或</small>');
    return `<div class="fort-row${r.mark==='paw'?' crew-row':''}" data-row="${i}">
      <button data-peek="${i}" aria-label="预览${esc(r.name)}">
        ${icon(r.mark)}<div><strong>${esc(r.name)}</strong><small>${esc(r.effect)}</small></div>
      </button>
      ${r.span && !r.edge && plan.ground ? '<button data-order="turn" aria-label="旋转方向">↻ ' + plan.turn + '°</button>' : ''}
      <div class="fort-pay">${payment}</div>
      ${why ? '<div class="fort-short">' + esc(why) + '</div>' : ''}
    </div>`;
  }
  function install() {
    const m = plan.material, refund = plan.remove;
    const hint = plan.ground ? `${plan.rows.length} 项 · 点名称看范围 · 点右侧${plan.rows.some(r => r.mark === 'paw') ? '建造或派驻' : '建造'}`
      : plan.confirm ? '拆除后不能撤回，已用物品不退还'
      : plan.fork ? '两种改造只能选一种' : m ? '用金币或材料升级' : '已升到最高级';
    // Bring available units into view without shifting the purchase hotkeys.
    const order=plan.rows.map((r,i)=>i).sort((a,b)=>Number(plan.rows[b].mark==='paw')-Number(plan.rows[a].mark==='paw'));
    const info = !plan.confirm && m?.reason ? ' · ' + m.reason : '';
    const title = plan.ground ? plan.title + ' · 布防' : plan.title;
    const note = [plan.post, plan.health].filter(Boolean).join(' · ');
    box.innerHTML = `<header>
        <div><strong>${esc(title)}</strong><small>${esc(note)}</small></div>
        <div class="fort-wallet">${plan.gold} 金${m ? '<small>' + esc(m.name) + ' ×' + m.count + '</small>' : ''}</div>
        <button data-skip>关闭</button>
      </header>
      <div class="fort-scope" aria-live="polite"></div>
      <div class="fort-hint">${esc(hint + info)}</div>
      <section>${!plan.confirm && plan.rows.length ? order.map(i=>card(plan.rows[i],i)).join('') : '<p>' + esc(plan.current.effect) + '</p>'}</section>
      ${refund ? `<footer>
        ${!plan.confirm && plan.arrange && fromAbove ? '<button data-order="move">搬移</button>' : ''}
        ${!plan.confirm && plan.arrange && plan.current.span ? '<button data-order="turn">↻ ' + plan.turn + '°</button>' : ''}
        ${plan.confirm ? '' : '<small>退 ' + refund.back + ' 金</small>'}
        <button data-i="${refund.i}">${icon('sell')}${plan.confirm ? '确认拆除 · 退 ' + refund.back + ' 金' : '拆除'}</button>
        ${plan.confirm ? '<button data-skip>保留</button>' : ''}
      </footer>` : ''}`;
    box.hidden = false;
    if (preview) {
      const illustrate = (button, row) => {
        if (!row.parts?.length && !row.model) return;
        const canvas = document.createElement('canvas');
        canvas.className = 'fort-model';
        preview(canvas, row.model, { icon:true, t:0, pulse:0, yaw:.58, parts:row.parts });
        button.querySelector('svg')?.remove();
        button.prepend(canvas);
      };
      box.querySelectorAll('[data-peek]').forEach(b => illustrate(b, plan.rows[+b.dataset.peek]));
      if (plan.current) illustrate(box.querySelector('header'), plan.current);
    }
    selected = order.map(i=>plan.rows[i]).find(r => r.pay.some(p => !p.reason)) || plan.rows[0] || plan.current;
    if (plan.confirm) selected = plan.current;
    else if(plan.turned) selected=plan.rows.find(r=>r.span) || plan.current || selected;
  }
  function paint() {
    const at = project?.(plan.at);
    box.dataset.side = at && at[0] > width / 2 ? 'left' : 'right';
    box.dataset.edge = at && at[1] > height / 2 ? 'top' : 'bottom';
    const scope = box.querySelector('.fort-scope');
    scope.textContent = selected.name + ' · ' + coverage(plan, selected);
    scope.classList.toggle('off-road', !!selected.r && !selected.roads.length);
    box.querySelectorAll('[data-peek]').forEach(b => {
      const active = plan.rows[+b.dataset.peek] === selected;
      b.setAttribute('aria-pressed', String(active));
      b.parentNode.classList.toggle('chosen', active);
    });
    overlay.innerHTML = fromAbove && at ? trace(plan, selected, project, ground, decorated?.()) : '';
  }
  function peek(e) {
    const row = e.target.closest('[data-row]');
    if (!plan || !row) return;
    const next = plan.rows[+row.dataset.row];
    if (next !== selected) { selected = next; paint(); }
  }
  box.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') peek(e); });
  box.addEventListener('focusin', peek);
  box.addEventListener('click', peek);
  return (choice, projection, overhead) => {
    const next = choice?.deployment;
    if (!plan && !next) return false;
    if (next === plan && width === innerWidth && height === innerHeight && fromAbove === overhead) return true;
    document.body.toggleAttribute('data-deploy', !!next);
    box.classList.toggle('deploy', !!next);
    if (!next) {
      overlay.remove(); overlay = null; plan = null;
      box.hidden = true; box.innerHTML = ''; return false;
    }
    if (!overlay) {
      overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      overlay.setAttribute('class', 'fort-projection');
      overlay.setAttribute('aria-hidden', 'true');
      document.body.append(overlay);
    }
    width = innerWidth; height = innerHeight; fromAbove = overhead; project = projection;
    if (plan !== next) {
      const scroll=next.turned && box.querySelector('section')?.scrollTop;
      plan = next; install();
      if(scroll)box.querySelector('section').scrollTop=scroll;
    }
    paint();
    return true;
  };
}
