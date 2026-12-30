// Navigation is indexed by immutable version references, not by a title or
// ordinal supplied by an author. Unpublished runs can have no screenshots.
const $=s=>document.querySelector(s);
function near(el){
  const host=el.parentElement;
  const a=el.getBoundingClientRect(),b=host.getBoundingClientRect();
  if(a.left<b.left)host.scrollLeft+=a.left-b.left-3;
  if(a.right>b.right)host.scrollLeft+=a.right-b.right+3;
}
export function stageBrowser({versions,select,focusGame}){
  const album=$('#album'),root=document.body;
  let current,looking=0,against=null;
  const chosen=new Map();
  const currentIndex=()=>versions.indexOf(current);
  function jump(v){
    if(!v?.log)return;
    if(album.open)album.close();
    toggleWide(false);
    v.log.scrollIntoView({block:'center',behavior:'instant'});
    v.log.focus({preventScroll:true});
  }
  function update(){
    const idx=currentIndex();
    $('#prev').disabled=idx<1;
    $('#next').disabled=idx<0||idx>=versions.length-1;
    $('#gallery').hidden=!current?.image;
    $('#jump').hidden=!current?.log;
    $('#allStages').hidden=versions.length<2;
    $('#total').textContent=versions.length+' 版';
  }
  function add(v){
    const b=v.button=document.createElement('button');
    b.setAttribute('aria-pressed','false');
    const num=document.createElement('em');
    num.textContent=String(versions.length).padStart(2,'0');
    if(v.image){
      const img=new Image();
      img.alt='';img.decoding='async';img.loading='lazy';img.src=v.image;
      img.onerror=()=>img.remove();
      b.append(img);
    }
    const name=document.createElement('span');name.textContent=v.title;
    b.append(num,name);b.title=v.title;
    b.onclick=()=>select(v);
    versions.push(v);$('#rail').append(b);
    update();
  }
  function loaded(v){
    current=v;
    $('#title').textContent=v.title;
    $('#title').title=v.title;
    $('#issue').hidden=!v.issue;
    $('#issue span').textContent=v.issue||'';
    $('#how').textContent=(v.issue?v.issue+' ':'')+(v.how||'点进画面操作，或让脚本试跑。');
    $('#how').scrollTop=0;
    $('#keys').hidden=!v.level;
    versions.forEach(x=>x.button.setAttribute('aria-pressed',String(v===x)));
    near(v.button);update();
    if(root.classList.contains('wide')&&!$('dialog[open]'))focusGame();
  }
  function inspect(idx){
    const v=versions[idx];if(!v)return;
    looking=idx;
    if(!album.open)album.showModal();
    const area=$('#photos');
    const choices=versions.filter(x=>x!==v&&x.image);
    $('#compare').hidden=!v.image||!choices.length;
    if(against===v)against=null;
    const picker=$('#versus');
    picker.replaceChildren(new Option('单版', ''));
    for(const x of choices)picker.add(new Option(x.title,x.ref,false,x===against));
    const pair=!!(against&&v.image);
    album.classList.toggle('paired',pair);
    area.replaceChildren();
    for(const version of pair?[against,v]:v.image?[v]:[]){
      const photo=chosen.get(version);
      const figure=document.createElement('figure');
      const name=version.title+(photo?' · '+photo.caption:'');
      const caption=document.createElement('figcaption');caption.textContent=name;
      const img=new Image();
      img.alt=name;img.src=photo?.src||version.image;img.onerror=()=>img.replaceWith('暂时没有加载出这幅图。');
      figure.append(img,caption);area.append(figure);
    }
    const moments=$('#moments');
    moments.replaceChildren();
    moments.hidden=!v.photos?.length;
    if(!moments.hidden){
      for(const photo of [undefined,...v.photos]){
        const b=document.createElement('button');
        b.textContent=photo?.caption||'主画面';
        b.setAttribute('aria-pressed',String(chosen.get(v)===photo));
        b.onclick=()=>{
          chosen.set(v,photo);inspect(idx);
          const active=moments.querySelector('[aria-pressed=true]');
          active.focus({preventScroll:true});near(active);
        };
        moments.append(b);
      }
      near(moments.querySelector('[aria-pressed=true]'));
    }
    $('#checked').textContent=[v.note||v.how,v.issue].filter(Boolean).join(' ');
    $('#shotTitle').textContent=v.title;
    $('#count').textContent=(idx+1)+' / '+versions.length;
    $('#older').disabled=idx===0;
    $('#newer').disabled=idx+1===versions.length;
    $('#gotoLog').hidden=!v.log;
    $('#pick').textContent=v===current?'回到游戏':'试玩这版  →';
    const list=$('#thumbnails');
    list.replaceChildren(...versions.map((candidate,n)=>{
      const b=document.createElement('button');
      b.textContent=candidate.title;
      b.setAttribute('aria-pressed',String(n===idx));
      b.onclick=()=>inspect(n);
      return b;
    }));
    near(list.children[idx]);
  }
  function toggleWide(on){
    root.classList.toggle('wide',on);
    const btn=$('#full');
    btn.title=on?'进入全屏':'放大试玩';
    btn.setAttribute('aria-label',btn.title);
    if(on)focusGame();
    else if(current)near(current.button);
    const url=new URL(location.href);
    if(on)url.searchParams.set('game','1');
    else url.searchParams.delete('game');
    history.replaceState(null,'',url);
  }
  function next(offset){
    const v=versions[currentIndex()+offset];
    if(v)select(v);
  }
  $('#prev').onclick=()=>next(-1);$('#next').onclick=()=>next(1);
  $('#allStages').onclick=$('#gallery').onclick=()=>inspect(Math.max(0,currentIndex()));
  $('#versus').onchange=e=>{
    against=versions.find(x=>x.ref===e.target.value);
    inspect(looking);
  };
  $('#older').onclick=()=>inspect(looking-1);$('#newer').onclick=()=>inspect(looking+1);
  $('#jump').onclick=()=>jump(current);
  $('#gotoLog').onclick=()=>jump(versions[looking]);
  $('#pick').onclick=()=>{album.close();select(versions[looking]);focusGame();};
  $('#dismiss').onclick=()=>album.close();
  album.onkeydown=e=>{
    if(e.target!==$('#versus')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      e.preventDefault();inspect(looking+(e.key==='ArrowLeft'?-1:1));
    }
  };
  const rail=$('#rail');
  rail.addEventListener('wheel',e=>{
    if(Math.abs(e.deltaX)>=Math.abs(e.deltaY)||rail.scrollWidth<=rail.clientWidth||e.ctrlKey)return;
    e.preventDefault();rail.scrollLeft+=e.deltaY;
  },{passive:false});
  $('#return').onclick=()=>{
    if(document.fullscreenElement)document.exitFullscreen();
    toggleWide(false);
  };
  $('#full').onclick=async()=>{
    if(!root.classList.contains('wide'))return toggleWide(true);
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{toggleWide(false);}
  };
  document.addEventListener('fullscreenchange',()=>{
    const active=!!document.fullscreenElement;
    $('#full use').setAttribute('href',active?'#shrink':'#expand');
    $('#full').title=active?'退出全屏':'进入全屏';
    $('#full').setAttribute('aria-label',$('#full').title);
    focusGame();
  });
  addEventListener('keydown',e=>{
    if(e.key==='Escape'&&root.classList.contains('wide')&&!document.fullscreenElement&&!$('dialog[open]'))toggleWide(false);
  });
  if(new URLSearchParams(location.search).get('game')==='1')toggleWide(true);
  function compare(target,source,params){
    against=source;
    for(const [version,param] of [[target,'shot'],[source,'before']]){
      const photo=version.photos?.[Number(params.get(param))-1];
      if(photo)chosen.set(version,photo);
    }
    inspect(versions.indexOf(target));
  }
  return {add,loaded,inspect,update,compare};
}

