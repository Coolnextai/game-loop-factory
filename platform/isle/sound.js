const notes = {
  alarm:[196,294,196,294,392],stone:[136,75],
  gear:[330,494],pickup:[620,830],level:[392,493.88,587.33,783.99],love:[587,880],note:[660],
  call:[740,932,740],warn:[256,192],chip:[123,247],hit:[181,90],hurt:[123,69],swing:[195,131],
  bolt:[523],burst:[587,330],slam:[98],spawn:[130,98],
};
const melodies={
  harbor:[0,5,7,9,12,7,14,12,9,5,7,0],
  mill:[0,4,7,14,12,7,2,7],trail:[0,3,7,10,15,10,7,5],watch:[0,5,7,10,14,12,10,7],
  night:[0,0,3,7,5,0,7,10],home:[7,12,16,14,7,4,0,-5],
};
// Procedural wind, a soft plucked motif, footsteps and action feedback.
// Audio starts only after a gesture. It can be turned off in either menu.
export function soundtrack(){
  let ctx,channel,track='home',beat=0,last=0,stride=0;
  const api={muted:false,wake,tick,theme(id){track=id;beat=0;},tap(){tone(660,.032,.058);}};
  function wake(){
    if(!window.AudioContext)return;
    if(!ctx&&!api.muted){
      ctx=new AudioContext();
      channel=ctx.createGain();
      channel.connect(ctx.destination);
      const n=ctx.sampleRate*4,buffer=ctx.createBuffer(1,n,ctx.sampleRate),data=buffer.getChannelData(0);
      for(let j=0;j<n;j++)data[j]=Math.random()*.4-.2;
      const wind=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
      filter.type='lowpass';filter.frequency.value=428;
      wind.loop=true;wind.buffer=buffer;
      wind.connect(filter).connect(channel);wind.start();
    }
    if(!ctx)return;
    if(ctx.state==='suspended'&&!document.hidden&&!api.muted)ctx.resume().catch(()=>{});
    channel.gain.setTargetAtTime(api.muted||document.hidden?0:.42,ctx.currentTime,.055);
  }
  function tone(f,volume,length,at=0,type='sine'){
    if(!ctx||api.muted||ctx.state!=='running')return;
    const t=ctx.currentTime+at,osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=type;osc.frequency.value=f;
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(volume,t+.011);
    gain.gain.exponentialRampToValueAtTime(.0001,t+length);
    osc.connect(gain).connect(channel);osc.start(t);osc.stop(t+length+.02);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  function tick(g,effects){
    if(!ctx||api.muted)return;
    const now=ctx.currentTime,theme=g.s.night?'night':track;
    if(now>last){
      const base=theme==='night'?110:196;
      const steps=melodies[theme],index=beat%steps.length;
      if(index%4===0)tone(base/2,.054,2.77);
      if(beat%24<16){
        const f=base*2**(steps[index]/12);
        tone(f,.048,1.79);tone(f*2,.012,1.24,.027);
      }
      beat++;last=now+(theme==='night'?.357:.77);
    }
    if(g.hero.speed>0&&g.hero.hike-stride>1.641&&!g.hero.air){
      stride=g.hero.hike;tone(g.hero.wet?284:88,.044,.097,0,'triangle');
    }else if(stride>g.hero.hike)stride=0;
    for(const e of effects.slice(0,5))notes[e.name]?.forEach((f,i)=>tone(f,.083,.37,.082*i));
  }
  return api;
}
