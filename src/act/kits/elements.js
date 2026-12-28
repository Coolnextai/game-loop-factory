// Water, ice, fire and thunder as things that work on each other (field.js): scrolls to throw, a staff to cast, crates to
// push, traps and companions that carry one.
export const SCROLLS={water:'water-scroll',ice:'ice-scroll',fire:'fire-scroll',thunder:'thunder-scroll'};
export function scrolls(s) {
  const prices=[2,4,4,6], names=['泼水','凝冰','引火','落雷'];
  Object.values(SCROLLS).forEach((id,i)=>{
    s.items.push({id,name:names[i]+'卷轴',kind:'material',stack:99,value:prices[i],text:'在元素面板选用，施放消耗一张。'});
  });
}
/** Loose crates and stones, each in a square of its own off the lines the walls stand on. */
export const CARGO=[['well','水箱',[7.5,7.5],{fill:'water'}],['lamp','油箱',[-7.5,7.5],{fill:'oil'}],['cut','方石',[4.5,14.2],{stone:true}],
  ['quarry','方石',[14,-4.5],{stone:true}],['hunter','水箱',[14.2,7.5],{fill:'water'}],['store','油箱',[-14.2,7.5],{fill:'oil'}]];
export const cargo=(home=[0,0])=>CARGO.map(([id,name,at,what])=>({id,name,at:[at[0]+home[0],at[1]+home[1]],...what}));
export const powers=(cargo)=>({scrolls:{...SCROLLS},range:17,cooldown:3,arms:{per:6,edge:2},cargo});
/** What each device and each companion's blow is made of. */
export function primes(s) {
  for(const b of s.line?.builds||[]) {
    if(b.slows)b.prime='ice';
    if(b.fire)b.prime='fire';
  }
  for(const k of Object.values(s.pets?.kinds||{})) {
    const key={冰:'ice',雷:'thunder',火:'fire'}[k.element];
    if(key)for(const skill of k.skills)skill.contact=key;
  }
}
