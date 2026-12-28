import { readFileSync } from 'node:fs';
import { deployments } from '../src/act/guard-orders.js';
import { COVERS, ELEMENTS, HEADINGS } from '../src/act/graph-brief.js';

import { HABITS, MOVES, RAIDS, playsOfIntent } from '../src/act/gameplay-brief.js';

// Keep the optional local decoder's vocabulary in sync with the editor.
export function graphGrammar(directed=false,intent=null) {
  const vocab=Object.entries({cover:COVERS,heading:HEADINGS,element:ELEMENTS});
  const template=readFileSync(new URL('./world-plan.gbnf',import.meta.url),'utf8');
  const rules=vocab.map(([id,values])=>id+' ::= '+values.map(v=>JSON.stringify(JSON.stringify(v))).join(' | '));
  if (directed) {
    const words=(id,values)=>id+' ::= '+values.map(v=>JSON.stringify(JSON.stringify(v))).join(' | ');
    const parts=template.split('\n').filter(l=>!/^pets? |^hunts |^guards |^both /.test(l));
    const core=parts.map(l=>l.startsWith('raids ')?l.slice(0,l.indexOf(' cycle')+6):l).join('\n');
    let design=readFileSync(new URL('./gameplay-plan.gbnf',import.meta.url),'utf8');
    const cards=intent&&playsOfIntent(intent);
    const tag=cards?.length===2?'both':cards?.[0]==='td'?'guards':cards?.length?'hunts':null;
    let layout=tag?core.replace('(hunts | guards | both)',tag)
      .replace('name "," cover "," radius','name "," '+literal(intent.cover)+' "," radius')
      .replace(' ground ",',' '+literal(intent.ground)+' ",'):core;
    if(intent?.defence) {
      const {lanes,waves,cycle,routes,funds}=intent.defence;
      const many=(what,n)=>Array(n).fill(what).join(' "," ');
      layout=layout.replace('gate ("," gate){0,3}',many('gate',lanes))
        .replace(/^(raids ::=.+) cycle$/m,'$1 '+literal(cycle))
        .replace(/^routes ::=.*$/m,line=>routes?line:'routes ::= '+JSON.stringify(',"paths":[],"bridges":[]'));
      design=design.replace('sortie ("," sortie){0,3}',many('sortie',waves))
        .replace('[0-4]','[0-'+lanes+']').replace(/^(funds ::=.*) money$/m,'$1 "' + funds + '"');
    }
    return [layout, design, ...rules, words('habit',HABITS),words('move',MOVES),words('rule',RAIDS)].join('\n')+'\n';
  }
  return template+rules.join('\n')+'\n';
}

const literal=v=>JSON.stringify(JSON.stringify(v));
export const intentGrammar=()=>String.raw`root ::= "{\"地貌\":" ("\"群岛\"" | "\"陆地\"") ",\"收服\":" yn ",\"守卫\":" yn ",\"cover\":" cover "}"
yn ::= "\"是\"" | "\"否\""
cover ::= `+COVERS.map(literal).join(' | ')+'\n';
export const matchGrammar=choices=>'root ::= '+JSON.stringify('{"beats":[')+' '+
  choices.map(q=>'('+[...new Set(q.targets.map(t=>t[1]))].map(literal).join(' | ')+')').join(' "," ')+' "]}"\n';
export const guardGrammar=()=>String.raw`root ::= "{\"lanes\":" [1-4] ",\"waves\":" [1-4] ",\"cycle\":" ("\"watch\"" | "\"day\"") ",\"routes\":" ("true" | "false") ",\"funds\":" ("0" | [1-9] [0-9]{0,3}) "}"
`;

export function formationGrammar({lanes,waves}) {
  const choices=Array(waves).fill('[0-'+lanes+']').join(' "," ');
  return 'root ::= '+JSON.stringify('{"names":[')+' name "," name '+JSON.stringify('],"lanes":[')+' '+choices+' "]}"\n'+
    readFileSync(new URL('./world-plan.gbnf',import.meta.url),'utf8').split('\n').find(l=>l.startsWith('name ::= '))+'\n';
}
export function ordersGrammar({sites,waves,quotes}) {
  const list=words=>'('+words.map(literal).join(' | ')+')';
  const units=Array(waves).fill(list(deployments)).join(' "," ');
  const money=list(quotes);
  return ['root ::=',JSON.stringify('{"opening":'),'[0-9]',JSON.stringify(',"price":'),money,
    JSON.stringify(',"site":'),list(['自由',...sites]),JSON.stringify(',"cover":'),list(['自由',...COVERS]),
    JSON.stringify(',"amount":'),money,JSON.stringify(',"build":'),'("true" | "false")',JSON.stringify(',"upgrade":'),'("true" | "false")',
    JSON.stringify(',"units":['),units,JSON.stringify('],"merge":'),'("false" | "true")','"}"'].join(' ')+'\n';
}
export function kitsGrammar(offer) {
  const kit=offer.可选.map(k=>literal(k[0])).join(' | '), word=offer.可改叫法.map(literal).join(' | ')||'"\\"\\""';
  return ['root ::= '+JSON.stringify('{"kits":[')+' (kit ("," kit){0,8})? '+JSON.stringify('],"words":[')+' (pair ("," pair){0,11})? "]}"',
    'kit ::= '+kit,'pair ::= "[" old "," name "]"','old ::= '+word,
    readFileSync(new URL('./world-plan.gbnf',import.meta.url),'utf8').split('\n').find(l=>l.startsWith('name ::= '))].join('\n')+'\n';
}
export function generationGrammar(phase,design=true) {
  switch(phase.step) {
    case 'intent': return intentGrammar();
    case 'defence': return guardGrammar();
    case 'orders': return ordersGrammar(phase);
    case 'formation': return formationGrammar(phase);
    case 'match': return matchGrammar(phase.options);
    case 'kits': return kitsGrammar(phase.offer);
    case 'plan': return graphGrammar(design,phase.intent);
    default: throw new Error('未知规划阶段');
  }
}
