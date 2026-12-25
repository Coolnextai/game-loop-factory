// Each drawing's own trees. They may look like anything; drawing-pack.mjs then eases them into the solid
// crown the whitebox gives a tree (src/act/crown.js) and refuses one that leaves too much of it empty.
// tools: { block, band, paint, quad, finish, T }. Trees made of cells are laid out to fit, so they stay square.
const tau=Math.PI*2, leather='#542939';
const LEAVES={
  cel:{broadleaf:['#085d57','#169547','#67c643','#c9ed35'],maple:['#8e2734','#e24022','#ff7130','#ffbd35']},
  ink:{broadleaf:['#153448','#285954','#66984a','#ccbd49'],maple:['#5e1f35','#c23a2a','#ec6a35','#ffbd35']},
  badlands:{broadleaf:['#1d4a4d','#137b71','#5f9a56','#b0b84b'],maple:['#54283a','#a83f33','#e0642f','#ff933e']},
};
export const LAID_OUT=['pixel','retro'];
export const TREES={
  // Round luminous masses, one over another.
  cel({band,paint,T},name){
    const leaves=LEAVES.cel[name];
    trunk(band);
    paint(new T.IcosahedronGeometry(1,1).scale(.31,.2,.31),leaves[0],0,.6,0);
    paint(new T.IcosahedronGeometry(1,1).scale(.2,.15,.2),leaves[1],0,.85,0);
    clumps((x,y,z,a,i)=>{
      paint(new T.IcosahedronGeometry(1,1).scale(.209,.157,.181),leaves[i%2],x,y,z,.18,a,.19);
      for(let j=0;j<5;j++) {
        const b=a+j*2.38;
        paint(new T.IcosahedronGeometry(1,0).scale(.122,.093,.127),leaves[j%3+1],x+Math.cos(b)*.101,y+.058+.024*j,z+Math.sin(b)*.109,.1,b,.23);
      }
    },band);
  },
  // Slashed slabs round a black heart: the shadow between two slabs is the ink.
  ink({band,paint,T},name){
    const leaves=LEAVES.ink[name];
    trunk(band);
    band(leaves[0],0,.62,0,.27,.33,.36);band(leaves[0],.01,.86,0,.12,.23,.2);
    clumps((x,y,z,a,i)=>{
      band(leaves[1+i%2],x,y,z,.219,.099,.138,.85,.13,a,.18);
      band(leaves[2+i%2],x,y+.081,z,.106,.222,.07,.83,.13,a,.18);
      for(let k=0;k<3;k++){
        const b=a+k*2.117;
        paint(new T.OctahedronGeometry(.082).scale(1.8,.46,.86),leaves[2+k%2],x+.148*Math.cos(b),y+.052+k*.024,z+.14*Math.sin(b),0,b,.18);
      }
    },band);
    // Shards round the rim keep the outline cut rather than round.
    for(let i=0;i<13;i++){
      const a=i*tau/13+.2*(i%3), low=i%2, r=low?.33:.3;
      paint(new T.OctahedronGeometry(.1).scale(1.35,.5,.75),leaves[1+i%3],Math.cos(a)*r,(low?.5:.68)+.03*(i%4),-Math.sin(a)*r,0,a,low?-.25:.2);
    }
  },
  // Forked desert wood carrying rosettes of blades.
  badlands({band,paint,T},name){
    const [heart,dark,mid,sun]=LEAVES.badlands[name];
    band('#542f32',0,.274,0,.036,.069,.591);
    band(heart,0,.6,0,.3,.22,.3);band(heart,0,.83,0,.12,.25,.22);
    for(let i=0;i<11;i++){
      const a=i*2.4, h=.5+.042*i, r=.3-.02*i, x=Math.cos(a)*r,z=-Math.sin(a)*r;
      if(i<6)band('#633539',x*.53,(h+.26)*.5,z*.53,.022,.04,Math.hypot(r,h-.24),1,0,a,-Math.atan2(r,h-.24));
      band(i%2?dark:mid,x,h,z,.17,.046,.15,.92,0,a,.08);
      band(sun,x,h+.085,z,.1,.17,.06,.95,0,a,.064);
      for(let j=0;j<4;j++){
        const v=a+j*1.57;
        paint(new T.OctahedronGeometry(.09).scale(.47,1.21,.48),j%2?sun:mid,x+.115*Math.cos(v),h+.09,z-.115*Math.sin(v),0,v,-.67);
      }
    }
  },
  pixel:pixelTrees,
  retro:tieredTrees,
};
function trunk(band){
  band(leather,0,.202,0,.03,.06,.445);
  for(let i=0;i<6;i++){const a=i*tau/6;band(leather,.041*Math.cos(a),.06,-.041*Math.sin(a),.019,.029,.168,1,0,a,.59);}
}
function clumps(leaf,band){
  for(let i=0;i<11;i++){
    const a=i*2.4,h=i/11,r=.334*Math.sqrt(1-h), x=Math.cos(a)*r, z=-Math.sin(a)*r, y=.453+h*.445+.067*Math.sin(4*a);
    if(i<6)band(leather,x*.51,(y+.241)*.5,z*.51,.019,.031,Math.hypot(r,y-.234),1,0,a,-Math.atan2(r,y-.234));
    leaf(x,y,z,a,i);
  }
}

