// A frozen view of the playable field. Input and marks use the same projection
// and ground as the 3D bodies. The only preview state is the current wave.
import {createTopView} from './modes.js';
import {approach,rankGrid,LEASH} from './battle.js';
import {commands,divisions} from './tactics.js';
import {edgeDistance,footOf} from './place.js';
import {drawField} from './command-paint.js';

const names={shield:'盾卫',rider:'骑兵',battery:'弩车',captain:'旗手',archer:'弩手',breach:'斧手'};
const forms={screen:'横阵',wedge:'楔阵',column:'纵队'};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v);
const point=e=>[e.clientX,e.clientY];
const xp=a=>[a[0],a[2]];
const average=points=>points[0].map((_,i)=>points.reduce((sum,p)=>sum+p[i],0)/points.length);
let serial=0;

function add(p,tag,cls,text){
  const e=document.createElement(tag);
  e.className=cls;
  if(text)e.textContent=text;
  p.append(e);return e;
}
function button(p,label,act,cls='',title){
  const b=add(p,'button',cls,label);
  b.type='button'; b.onclick=act;
  if(title){b.title=title;b.setAttribute('aria-label',title);}
  return b;
}
export function commandField(state,{done,back,stages,settings,leave,picking,fallen}){
  const {battle:b,level,waves,project,ray,line}=state;
  const plan=b.plan, orders=b.orders, attack=b.exercise && !picking;
  const units=picking?[...b.live(),state.cb.hero]:line.threats;
  const guard=orders?.guard, origin=guard?.at || [level.line.guard.at[0],0,level.line.guard.at[1]];
  const teams=()=>plan?plan.teams:orders.active();
  const group=t=>plan?t.soldiers:orders.roster(t);
  const selected=()=>plan?teams().find(t=>t.soldiers.includes(plan.selected)):team;
  const ground=([x,z])=>[x,level.groundAt(x,z)??origin[1],z];
  const centre=t=>plan?ground(approach(t,level).path[0]):average(group(t).map(f=>f.ch.feet));
  const camera=createTopView({pitch:63,min:10,max:202,pan:.85,height:55});
  const root=add(document.body,'div','command-field');
  document.body.setAttribute('data-command',waves.hour);
  const surface=add(root,'canvas','field-marks');
  surface.setAttribute('aria-label','战场 · 拖动平移，双指或滚轮缩放');
  const pins=add(root,'div','field-pins');
  const north=add(root,'div','field-north');
  const foot=add(root,'div','field-south');
  const hint=add(foot,'div','field-hint');
  hint.setAttribute('role','status');
  const deck=add(foot,'div','field-deck');
  const head=add(north,'div','field-title');
  const tools=add(north,'div','field-tools');
  const w=waves.readout();
  const title=plan?settings.name+' · '+plan.wave+'/'+w.of+' 波':picking?(fallen?'阵亡换人':'换人'):attack?'军令':'截击';
  button(head,plan?'‹ 选关':'‹ 返回',plan?stages:picking?back:()=>done(),'return');
  add(head,'strong','',title);
  const undo=plan && button(tools,'↶',()=>{if(b.restore()){pending=null;refresh();}},'','撤销上一步');
  button(tools,'⌖',()=>frame(home()),'','回到队伍');
  button(tools,'全景',()=>frame(null),'wide');
  if(plan)button(tools,'×',leave,'','退出演练');
  const staging=new Map();
  let team=attack && !plan?(orders.team(b.focus)||teams()[0]):null,scope='all';
  // A tap can pick up the same group as a drag. A pending choice never
  // changes the plan, so cancelling it cannot consume an undo step.
  let pending=null;
  let current=null,route,focus=picking?b.focus:attack?null:line.intercept;
  // A defender's first view must include the approaching threat, even
  // when only a distant crew remains. Show the other groups at the edges.
  const home=()=>attack?centre(selected()):(focus || units[0])?.ch.feet || origin;
  let dirty=++serial,revision=0,drag=null,duo,spots=[],preview,hover;
  const touches=new Map();
  const redraw=()=>{dirty=++serial;};
  const message=(label,bad=false)=>{
    hint.textContent=label;
    hint.classList.toggle('blocked',bad);
  };
  const active=()=>plan?plan.selected:attack?orders.leader(team):focus;
  const targetName=t=>t===guard?'营火':t?.def?.name||t?.name;
  function frame(at,close=false){
    const a=at || origin;
    const d=distance(xp(a),xp(origin));
    const share=close?1:innerHeight<490?.72:.78;
    const target=at?ground([a[0]*share+origin[0]*(1-share),a[2]*share+origin[2]*(1-share)]):origin;
    const angle=d<3?0:Math.atan2(origin[0]-a[0],origin[2]-a[2]);
    camera.start(origin,angle);camera.focus=target;
    camera.height=close?16:at?Math.max(27,d*(innerHeight<490?1.42:.94)):Math.min(202,96*Math.max(1,innerHeight/innerWidth));
    camera.pitch=at?close?50:56:86;
    redraw();
  }
  function select(t,f,pick=null){
    pending=pick;
    if(plan)plan.selected=f || t.soldiers[0];
    else {team=t;scope='all';current=focus=route=null;}
    refresh();
  }
  function setLayout(draft){
    staging.clear();
    for(const {rows} of draft||[])for(const row of rows)staging.set(row.f,row);
    redraw();
  }
  function refresh(text){
    if(plan){setLayout(b.layout());undo.disabled=!b.canRestore;}
    const t=attack && selected();
    deck.replaceChildren();
    if(plan){
      const all=add(deck,'div','field-types');
      const groups=new Map();
      for(const f of group(t)){
        if(!groups.has(f.squadRole))groups.set(f.squadRole,[]);
        groups.get(f.squadRole).push(f);
      }
      for(const [role,unit] of groups){
        const i=unit.indexOf(plan.selected);
        const card=button(all,'',e=>{
          // release() dispatches a single detail=0 click, as does keyboard
          // activation. Touch also synthesizes a native click after the
          // original button was replaced. It must not toggle the pick back.
          if(e.detail!==0)return;
          const armed=pending?.role===role && pending.team===t;
          const part=!armed && unit.length<t.soldiers.length?{team:t,unit,role,split:!!pending?.split}:null;
          select(t,unit[(i+1)%unit.length],part);
          if(!part)message(plan.selected.name+' · 点地移动全队');
        },'unit-card',unit[0].name+' × '+unit.length);
        card.dataset.role=role;
        card.classList.toggle('lifted',pending?.role===role && pending.team===t);
        card.setAttribute('aria-pressed',String(i>=0));
        card.unit=unit;
        add(card,'i','crest');
        add(card,'span','',names[role] || unit[0].name);
        add(card,'b','',String(unit.length));
      }
      const tools=add(deck,'div','field-act');
      if(t.soldiers.length>1){
        const form=button(tools,forms[t.kind] || '散阵',()=>{
          const keys=Object.keys(forms),next=keys[(keys.indexOf(t.kind)+1)%keys.length];
          if(!b.reform(t,{form:next}))return message('阵形受阻，先拖到开阔处',true);
          pending=null;refresh(forms[next]+' · 拖箭头调整朝向');
        },'formation','切换阵形');
        form.dataset.form=t.kind || '';
        // Leaving the team is a decision of its own, never the by-product
        // of nudging someone a few steps.
        const mates=group(t).filter(f=>f.squadRole===plan.selected.squadRole);
        const part=pending || {team:t,...(mates.length<t.soldiers.length?
          {unit:mates,role:plan.selected.squadRole}:{unit:[plan.selected],single:plan.selected})};
        button(tools,'分队',()=>{
          pending=pending?.split?null:{...part,split:true};
          refresh();
        },'split','让选中的士兵单独成队').setAttribute('aria-pressed',String(!!pending?.split));
      }
      const go=manual=>{
        if(!b.launch(manual))return message('队伍受阻，换一块空地',true);
        back();
      };
      button(tools,'观战',()=>go(false),'observe');
      button(tools,'出击',()=>go(true),'march','操控'+plan.selected.name+'出击');
      const target=t.order==='press'?guard:t.target;
      const gun=staging.get(plan.selected);
      const range=target && gun && ['battery','archer'].includes(plan.selected.squadRole)?
        ' · '+Math.ceil(distance(xp(gun.at),xp(target.at)))+' / '+
          (plan.selected.squadRole==='battery'?level.line.squad.battery:level.line.squad).range+' 米':'';
      const who=pending && (pending.role?names[pending.role]+' ×'+pending.unit.length:pending.unit[0].name);
      if(pending)message(who+(pending.split?' · 点金线间空地，单独成队':' · 点地在队里挪位'));
      else message(text || (target?'第 '+(teams().indexOf(t)+1)+' 队 · '+(t.via?'绕行 → ':'首攻 ')+targetName(target)+range:
        '拖旗移动全队 · 拖兵种或士兵在队里挪位'));
    }else if(picking){
      const hero=state.cb.hero;
      const pick=manual=>{if(b.choose(focus,manual))back();};
      if(focus!==hero){
        button(deck,'看主角',()=>{if(b.choose(hero,false))back();});
        button(deck,'跟看',()=>pick(false));
        button(deck,'接手',()=>pick(true),'march');
      }else button(deck,'跟看主角',()=>pick(false),'march');
      message((focus===hero?'主角':focus.name)+' · '+Math.ceil(Math.max(0,focus.hp))+'/'+focus.hpMax+'　点人切换');
    }else if(attack){
      const all=add(deck,'div','field-types');
      for(const [id,label] of Object.entries(divisions)){
        const n=orders.roster(team,id).length;
        if(n && (id==='all' || n!==group(team).length))
          button(all,label+' '+n,()=>{scope=id;refresh();},'division').setAttribute('aria-pressed',String(id===scope));
      }
      const tools=add(deck,'div','field-act');
      const guide=group(team).includes(b.controlled)?b.controlled:orders.leader(team);
      const escort=orders.roster(team,scope).some(f=>f!==guide);
      // A marked spot can be a detour to attack from, or simply where to stand.
      const choose=kind=>{focus=null;if(kind!=='hold')route=null;current=kind;refresh();};
      const action=(id,label)=>button(tools,label,()=>choose(id)).setAttribute('aria-pressed',String(id===current));
      action('hold',route?'移到此处':'坚守');
      if(escort)action('escort',guide===b.controlled?'跟我':'护卫');
      if(orders.roster(team,scope).some(f=>orders.get(f)))action('auto','自主');
      const manual=b.controlled && orders.roster(team,scope).includes(b.controlled);
      const delegate=manual && orders.roster(team,scope).length===1 && current!=='auto';
      const send=()=>{
        if(!b.issue(team,scope,current,focus,route))return message('路线受阻，换个位置',true);
        if(delegate){b.choose(b.controlled,false);back();return;}
        done(divisions[scope]+' · '+(route?current==='hold'?'换位置':'绕行':commands[current]));
      };
      button(tools,delegate?'托管并下令':'下令',send,'march').disabled=!current;
      const command=focus?'进攻'+targetName(focus):route?current==='hold'?'移到标记处，坚守 '+orders.seconds+' 秒':'绕行至标记处再攻营火':
        current==='hold'?'坚守 '+orders.seconds+' 秒':commands[current];
      message(command?command+(manual && !delegate?' · 手操除外':''):'点旗选队 · 点地换位置或绕行 · 点目标进攻');
    }else{
      if(line.intercept)button(deck,'解除截击',()=>{b.counter(null);done('恢复自主迎击');});
      button(deck,'截击',()=>{if(b.counter(focus))done('截击'+focus.name);},'march').disabled=!focus;
      message(focus?focus.name+' · '+Math.ceil(focus.hp)+' / '+focus.hpMax:'点来敌，指挥伙伴和弩塔截击');
    }
    pins.replaceChildren();
    if(attack)for(const [i,t] of teams().entries()){
      const pin=button(pins,'',null,'field-flag','第 '+(i+1)+' 队 · '+group(t).length+' 人');
      pin.setAttribute('aria-pressed',String(t===selected()));
      add(pin,'strong','',String(i+1));add(pin,'span','',String(group(t).length));
      pin.team=t;
      pin.onclick=e=>{if(e.detail===0){select(t);frame(centre(t));}};
    }
    redraw();
  }
  // Intersect the displayed heightfield, not a roof, character, or overlay.
  function unproject([x,y]){
    const {from,dir}=ray(x,y);
    if(dir[1]>-.1)return null;
    let h=origin[1],at;
    for(let i=0;i<6;i++){
      const k=(h-from[1])/dir[1];
      at=[from[0]+dir[0]*k,from[2]+dir[2]*k];
      const levelY=level.groundAt(...at);
      if(!Number.isFinite(levelY) || Math.abs(h-levelY)<.01)break;
      h=levelY;
    }
    return at;
  }
  function hit(p,kind){
    let best=Infinity,result;
    for(const s of spots){
      if(kind && kind!==s.kind)continue;
      const d=distance(p,s.xy);
      if(d<best && d<s.r){best=d;result=s;}
    }
    return result;
  }
  const pinch=()=>{
    const [a,b]=touches.values();
    return {mid:average([a,b]),angle:Math.atan2(a[1]-b[1],a[0]-b[0]),span:Math.max(1,distance(a,b))};
  };
  function pan(a,c,zoom=0,turn=[0,0]){
    camera.step(0,{drag:[(c[0]-a[0])/innerHeight,(c[1]-a[1])/innerHeight],zoom,turn});
    camera.pitch=clamp(camera.pitch,47,86);
    redraw();
  }
  function cancel(){
    drag=duo=hover=preview=null;
    if(plan)setLayout(b.layout());
    root.classList.remove('dragging');
    redraw();
  }
  root.oncontextmenu=e=>e.preventDefault();
  root.onwheel=e=>{
    e.preventDefault();
    const at=unproject(point(e)),z=clamp(e.deltaY*.0014,-.45,.45),h=camera.height;
    camera.step(0,{zoom:z});
    if(at){
      const factor=1-camera.height/h;
      for(const [i,k] of [0,2].entries())camera.focus[k]+=(at[i]-camera.focus[k])*factor;
    }
    redraw();
  };
  root.onpointerdown=e=>{
    const card=e.target.closest('.unit-card'),flag=e.target.closest('.field-flag');
    if(e.target!==surface && !card && !flag)return;
    e.preventDefault();
    const xy=point(e);
    touches.set(e.pointerId,xy);
    root.setPointerCapture(e.pointerId);
    if(touches.size>1){cancel();duo=pinch();return;}
    const s=flag?{kind:'flag',team:flag.team,edge:flag.edge}:card?{kind:'card',card,team:selected()}:hit(xy);
    const t=s?.team || (attack && selected());
    drag={start:xy,last:xy,spot:s,t,slop:e.pointerType==='touch'?10:5,rotate:e.button===2 || e.button===1};
  };
  function intent(d,xy){
    const at=unproject(xy),s=d.spot;
    if(!at)return {};
    if(s.kind==='flag'){
      const other=hit(xy,'flag')?.team;
      if(other && other!==d.t)return {other};
    }
    if(s.kind==='turn'){
      const [a,,z]=centre(d.t);
      const yaw=Math.atan2(at[0]-a,at[1]-z);
      return {heading:d.t.heading+(yaw-rankGrid(d.t,level).yaw)*9/Math.PI};
    }
    let part=s.card?.unit;
    if(s.kind==='man'){
      const empty=hit(xy,'slot');
      if(empty)return {swap:[d.t.slots.indexOf(s.f),empty.i]};
      const other=hit(xy,'man');
      if(other && other.team===d.t && other.f!==s.f)
        return {swap:[d.t.slots.indexOf(s.f),d.t.slots.indexOf(other.f)]};
      part=[s.f];
    }
    if(!part || part.length===d.t.soldiers.length)return {at,split:false};
    return pending?.split?{at,split:part}:{at,shift:part};
  }
  root.onpointermove=e=>{
    if(!touches.has(e.pointerId))return;
    const xy=point(e);
    touches.set(e.pointerId,xy);
    if(duo){
      const next=pinch();
      pan(duo.mid,next.mid,Math.log(duo.span/next.span),[duo.angle-next.angle,0]);
      duo=next;return;
    }
    const d=drag;
    if(!d || !d.moved && distance(xy,d.start)<d.slop)return;
    d.moved=true;
    if(d.rotate)pan(xy,xy,0,[(xy[0]-d.last[0])*.008,(xy[1]-d.last[1])*.006]);
    else if(!plan || !['flag','card','man','turn'].includes(d.spot?.kind))pan(d.last,xy);
    else {
      root.classList.add('dragging');
      // Navigation queries run at most once per displayed frame.
      preview={d,xy};redraw();
    }
    d.last=xy;
  };
  const moved=t=>'已挪位 · 仍在第 '+(teams().indexOf(t)+1)+' 队';
  function insideTarget(at,obj){
    const reach=.65;
    if(obj===guard)return distance(at,xp(obj.at))<=(guard.r || 2.5)+reach;
    if(obj.def.span)return edgeDistance(ground(at),obj.at,obj.def.span,obj.yaw)<=reach;
    return distance(at,xp(obj.at))<=footOf(obj.def)+reach;
  }
  function release(d,xy){
    const s=d.spot,t=d.t;
    if(d.rotate && d.moved)return;
    if(d.moved){
      if(!plan || !['flag','card','man','turn'].includes(s?.kind))return;
      const {other,heading,swap,at,split,shift}=intent(d,xy);
      const ok=other?b.merge(t,other):swap || heading!=null?b.reform(t,{swap,heading}):
        at && (shift?b.shift(t,shift,at):b.deploy(t,at,split));
      if(!ok)return message(shift?'这里站不下，换个位置':'这里放不下，换一处金线之间的空地',true);
      pending=null;
      if(other)plan.selected=other.soldiers[0];
      else if(!split && !t.soldiers.includes(plan.selected))plan.selected=t.soldiers[0];
      refresh(other?'已合队':swap?'已换位':shift?moved(t):split?'已分队 · 拖回队旗可合队':null);
      return;
    }
    if(s?.kind==='flag'){
      if(s.edge || selected()===t)frame(centre(t),!s.edge && camera.height>20);
      select(t);return;
    }
    if(s?.kind==='card'){s.card.click();return;}
    if(s?.kind==='man'){
      if(pending?.single && !pending.split && pending.team===t && s.f!==pending.single){
        const swap=[t.slots.indexOf(pending.single),t.slots.indexOf(s.f)];
        if(!b.reform(t,{swap}))return message('此处不能换位',true);
        pending=null;refresh('已换位');return;
      }
      const part=t.soldiers.length>1 && pending?.single!==s.f?{team:t,unit:[s.f],single:s.f,split:!!pending?.split}:null;
      select(t,s.f,part);
      if(!part)message(s.f.name+' · 已选中');
      return;
    }
    if(s?.kind==='slot' && pending?.single && !pending.split){
      const swap=[t.slots.indexOf(pending.single),s.i];
      if(!b.reform(t,{swap}))return message('这个位置放不下',true);
      pending=null;refresh('已移到空位');return;
    }
    if(s?.kind==='turn')return message('拖动箭头改变正面朝向');
    if(!attack){
      if(s?.obj){focus=s.obj;if(s.edge)frame(home());refresh();}
      return;
    }
    const at=unproject(xy);
    // A fixed touch disc can cover several metres when zoomed out.
    // A tap on the ground beside a fort must still work as a waypoint.
    if(s?.kind==='fort' && (!at || insideTarget(at,s.obj))){
      if(plan){if(b.mark(t,s.obj)){pending=null;refresh();}}
      else {focus=s.obj;current=focus===guard?'press':'siege';refresh();}
      return;
    }
    if(!at)return;
    if(!plan){route=at;current='press';focus=null;refresh();return;}
    if(pending && !d.rotate){
      if(!pending.split){
        if(!b.shift(t,pending.unit,at))return message('这里站不下，换个位置',true);
        pending=null;refresh(moved(t));return;
      }
      if(!b.inField(at))return message('点两道金线之间分队，再点「分队」取消',true);
      if(!b.deploy(t,at,pending.unit))return message('队形受阻，换一处空地',true);
      pending=null;refresh('已分队 · 拖回队旗合队');return;
    }
    const lane=b.lanes.find(l=>distance(l.path[0],at)<2.4);
    if(d.rotate && b.fieldArea){
      if(!b.waypoint(t,at))return message('途经点受阻',true);
    }else if(lane){
      if(!b.reform(t,{lane}))return message('路口太窄，换一条进路',true);
    }else if(b.inField(at)){
      if(!b.deploy(t,at))return message('队伍受阻，换一处空地',true);
    }else if(!b.waypoint(t,at))return message('落点受阻，拖旗到两道金线之间',true);
    pending=null;refresh();
  }
  root.onpointerup=e=>{
    if(!touches.delete(e.pointerId))return;
    const d=drag;
    cancel();
    if(d)release(d,point(e));
  };
  root.onpointercancel=root.onlostpointercapture=e=>{if(touches.delete(e.pointerId))cancel();};
  frame(home());
  refresh();
  return {
    camera,staging,
    get serial(){
      if(preview){
        const {d,xy}=preview;
        const m=intent(d,xy);
        const turn=m.heading!=null;
        const stay=m.shift && b.previewShift(d.t,m.shift,m.at);
        const draft=turn?b.layout(teams().map(t=>t===d.t?{...t,heading:m.heading}:t)):
          m.shift?stay?.rows:m.at && b.previewMove(d.t,m.at,m.split);
        setLayout(draft || b.layout());
        hover={xy,valid:!!(draft || m.swap || m.other)};
        message(m.other?'松开合队':m.swap?'松开换位':turn && draft?'松开调整朝向':draft?m.split?'松开分队':
          stay?stay.edge?'离队旗最远到这里 · 要单独行动先点「分队」':'松开放在这里 · 不离队':'松开部署':'此处无法落脚',!hover.valid);
        preview=null;
      }
      return dirty;
    },
    paint(changed){
      if(!changed && revision===dirty)return;
      revision=dirty;
      const vacancies=[];
      const lifting=plan && !pending?.split && (drag?.moved?['man','card'].includes(drag.spot?.kind) && drag.t:pending?.team);
      const arranging=plan && !pending?.split && (drag?.moved && drag.spot?.kind==='man'?drag.t:pending?.single && pending.team);
      if(arranging){
        const {place}=rankGrid(arranging,level);
        arranging.slots.forEach((f,i)=>{if(!f)vacancies.push({i,at:ground(place(i))});});
      }
      spots=drawField({surface,pins,plan,attack,b,orders,units,picking,vacancies,teams:attack?teams():[],selected:attack && selected(),
        centre,staging,pending,leash:lifting && {at:centre(lifting),r:LEASH},origin,project,ground,guard,route,stay:current==='hold',focus,hover,who:active(),battery:level.line.squad.battery});
    },
    destroy(){
      touches.clear();staging.clear();root.remove();
      document.body.removeAttribute('data-command');
    }
  };
}
