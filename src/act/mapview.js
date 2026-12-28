// The minimap, the map panel and the "next thing" line (样板关 SP.13; P1, P3): the picture from above
// (guide.js mapPicture) drawn once, then each frame the hero, the people, the chests, the gates and boats,
// and where the next thing is. The line under the health bars says what to do next, how far it is and
// which way (an arrow turned as the camera is). M (or the map button) opens the whole map with its names.
import { canMark, fieldTrail } from './trails.js';
import { outingsToday, outingBounds } from './outings.js';
import { mapPicture } from './guide.js';
import { artSet } from './art-set.js';
import { chart } from './field-art.js';

export const MAP_RADIUS = 40; // m from the hero to the minimap's edge
export function actorsForMap(combat, feet, seen) {
  return [...combat.foes, ...combat.allies].filter((f) => !f.gone && !f.obscured && !f.dormant && f.hp > 0 && (!f.lane || !seen || seen(f))
    && Math.hypot(f.ch.feet[0] - feet[0], f.ch.feet[2] - feet[2]) < MAP_RADIUS)
    .map((f) => ({ at: f.ch.feet, alert: f.aware, friend: f.side === 'ally', wild: f.pet, invader: !!f.lane && !f.dormant, range: Math.hypot(f.ch.feet[0]-feet[0],f.ch.feet[2]-feet[2]) }));
}

// Reuse the guide only when it adds information. On foot it points
// from the hero. Above the field, protect the goal and skip on-screen foes.
export function threatGuide(foes, overhead, guard) {
  let nearest, distance=Infinity;
  for(const f of foes)if(f.invader){
    const d=overhead && guard ? Math.hypot(f.at[0]-guard[0],f.at[2]-guard[1]) : f.range;
    if(d>=distance || overhead?.inside(f.at))continue;
    nearest=f;distance=d;
  }
  return nearest ? {text:'来敌',at:nearest.at,origin:overhead?.focus} : null;
}

const SITE_WORDS={gold:'挖金币',camp:'有赏金',front:'今晚少来',hunt:'金币和材料',bounty:'赏金最多',gather:'采矿采果'};
// Read at eight pixels: a coin, a banner, a star.
function badge(ctx,kind,x,y,r,color){
  ctx.save();ctx.translate(x,y);ctx.beginPath();
  if(kind==='camp'){ctx.moveTo(-r*.7,r);ctx.lineTo(-r*.7,-r);ctx.lineTo(r,-r*.4);ctx.lineTo(-r*.25,r*.2);ctx.lineTo(-r*.25,r);}
  else if(kind==='bounty')for(let i=0;i<10;i++){const a=i*Math.PI/5-Math.PI/2,k=i%2?.46:1.12;ctx.lineTo(Math.cos(a)*r*k,Math.sin(a)*r*k);}
  else ctx.arc(0,0,r*.92,0,Math.PI*2);
  ctx.closePath();ctx.fillStyle=color;ctx.lineWidth=r*.42;ctx.strokeStyle='#1c2430';ctx.stroke();ctx.fill();
  if(kind==='gold'){ctx.beginPath();ctx.arc(0,0,r*.45,0,Math.PI*2);ctx.lineWidth=r*.22;ctx.strokeStyle='#8a5a10';ctx.stroke();}
  ctx.restore();
}

const el = (tag, cls, parent = document.body) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };

// A player may cut a corner, approach a bridge from either bank or
// resume a route after a fall. Retire every stop reached along the way.
export function advanceTrail(stops,feet,shop=false) {
  for(let i=stops.length-1;i>=0;i--){
    const [x,z]=stops[i];
    if(Math.hypot(x-feet[0],z-feet[2]) < (shop?1.04:i===stops.length-1?1.8:2.45)){
      stops.splice(0,i+1);
      return;
    }
  }
}

// A route out to a ridge can bend around a river. On the way back, join
// the nearest leg and reverse just the part between the player and camp.
export function homeTrail(places, [x, , z], home) {
  let best = Infinity, stops = [home];
  for (const [, px, pz, , , via = []] of places) {
    const path = [home, ...via, [px, pz]];
    for (let i = 1; i < path.length; i++) {
      const [a, b] = path[i - 1], dx = path[i][0] - a, dz = path[i][1] - b;
      const len2 = dx * dx + dz * dz;
      if (!len2) continue;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / len2));
      const distance = Math.hypot(x - a - dx * t, z - b - dz * t);
      if (distance < best) {
        best = distance;
        stops = path.slice(0, i).reverse();
      }
    }
  }
  return stops;
}

