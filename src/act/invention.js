// The same small, bounded vocabulary is used when creating, playing, editing
// and inspecting a work. Names belong to the work. Never evaluate model code.
export const LOOKS = ['水晶','人物','火焰','宝箱','树','门'];
export const TRIGGERS = ['互动','进入','离开','跳跃','翻滚','每秒'];
export const RANGE = 2;
const ALL = '全场';
const HERO = '玩家';
const insist = (ok, problem) => { if (!ok) throw new Error(problem); };
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function fields(value, allowed, where) {
  insist(record(value), where+' 必须是对象');
  for (const k of Object.keys(value)) insist(allowed.includes(k), where+' 不认识字段 '+k);
}
function list(xs, min, max, where) {
  insist(Array.isArray(xs) && xs.length>=min && xs.length<=max, where+' 要有 '+min+' 到 '+max+' 项');
  return xs;
}
function words(s, n, where) {
  insist(typeof s==='string' && s.trim() && s.length<=n && !/[<>\u0000-\u001f]/.test(s), where+' 请用 1 到 '+n+' 字纯文本');
}
function identifier(name) {
  insist(typeof name==='string' && /^[\p{L}][\p{L}\p{N}_]{0,11}$/u.test(name) &&
    !Object.hasOwn(Object.prototype,name) && name!==ALL && name!==HERO,'名称不可用 '+name+'，用 1 到 12 个字，不能叫全场或玩家');
}
const small = n => Number.isInteger(n) && Math.abs(n)<=9999;
const xy = (x,z) => Number.isFinite(x) && Number.isFinite(z) && Math.max(Math.abs(x), Math.abs(z))<=24;
const tests = {
  '>=':(a,b)=>a>=b, '<=':(a,b)=>a<=b, '>':(a,b)=>a>b, '<':(a,b)=>a<b, '=':(a,b)=>a===b, '!=':(a,b)=>a!==b,
};
function parseAtom(s, data, writing, where) {
  const bad = where+' '+JSON.stringify(s)+'，'+(writing?'效果写 名+1、名-1、名=1 或 物@去处':'条件写 名>=1、名<=1、名=1 或 物@所在处');
  insist(typeof s==='string' && s.length<=48, bad);
  const match = /^([\p{L}\p{N}_]+)(>=|<=|!=|==|>|<|=|\+|-|@)([\p{L}\p{N}_]+|-\d+)$/u.exec(s.replace(/\s/g,''));
  insist(match,bad);
  const [,key,op,n] = match;
  if (op==='@') {
    insist(Object.hasOwn(data.things || {},key) && (n===HERO || data.places.some(p=>p.name===n)),bad);
    return {key,op,n};
  }
  insist(Object.hasOwn(data.state,key),where+' 没有数值 '+key+'，可用 '+Object.keys(data.state).join('、'));
  insist(small(+n) && (writing ? (op==='=' || (op==='+' || op==='-') && +n>0) : op==='==' || Object.hasOwn(tests,op)),bad);
  return {key,op:op==='=='?'=':op,n:+n};
}

