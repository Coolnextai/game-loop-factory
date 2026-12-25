// The sky over the camp: where the sun and the moon stand, and what the day
// looks like. Looks only. No rule reads it, so a shower never puts out a fire
// and mist never hides a foe. Time comes from the camp clock (watch-clock.js),
// so the same moment of the same day always looks the same.
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const looks=new Set(['clear','clouds','shower','mist']);
const nights=new Set(['aurora','stars','clouds']);
// Without a clock the lights stay where the drawing first put them.
const still={sun:[.52,.31,1],moon:[-.32,.2,1]};

export function checkSkies(skies) {
  const bad=[];
  if(skies==null)return bad;
  if(!Array.isArray(skies) || !skies.length)return ['天象要按天列出'];
  skies.forEach((s,i)=>{
    if(!looks.has(s?.day))bad.push('第 '+(i+1)+' 天的白天只能是 '+[...looks].join('、'));
    if(!nights.has(s?.night))bad.push('第 '+(i+1)+' 天的夜里只能是 '+[...nights].join('、'));
  });
  return bad;
}

const arc=(from,to,u,rise)=>{
  const a=from+(to-from)*u;
  return [-Math.cos(a),rise,Math.sin(a)];
};
// How long the day takes to come: the end of the night, and the start of the day.
const DAWN={night:.84,day:.08};
/** phase: { day, u } from the clock (null: no clock). nth: the day, from 1. skies: one entry a day, repeating. */
export function heavens(phase,nth=1,skies=null) {
  const out={...still,aurora:0,cloud:0,rain:0,mist:0,live:0,dark:null};
  if(!phase)return out;
  const {day,u}=phase, today=skies?.length ? skies[(Math.max(1,nth)-1)%skies.length] : {day:'clear',night:'stars'};
  out.live=1;
  // East to west across the open side of the valley, low enough to be seen
  // over a shoulder camera. The last eighth of the day is the sunset.
  out.sun=arc(.36,2.62,day?u:1,day?.15+.2*Math.sin(Math.PI*Math.min(1,u*1.1))-.14*smooth(.86,1,u):-.05);
  out.moon=arc(.7,2.3,day?0:u,day?.06:.13+.12*Math.sin(Math.PI*u));
  // The night runs into the day: the sun comes up where the day will find it, the moon goes down across from it.
  // dark: 2 is night, 1 the low red light, 0 day. Null leaves it to the hour.
  if(!day && u>DAWN.night){
    const k=smooth(DAWN.night,1,u);
    out.sun=arc(.3,.36,k,-.1+.12*k);
    out.moon=arc(.7,2.3,u,(.13+.12*Math.sin(Math.PI*u))*(1-k)-.05*k);
    out.dark=2-k;
  }else if(day && u<DAWN.day){
    const k=smooth(0,DAWN.day,u);
    out.sun[1]=.02+(out.sun[1]-.02)*k;
    out.moon=arc(.7,2.3,1,-.05);
    out.dark=1-k;
  }
  if(day){
    if(today.day==='clouds')out.cloud=1;
    // One passing shower around noon, with the clouds that bring it.
    if(today.day==='shower'){
      out.cloud=smooth(.2,.34,u)*(1-smooth(.6,.76,u));
      out.rain=smooth(.32,.38,u)*(1-smooth(.52,.6,u));
    }
    // Morning mist lifts well before anyone has to look for the way home.
    if(today.day==='mist')out.mist=1-smooth(.12,.32,u);
  }else{
    if(today.night==='aurora')out.aurora=smooth(0,.1,u)*(1-smooth(.9,1,u));
    if(today.night==='clouds')out.cloud=.8;
  }
  return out;
}
