// The houses on the ridge west of the fire. No road of a raid comes from that side (they come from the north, the
// east, and two from the south and north-east), and the ridge lies outside the twelve-metre frame the walls are laid
// on. So a village grows there and the yard stays free to fight in.
import { village } from '../src/act/kits/village.js';
export const homes=s=>village(s,{road:[-33,0],
  plots:[[-17,-3.1,0],[-23.2,-3.1,0],[-20,3.1,180],[-26.2,3.1,180]].map(([x,z,yaw],i)=>({id:'homestead-'+i,at:[x,z],yaw:yaw*Math.PI/180}))});