export function createMapView(level, { coarse = false } = {}) {
  const pic = mapPicture(level, { size: 512 });
  const base = document.createElement('canvas'); base.width = pic.w; base.height = pic.h;
  base.getContext('2d').putImageData(new ImageData(pic.data, pic.w, pic.h), 0, 0);
  let lastStyle;
  function paintMap(){
    const id=document.body.dataset?.drawn;
    if(lastStyle===id)return;
    if(artSet(id)||lastStyle){
      const image=artSet(id) ? chart(pic,id,!!(level.waves?.watch?.trails || level.waves?.watch?.clock)) : new ImageData(pic.data,pic.w,pic.h);
      base.getContext('2d').putImageData(image,0,0);
    }
    lastStyle=id;
  }
  const scale = pic.w / pic.span; // px per m on the base picture

  const mini = el('canvas', 'hud minimap'); const M = coarse ? 120 : 160; mini.width = M * 2; mini.height = M * 2;
  mini.style.width = mini.style.height = `${M}px`;
  mini.addEventListener('click', () => toggle(true)); // a tap on the minimap opens the map (phones have no M)
  const goal = el('div', 'hud goal'); goal.hidden = true;
  goal.innerHTML = '<span class="arrow">▲</span><span class="text"></span><span class="far"></span>';
  const [arrow, gText, gFar] = goal.children;
  const panel = el('div', 'hud mappanel'); panel.hidden = true;
  const big = el('canvas', '', panel); const hint = el('div', 'hint', panel);
  hint.textContent = (level.pets ? '金色野生 · 青色伙伴 · 红色来敌　' : '') + (coarse ? '点一下关上' : 'M 或 Esc 关上');
  // A named route is optional. Follow the chosen destination through its
  // approach paths, and retire it on arrival or travel to a different map.
  const watch = level.waves?.watch;
  function destinations() {
    const places=watch?.places && [...watch.places];
    if(places && watch.reunion){
      const present=level.spots.find(s=>s.id===watch.reunion);
      if(present){
        const loot=(present.drops || []).map(p=>level.items.find(d=>d.id===p.item)?.name).filter(Boolean);
        places.push([present.name,present.at[0],present.at[2],loot.join(' · ') || '抵达后领取',present.id]);
      }
    }
    return places;
  }
  // The day's places (mods/wilds.js) come with the scene, not with the level's
  // text: which are there, what is left in them, which are done with.
  let wilds=[];
  const siteRow=s=>Object.assign([s.name,s.at[0],s.at[1],'',s.id],{site:s});
  function markSites(sites){
    const key=sites.map(s=>s.id).join();
    if(key!==wilds.key){
      wilds=sites.map(siteRow);wilds.key=key;
      if(!places)return;
      if(route?.site)clearTrail();
      places.splice(watch.places.length,Infinity,...wilds,...rescues);
      list.dataset.key='';
    }else sites.forEach((s,i)=>{wilds[i].site=s;});
    if(route?.site?.done)clearTrail();
  }
  let places=destinations();
  let day=outingsToday(level);
  const short=()=>day.length ? day.map(a=>[a.name,...a.steps[0],a.action,a.id]) : null;
  let local=short();
  const homePoint=watch?.focus || [level.spawn[0],level.spawn[2]];
  let localBounds=local && outingBounds(day,homePoint);
  const ride=level.spots.find(s=>s.ride)?.ride;
  const townName=ride?.name || '小镇';
  const fieldName=level.line?.guard?.name || level.title || '野外';
  let expanded=false, atlasButton;
  let region, route, stops = [], list, subtitle, tally, plotted = [];
  let cacheTarget, waypoint, picking=false, viaButton, unproject;
  // Keep the two legs separate. A path that loops back towards its
  // starting point must not finish just because we are near the end.
  let leg, anchor, invalidUntil=0, names=[];
  const nearby=()=>!!local && region===local;
  const outdoors=()=>!!(watch?.trails || watch?.clock) && (nearby() || region===places);
  // Rescue markers follow the actual body. A cleared marker must also
  // release the route even when it is off the edge of the minimap.
  let rescues=[];
  function markFallen(fallen){
    if(!watch.clock || (fallen.length===rescues.length &&
      fallen.every((f,i)=>f===rescues[i].actor)))return;
    if(rescues.includes(route))clearTrail();
    rescues=fallen.map(f=>{
      const [x,,z]=f.ch.feet;
      return Object.assign([f.name+' · 倒地',x,z,'靠近后收回救治'],{actor:f});
    });
    places.splice(watch.places.length,Infinity,...wilds,...rescues);
    list.dataset.key='';
  }
  const isTrip=r=>local && local.includes(r);
  const departure=()=>[last.feet[0],last.feet[2]];
  const beaconAt=([,x,z])=>watch.beacons?.find(b=>b.at[0]===x && b.at[1]===z);
  const where=place=>place.slice(1,3);
  // Named destinations follow the roads. An off-road flag is only a
  // compass bearing, so taking a shortcut never pulls you back to a road.
  const pathTo=(from,target)=>watch.trails && !isTrip(target) && region.includes(target)
    ? fieldTrail(watch.trails,from,where(target)) : [where(target)];
  function plot(from) {
    anchor=from;
    stops=pathTo(from,leg||route);
  }
  function choose(index, target=region[index]) {
    if (last.defending && outdoors()) {toggle(false);return;}
    if (target && isTrip(target) && last.outings.some(a=>a.id===target[4] && a.taken)) return;
    if (picking && target) {
      waypoint=target; picking=false; drawBig(); return;
    }
    leg=target && target!==waypoint && waypoint;
    route=target;
    stops = [];
    cacheTarget=null;
    if (route) {
      cacheTarget=last.spots.find(p=>p.id===route[4] && !p.opened && p.kind==='chest');
      if(outdoors()) { plot(departure()); toggle(false); return; }
      const [,x,z,,,via=[]] = route;
      const distance = ([a,b]) => Math.hypot(last.feet[0]-a,last.feet[2]-b);
      const path = [...via,[x,z]];
      const closest = path.reduce((best,p,i)=>distance(p)<distance(path[best]) ? i : best,0);
      const home = watch.focus;
      stops = region === places && watch.chapters && home && x === home[0] && z === home[1]
        ? homeTrail(region, last.feet, home) : path.slice(closest);
    }
    toggle(false);
  }
  function updateList() {
    const opened = new Set(last.spots.filter(p=>p.opened).map(p=>p.id));
    for (const a of last.outings) if (a.taken) opened.add(a.id);
    for (const w of wilds) if (w.site.done) opened.add(w[4]);
    if (atlasButton) {
      atlasButton.hidden=!outdoors() || last.defending;
      atlasButton.textContent=nearby()?'全部地点':'近郊短途';
    }
    if(viaButton){
      viaButton.hidden=!outdoors() || nearby() || last.defending;
      viaButton.textContent=picking?'取消选择':waypoint?'修改途经点':'加途经点';
      viaButton.classList.toggle('selecting',picking||!!waypoint);
      if(performance.now()>=invalidUntil) hint.textContent=last.defending?'守夜中 · 先看受袭位置，再看来敌':!outdoors()?'选商铺引路 · 进店找店主':nearby()?'点一处引路 · 领取后可直接回营 · 也可直接开战':picking?'选一个途经点 · 地图和列表都可以选'
        :waypoint?'先到'+waypoint[0]+' · 再选终点':route?'引路中　'+(leg?leg[0]+' → ':'')+route[0]+'　·　点地图改道'
        :'点地点沿路走　·　点空地直指旗标　·　金色野生　青色伙伴';
    }
    const sum = wilds.map(w=>w.site.left).join() + (nearby()?last.outings.map(a=>a.progress+'-'+a.ready).join():'') + last.lit.join() + region.map(([name,,,,cache])=>name+(opened.has(cache)?'+':'')).join();
    if (list.dataset.key === sum) return;
    list.dataset.key = sum;
    const caches=region.filter(r=>r[4]);
    tally.hidden=!caches.length;
    tally.textContent=(wilds.length?'今日去处　已清 ':'今日补给箱　')+caches.filter(r=>opened.has(r[4])).length+' / '+caches.length;
    if(nearby()) tally.textContent='选一处就够 · 收获后可直接回营';
    list.replaceChildren();
    region.forEach((entry,i)=>{
      const [name,,,about,cache]=entry, site=entry.site;
      const item=el('button','',list), n=el('b','',item);
      n.textContent=String(i+1).padStart(2,'0');
      if(site)n.style.color=site.color;
      const claimed=cache && opened.has(cache);
      const beacon=beaconAt(region[i]), active=beacon && last.lit.includes(beacon.id);
      if(claimed || active) item.classList.add('claimed');
      const label=el('span','',item);
      label.textContent=name;
      if (nearby()) {
        const a=day[i], info=last.outings.find(o=>o.id===a.id);
        item.disabled=!!claimed;
        el('small','',label).textContent=claimed?'今日已领 · 守夜后再来'
          :info?.ready?'已发现'+a.secret+' · 去领取'
          :info?.progress ? info.progress+'/'+info.total+' · '+info.text
          :a.clue+' · '+a.action;
        el('em','',label).textContent=a.reward;
      } else el('small','',label).textContent=active && !beacon.home ? '驿火已通 · 可带伙伴往返' : site ? (site.done?'明天再来':SITE_WORDS[site.front?'front':site.kind]+' · '+site.left) : about;
      if(beacon) el('strong','',item).textContent=active?'◆ 已点亮':'◇ 未点亮';
      if(claimed && !nearby()) el('strong','',item).textContent=site?'✓':'✓ 已开';
      item.addEventListener('click',()=>choose(i));
    });
  }
  if (Array.isArray(places) && places.length) {
    panel.classList.add('atlas');
    const page=el('section','',panel), side=el('aside','',page);
    page.prepend(big);
    const head=el('header','',side);
    subtitle=el('strong','',head);
    const exit=el('button','',head);
    exit.textContent='关闭';
    exit.onclick=()=>toggle(false);
    tally=el('div','found-caches',side);
    list=el('div','destinations',side);
    const actions=el('div','map-actions',side);
    if(local) {
      atlasButton=el('button','scope',actions);
      atlasButton.onclick=()=>{
        expanded=!expanded;
        region=expanded?places:local;
        picking=false; waypoint=null;
        drawBig();
      };
    }
    if(watch.trails){
      viaButton=el('button','via',actions);
      viaButton.onclick=()=>{picking=!picking;waypoint=null;drawBig();};
    }
    const clear=el('button','clear-route',actions);
    clear.textContent='取消引路';
    clear.onclick=()=>choose(-1);
    big.addEventListener('click',e=>{
      const rect=big.getBoundingClientRect();
      let hit=-1, nearest=19;
      for(const [i,l,r,y] of names) if(e.clientX-rect.left>=l && e.clientX-rect.left<=r && Math.abs(e.clientY-rect.top-y)<12) {
        choose(i);return;
      }
      plotted.forEach(([x,y],i)=>{
        const d=Math.hypot(x-(e.clientX-rect.left),y-(e.clientY-rect.top));
        if (d<nearest) { nearest=d; hit=i; }
      });
      if(hit>=0)choose(hit);
      else if(outdoors()){
        const at=unproject((e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height);
        if(canMark(level,at)) choose(-1,['我的标记',...at]);
        else {invalidUntil=performance.now()+1600;hint.textContent='请选择陆地上的位置';}
      }
    });
    hint.textContent=watch.clock?'点一处去处，跟着路线走　·　点空地做标记':'选地点引路　·　金色野生　青色伙伴　红色来敌';
  }
  panel.addEventListener('click', e => { if(!list || e.target===panel || e.target===hint) toggle(false); });

  function pin(ctx,toCanvas,s) {
    plotted=[]; names=[];
    const size=ctx.canvas.width/s;
    const spread=region.length>4?Math.max(9,Math.min(12,size/36)):14;
    const claimed=new Set(last.spots.filter(spot=>spot.opened).map(spot=>spot.id));
    for(const a of last.outings) if(a.taken) claimed.add(a.id);
    for(const w of wilds) if(w.site.done) claimed.add(w[4]);
    const hero=toCanvas(last.feet).map(n=>n/s);
    const actors=last.foes.map(f=>toCanvas(f.at).map(n=>n/s));
    for(const [,x,z] of region) {
      const [a,b]=toCanvas([x,0,z]).map(n=>n/s);
      // Keep adjacent pins distinct even on a narrow phone.
      let u=a,v=b;
      for(let step=0;step<32;step++){
        if(Math.hypot(hero[0]-u,hero[1]-v)>spread+12
          && !actors.some(([l,t])=>Math.hypot(l-u,t-v)<spread+6)
          && !plotted.some(([l,t])=>Math.hypot(l-u,t-v)<2*spread+3)) break;
        const r=2*spread+4+Math.floor(step/8)*spread;
        u=Math.max(spread,Math.min(size-spread,a+r*Math.cos(step*.785)));
        v=Math.max(spread,Math.min(size-spread,b+r*Math.sin(step*.785)));
      }
      plotted.push([u,v]);
      ctx.strokeStyle='#163541'; ctx.lineWidth=2*s;
      ctx.beginPath();ctx.moveTo(a*s,b*s);ctx.lineTo(u*s,v*s);ctx.stroke();
    }
    // Use the margins for names, keeping important action markers visible.
    if(outdoors() && size>=310) {
      const em=size>440?13:11;
      ctx.font='bold '+(em*s)+'px system-ui';
      ctx.textAlign='center';
      for(const [i,[u,v]] of plotted.entries()){
        const [name]=region[i];
        const w=em*name.length+14;
        const left=u<size/2;
        const l=left?u-spread-w+3:u+spread-3,r=l+w;
        // Reserve the centre for the player and live markers wherever
        // this map starts. Never hide labels by authored world coordinates.
        const blocked=([p,q])=>p>l-14 && p<r+14 && Math.abs(q-v)<25;
        if(l<0 || r>size || blocked(hero) || actors.some(blocked)
          || plotted.some((p,j)=>i!==j && blocked(p))
          || names.some(([,a,b,y])=>l<b+5 && r>a-5 && Math.abs(y-v)<23)) continue;
        names.push([i,l,r,v]);
        ctx.fillStyle='#102c3fee';
        ctx.beginPath();ctx.roundRect(l*s,(v-10)*s,w*s,20*s,6*s);ctx.fill();
        ctx.fillStyle='#ffedc6';ctx.fillText(name,((l+r)/2+(left?-1.5:1.5))*s,(v+em*.35)*s);
      }
    }
    // Draw badges last so neither a chest dot nor a leader line hides the number.
    for(const [i,[u,v]] of plotted.entries()){
      ctx.beginPath();ctx.arc(u*s,v*s,spread*s,0,2*Math.PI);
      const selected=region[i]===(waypoint||leg||route),fire=beaconAt(region[i]);
      ctx.fillStyle=selected?'#fac066':claimed.has(region[i][4]) || fire && last.lit.includes(fire.id)?'#207761':'#123443';ctx.fill();
      ctx.strokeStyle=region[i].site && !region[i].site.done ? region[i].site.color : '#ffe09d';ctx.lineWidth=(region[i].site?2.4:1.4)*s;ctx.stroke();
      ctx.fillStyle=selected?'#123443':'#fff0c9';ctx.font='bold '+(12*s)+'px system-ui';
      ctx.textAlign='center';ctx.fillText(i+1,u*s,(v+4)*s);
    }
  }

  let last = null;
  function marks(ctx, toCanvas, s, { names = false } = {}) {
    const { feet, yaw, next, spots, foes } = last;
    const dot = (p, r, fill, stroke = 'rgba(0,0,0,0.55)') => { const [x, y] = toCanvas(p); ctx.beginPath();
      if (!names && document.body.dataset?.drawn === 'retro') ctx.rect(Math.round(x-r*s),Math.round(y-r*s),2*r*s,2*r*s);
      else ctx.arc(x, y, r * s, 0, Math.PI * 2);
      ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = s; ctx.strokeStyle = stroke; ctx.stroke(); };
    // Same unvisited waypoints for the overview and compass. A dotted
    // line is a bearing, not a guarantee that every obstacle can be crossed.
    if(route && stops.length){
      ctx.save();
      const [x,z]=toCanvas(feet);
      ctx.beginPath();ctx.moveTo(x,z);
      for(const [u,v] of stops)ctx.lineTo(...toCanvas([u,0,v]));
      if(names && leg) for(const [u,v] of pathTo(where(leg),route))
        ctx.lineTo(...toCanvas([u,0,v]));
      ctx.lineCap='round';ctx.lineJoin='round';
      ctx.strokeStyle='#193343a8';ctx.lineWidth=4*s;ctx.stroke();
      ctx.setLineDash([s*2,s*5]);ctx.lineWidth=2*s;ctx.strokeStyle='#fff2a8';ctx.stroke();ctx.restore();
    }
    if(names && nearby()) {
      const [x,y]=toCanvas([homePoint[0],0,homePoint[1]]);
      dot([homePoint[0],0,homePoint[1]],5,'#ffae49','#fff8d4');
      ctx.font='bold '+13*s+'px system-ui';ctx.textAlign='center';
      ctx.lineWidth=4*s;ctx.strokeStyle='#15353e';ctx.fillStyle='#fff5d3';
      ctx.strokeText(fieldName,x,y-12*s);ctx.fillText(fieldName,x,y-12*s);
    }
    if(list && outdoors()) {
      for(const b of watch.beacons || []) if(!names)
        dot([b.at[0],0,b.at[1]],4,last.lit.includes(b.id)?'#ffb138':'#34455a','#ffeb9b');
      for(const point of [waypoint,leg,route]) if(point && !region.includes(point)){
        const [x,y]=toCanvas([point[1],0,point[2]]);
        ctx.save();ctx.translate(x,y);ctx.scale(s,s);
        ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-18);ctx.lineTo(14,-13);ctx.lineTo(0,-8);
        ctx.fillStyle='#ffab45';ctx.fill();ctx.strokeStyle='#183745';ctx.lineWidth=2;ctx.stroke();
        ctx.restore();
        dot([point[1],0,point[2]],3,'#ffab45','#fff7cc');
      }
    }
    for (const sp of spots) {
      if(names && nearby()) break;
      if(names && list && outdoors() && sp.at[0] > level.terrains[0].x0+(level.terrains[0].nx-1)*level.terrains[0].cell)continue;
      if (sp.kind==='landmark') {
        dot(sp.at,4,sp.active?'#faba49':'#888','#372335');
        if (names) {
          const [x,y]=toCanvas(sp.at);
          ctx.save();ctx.textAlign='center';ctx.font='bold '+13*s+'px sans-serif';ctx.lineWidth=3*s;
          ctx.strokeStyle='#253544';ctx.fillStyle='#fff';
          ctx.strokeText(sp.name,x,y-8*s);ctx.fillText(sp.name,x,y-8*s);ctx.restore();
        }
      } else if (sp.kind === 'person') dot(sp.at, 3, '#b48ad8');
      else if (sp.kind === 'chest' && !sp.opened) dot(sp.at, 2.5, '#8a5a2b');
      else if (sp.kind === 'gate' || sp.kind === 'boat') dot(sp.at, 3, sp.open === false ? '#6c7a86' : '#2b8fd8');
      else if (sp.kind === 'board' || sp.kind === 'invest') dot(sp.at, 2.5, '#e0b94a');
    }
    for(const [,x,z] of rescues){
      dot([x,0,z],5,'#eb4264','#fff0bc');
      dot([x,0,z],2,'#fff0bc');
    }
    for (const f of foes) {
      if (f.friend) dot(f.at, 3.5, '#36ffe1');
      else if (f.wild) dot(f.at, 3.5, '#ffd444');
      else dot(f.at, f.alert ? 3 : 2.2, f.alert ? '#ff3b2e' : '#c0453a');
    }
    if (names && !list) {
      ctx.font = `${12 * s}px sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3 * s; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.fillStyle = '#222';
      for (const lb of level.labels || []) { const [x, y] = toCanvas(lb.at); ctx.strokeText(lb.text, x, y - 6 * s); ctx.fillText(lb.text, x, y - 6 * s); }
    }
    if (next?.why==='breach') {
      // A shield, distinct from every red dot, at the actual impact site.
      const [x,y]=toCanvas(next.at);
      ctx.save();ctx.translate(x,y);ctx.scale(s,s);
      ctx.beginPath();ctx.moveTo(0,-7);ctx.lineTo(6,-5);ctx.lineTo(5,3);ctx.lineTo(0,8);ctx.lineTo(-5,3);ctx.lineTo(-6,-5);ctx.closePath();
      ctx.lineWidth=1.6;ctx.strokeStyle='#fff4c3';ctx.fillStyle='#bd3024';ctx.fill();ctx.stroke();
      ctx.fillStyle='#fff4c3';ctx.fillRect(-1,-4,2,5);ctx.fillRect(-1,2,2,2);ctx.restore();
    }else if (next?.at) {
      const [x, y] = toCanvas(next.at); const t = (performance.now() / 600) % 1;
      ctx.beginPath(); ctx.arc(x, y, (6 + 6 * t) * s, 0, Math.PI * 2); ctx.strokeStyle = `rgba(230,40,30,${1 - t})`; ctx.lineWidth = 2.5 * s; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 3.5 * s, 0, Math.PI * 2); ctx.fillStyle = next.color || (next.why === 'wild' ? '#ffd444' : '#e6281e'); ctx.fill();
    }
    // the hero: a white arrow its way (north up, east = -x on the right: guide.js)
    const [hx, hy] = toCanvas(feet);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(-yaw);
    ctx.beginPath(); ctx.moveTo(0, -7 * s); ctx.lineTo(5 * s, 5 * s); ctx.lineTo(0, 2.5 * s); ctx.lineTo(-5 * s, 5 * s); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5 * s; ctx.stroke(); ctx.restore();
  }
  let drawnAt=-Infinity;
  function drawMini() {
    const pixel = document.body.dataset?.drawn === 'retro';
    const size = pixel ? M : M * 2;
    if (mini.width !== size) mini.width = mini.height = size;
    const ctx = mini.getContext('2d'); const W = mini.width; const s = W / M;
    const [cx, cy] = pic.toPx(last.feet[0], last.feet[2]); const half = MAP_RADIUS * scale;
    ctx.save(); ctx.clearRect(0, 0, W, W);
    ctx.imageSmoothingEnabled = !pixel;
    ctx.beginPath();
    if (pixel) ctx.rect(s, s, W - 2*s, W - 2*s);
    else ctx.arc(W / 2, W / 2, W / 2 - s, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#3f6f8f'; ctx.fillRect(0, 0, W, W);
    ctx.drawImage(base, cx - half, cy - half, half * 2, half * 2, 0, 0, W, W);
    const toCanvas = (p) => { const [x, y] = pic.toPx(p[0], p[2]); return [(x - cx) / (half * 2) * W + W / 2, (y - cy) / (half * 2) * W + W / 2]; };
    marks(ctx, toCanvas, s);
    // Every place that pays today, on the map or on its rim: which way, and what kind.
    if (!last.defending) for (const { site } of wilds) if (site.pays && !site.done) {
      const [x, y] = toCanvas([site.at[0], 0, site.at[1]]); let dx = x - W / 2, dy = y - W / 2;
      const d = pixel ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.hypot(dx, dy), rim = W / 2 - 8 * s;
      if (d > rim) { dx *= rim / d; dy *= rim / d; }
      badge(ctx, site.kind, W / 2 + dx, W / 2 + dy, 5.2 * s, site.color);
    }
    // a target off the minimap: an arrowhead on its rim
    if (last.next?.at) {
      const [tx, ty] = toCanvas(last.next.at); const dx = tx - W / 2; const dy = ty - W / 2; const d = Math.hypot(dx, dy);
      const distance = pixel ? Math.max(Math.abs(dx), Math.abs(dy)) : d;
      if (distance > W / 2 - 8 * s) {
        const a = Math.atan2(dy, dx); const r = (W / 2 - 9 * s) * d / distance;
        ctx.save(); ctx.translate(W / 2 + Math.cos(a) * r, W / 2 + Math.sin(a) * r); ctx.rotate(a + Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(0, -7 * s); ctx.lineTo(6 * s, 5 * s); ctx.lineTo(-6 * s, 5 * s); ctx.closePath(); ctx.fillStyle = last.next.color || '#e6281e'; ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
    ctx.beginPath();
    if (pixel) ctx.rect(s, s, W - 2*s, W - 2*s);
    else ctx.arc(W / 2, W / 2, W / 2 - s, 0, Math.PI * 2);
    ctx.lineWidth = 2 * s; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.font = `bold ${11 * s}px sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('北', W / 2, 13 * s);
  }
  function drawBig() {
    const size = list ? Math.min(640, innerWidth<710 ? Math.min(innerWidth*.88,innerHeight*.44) : innerWidth-346, innerHeight*.81) : Math.min(innerWidth, innerHeight) * 0.86; const s = devicePixelRatio || 1;
    if(big.width!==Math.round(size*s)) {
      big.width=big.height=Math.round(size*s);
      big.style.width=big.style.height=Math.round(size)+'px';
    }
    const ctx = big.getContext('2d'); const W = big.width;
    if(list) {
      panel.classList.toggle('local-trips',nearby());
      subtitle.textContent=region===watch.town?townName+' · 商街':nearby()?'近郊 · 第'+(level.cycle+1)+'天':fieldName+' · 路线';
    }
    const bounds=list && (region===watch.town ? watch.street : nearby()?localBounds:watch.chart);
    const px=bounds && pic.toPx(bounds[0],bounds[1]);
    const span=px ? scale*bounds[2] : pic.w;
    const left = px ? px[0]-span/2 : 0, top = px ? px[1]-span/2 : 0;
    ctx.fillStyle='#184759';ctx.fillRect(0,0,W,W);
    unproject=(x,y)=>pic.toWorld(left+x*span,top+y*span);
    ctx.drawImage(base,left,top,span,span,0,0,W,W);
    if(outdoors() && !nearby()){
      const t=level.terrains[0];
      // The detached town has its own chart. Don't show half a street in the margin.
      const edge=(pic.toPx(t.x0+(t.nx-1)*t.cell,0)[0]-left)*W/span;
      ctx.fillStyle='#19485a';ctx.fillRect(0,0,edge,W);
      if(watch.clock){
        const end=(pic.toPx(t.x0,0)[0]-left)*W/span;
        ctx.fillRect(end,0,W-end,W);
      }
      ctx.fillStyle='#ffeda8';ctx.textAlign='center';ctx.font='bold '+14*s+'px system-ui';
      ctx.fillText('↑',edge/2,23*s);ctx.fillText('北',edge/2,41*s);
    }
    const toCanvas=p=>{const [x,y]=pic.toPx(p[0],p[2]);return [(x-left)*W/span,(y-top)*W/span];};
    marks(ctx, toCanvas, s * Math.max(1, size / 420), { names: true });
    if (list) {updateList(); pin(ctx,toCanvas,s);}
  }
  function toggle(on = panel.hidden) {
    panel.hidden = !on; picking=false; waypoint=null; invalidUntil=0;
    if (on && last) drawBig();
  }
  function clearTrail() { route = cacheTarget = leg = waypoint = null; stops = []; picking=false; }

  return {
    mini, goal, // the minimap and the next-thing line, placed by the hud's zones (ui.js)
    get open() { return !panel.hidden; },
    dawn(next) {
      toggle(false);clearTrail();
      level=next;
      rescues=[];wilds=[];places=destinations();day=outingsToday(level);local=short();
      localBounds=local && outingBounds(day,homePoint);
      expanded=false; region=null; last=null; names=[]; plotted=[];
    },
    clearTrail,
    guideHome() {
      if (!last || !watch?.focus || !outdoors()) return false;
      const index = places.findIndex(([,x,z]) => x === homePoint[0] && z === homePoint[1]);
      if (index < 0) return false;
      region=places; expanded=true; choose(index);
      return true;
    },
    toggle,
    /** Each frame: feet, yaw (the hero's), camYaw, next (guide.js nextThing), spots and foes as they are now. */
    update({ feet, yaw, camYaw, next, spots = [], foes = [], lit = [], outings = [], defending = false, overhead, pressure, fallen=[], sites=[] }) {
      if (list) markSites(sites);
      if (list) {
        markFallen(fallen);
        const town=watch.town && (ride?.to && ride.mapRadius
          ? Math.hypot(feet[0]-ride.to[0],feet[2]-ride.to[2])<ride.mapRadius
          : watch.town.some(([,x,z])=>Math.hypot(feet[0]-x,feet[2]-z)<18));
        if(local && !town && !expanded && Math.max(Math.abs(feet[0]-localBounds[0]),Math.abs(feet[2]-localBounds[1]))>localBounds[2]*.47) expanded=true;
        // Cards, pins and the live arrow all follow the next unfinished step.
        if(local) for(const point of local) {
          const task=outings.find(a=>a.id===point[4]);
          if(task?.at){point[1]=task.at[0];point[2]=task.at[2];}
        }
        const here=town?watch.town:local && !expanded ? local : places;
        if (region!==here) {
          if (region===watch.town || town) clearTrail();
          region=here;
        }
        const first=stops[0];
        advanceTrail(stops,feet,!!town);
        if(route && outdoors()){
          const now=[feet[0],feet[2]];
          if(leg && !stops.length) { leg=null;plot(now); }
          else if(first!==stops[0]) anchor=now;
          // Rejoin from a different fork after a detour. Never pull
          // the player back out of a clearing to collect a nearby chest.
          if(stops.length && region.includes(leg||route) && Math.hypot(now[0]-anchor[0],now[1]-anchor[1])>9) plot(now);
        }
        const current=isTrip(route) && outings.find(a=>a.id===route[4]);
        if(current && !leg) {
          if(current.taken) clearTrail();
          else stops=[[current.at[0],current.at[2]]];
        } else if(route && cacheTarget && !leg){
          const [x,,z]=cacheTarget.at;
          // Once inside the clearing the chest may be behind a bend or
          // downhill from the guardian. Do not point back to its entrance.
          if(spots.some(p=>p.id===cacheTarget.id && p.opened)){
            stops=[];route=null;
          } else if(!stops.length || Math.hypot(x-feet[0],z-feet[2])<5.5){
            stops=[[x,z]];
          }
        } else if(route && !stops.length) {route=null;leg=null;}
        if (defending) {
          clearTrail();
          next=pressure ? {...pressure,origin:overhead?.focus} : threatGuide(foes,overhead,level.line?.guard?.at);
        }
        if(route && next?.why!=='cargo') {
          const [x,z]=stops[0];
          const chest=cacheTarget && x===cacheTarget.at[0] && z===cacheTarget.at[2];
          next={text:current && !leg ? current.text : leg?leg[0]+' → '+route[0]:route[0]+(chest?' · 补给箱':stops.length>1?' · 途经点':''),at:[x,0,z]};
        }
      }
      last = { feet, yaw, next, spots, foes, lit, outings, defending };
      paintMap();
      // Twenty times a second reads as steady on a map this small; it was the dearest single thing in a quiet frame.
      if((!list || panel.hidden) && !(performance.now()-drawnAt<48)){drawnAt=performance.now();drawMini();}
      if(!panel.hidden)drawBig();
      goal.hidden = !next;
      goal.classList.toggle('breach',next?.why==='breach');
      if (next) {
        if (gText.textContent !== next.text) gText.textContent = next.text;
        if (next.at) {
          const from=next.origin || feet;
          const dx = next.at[0] - from[0]; const dz = next.at[2] - from[2]; const d = Math.hypot(dx, dz);
          // the arrow turned as the camera looks: facing +z (north), -x (east) is on the right (three.js)
          const rel = Math.atan2(dx, dz) - camYaw;
          // At a shop, three metres can still put the player outside the wall.
          const near=d<(next.why==='cargo'?1.7:route?(region===watch.town?1.04:1.8):3);
          arrow.style.transform = `rotate(${-rel}rad)`; arrow.hidden = !next.origin && near;
          gFar.textContent = next.origin ? '' : near ? '就在这儿' : `${Math.round(d)} 米`;
        } else { arrow.hidden = true; gFar.textContent = ''; }
      }
    },
  };
}
