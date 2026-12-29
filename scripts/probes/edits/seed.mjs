// Executed against the original only. No real player data is ever loaded.
import {fresh,Voyage} from './voyage.js'
import {jobs,sample} from './bay.js'
const v=new Voyage(fresh())
for(const j of jobs.slice(0,6)){
 v.lock=0;v.go(j.id);v.start();let tick=0;
 while(v.drawing&&tick++<1800){const cmd=sample(j,v.drawing.dist).seg.cmd;v.keys={KeyW:true,KeyD:cmd===1,KeyA:cmd===-1};v.step(1/60)}
 if(!v.data.records[j.id])throw Error('legacy failure '+j.id)
}
v.data.played=true;v.data.at=6;v.data.pos={x:-13,z:69,yaw:0};v.data.options.music=31;v.data.options.aim=42;console.log(JSON.stringify(v.data))
