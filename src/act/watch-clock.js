// Simulation time only. Saving while travelling must not turn a missed
// watch into a free return to base. Replays start the same siege from dusk.
export function createWatchClock({config:c,world,hero,focus,dusk}) {
  if(!c)return null;
  if(![c.day,c.night,c.radius,c.rest].every(v=>Number.isFinite(v)&&v>0) ||
    !(dusk>=0 && dusk<c.day))throw Error('昼夜需要白天、黑夜、回营半径、波间休息时间和黄昏时刻');
  const stats=world.state.stats;
  let time=Math.max(0,Math.min(stats.sun || 0,c.day+c.night));
  let raid=false, absent=false, ready=false;
  const safe=()=>!!(stats.truce || stats.ruined);

  const metres=()=>Math.hypot(hero.feet[0]-focus[0],hero.feet[2]-focus[1]);
  const daylight=()=>time<c.day;
  const hour=()=>time>=c.day?'night':time>=dusk?'dusk':'day';
  const text=()=>{
    if(ready)return '天亮了';
    const n=Math.max(0,Math.ceil((daylight()?c.day:c.day+c.night)-time));
    const t=Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
    return (stats.truce || stats.restNight ? (daylight()?'休战白昼':'休战夜') :stats.ruined?'待重建':daylight()?(time>=dusk?'日落前':'白昼'):absent?'离营观战':'夜晚')+' '+t;
  };
  return {
    hour,text,metres,daylight,
    get day(){return (stats.calendar ?? stats.cycle ?? 0)+1;},
    get spectating(){return absent;},
    get ready(){return ready;},
    get raid(){return raid;},
    get peaceful(){return !raid && (safe() || !!stats.restNight);},
    get elapsed(){return time;},
    get ruined(){return !!stats.ruined;},
    /** How far through the day, or the night: what the sky follows (heavens.js). */
    get phase(){return daylight()?{day:true,u:time/c.day}:{day:false,u:(time-c.day)/c.night};},
    get remaining(){return Math.max(0,(daylight()?c.day:c.day+c.night)-time);},
    get radius(){return c.radius;},
    get gap(){return c.rest;},
    /** With one, a wave comes every so many seconds of the night, whether the last is beaten or not. */
    get every(){return c.every || 0;},
    get into(){return Math.max(0,time-c.day);},
    /** To nightfall at once, from by the fire: for trying the night out (playtest.js). In the game time is sat through (mods/calm.js). */
    sleep(){
      if(!daylight() || metres()>c.radius)return false;
      time=stats.sun=c.day;
      return true;
    },
    tick(dt,events){
      if(ready)return;
      const before=time;
      time=Math.min(c.day+c.night,time+dt);
      if(before<dusk && time>=dusk && !safe())
        events.push({type:'dusk',text:'日落将至 · 回到营火 '+c.radius+' 米内，离营只能观战'});
      if(time>=c.day && !raid && !stats.restNight){
        if(safe()){
          stats.restNight=1;events.push({type:'peace',text:'今夜没有袭击 · 可继续探索和重建'});
        }else{
          raid=true;
          absent=!!stats.missed || metres()>c.radius;
          stats.missed=Number(absent);
          if(absent)events.push({type:'late',text:'日落时未回营 · 只能观战到天亮'});
        }
      }
      stats.sun=raid?c.day:Math.floor(time);
      if(time+1e-7>=c.day+c.night)ready=true;
    }
  };
}
