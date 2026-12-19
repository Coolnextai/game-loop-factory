import { Expedition, saveKey } from './expedition.js';
import { trips, journeys, items } from './catalog.js';
import { findPlace } from './island.js';
import { trade,deliver,placeDefence,chooseStart } from './port/town.js';
import { place } from './port/guide.js';
import { voyage } from './port/book.js';

export function session(view,band) {
  const memory=new Map(), prefs='glf:isle:prefs';
  let game=null,ui={},playing=false,local=true,timer;
  function read(k){
    try{return memory.get(k)??localStorage.getItem(k);}
    catch{local=false;return memory.get(k);}
  }
  function write(k,value){
    memory.set(k,value);
    try{localStorage.setItem(k,value);}catch{local=false;}
  }
  try{
    const pref=JSON.parse(read(prefs)||'{}');
    if(['low','mid','high'].includes(pref.quality))view.quality=pref.quality;
    band.muted=!!pref.muted;
  }catch{ /* Missing preferences never invalidate a trip. */ }
  function preferences(){
    write(prefs,JSON.stringify({quality:view.quality,muted:band.muted}));
  }
  function save(){
    if(!playing||!game)return;
    game.s.camera={yaw:view.yaw,pitch:view.pitch,zoom:view.zoom};
    write(saveKey(game.id),game.save());game.dirty=false;
  }
  function check(id){
    try{
      const raw=read(saveKey(id));
      return raw?new Expedition(id,raw).s:null;
    }catch{return 'bad';}
  }
  function address(id){
    const value=id?'#'+id:'';
    if(location.hash===value)return;
    try{history.replaceState(null,'',location.href.split('#')[0]+value);}
    catch{ /* A sandboxed iframe can prohibit replacing the URL. */ }
  }
  function play(id,fresh=false){
    save();
    const valid=Object.hasOwn(trips,id);
    const bad=valid&&!fresh&&check(id)==='bad';
    playing=valid&&!bad;
    game=playing?new Expedition(id,fresh?null:read(saveKey(id))):new Expedition('harbor');
    ui={item:null,recipe:null,mark:null,filter:'all',pet:null,sprint:false};
    view.reset(game);address(playing?id:'');
    if(!playing){
      Object.assign(game.hero,{yaw:.56,x:0,z:21});
      Object.assign(game.s.pets[0],{x:-1.42,z:20.34,yaw:.49});
      game.open('home');
      if(bad)notify('这趟进度暂时无法读取，已保留原始存档。可以选择其他旅程。');
    }else{
      if(!game.s.time&&!game.menu&&innerWidth>=660)game.say(trips[id].intro);
      else if(game.s.time&&!game.menu&&!game.s.night&&!game.tempting)game.say('回到'+trips[game.s.activeTrip].name+' · 第 '+game.s.days+' 天');
      save();
    }
    band.theme(playing?game.s.activeTrip:'home');
  }
  function notify(message){
    ui.toast=message;
    clearTimeout(timer);
    timer=setTimeout(()=>{ui.toast=null;},3300);
  }
  function action(code){
    const [act,id,arg]=code.split(':');
    const g=game,h=g.hero,s=g.s,m=g.menu?.type;
    const say=text=>g.say(text);
    const open=(type,key)=>{
      if(!['end','join'].includes(type)&&s.next?.type!=='end')s.next=null;
      g.open(type,key);
    };
    const to=k=>k==='point'?ui.point:g.trackable.find(o=>o.id===k);
    const go=(p,auto=true)=>{
      if(!p)return say('没找到目标，换一个地点试试。');
      g.navigate(p,auto);view.focus(g,p);
    };
    const nearest=kind=>{
      if(kind==='seed')return g.s.pets.some(p=>p.id==='hart')?findPlace('gate'):findPlace('grove');
      return g.nearest(kind);
    };
    const takeAction=key=>{
      const p=g.world.find(o=>o.id===key);
      g.interact(key);
      if(g.menu?.type==='observe'||g.tempting)view.focus(g,p);
      if(g.menu?.type==='vendor')ui.tradeTab='buy';
      if(g.menu?.type==='workshop')ui.recipe=g.bag.count('kit')?'fence':'kit';
    };
    const previous=g.msg;
    ui.toast=null;
    if(m==='brief'&&!['begin','back'].includes(act))return;
    if(m==='join'&&act!=='order')return;
    if(m==='end'&&!['back','inspect','home','panel','continue','newday'].includes(act))return;
    if(m==='reset'||m==='quit'){
      if(!['retreat','cancel','back','erase'].includes(act))return;
    }
    switch(act){
      case 'begin':{
        if(!chooseStart(g,id))return;
        if(id!=='free')go(g.task().target);
        else say('靠近镇民和设施可互动 · 地图上能查看镇里各处');
        break;
      }
      case 'newday':{
        if(m!=='end'||!s.port)return;
        g.close();view.reset(g);view.yaw=0;view.pitch=.315;view.focus(g,null);
        ui.sprint=false;ui.recipe=null;ui.mark=null;
        const ship=voyage(s.last.n);
        say('第 '+s.days+' 天 · '+ship.name+(s.last.held?'已到港，随船货物已入库':'在外海等待，今晚再接'));
        break;
      }
      case 'play':case 'erase':play(id,act==='erase');return;
      case 'reset':case 'quit':ui.from=m;open(act,id);break;
      case 'retreat':g.retreat();break;
      case 'continue':{
        if(m!=='end'||s.port||!Object.hasOwn(journeys,id))return;
        const watch=g.menu.id==='watch';
        g.close();g.stop();ui.recipe=null;ui.mark=null;
        s.activeTrip=id;band.theme(id);
        if(watch){
          if(g.atCamp)open('camp');
          else go(findPlace('camp'));
        }else say(g.task().title+' · 同行伙伴和行囊已保留');
        break;
      }
      case 'cancel':case 'back':
        if(m==='home')return;
        if(m==='end'&&s.port)return action('newday');
        if(m==='quit'||m==='reset'){
          if(ui.from)open(ui.from);else g.close();
        }else if(m!=='end'&&s.next?.type==='end')open('end',s.next.id);
        else g.close();
        break;
      case 'home':g.close();play();return;
      case 'panel':
        if(m===id)action('back');
        else if(m!=='home'){
          if(id==='map')ui.mark=null;
          open(id);
        }
        break;
      case 'quality':
        view.quality=({high:'mid',mid:'low',low:'high'})[view.quality];
        preferences();view.resize();break;
      case 'sound':band.muted=!band.muted;band.wake();preferences();break;
      case 'full':
        if(document.fullscreenElement)document.exitFullscreen().catch(()=>notify('无法退出全屏'));
        else document.documentElement.requestFullscreen().catch(()=>notify('当前浏览器无法全屏'));
        break;
      case 'select':ui.item=id;break;
      case 'inspect':ui.item=id;ui.filter='all';open('bag');break;
      case 'filter':ui.filter=id;ui.item=null;break;
      case 'sort':
        s.bag.sort((a,b)=>[...items.keys()].indexOf(a.item)-[...items.keys()].indexOf(b.item));
        g.dirty=true;say('已按工具、衣装、食物、材料整理');break;
      case 'use': {
        const item=items.get(ui.item);
        if(!item)return;
        if(item.slot)action(h.slots[item.slot]===item.id?'off:'+item.slot:'wear:'+item.id);
        else if(item.hp)action('eat:'+item.id);
        return;
      }
      case 'quick':if(items.get(id).slot)g.wear(id);else g.eat(id);break;
      case 'wear':g.wear(id);ui.item=id;break;
      case 'off':ui.item=h.slots[id];ui.filter='all';g.off(id);break;
      case 'eat':g.eat(id);break;
      case 'feed':{
        if(g.eat(id,arg)&&m==='near'){
          const text=g.msg.text;
          g.close();say(text);
        }
        break;
      }
      case 'warehouse':open('warehouse');break;
      case 'depositAll':{
        if(!g.canStore)break;
        let n=0;
        for(const r of [...s.bag])if(items.get(r.item).kind==='material'&&!['fence','kit'].includes(r.item)){
          const amount=r.n;
          if(g.transfer(r.item,false,true))n+=amount;
        }
        say(n?'原料已入库 · 共 '+n+' 份，弩机和木障留在身上':'没有需要寄存的原料');
        break;
      }
      case 'shelf':ui.tradeTab=id;break;
      case 'buy':case 'sell':if(m==='vendor')trade(g,act,id);break;
      case 'deliver':if(m==='cook')deliver(g);break;
      case 'mine':
        if(s.port){s.port.plan='mine';go(g.nearest('ore',place('cape'))||place('crag'));}
        break;
      case 'fence':case 'moveTower':if(m==='post')placeDefence(g,id,act==='fence'?'fence':'move');break;
      case 'store':case 'deposit':case 'take':case 'withdraw':
        g.transfer(id,act==='take'||act==='withdraw',act==='store'||act==='withdraw');break;
      case 'pet':ui.pet=id;open('party');break;
      case 'near':open('near',id);break;
      case 'order':{
        const p=s.pets.find(t=>t.id===id),before=p?.order,effects=g.effects.length;
        g.command(id,arg);
        if(!p||g.effects.length===effects&&p.order===before)break;
        if(p.order==='follow')ui.pet=id;
        const text=g.msg?.text;
        g.close();if(text)say(text);break;
      }
      case 'offer':{
        const w=s.wild.find(p=>p.id===id);
        if(g.bait(id)){view.focus(g,w,true);ui.sprint=false;h.crouch=false;}
        break;
      }
      case 'abandon':g.abandon();break;
      case 'pulse':if(g.bonding)takeAction(g.bonding.id);break;
      case 'walk':go(g.target);break;
      case 'go':case 'pin':go(to(id),act==='go');break;
      case 'stop':case 'clear':g.stop();say('已停止前往');break;
      case 'mark':ui.mark=id;break;
      case 'trace':
        if(s.port||!Object.hasOwn(journeys,id))return;
        s.activeTrip=id;band.theme(id);ui.recipe=null;g.stop();ui.mark=g.task().target?.id;
        g.dirty=true;break;
      case 'selectGoal':ui.mark=g.task().target?.id;break;
      case 'resource':{
        const choice=nearest(id);
        if(choice)ui.mark=choice.id;else say(s.port?'资源用尽，天亮再来。':'暂时没有，回营地休息后再来。');
        break;
      }
      case 'sighting': {
        const w=s.wild.find(v=>v.id===id);
        ui.mark=w?.spotted?id:({hart:'grove',fox:'wreck',mole:'crag'})[id];
        open('map');break;
      }
      case 'find':{
        const goal=nearest(id);
        if(goal)go(goal);else say(s.port?'资源用尽，天亮再来。':'暂时没有，回营地休息后再来。');
        break;
      }
      case 'act':takeAction(id||g.current().select?.id);break;
      case 'call':g.whistle();break;
      case 'cycle':g.cycle();break;
      case 'jump':g.jump();break;
      case 'roll':g.dodge();break;
      case 'sneak':
        if(!g.bonding)h.crouch=!h.crouch;
        if(h.crouch)ui.sprint=false;
        break;
      case 'sprint':ui.sprint=!ui.sprint;if(ui.sprint)h.crouch=false;break;
      case 'rest':g.rest();break;
      case 'recipe':ui.recipe=id;break;
      case 'make':g.craft(id);break;
      case 'tower':g.buildPost(id);break;
      case 'light':{
        g.start();
        if(s.night){
          view.yaw=0;view.pitch=.313;view.focus(g,null);
          ui.sprint=false;
        }
        break;
      }
    }
    ui.nextHud=0;
    if(g.menu&&g.msg&&g.msg!==previous&&!['join','end'].includes(g.menu.type))notify(g.msg.text);
    if(g.dirty||g.menu||m)save();
  }
  return {action,save,check,play,notify,preferences,get g(){return game;},get ui(){return ui;},
    get local(){return local;},get sound(){return !band.muted;},get quality(){return view.quality;}};
}
