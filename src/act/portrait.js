// Where to stand for the welcome close-up. A collider is not a silhouette:
// a crystal leans out past its post, a crown has no body at all. Ask both the
// physics and the drawn scene, and always answer with the best view there is.
const turns=[1.04,-1.04,2.2,-2.2,.5,-.5,1.62,-1.62,2.8,-2.8];
const rises=[.28,.62,1.15], shares=[1,.72];

/**
 * sweep(from,dir,max): how far a small ball travels. seen(eye): the share of
 * the body in view from there, 0 to 1. toward: the bearing of the hero.
 * late(): out of time. The best one so far beats a phone that stands still.
 */
export function portraitEye({target,toward,reach,sweep,seen,late=()=>false}) {
  let best=null;
  for(const share of shares)for(const rise of rises)for(const turn of turns){
    if(late())return best && best.view>0 ? best : null;
    const yaw=toward+turn,n=Math.hypot(1,rise),want=reach*share;
    const dir=[Math.sin(yaw)/n,rise/n,Math.cos(yaw)/n];
    const free=sweep(target,dir,want);
    const d=free<want ? free-.08 : want;
    if(d<.95)continue;
    const eye=target.map((v,i)=>v+dir[i]*d);
    const view=seen(eye);
    if(view===1 && d===want)return {eye,yaw,view};
    // Half the face from a proper distance beats all of it pressed to the lens.
    const score=view*(d/reach);
    if(!best || score>best.score)best={eye,yaw,view,score};
  }
  return best && best.view>0 ? best : null;
}

/** Does a body at p stand between the lens and the one being welcomed? */
export function standsBetween(eye,target,p,radius) {
  const a=target[0]-eye[0],b=target[2]-eye[2],n=a*a+b*b || 1;
  const t=((p[0]-eye[0])*a+(p[2]-eye[2])*b)/n;
  return t>-.12 && t<.94 && Math.hypot(p[0]-eye[0]-a*t,p[2]-eye[2]-b*t)<radius+.5;
}
