// An edge case from the direct author. Sweep the same 33 durations on all versions.
import {bundle} from '/kit/build.mjs'
const old=globalThis.legacySave
import {createHash} from 'node:crypto'
import {jobs,distance} from './bay.js'
import {Voyage} from './voyage.js'
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const original=sha((await bundle()).pack),checks=[]
const extend=(v,steps,left)=>{
 v.keys={KeyW:true,ShiftLeft:true,KeyA:left}
 for(let i=0;i<steps&&v.drawing;i++)v.step(.01)
}
const pre=sha(old.records[1].line)
for(let straight=300;straight<=460;straight+=5){
 const v=new Voyage(structuredClone(old));v.go(1,true,true);v.action('KeyF')
 extend(v,straight,false);extend(v,138,true);extend(v,straight-5,false);extend(v,250,true)
 const line=v.data.records[1].line
 if(sha(line)===pre)continue
 const far=line.map(([x,z])=>({x,z})).sort((p,q)=>distance(jobs[1],q)-distance(jobs[1],p))[0]
 const radius=distance(jobs[1],far)
 v.data.pos={...far,yaw:0}
 const back=new Voyage(JSON.parse(JSON.stringify(v.data)));back.step(.01);back.action('KeyE')
 checks.push({straight,radius:Math.round(radius*100)/100,board:back.rail?.id??-1,points:line.length})
}
console.log(JSON.stringify({original,checks}))
