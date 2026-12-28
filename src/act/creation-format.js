// Optional grammar for local structured decoding. Derive the vocabulary from
// runtime declarations. It must not choose objects or an ending for the model.
import { dataFields, pieceKinds } from './capabilities.js';
import { signals } from './responses.js';

const text={type:'string'},number={type:'number'},boolean={type:'boolean'};
const vector=n=>({type:'array',items:number,minItems:n,maxItems:n});
const xyz=vector(3),xz=vector(2);
const obj=(required,optional={},extra=false)=>({type:'object',properties:{...required,...optional},required:Object.keys(required),additionalProperties:extra});
const map={type:'object',additionalProperties:true};
const array=items=>({type:'array',items});
const choose=values=>({type:'string',enum:values});
const strings=array(text);
const simpleConditions=[
  obj({has:text},{n:number}),obj({flag:text}),
  obj({gold:number}),obj({count:text,n:number}),obj({down:strings}),obj({quest:text,state:text}),
  obj({stat:text},{n:number,below:number}),obj({wears:text}),
];
const child={anyOf:simpleConditions};
const condition={anyOf:[...simpleConditions,
  obj({all:{...array(child),minItems:1}}),obj({any:{...array(child),minItems:1}}),obj({not:child}),
]};
const effect={anyOf:[
  ...['give','take'].map(k=>obj({[k]:text},{n:number})),
  ...['pay','earn','heal'].map(k=>obj({[k]:number})),
  ...['flag','open','mod','say'].map(k=>obj({[k]:text})),
  obj({blast:{anyOf:[boolean,map]}}),
]};
const options=keys=>Object.fromEntries(keys.split(' ').map(k=>[k,{}]));
const shapes=[
  [['box','water','ramp'],{size:xyz},options('tide tag nohook collide')],
  [['mover'],{size:xyz,path:array(xyz),period:number}],
  [['terrain'],{size:xz,base:number},options('cell seed repose noise colors features rim')],
  [['cyl'],{r:number,h:number}],
  [['stairs'],{steps:{type:'integer'},width:number,rise:number,run:number},{landing:number}],
  [['foe'],{type:text},options('behave watch patrol room loot wake wave lane catch pet resting wildSpeed notice dazed wakeHpPct boss front site stands drill worth from')],
  [['sign','label'],{text}], [['person'],{name:text,say:strings},options('then give remember shop quests attire routine news')],
  [['gate'],{to:text},options('view restart when lockedText')],
  [['wall','pier'],{from:xz,to:xz},options('h thick gate walk w y')],
  [['goal'],{},{}],
  [['pickup'],{},{item:text,n:number,gold:number}],
  [['chest'],{},{drops:array({anyOf:[obj({gold:number}),obj({item:text},{n:number})]}),loot:text,lock:text,inventory:boolean,restock:boolean}],
  [['door'],{},{by:strings,key:text,locked:boolean,size:xyz}],
];
const specified=new Set(shapes.flatMap(([ids])=>ids));
const variants=[...shapes,[[...pieceKinds].filter(id=>!specified.has(id)),{}]];
const pieces=(complete,conditions)=>({anyOf:variants.map(([ids,fields,optional])=>obj({
  kind:choose(ids),id:text,...(fields.from?{}:{at:xyz}),...fields,
}, {...optional,...(ids.includes('goal')&&(conditions||complete)?{when:complete?map:condition,lockedText:text}:{}),name:text,yaw:number,ground:boolean,label:text,color:text},complete||!optional))});
const result=choose(['won','lost']),effects={...array(effect),minItems:1};
const action={seconds:number,match:map,when:condition,once:boolean,text};
const rule={anyOf:[{on:choose(Object.keys(signals))},{source:text,on:text}].flatMap(trigger=>[
  obj({...trigger,result},{...action,effects}),obj({...trigger,effects},{...action,result}),
])};
const available=options([...dataFields].filter(k=>!['name','keep','camp','chat','pieces','about','title','spawn','responses'].includes(k)).join(' '));
const rest={spawn:xyz,responses:array(rule),...available,include:array(map)};
Object.assign(rest,{spawnYaw:number,spawnGround:boolean,turns:boolean,joins:boolean,wardrobe:boolean,folk:boolean,
  lit:boolean,killY:number,seed:number,phase:choose(['day','night']),give:strings,plays:strings,
  move:map,ui:map,modes:map,parts:map,foeKinds:map,items:array(map),field:map,grow:map,harder:map,
  weather:text,theme:map,react:array(map),invention:map});
// Keep non-requested options out of the local grammar until the model
// opens their documentation. The scene page unlocks the entire native tree.
export function assemblySchema(pages,{research=true}={}) {
  const opened=pages.join(' ');
  const selected=new Set(pages.flatMap(p=>[p,p.split('.').at(-1)]));
  for(const k of ['spawn','spawnGround','spawnYaw','responses'])selected.add(k);
  for(const [ids,keys] of [
    ['pickup chest items loot person actor cards shop quests gear','items loot start cards foeLoot quests'],
    ['actor foe behave looks','bodies looks foeKinds sense'],
    ['move actions','move give chains turns joins'],
    ['ring hook','give'],['modes view','modes ui'],['theme storm','lit weather theme storm'],
    ['part. cfg. mod.','parts tune'],['play. kit. graph','plays pets line waves grow progression wilds homes'],
    ['rooms','include'],
  ]) if(ids.split(' ').some(id=>opened.includes(id)))keys.split(' ').forEach(k=>selected.add(k));
  const full=selected.has('scene');
  const piece=pieces(full,selected.has('conditions'));
  const top={endless:boolean,...(full||selected.has('terrain')?{floor:boolean}:{}),
    ...(full||selected.has('config')||pages.some(p=>/^(part|cfg)\./.test(p))?{changes:array(map)}:{}),
    ...(full||selected.has('gate')?{dungeons:map}:{})};
  const fields=full?rest:Object.fromEntries(Object.entries(rest).filter(([k])=>selected.has(k)));
  return {anyOf:[
  obj({how:text,cannot:strings,camp:obj({pieces:array(piece)},fields)},top),
  ...(full||selected.has('rooms')?[obj({how:text,cannot:strings,camp:obj({start:text,goal:text,rooms:array(obj({id:text,at:xz},{},true)),links:array(obj({a:text,b:text,via:text},{},true))},fields)},top)]:[]),
  ...(full||selected.has('graph')?[obj({how:text,cannot:strings,plan:map},top)]:[]),
  ...(research?[obj({open:strings},{search:strings}),obj({search:strings})]:[]),obj({cannot:strings}),
]};
}

export function lookupSchema(book,hits){
  const ids=[...new Set([...hits,...book.keys()])];
  return obj({open:{...array(choose(ids)),minItems:1,maxItems:14},plan:text});
}
