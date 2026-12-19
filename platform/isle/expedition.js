import { createBag,createEquip } from '../../src/act/items.js';
import { arms, camp, clamp, distance, items, levelOf, recipes, species, trips, journeys, yawTo } from './catalog.js';
import { findPlace, inside, move, objects, signs, wading } from './island.js';
import { clearSight, vantage } from './sight.js';
import { steer } from './travel.js';
import { abandon, close, earn, giveBait, newPet, order, touchWild, wilds, wildStep, companyStep } from './company.js';
import { guard,startWatch,watchStep,attack,finishWatch } from './watch.js';
import { beginPort,syncPort,portValid,portPlaces,atBox,atBench,portRecipes,placeDefence,tendTown } from './port/town.js';
import { portMap,portTask,advanceDay } from './port/guide.js';
import { lanes } from './port/waves.js';
import { patrolStep } from './port/wilds.js';

export const saveKey = id => 'glf:isle:1:'+id;
const create = id => ({
  schema:1, id, time:0, days:1, nights:0, night:null, last:null,
  hero:{x:0,z:21,yaw:0, hp:100,stamina:100,speed:0,running:false,crouch:false,
    roll:0, cooldown:0, busy:0, flash:0, stun:0,air:0,vy:0,pose:'',hike:0},
  equip:{weapon:'blade',body:'cape',charm:null},
  bag:[{item:'axe',n:1},{item:'pick',n:1},{item:'berry',n:3},{item:'nut',n:1},{item:'fish',n:1}],
  store:{}, built:{}, bolts:{}, harvest:{}, visits:[], tracks:[], log:[], wild:wilds(),
  pets:[newPet('pup',{x:1.56,z:19.95,yaw:-.39})],
  activeTrip: id, earned:[], waypoint:null, next:null, jobs:0,
});
export function restore(id,raw) {
  if(!Object.hasOwn(trips,id))throw new Error('未知旅程');
  if(!raw)return id==='harbor'?beginPort(create(id)):create(id);
  const s=JSON.parse(raw);
  if(s?.schema!==1||s.id!==id||!Object.hasOwn(trips,s.activeTrip)||!inside(s.hero.x,s.hero.z)||!Array.isArray(s.pets)||!s.pets.length||
    s.bag.some(r=>!items.has(r.item)||!Number.isInteger(r.n)||r.n<1)||!s.pets.every(p=>Object.hasOwn(species,p.id))||
    (id==='harbor'?!portValid(s):s.port||s.activeTrip==='harbor'))throw new Error('进度无法读取');
  if(s.port)syncPort(s);
  return s;
}
export class Expedition {
  constructor(id,raw) {
    const s=this.s=restore(id,raw);
    this.id=id;
    this.hero=s.hero;
    if(s.night)s.night.leaks??={west:0,east:0};
    if(s.last)s.last.leaks??={west:0,east:0};
    this.bag=createBag({state:s,items,size:24});
    this.equip=createEquip({state:s,items,bag:this.bag});
    this.hero.slots=this.equip.slots;
    const mark=s.waypoint;
    this.pin=typeof mark==='string'?mark:mark&&inside(mark.x,mark.z)?{x:mark.x,z:mark.z}:null;
    this.destination=null;this.effects=[];
    this.menu=null;this.msg=null;this.focus=null;this.dirty=false;
    this.hero.running=false;this.hero.speed=0;
    this.hero.stamina=Math.min(this.stats.max,this.hero.stamina);
    if(s.next)this.open(s.next.type,s.next.id);
  }
  save() {
    const snapshot={...this.s,hero:{...this.hero},waypoint:this.pin};
    delete snapshot.hero.slots;
    return JSON.stringify(snapshot);
  }
  get active(){return this.s.pets.find(p=>p.order==='follow');}
  get companion(){const p=this.active;return p&&!p.down&&distance(p,this.hero)<7?p:null;}
  get stats(){
    const worn=Object.values(this.equip.slots).filter(Boolean).map(k=>items.get(k));
    const stats=this.profile(worn);
    const total=this.s.bag.reduce((v,r)=>v+items.get(r.item).mass*r.n,0);
    const load=Math.round(total*10)/10;
    return {...stats,load,heavy:load>stats.limit};
  }
  profile(worn) {
    const sum=k=>worn.reduce((v,t)=>v+(t[k]||0),0);
    const extra=this.companion?species[this.companion.id].load:0;
    return {max:90+sum('endurance'),attack:sum('attack')||5,armor:sum('armor'),quiet:sum('quiet'),extra,
      limit:14+sum('carry')+extra,sprint:7.2*(1+sum('haste'))};
  }
  compare(id) {
    const slots={...this.equip.slots},slot=items.get(id).slot;
    slots[slot]=slots[slot]===id?null:id;
    return this.profile(Object.values(slots).filter(Boolean).map(k=>items.get(k)));
  }
  owns(id){return this.bag.count(id)>0||Object.values(this.equip.slots).includes(id);}
  get atCamp(){return distance(this.hero,camp)<4.15;}
  get injured(){return this.hero.stun>0;}
  get world(){
    const places=this.s.port?[...portMap,...portPlaces(this)]:objects;
    return [...places,...this.s.wild,...this.s.pets];
  }
  get foes(){return this.s.night?.foes||this.s.port?.raiders||[];}
  get canStore(){return !this.s.night&&(this.s.port?atBox(this):this.atCamp);}
  get blueprints(){return this.s.port?portRecipes:recipes;}
  get trackable(){return this.world.filter(t=>!t.kind||!this.gone(t));}
  get selected(){return typeof this.pin==='string'?this.trackable.find(t=>t.id===this.pin):this.pin;}
  get target(){return this.destination || this.selected || this.task().target;}
  get bonding(){return this.s.wild.find(w=>w.state==='bond');}
  get tempting(){return this.s.wild.find(w=>w.state==='bait'||w.state==='calm'||w.state==='bond');}
  get won(){return this.completed(this.id);}
  completed(id) {return id==='harbor'?this.s.nights>=3:id==='watch'?!!this.s.nights:!!this.s.built[id==='mill'?'mill':'tree'];}
  gone(t) {
    return !!this.s.harvest[t.id]&&(this.s.harvest[t.id]===-1||this.s.harvest[t.id]>this.s.time);
  }
  nearest(kind,from=this.hero) {
    return objects.filter(o=>o.kind===kind&&!this.gone(o)).sort((a,b)=>distance(a,from)-distance(b,from))[0];
  }
  say(text) { this.msg={text,ttl:3.35};return false; }
  fx(name,p,text='',target=null) {
    this.effects.push({name,x:p.x,z:p.z,text,to:target&&{x:target.x,z:target.z}});
  }
  record(text) {
    this.s.log.unshift(text);this.s.log.length=Math.min(this.s.log.length,28);
    this.say(text);this.dirty=true;
  }
  open(type,id) {
    this.menu={type,id};
    if(type==='end'||type==='join'||type==='brief')this.s.next={type,id};
    this.hero.running=false;this.hero.speed=0;
    this.destination=null;
    this.dirty=true;
  }
  close(){this.s.next=null;this.menu=null;this.msg=null;this.dirty=true;}
  navigate(t,auto=true) {
    if(!t)return;
    this.close();
    // A named target follows a moving actor. Free map marks keep their own
    // coordinates. Merely tapping the ground is a transient move.
    this.pin=t.id||(auto&&t!==this.pin?null:{x:t.x,z:t.z});
    this.focus=null;
    this.destination=auto?t:null;this.approach=null;
    this.hero.crouch=false;
    this.say((auto?'正前往':'已标记')+(t.name||species[t.id]?.name||'落点')+(auto?' · 移动可打断':''));
  }
  stop(){this.destination=null;this.pin=null;this.dirty=true;}
  wear(id) {
    if(items.get(id)?.slot&&this.hero.slots[items.get(id).slot]===id)return true;
    if(!items.get(id)?.slot||!this.equip.put(id))return this.say('行囊里没有这件装备。');
    this.hero.stamina=Math.min(this.hero.stamina,this.stats.max);
    this.dirty=true;this.fx('gear',this.hero,'');this.say('已装备 · '+items.get(id).name);return true;
  }
  off(slot){
    if(!this.equip.off(slot))return this.say('无法卸下，先检查背包。');
    this.hero.stamina=Math.min(this.hero.stamina,this.stats.max);
    this.fx('gear',this.hero,'');this.dirty=true;this.say('已放回背包');return true;
  }
  eat(id,petId) {
    const d=items.get(id);
    if(!d?.hp||!this.bag.count(id))return this.say('食物已经用完。');
    const p=this.s.pets.find(t=>t.id===petId);
    if(petId&&(!p||!close(p,this.hero)))return this.say('靠近想喂的伙伴，或先把它唤回来。');
    const target=p||this.hero,max=p?levelOf(p).hpMax:100;
    const amount=Math.min(d.hp,max-target.hp);
    const boost=p?0:Math.min(this.stats.max-target.stamina,id==='soup'?200:35);
    if(amount<=0&&boost<=0&&(!p||p.fed))return this.say('已经恢复好了，留着下次用吧。');
    if(!this.bag.take(id,1))return false;
    target.hp+=amount;
    if(p) {
      p.down=0;p.joy=1.45;
      if(!p.fed){p.fed=true;earn(this,p,2);}
    } else target.stamina+=boost;
    this.fx('love',target,amount?'+'+amount:'');
    this.dirty=true;
    this.say((p?species[p.id].nick:'你')+'吃了'+d.name+(amount?' · 生命 +'+amount:'')+(boost?' · 体力 +'+Math.round(boost):''));
    return true;
  }
  quantity(id){return this.bag.count(id)+(this.s.store[id]||0);}
  stow(id,n){
    if(!this.bag.take(id,n))return false;
    this.s.store[id]=(this.s.store[id]||0)+n;
    return true;
  }
  transfer(id,inward,all=false) {
    if(!this.canStore)return this.say(this.s.port?'白天走到帐篷的仓箱旁。':'回到安静的营地才能整理储物箱。');
    const store=this.s.store;
    if(!items.has(id)||['quest','gear'].includes(items.get(id).kind))return this.say('装备和信物随身携带。');
    const available=inward?(store[id]||0):this.bag.count(id);
    if(!available)return false;
    const n=all?available:1;
    if(inward){
      if(!this.bag.give(id,n))return this.say('背包放不下，先整理一下。');
      store[id]-=n;
    }else if(!this.stow(id,n))return false;
    this.dirty=true;
    this.say((inward?'取回':'存入')+items.get(id).name+' × '+n);
    return true;
  }
  spend(need,warehouse=false) {
    for(const [id,n] of Object.entries(need)) {
      const available=warehouse?this.quantity(id):this.bag.count(id);
      if(n>available)return this.say('还差 '+(n-available)+' 份'+items.get(id).name+(warehouse?'':' · 需要随身携带'));
    }
    for(const [id,n] of Object.entries(need)){
      const onHand=Math.min(this.bag.count(id),n);
      if(onHand)this.bag.take(id,onHand);
      if(n>onHand)this.s.store[id]-=n-onHand;
    }
    return true;
  }
  made(id){
    const item=this.blueprints[id]?.gift;
    return !!this.s.built[id]||!!(item&&items.get(item).slot&&this.owns(item));
  }
  craft(id) {
    const recipe=this.blueprints[id],s=this.s;
    if(!recipe||s.night||!(s.port?atBench(this):this.atCamp))return this.say(s.port?'白天去阿砧的铁匠铺。':'靠近营地的篝火再动手。');
    if(this.made(id))return this.say('已经有了，无需再消耗材料。');
    // Only materials actually taken from the bag can make room for a gift.
    if(recipe.gift){
      const changes=Object.entries(recipe.need).map(([k,n])=>[k,-Math.min(n,this.bag.count(k))]);
      if(!this.bag.fits([...changes,[recipe.gift,1]]))return this.say('背包放不下了，先存些材料到箱子里。');
    }
    if(!this.spend(recipe.need,true))return false;
    if(id!=='soup'&&!recipe.again)s.built[id]=true;
    if(recipe.gift)this.bag.give(recipe.gift);
    if(id==='mill'||id==='tree'){
      for(const p of s.pets)if(distance(p,camp)<14)earn(this,p,5);
      this.fx('level',camp,'');
      s.earned.push(id);
    }
    this.record(recipe.name+(recipe.gift?' · 获得'+items.get(recipe.gift).name:''));
    if(s.port)this.fx('chip',this.hero,'');
    else if(id==='mill'||id==='tree'){this.stop();this.open('end',id);}
    return true;
  }
  rest(){
    if(this.s.port)return this.say('守住或失守后才会天亮，吃东西能恢复生命。');
    if(!this.atCamp||this.s.night)return this.say('战斗结束后回营休息。');
    const s=this.s;
    this.hero.hp=100;this.hero.stamina=this.stats.max;
    let grew=false;
    for(const p of s.pets) {
      if(s.built.tree&&(p.fed||p.cared||p.hits)){earn(this,p,2);grew=true;}
      p.hp=levelOf(p).hpMax;p.down=0;p.fed=false;p.cared=false;p.hits=0;
    }
    for(const key of Object.keys(s.harvest))if(s.harvest[key]>0)delete s.harvest[key];
    s.days++;this.record('第 '+s.days+' 天 · 全队恢复，野外资源更新'+(grew?'，树下的伙伴获得了经验':''));
    this.fx('love',camp,'');
  }
  command(id,action){this.dirty=true;return order(this,id,action);}
  whistle(){
    const p=this.active||this.s.pets.find(a=>a.order!=='courier'&&!a.down);
    if(p)this.command(p.id,'follow');
    else this.say('伙伴正在运送或休养，暂时无法回应。');
  }
  bait(id){
    if(!giveBait(this,id))return false;
    this.close();this.say('慢慢后退，离食物至少 4 米。别跑。');return true;
  }
  abandon(){abandon(this);}
  guard(p,goal,dt){return guard(this,p,goal,dt);}
  start(automatic=false){
    if(!startWatch(this,automatic))return false;
    this.close();
    this.say(this.s.port?'夜袭开始 · 拦住岔口的投石兽，别让灯熄灭！':'雾灯点亮了！看两侧路口，按住攻击迎敌。');
    return true;
  }
  retreat(){finishWatch(this,false);}
  buildPost(id) {
    if(this.s.port)return placeDefence(this,id,'tower');
    if(!arms[id]||distance(this.hero,arms[id])>3.7||this.s.bolts[id])return this.say('靠近一处空岗再建造。');
    if(this.s.pets.some(p=>p.order===id))return this.say('先召回这里的伙伴。');
    if(!this.spend({ore:2}))return;
    this.s.bolts[id]=true;this.close();this.record(arms[id].name+'弩台已点亮');
  }
  task() {
    const s=this.s;
    const leg=s.activeTrip;
    const home=findPlace('camp');
    if(s.port&&!this.tempting)return portTask(this);
    if(s.night){
      const w=s.night,next=w.schedule[0];
      return {title:'第 '+w.n+' 夜 · 守住信号灯', hint:next?arms[next.side].name+' · '+Math.max(0,Math.ceil(next.t-w.t))+' 秒后来敌':'击退最后的夜兽',target:home};
    }
    const animal=this.tempting;
    if(animal){
      const hint=animal.state==='bait'?'后退几步，给它留出空间':
        animal.state==='calm'?'走近轻抚，别冲刺':'跟上两次心跳';
      return {title:'和'+species[animal.id].name+'交朋友',hint,target:animal};
    }
    if(leg==='mill'&&!s.built.mill){
      const inTransit=s.pets.find(p=>p.order==='courier')?.carried;
      const wood=this.quantity('wood')+(inTransit?.wood||0),ore=this.quantity('ore')+(inTransit?.ore||0);
      const target=wood<4?this.nearest('wood'):ore<4?this.nearest('ore',this.hero.x>24?this.hero:findPlace('crag')):home;
      const text=wood>=4&&ore>=4?'回营地，让风车重新转动':wood<4?'找黄绳松，取木材':'找蓝晶 · 走桥或直接涉水';
      return {title:text,hint:'松木 '+wood+'/4　蓝晶 '+ore+'/4　'+(inTransit?'含运送中':'含营地库存'),target:target||home};
    }
    if(leg==='trail'&&!s.built.tree){
      const deer=s.pets.find(p=>p.id==='hart');
      if(this.bag.count('seed'))return {title:'带风铃种回家',hint:'在营地种下第一棵风铃树',target:home};
      if(deer)return {title:'带星角鹿去北峰',hint:deer.order==='follow'?'在石门下等鹿赶上来':'从队伍里请星角鹿同行',target:findPlace('gate')};
      const w=s.wild.find(p=>p.id==='hart');
      if(!this.bag.count('berry'))return {title:'找一枚蜜果',hint:'鹿喜欢这种红色果子',target:this.nearest('berry')||home};
      if(w.spotted||s.tracks.length>=2)return {title:'和星角鹿交朋友',hint:'别冲刺 · 隔几步观察，再放蜜果',target:w};
      return {title:'寻找林间的星角鹿',hint:'调查发光的蹄印　'+s.tracks.length+'/2',target:this.nearest('track')||findPlace('grove')};
    }
    if(leg==='watch'){
      if(!this.bag.count('wick'))return {title:'带回一枚长明灯芯',hint:'东南沉船或北峰石门',target:findPlace('wreck')};
      return {title:'回营准备第 '+(s.nights+1)+' 夜',hint:'可先安排驻守，带蓝晶建弩台',target:home};
    }
    const next=Object.keys(journeys).find(t=>!this.completed(t));
    return {title:'风栖岛 · 自由探索', hint:next?'打开地图，追踪「'+trips[next].name+'」':'岛上的每位伙伴都在等你',target:home};
  }