// A crown is a few overlapping round masses cut into cells, so it has a lit top, a
// dark underside and gaps between boughs from every side. Only its outer faces are kept.
// The far one is the same crown in cells twice the size, for the treeline.
function pixelTrees({ block, quad }, name, far=1) {
  const base=.27;
  const oak=[[8,5.7,8,6.3,3.4,6.2],[4.5,6.6,5.4,3.3,2.8,3.4],[11.5,7.1,6.4,3.3,2.8,3.4],[7.4,7.3,11.3,3.7,2.9,3.1],[8.1,10.6,7.9,4.1,3.5,4]];
  const maple=[[8,5.4,8,6.1,3.1,6],[5,7.2,9.8,3.4,2.8,3.3],[11.2,7.3,8,3.3,2.8,3.5],[7.4,7.9,5,3.6,2.7,3.2],[8,10.9,8,3.6,3.1,3.6]];
  const [balls,tones,bark]={
    broadleaf:[oak,['#0e4d50','#177457','#37a04c','#7cc847','#c4e553'],'#6b4034'],
    maple:[maple,['#752343','#b3343d','#e5502d','#fb8634','#ffc44c'],'#5d3440'],
  }[name];
    const N=16/far, H=14/far, cell=.94/N;
    const grid=new Uint8Array(N*H*N), at=(x,y,z)=>x>=0&&y>=0&&z>=0&&x<N&&y<H&&z<N&&grid[(y*N+z)*N+x];
    for(let y=0;y<H;y++)for(let z=0;z<N;z++)for(let x=0;x<N;x++){
      const rough=far>1?0:((x*73+y*151+z*37)%7-3)*.028;
      if(balls.some(([a,b,c,r,h,d])=>(((x+.5)*far-a)/r)**2+(((y+.5)*far-b)/h)**2+(((z+.5)*far-c)/d)**2<1+rough))grid[(y*N+z)*N+x]=1;
    }
    // Tone comes from how high a cell sits in its own bough and how much sky it sees.
    const tone=(x,y,z,up)=>{
      let open=0;
      for(let k=1;k<=4/far;k++)for(const [a,b] of [[0,0],[k,0],[-k,0],[0,k],[0,-k]])if(!at(x+a,y+k,z+b))open++;
      const v=open*far/20*2.6+y/H*2.1+(up>0?1.1:up<0?-1.4:-.1)+(far<2&&((x>>1)*5+(y>>1)*3+(z>>1)*7)%5===0?.4:0);
      return Math.max(0,Math.min(4,Math.floor(v)));
    };
    for(let axis=0;axis<3;axis++)for(const side of [-1,1]){
      const u=(axis+1)%3,v=(axis+2)%3,size=[N,H,N];
      for(let k=0;k<size[axis];k++){
        const mask=[];
        for(let j=0;j<size[v];j++)for(let i=0;i<size[u];i++){
          const p=[0,0,0];p[axis]=k;p[u]=i;p[v]=j;
          const q=[...p];q[axis]+=side;
          mask.push(at(...p)&&!at(...q)?1+tone(...p,axis===1?side:0):0);
        }
        // Equal neighbours become one face.
        for(let j=0;j<size[v];j++)for(let i=0;i<size[u];){
          const c=mask[j*size[u]+i]; if(!c){i++;continue;}
          let w=1,h=1; while(i+w<size[u]&&mask[j*size[u]+i+w]===c)w++;
          grow: for(;j+h<size[v];h++)for(let n=0;n<w;n++)if(mask[(j+h)*size[u]+i+n]!==c)break grow;
          for(let a=0;a<h;a++)for(let b=0;b<w;b++)mask[(j+a)*size[u]+i+b]=0;
          const corner=(a,b)=>{const p=[0,0,0];p[axis]=k+(side>0?1:0);p[u]=i+a*w;p[v]=j+b*h;
            return [(p[0]-N/2)*cell,base+p[1]*(1-base)/H,(p[2]-N/2)*cell];};
          const ring=[corner(0,0),corner(1,0),corner(1,1),corner(0,1)];
          quad(tones[c-1],...(side>0?ring:ring.reverse()));
          i+=w;
        }
      }
    }
    // Stepped roots, a trunk that narrows, and two boughs reaching into the crown.
    block(bark,0,.2,0,.1,.4,.1);
    if(far>1)return;
    block(bark,0,.035,0,.17,.07,.13);block(bark,.01,.03,.01,.12,.06,.19);
    block('#8d5840',.03,.17,.045,.035,.3,.03);
    block(bark,.09,.31,0,.12,.05,.06);block(bark,-.08,.35,.03,.1,.05,.06);
}

