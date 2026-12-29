export function riding(line,samples){
  let length=0
  const segments=line.slice(1).map(([x,z],i)=>{
    const [a,b]=line[i],dx=x-a,dz=z-b,span=Math.hypot(dx,dz),start=length
    length+=span
    return {a,b,dx,dz,start,span}
  })
  const points=samples.map(([x,z])=>{
    let error=Infinity,s
    for(const {a,b,dx,dz,start,span} of segments){
      if(!span)continue
      const t=Math.min(1,Math.max(0,((x-a)*dx+(z-b)*dz)/(span*span)))
      const d=Math.hypot(x-a-t*dx,z-b-t*dz)
      if(d<error){error=d;s=start+t*span}
    }
    return {s,error}
  })
  const distances=points.slice(1).map(({s},i)=>((s-points[i].s+length*1.5)%length)-length*.5)
  const sum=distances.reduce((a,b)=>a+b,0)
  return {delta:+sum.toFixed(3),along:distances.filter(d=>d>0).length,opposite:distances.filter(d=>d<0).length,maxError:+Math.max(...points.map(p=>p.error)).toFixed(7)}
}