// A recorded run can take an hour. Keep original timestamps and let the
// viewer choose where to wait, while keeping all completed builds selectable.
export function playTimeline(list,emit,done){
  const bar=$('#replay'),end=list.at(-1)?.ms||0;
  let pos=0,index=0,ticker=performance.now(),playing=true;
  const rates=[1,8,32,120];let rate=end>600000?2:1;
  const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
  bar.hidden=false;$('#elapsed').max=end||1;
  function draw(){
    const first=index;
    while(index<list.length&&list[index].ms<=pos)index++;
    if(index>first)emit(list.slice(first,index));
    $('#elapsed').value=pos;
    $('#replayTime').textContent=time(pos)+' / '+time(end);
    $('#speed').textContent=rates[rate]+'×';
    $('#pause').textContent=playing?'暂停':'继续';
    if(index===list.length){bar.hidden=true;done();}
  }
  function tick(){
    const now=performance.now();
    if(playing){pos=Math.min(end,pos+(now-ticker)*rates[rate]);draw();}
    ticker=now;
    if(!bar.hidden)setTimeout(tick,150);
  }
  $('#pause').onclick=()=>{playing=!playing;draw();};
  $('#speed').onclick=()=>{rate=(rate+1)%rates.length;draw();};
  $('#skip').onclick=()=>{pos=list.slice(index).find(x=>x.command==='stage')?.ms??end;draw();};
  $('#ending').href='?example='+new URLSearchParams(location.search).get('example');
  tick();
  return ()=>{bar.hidden=true;};
}
