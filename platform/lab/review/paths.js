// Optional measurements are separate from the reviewer. They never enter a prompt.
// Distance between saved samples and the other polyline, in both directions.
function distance([x,y],a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);
}
function directed(a,b){
  let max=0;
  for(const p of a){
    let nearest=Infinity;
    for(let i=1;i<b.length;i++)nearest=Math.min(nearest,distance(p,b[i-1],b[i]));
    max=Math.max(max,nearest);
  }
  return max;
}
export function deviation(a,b){
  if(a.length<2||b.length<2)throw Error('缺少可比较的轨迹');
  return Math.max(directed(a,b),directed(b,a));
}
export function plot(a,b,label){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  const all=a.concat(b),xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(1,Math.max(...xs)-x),h=Math.max(1,Math.max(...ys)-y);
  const pad=Math.max(w,h)*.05;
  svg.setAttribute('viewBox',[x-pad,y-pad,w+2*pad,h+2*pad].join(' '));
  svg.setAttribute('role','img');svg.setAttribute('aria-label',label);
  for(const [i,line] of [a,b].entries()){
    const curve=document.createElementNS(ns,'polyline');
    curve.setAttribute('points',line.join(' '));curve.setAttribute('fill','none');
    curve.setAttribute('vector-effect','non-scaling-stroke');
    curve.setAttribute('stroke-width',i?'2.5':'3.5');
    curve.setAttribute('stroke',i?'#f7b674':'#9cafff');
    if(i)curve.setAttribute('stroke-dasharray','6 4');
    svg.append(curve);
  }
  return svg;
}