// Tiers of blocks, wide below and narrow on top, like a tree drawn on a tile.
function tieredTrees({ block }, name) {
  const bark='#633046', sides=[-1,1], pine=name==='snowPine';
  const colors={ broadleaf:['#144160','#08766e','#2eb571','#a0df45'], maple:['#722251','#ca3342','#fa6424','#ffb637'], snowPine:['#233869','#4568a3','#96d4f6','#e6ffff'] }[name];
  block(bark,0,.24,0,.11,.5,.11);
  for(const s of sides) {
    block('#9d4a35',.075*s,.08,0,.051,.161,.112);
    block(bark,.082*s,.31,0,.127,.06,.08);
    block(bark,.136*s,.369,0,.063,.12,.08);
  }
  for(let j=0;j<4;j++){
    const r=pine?.37-j*.054:[.35,.36,.35,.235][j], y=.49+j*.12;
    const dark=colors[pine?0:Math.min(2,j)], light=colors[pine?2:Math.min(3,j+1)];
    for(const s of [0,1]){
      block(dark,0,y,0,r*(s?1.8:1.3),.15,r*(s?1.3:1.8));
      block(light,0,y+.055,0,r*(s?1.66:1.16),.075,r*(s?1.16:1.66));
    }
    for(let n=0;n<6;n++){
      const a=n*2.4+j*.7, x=Math.round(16*r*.8*Math.sin(a))/16,z=Math.round(16*r*.8*Math.cos(a))/16;
      block(n%3?light:colors[3],x,y+.04*(n%3)-.02,z,.127,.12,.123);
    }
  }
  block(colors[3],0,.955,0,pine?.13:.3,.09,pine?.13:.3);
}