export function checkWorld(data) {
  return validate(data,true);
}
export function compileInvention(data) {
  return validate(data,false);
}
function validate(data, worldOnly) {
  fields(data,['title','goal','state','things','places','rules','endings','cannot'],'作品');
  words(data.title,36,'title');
  if (!worldOnly) words(data.goal,160,'goal');
  if (data.cannot!==undefined) for (const gap of list(data.cannot,0,12,'cannot')) words(gap,180,'缺口');
  insist(record(data.state) && (data.things===undefined || record(data.things)), 'state 和可选的 things 都写成对象');
  list(Object.keys(data.state),0,8,'state');
  list(Object.keys(data.things || {}),0,6,'things');
  insist(Object.keys(data.state).length || Object.keys(data.things || {}).length,'请至少设计一个会变化的数值或物件');
  for (const [k,n] of Object.entries(data.state)) {
    identifier(k);
    insist(small(n),k+' 的初值要在 -9999 到 9999 之间');
  }
  const places = new Set();
  for (const p of list(data.places,0,16,'places')) {
    fields(p,['name','x','z','look','to','seconds','when'],'地点');
    identifier(p.name);
    insist(!places.has(p.name),p.name+' 地点重名');
    places.add(p.name);
    insist(xy(p.x,p.z),p.name+' 的 x、z 要在 -24 到 24 之间');
    insist(LOOKS.includes(p.look),p.name+' 的 look 只能用 '+LOOKS.join('、'));
    if (p.to!==undefined || p.seconds!==undefined)
      insist(Array.isArray(p.to) && p.to.length===2 && xy(...p.to) && Number.isInteger(p.seconds) && p.seconds>=1 && p.seconds<=120,
        p.name+' 如果不移动请删除to和seconds；移动时to只能是含两个数字的数组，如[5,8]，不能用对象或路径。单程seconds用1到120的整数');
  }
  for (const [k,owner] of Object.entries(data.things || {})) {
    identifier(k);
    insist(!Object.hasOwn(data.state,k) && (places.has(owner) || owner===HERO),k+' 必须是独立物件，持有人填地点名或玩家');
  }
  const guard = (when,where,min=0) => list(when,min,10,where+' 的 when').map(s=>parseAtom(s,data,false,where));
  const sites = data.places.map(p=>({...p,when:guard(p.when ?? [],p.name)}));
  if (worldOnly) return;
  const names = new Set();
  const rules = list(data.rules,1,36,'rules').map((r,i)=>{
    fields(r,['name','at','on','when','effects','once','text'],'规则 '+(i+1));
    words(r.name,24,'动作');
    const id=JSON.stringify([r.at,r.on,r.name]);
    insist(!names.has(id),'同一地点和触发方式下动作名重复了 '+r.name);
    names.add(id);
    if (r.text!==undefined) words(r.text,100,r.name);
    insist(TRIGGERS.includes(r.on),r.name+' 的 on 可用 '+TRIGGERS.join('、'));
    insist(places.has(r.at) || (r.at===ALL && !['进入','离开'].includes(r.on)),r.name+' 的 at 要指向已有地点，进出不能写全场');
    insist(r.once===undefined || typeof r.once==='boolean',r.name+' 的 once 只用 true 或 false');
    const effects = list(r.effects,1,10,r.name+' 的 effects').map(s=>parseAtom(s,data,true,r.name));
    insist(new Set(effects.map(e=>e.key)).size===effects.length,r.name+' 同一动作不能重复改同一项');
    return {...r,id,when:guard(r.when ?? [],r.name),effects};
  });
  insist(rules.some(r=>r.on!=='每秒'), '请让玩家能主动改变局面');
  const endings = list(data.endings,1,12,'endings').map(e=>{
    fields(e,['result','when','text'],'结局');
    words(e.text,100,'结局');
    insist(['胜','败'].includes(e.result),'结局 result 用胜或败');
    return {...e,when:guard(e.when,'结局 '+e.text,1)};
  });
  insist(endings.some(e=>e.result==='胜'),'缺少胜利条件');
  const initial = {values:{...data.state,...data.things}, used:[]};
  const startEnd = endings.find(e=>satisfies(initial,e.when));
  if (startEnd) throw Error('开局就满足了结局「'+startEnd.text+'」。初值 '+JSON.stringify(initial.values)+' 已满足 '+JSON.stringify(data.endings[endings.indexOf(startEnd)].when)+'，必须改掉这条结局的条件。');
  // Detect shadowed endings even when the state graph is too large to
  // exhaust. Never silently reorder the author's terminal conditions.
  for (const [i,end] of endings.entries()) {
    const prior=endings.slice(0,i).find(e=>e.when.every(a=>end.when.some(b=>a.key===b.key && a.op===b.op && a.n===b.n)));
    if (prior) throw Error('结局按数组顺序判定。「'+end.text+'」所有情况下都会先触发「'+prior.text+'」。请把条件更具体的结局放在前面，或者让条件互斥。');
  }
  const compiled = {sites,rules,endings,initial};
  insist(rules.some(r=>enabled(compiled,initial,r)), '开局所有规则都不可用，请检查前提和初值');
  return compiled;
}
export function satisfies(state,conditions) {
  return conditions.every(({key,op,n})=>op==='@' ? state.values[key]===n : tests[op](state.values[key],n));
}
export function enabled(book,state,rule) {
  return !state.end && !(rule.once && state.used.includes(rule.id)) && satisfies(state,rule.when) &&
    (rule.at===ALL || satisfies(state,book.sites.find(p=>p.name===rule.at).when));
}

// Immutable and atomic. Spatial/physical eligibility belongs to the scene.
// One object has exactly one holder. Check the old holder like any other guard.
export function transition(book,state,rule) {
  if (!enabled(book,state,rule)) return state;
  const values = {...state.values};
  for (const {key,op,n} of rule.effects) {
    const v = op==='+' ? values[key]+n : op==='-' ? values[key]-n : n;
    values[key] = typeof v==='number' ? Math.min(999999,Math.max(-999999,v)) : v;
  }
  const next = {values,used:rule.once ? [...state.used,rule.id] : state.used};
  const index = book.endings.findIndex(e=>satisfies(next,e.when));
  if (index!==-1) next.end = book.endings[index];
  return next;
}

// An over-approximation: any enabled action may fire independently. Exhaustion
// proves impossibility, never physical reachability. A budget hit is unknown.
export function inspectInvention(book, limit=1500) {
  const queue = [{state:book.initial,trace:[]}], seen = new Set(), examples = {};
  const tried = new Set();
  for (let i=0;i<queue.length;i++) {
    const {state,trace} = queue[i];
    for (const rule of book.rules) {
      const next = transition(book,state,rule);
      if (next===state) continue;
      tried.add(rule.id);
      const path = [...trace,rule.name];
      if (next.end) {
        examples[next.end.result] ??= path;
        if (examples.胜 && examples.败) return {examples,exhausted:false};
        continue;
      }
      const key = JSON.stringify([next.values,[...next.used].sort()]);
      if (seen.has(key)) continue;
      if (seen.size>=limit || path.length>=80) return {examples,exhausted:false};
      seen.add(key);
      queue.push({state:next,trace:path});
    }
  }
  return {examples,exhausted:true,unreachable:book.rules.filter(r=>!tried.has(r.id)).map(r=>r.name)};
}