  choices() {
    const h=this.hero,list=[];
    const add=(o,name,kind,max=3.25,score=0)=>{
      const d=distance(h,o);
      if(d>max||!clearSight(this,o,this.viewYaw))return;
      const angle=Math.cos(yawTo(h,o)-h.yaw);
      list.push({o,id:o.id,name,kind,d,rank:d+score-.8*angle-(this.pin===o.id?16:0)});
    };
    const animal=this.tempting;
    if(animal){
      if(animal.state!=='bait')add(animal,animal.state==='calm'?'轻抚'+species[animal.id].name:'回应心跳','touch',3.5);
      return list;
    }
    if(this.s.port&&!this.s.night)for(const o of portPlaces(this)){
      add(o,o.action,o.kind,3.65,-1.25);
    }
    for(const o of this.s.port?portMap:objects) {
      if(this.gone(o))continue;
      if(o.kind==='camp')add(o,this.s.night?'照看雾灯':this.s.port?'看布防 · 点灯':'回到营地','camp',4.15,this.s.port?-.36:-1);
      else if(o.kind==='post')add(o,'查看'+o.name,'post',3.6);
      else if(this.s.night)continue;
      else if(o.kind==='bridge'){
        if(!this.s.built.bridge)add(o,'修桥 · 松木 × 2','bridge',3.9);
      }else if(o.kind==='ruin')add(o,'倾听风鸣石门','ruin',4.4);
      else if(o.kind==='wreck')add(o,'搜寻红帆沉船','wreck',4);
      else if(o.kind==='sign')add(o,'查看路牌','sign');
      else if(o.kind==='track')add(o,'辨认蹄印','track',4.5,-1);
      else if(o.kind==='chest')add(o,'打开漂流箱','loot');
      else if(o.kind==='wood'||o.kind==='ore') {
        const verb=o.kind==='wood'?'伐木':'采矿';
        add(o,(h.slots.weapon===o.tool?'':o.tool==='axe'?'换斧':'换镐')+verb,'collect',3.65);
      }else if(o.n)add(o,'拾取'+o.name,'collect');
      else if(!this.s.visits.includes(o.id))add(o,'探查'+o.name,'visit',4.3);
    }
    if(!this.s.night)for(const w of this.s.wild){
      const nick=species[w.id].name;
      if(['roam','watch'].includes(w.state))add(w,'观察'+nick,'observe',11.8,-5);
    }
    for(const p of this.s.pets)add(p,'照看'+species[p.id].name,'near',3.4,4);
    return list.sort((a,b)=>a.rank-b.rank);
  }
  current(){
    const all=this.choices(),i=all.findIndex(o=>o.id===this.focus);
    if(i<0)this.focus=null;
    return {all,select:all[i>=0?i:0]};
  }
  cycle() {
    const {all,select}=this.current();
    if(all.length>1)this.focus=all[(all.indexOf(select)+1)%all.length].id;
  }
  interact(id) {
    const h=this.hero,s=this.s;
    if(h.stun>0||h.roll>0||this.menu)return;
    const {select,all}=this.current();
    const selected=id?all.find(r=>r.id===id):select;
    if(!selected)return this.say('再走近一点。');
    const {kind,o}=selected;
    this.destination=null;
    this.focus=null;
    if(this.pin===o.id)this.pin=null;
    if(kind==='resident'||kind==='vault'||kind==='forge'){
      const type=kind==='vault'?'warehouse':kind==='forge'||o.id==='smith'?'workshop':o.id;
      this.open(type,o.id);return;
    }
    if(['near','camp','post','observe'].includes(kind)) {
      if(kind==='observe')o.studied=true;
      this.open(kind,o.id);return;
    }
    if(kind==='touch'){this.dirty=true;return touchWild(this,o);}
    if(h.busy>0)return;
    h.yaw=yawTo(h,o);
    if(kind==='sign')return this.say(signs[Number(o.id.slice(-1))]);
    if(kind==='bridge'){
      if(!this.spend({wood:2}))return;
      s.built.bridge=true;this.fx('level',o,'');this.record('木桥接通了两岸。直走就能到达水晶坡。');
    }else if(kind==='ruin'||kind==='wreck'){
      if(kind==='ruin'&&!this.bag.count('seed')&&!s.built.tree&&s.pets.some(p=>p.id==='hart')){
        const deer=s.pets.find(p=>p.id==='hart');
        if(distance(o,deer)<8&&deer.order==='follow'){
          if(!this.bag.give('seed'))return this.say('背包放不下风铃种，腾出一格再来。');
          earn(this,deer,4);this.fx('level',o,'风铃种');
          this.record('鹿角响起 · 获得风铃种，'+(s.port?'回铁匠铺找阿砧。':'回到营地种下它。'));return;
        }
        if(s.activeTrip==='trail')return this.say('让星角鹿同行，等它走到门边再倾听。');
      }
      if(s.port&&kind==='wreck'){
        if(s.visits.includes('wreck'))return this.say('这只船舱已经空了，岸边留下了狐狸的脚印。');
        if(!this.bag.give('ore',2))return this.say('腾出一格带回两块蓝晶。');
        s.visits.push('wreck');this.record('从沉船中找回蓝晶 × 2 · 附近有狐狸的脚印');return;
      }
      if(!this.bag.count('wick')){
        if(!this.bag.give('wick'))return this.say('背包放不下灯芯，腾出一格再来。');
        this.fx('level',o,'灯芯');
        this.record('获得长明灯芯 · 现在可以回到营地守灯。');
      }else this.say(kind==='ruin'?'风声里藏着鹿铃。带星角鹿来试试。':'灯芯已经带走了，船尾有狐狸的足迹。');
    }else if(kind==='track'){
      s.tracks.push(o.id);s.harvest[o.id]=-1;
      const clue=s.tracks.length>=2?'找到了方向！跟随标记找鹿，别冲刺。':'蹄印往西北延伸，旁边留着蜜果皮。';
      this.fx('note',o,'足迹');this.record(clue);
    }else if(kind==='visit'){
      if(!this.bag.give('star'))return this.say('背包放不下星砂，腾出一格再来。');
      s.visits.push(o.id);
      this.record('发现'+o.name+' · 星砂 +1');
      this.fx('level',o,'星砂');return;
    }else if(kind==='collect'||kind==='loot'){
      if(o.tool&&h.slots.weapon!==o.tool&&!this.wear(o.tool))return;
      const double=o.kind==='ore'&&this.companion?.id==='mole';
      const spare=o.gift&&items.get(o.gift).slot&&this.owns(o.gift);
      const item=spare?'star':o.gift||o.kind, n=(o.n||1)+(double?1:0);
      if(!this.bag.give(item,n))return this.say('背包放不下了。先回营地整理吧。');
      this.dirty=true;s.jobs++;
      s.harvest[o.id]=o.renew?s.time+o.renew:-1;
      if(this.companion)earn(this,this.companion,1);
      h.pose=o.tool?'gather':'pet';h.busy=o.tool?.55:.33;
      this.fx(o.tool?'chip':'pickup',o,'+'+n);
      const heavy=this.stats.heavy?' · 超重了，可让同行的小岚送货':'';
      const name=items.get(item).name;
      const message=(double?'抱石獾帮忙 · ':'')+name+' × '+n+heavy;
      if(o.gift)this.record('打开漂流箱 · '+message);
      else this.say(message);
    }
  }
  jump(){
    const h=this.hero;
    if(h.air>0||h.stun||h.roll||this.menu||h.stamina<9)return;
    h.vy=6.6;h.air=.01;h.stamina-=9;h.crouch=false;
  }
  dodge(){
    const h=this.hero;
    if(h.air||h.roll||h.stun||this.menu||h.stamina<18||h.cooldown>0)return;
    h.roll=.52;h.cooldown=.72;h.crouch=false;h.stamina-=18;
    this.fx('swing',h,'');
  }
  step(dt,input={}) {
    if(this.menu)return;
    const h=this.hero,s=this.s;
    s.time+=dt;
    if(this.msg&&(this.msg.ttl-=dt)<0)this.msg=null;
    for(const k of ['busy','cooldown','roll','stun','flash'])h[k]=Math.max(0,h[k]-dt);
    if(!h.hp&&!h.stun){h.hp=55;h.x=0;h.z=25;this.fx('level',h,'起身');}
    if(h.air>0){h.vy-=18*dt;h.air=Math.max(0,h.air+h.vy*dt);}
    const manual=input.angle!=null;
    if(manual){this.destination=null;this.focus=null;this.approach=null;}
    let dir=input.angle;
    if(this.destination) {
      const intercept=s.port&&s.night&&lanes[this.destination.id];
      const to=intercept||this.destination;
      const stop=intercept?1.33:s.port&&s.night&&to.kind==='camp'?1:to.tool?1.46:to.kind==='vault'||to.kind==='forge'?1.76:to.kind?2.15:to.state==='calm'?2.55:to.state?7.4:to.order?1.85:.55;
      if(to.state&&distance(h,to)<=stop){
        if(clearSight(this,to,yawTo(h,to)))this.approach=null;
        else this.approach??=vantage(this,to);
      }
      dir=this.approach?steer(h,this.approach,.21,s.built.bridge):steer(h,to,stop,s.built.bridge);
      if(dir==null){
        if(distance(h,to)>.1)h.yaw=yawTo(h,to);
        this.destination=null;this.msg=null;
        if(s.port&&s.night)this.pin=null;
      }
    }
    const stats=this.stats;
    if(h.stun>0)dir=null;
    if(dir!=null&&!h.roll&&(!h.busy||h.pose==='pet'))h.yaw=dir;
    if(h.stamina<.1)h.wind=true;
    if(h.stamina>24)h.wind=false;
    const autoRun=this.destination&&distance(this.destination,h)>(this.destination.state?13:4);
    const running=!!((input.sprint||autoRun)&&dir!=null&&!h.wind&&!h.crouch&&!h.roll&&!stats.heavy);
    h.running=running;
    const bridge=s.built.bridge;
    h.wet=wading(h.x,h.z,bridge)&&!h.air;
    const moveSpeed=(running?stats.sprint:h.crouch?1.75:4.45)*(h.wet?.51:1)*(stats.heavy?.64:1)*(h.busy?.5:1);
    const v=h.roll?8.4:dir==null?0:moveSpeed*(manual?input.power??1:1);
    const w=this.tempting;
    const angle=h.yaw;
    if(w&&!h.roll&&distance(w,h)>.08)h.yaw=yawTo(h,w);
    const ds=v?move(h,Math.sin(angle)*v*dt,-Math.cos(angle)*v*dt):0;
    h.speed=ds/dt;h.hike+=w&&Math.cos(h.yaw-angle)<0?-ds:ds;
    if(this.destination&&ds<dt*.16){
      this.idle=(this.idle||0)+dt;
      if(this.idle>1){this.destination=null;this.say('前面被挡住了，换个角度走吧。');}
    }else this.idle=0;
    const drain=this.companion?.id==='hart'?8:16;
    h.stamina=clamp(h.stamina+dt*(running&&ds?-drain:h.roll||h.air||h.busy?0:18),0,stats.max);
    if(input.attack&&!w)attack(this);
    companyStep(this,dt);
    if(s.port)tendTown(this,dt);
    if(s.night)watchStep(this,dt);
    else {
      wildStep(this,dt);
      if(s.port){
        patrolStep(this,dt);
        advanceDay(this,dt);
      }
    }
  }
}