// The shore's palm, in every drawing: that is the place, not the way it is drawn. A date palm rather than a
// coconut palm, because its fronds arch out, over and down again and so fill the crown a climber stands on.
export function palm({ paint, T }) {
  const bark='#8a5236', ring='#5f3034', heart='#0a5a50', tones=['#14785a','#2fa057','#6cc255','#bce054'];
  // Ringed bark, open at both ends of each ring: nobody sees the caps.
  for(let i=0;i<5;i++) paint(new T.CylinderGeometry(.036-.001*i,i?.044-.001*i:.066,.125,6,1,true),i%2?ring:bark,0,.055+i*.12,0);
  paint(new T.IcosahedronGeometry(1,0).scale(.13,.18,.13),heart,0,.7,0);
  // Three rounds: young fronds stand in the middle, the next lie out level, old ones hang down round the trunk.
  for(const [n,reach,out,tip,wide,first] of [[7,.2,.98,.93,.066,3],[10,.385,.93,.66,.088,2],[10,.36,.8,.41,.088,1]])
    for(let i=0;i<n;i++) frond((i+first*.37)*tau/n,reach-.02*(i%2),out-.02*(i%3),tip+.035*(i%2),wide,tones[first-(i%3===2?1:0)]);
  for(let i=0;i<4;i++) paint(new T.OctahedronGeometry(.034),'#e9913a',.08*Math.cos(i*1.57),.6+.012*(i%2),.08*Math.sin(i*1.57));
  // A folded leaf along an arc, notched down both edges and closed underneath.
  function frond(a,reach,out,tip,wide,color){
    const S=3, y0=.74, rows=[], c=Math.cos(a), s=Math.sin(a);
    for(let k=0;k<=S;k++){
      const t=k/S, q=1-t, r=2*q*t*reach*.95+t*t*reach, y=q*q*y0+2*q*t*out+t*t*tip;
      const w=wide*Math.sin(Math.PI*(.14+.74*t))*(k%2?1.12:.92);
      rows.push([[r,y+.012,0],[r,y-w*.42,w],[r,y-.012,0],[r,y-w*.42,-w]]);
    }
    // The lit face and the under face are smooth in themselves and meet in a hard edge.
    for(const side of [[3,0,1],[1,2,3]]){
      const v=[], f=[];
      for(const row of rows) for(const j of side){ const [r,y,w]=row[j]; v.push(r*c-w*s,y,r*s+w*c); }
      for(let k=0;k<S;k++) for(let j=0;j<2;j++){ const p=k*3+j; f.push(p,p+3,p+1,p+1,p+3,p+4); }
      const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(v,3)); g.setIndex(f); g.computeVertexNormals(); paint(g,color,0,0,0);
    }
  }
}

// The moonlit wood's fir: skirts of boughs, broad almost to the top, where a climber stands.
export function fir({ paint, T }) {
  const bark='#3a2350', tones=['#143a5e','#226a86','#3fa7a8','#86e6d6'];
  paint(new T.CylinderGeometry(.034,.062,.5,6,1,true),bark,0,.25,0);
  [[.44,.2,.385,.24],[.55,.19,.38,.22],[.66,.18,.365,.2],[.77,.16,.3,.13],[.86,.14,.24,.012]].forEach(([y,h,wide,top],j)=>{
    const N=9, v=[], turn=j*.35, at=(r,k,up)=>{ const a=(k+turn)*tau/N/2; return [r*Math.cos(a),up,r*Math.sin(a)]; };
    // Every second point of the hem hangs lower and farther out.
    for(let k=0;k<N*2;k++){
      const lo=q=>at(wide*(q%2?1:.86),q,y+(q%2?-.035:.015)), hi=q=>at(top,q,y+h);
      v.push(...lo(k),...hi(k),...lo(k+1), ...lo(k+1),...hi(k),...hi(k+1), ...lo(k),...lo(k+1),0,y+.05,0);
    }
    const g=new T.BufferGeometry(); g.setAttribute('position',new T.Float32BufferAttribute(v,3)); g.computeVertexNormals(); paint(g,tones[Math.min(3,j)],0,0,0);
  });
}
