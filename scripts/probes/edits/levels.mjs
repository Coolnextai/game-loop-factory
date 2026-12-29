// The choices are snapshots from the public settings screen, loaded into isolated rule trials.
import {bundle} from '/kit/build.mjs'
import {createHash} from 'node:crypto'
import {Voyage} from './voyage.js'
import {jobs} from './bay.js'
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const original=sha((await bundle()).pack)
const levels=globalThis.levels
const round=n=>Math.round(n*100000)/100000
const cases=[]
for(const options of levels){
 const start=id=>{
  const data=structuredClone(globalThis.legacySave);data.options=structuredClone(options)
  const v=new Voyage(data);v.go(id,true,true);v.action('KeyF');return v
 }
 const steer=(v,n,keys)=>{
  v.keys=Object.fromEntries(keys.map(k=>['Key'+k,true]))
  for(let i=0;i<n&&v.drawing;i++)v.step(.01)
 }
 const snapshot=v=>[v.p.x,v.p.z,v.p.yaw,v.p.v].map(round)
 const turn=[]
 for(const keys of ['AS','S','DS']){
   const v=start(0);steer(v,100,[...keys]);turn.push({keys,p:snapshot(v),drawing:!!v.drawing})
 }
 const pass=start(3)
 let crossing=0
 for(let i=0;i<200&&pass.drawing;i++){steer(pass,1,['W']);if(pass.current)crossing++}
 const flow={crossing,p:snapshot(pass),offset:round(pass.p.x-jobs[3].flag.x),drawing:!!pass.drawing}
 const traces=[]
 for(const drop of [0,13,-44]){
  const v=start(0);const prev=sha(v.data.records[0].line)
  steer(v,102,['D']);steer(v,Math.abs(drop),drop<0?['A']:[]);steer(v,740,['D'])
  const line=v.data.records[0].line,changed=sha(line)!==prev
  traces.push({drop,changed,failure:v.failure,active:!!v.drawing,line:changed?sha(line):null})
 }
 cases.push({options,turn,flow,traces})
}
console.log(JSON.stringify({original,cases}))
