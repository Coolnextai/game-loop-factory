// How each drawing covers the ground. Where a road ends, where the stone is laid and where a cliff
// begins comes from the level and is the same everywhere: feet sound different on each (props.js surfaceAt).
// What covers it is the drawing's own: colours, the marks in the grass, how turf meets earth, how a rock
// face is cut, and how the blades that stand on it grow. Fill in one row of GROUNDS; anything left out,
// or a drawing that is not listed, uses BASE.
import { CLOTH, GRAIN, TILE, WEFT } from './grit.js';

const BASE = {
  grass: [[.13, .46, .34], [.33, .64, .33], [.61, .83, .33]], // hollow, middle, sunlit
  path: [[.72, .49, .31], [.98, .84, .60]],
  rock: [[.17, .29, .42], [.55, .68, .74]],
  tones: 0, // flat tones in a ramp, 0 blends
  soft: .05, // how far an edge fades
  cell: 0, // painted cells per metre
  grit: .7, // how much small stuff lies on the ground close to the eye: crumbs and scuffs on earth, short strokes in the turf
  mark: 'sprig', // what is drawn in the turf, on earth and on rock:
  // sprig soft leaves, stroke pen lines, tile cells and brickwork, facet flat cut planes, bloom round lit masses,
  // sprite a tile set with fluted cliffs, crack parched plates and layered rock
  blade: { high: .3, wide: .058, lean: .38, thick: 1, clump: 0, foot: .84, tip: 1.2 },
  // high, wide: metres. lean: how far it arches. thick: how much of the meadow has blades. clump: 0 even, 1 in tufts.
  // foot, tip: how much darker and lighter than the ground.
};
// Blades never hide a foe, a drop or the edge of a road: about the height of a calf (light-field.js cuts them here).
export const TALLEST = .45;
const MARKS = ['sprig', 'stroke', 'tile', 'facet', 'bloom', 'sprite', 'crack'];
export const GROUNDS = {
  original: { mark: 'facet', blade: { high: .27, wide: .08, lean: .22, thick: .8, clump: .3, foot: .84, tip: 1.18 } },
  cel: { grass: [[.115, .51, .43], [.33, .70, .39], [.62, .84, .34]], path: [[.82, .59, .39], [.94, .79, .57]], tones: 3, soft: .012, mark: 'bloom',
    blade: { high: .3, wide: .072, lean: .55, thick: 1, clump: .55, foot: .92, tip: 1.16 } },
  ink: { grass: [[.22, .44, .46], [.42, .60, .49], [.65, .76, .52]], path: [[.77, .65, .53], [.90, .80, .65]], tones: 3, soft: .008, mark: 'stroke',
    blade: { high: .37, wide: .036, lean: .85, thick: .8, clump: .9, foot: .42, tip: 1.12 } },
  pixel: { grass: [[.05, .34, .38], [.27, .57, .36], [.65, .82, .35]], path: [[.72, .49, .32], [.96, .81, .58]], tones: 5, soft: .01, cell: 10, mark: 'tile',
    blade: { high: .25, wide: .085, lean: .14, thick: 1, clump: .35, foot: .72, tip: 1.3 } },
  retro: { grass: [[.035, .39, .387], [.30, .62, .35], [.66, .84, .30]], path: [[.74, .42, .29], [.93, .76, .48]], tones: 4, soft: .01, cell: 6, mark: 'sprite',
    blade: { high: .22, wide: .11, lean: .08, thick: .7, clump: .5, foot: .7, tip: 1.3 } },
  badlands: { grass: [[.47, .25, .17], [.68, .40, .20], [.79, .60, .27]], path: [[.76, .53, .35], [.88, .70, .48]],
    rock: [[.316, .172, .259], [.725, .374, .217]], tones: 3, soft: .012, mark: 'crack',
    blade: { high: .42, wide: .032, lean: .7, thick: .6, clump: 1, foot: .6, tip: 1.35 } },
};
// Snow and moonlight colour the place itself, whichever drawing is on. A shore only tints an undrawn one.
const PLACES = {
  snow: { grass: [[.32, .47, .71], [.60, .74, .90], [.86, .94, 1.]], path: [[.19, .31, .59], [.47, .72, .87]] },
  snowcoast: { grass: [[.45, .69, .81], [.74, .85, .86], [1., .97, .87]], path: [[.31, .59, .71], [.82, .96, .95]] },
  snowlunar: { grass: [[.13, .18, .40], [.33, .44, .66], [.56, .72, .93]], path: [[.08, .15, .39], [.16, .46, .65]] },
  lunar: { grass: [[.082, .136, .319], [.11, .37, .46], [.14, .64, .60]], path: [[.30, .22, .44], [.85, .56, .56]] },
  coast: { grass: [[.025, .53, .42], [.37, .71, .42], [.76, .91, .41]], path: [[.89, .68, .46], [1., .95, .78]] },
};

/** One drawing's row, with the place's own colours over it. */
export function groundOf(drawing, edition = '', snow = false) {
  drawing ||= 'original'; // the undrawn valley
  const place = snow ? PLACES['snow' + (edition || '')] || PLACES.snow : edition === 'lunar' || drawing === 'original' ? PLACES[edition] : null;
  const own = GROUNDS[drawing];
  return { ...BASE, ...own, blade: { ...BASE.blade, ...own?.blade }, ...place };
}

const FORMS = `
  float STEP=.002; // how much of a tone one pixel covers: far away the steps between tones run together instead of breaking into dots
  float tones(float v){ v=clamp(v,0.,1.); if(TONES<=0.) return v; float t=v*TONES, f=floor(t); return min(f+(STEP>0.?smoothstep(1.-STEP,1.,t-f):0.),TONES-1.)/(TONES-1.); }
  vec3 grassAt(float v){ v=tones(v); return v<.5?mix(GRASS0,GRASS1,v*2.):mix(GRASS1,GRASS2,v*2.-1.); }
  float cut(float at,float v,float w){ return smoothstep(at-w,at+w,v); }
  #if MARK==4
  // The nearest of loosely scattered middles, for something no wider than half its cell: only four cells can hold it.
  vec3 ballAt(vec2 p){
    vec2 i=floor(p-.5), to=vec2(9.); float a=81., id=0.;
    for(int v=0;v<2;v++)for(int u=0;u<2;u++){ vec2 o=i+vec2(float(u),float(v)); vec2 h=hash2(o+2.7), d=o+.5+.72*(h-.5)-p; float l=dot(d,d); if(l<a){ a=l; to=d; id=h.x; } }
    return vec3(to,id);
  }
  #endif
  #if MARK==3||MARK==4||MARK==6
  // Irregular plates with straight sides: the way to a plate's middle, its own number, the gap to its neighbour.
  vec4 plate(vec2 p){
    vec2 i=floor(p), to=vec2(0.); float a=9., b=9., id=0.;
    for(int v=-1;v<2;v++)for(int u=-1;u<2;u++){ vec2 o=i+vec2(float(u),float(v)); vec2 h=hash2(o+2.7), d=o+.5+.72*(h-.5)-p;
      float l=dot(d,d); if(l<a){ b=a; a=l; to=d; id=h.x; } else b=min(b,l); }
    return vec4(to,id,sqrt(b)-sqrt(a));
  }
  #endif
  struct Ground { vec3 c; float road, steep, lush, dab, broad; };
  Ground groundAt(vec3 at, vec3 n, vec2 worn, vec2 wide, float dist){
    Ground g; vec2 x=at.xz; if(CELL>0.) x=(floor(x*CELL)+.5)/CELL;
    // An edge stays as thick on screen as the distance allows, so it never shimmers far away.
    float w=SOFT+.0022*dist, near=1.-smoothstep(13.,30.,dist);
    // Metres of ground under one pixel. What is smaller than that is not drawn, or it comes out as grit that crawls.
    // Cells are read at their middle, where neighbouring pixels do not tell how much ground one of them covers.
    vec2 ax=dFdx(at.xz), ay=dFdy(at.xz); float px=CELL>0.?0.:length(abs(ax)+abs(ay));
    float level=CELL>0.?0.:log2(max(1e-4,sqrt(length(ax)*length(ay)))); // between what the long and the short side of a slanting pixel would ask for
    // The patches it is made of, painted beforehand (grit.js). Smaller copies of the picture let the finest go with distance.
    // wide: the broadest ones, worked out at the corners of the ground (valley.js). A cell must be of one kind, so it asks the picture.
    #ifdef CELLED
      wide=vec2(texture2DLodEXT(soft,x*${(1 / CLOTH).toFixed(5)},0.).r,texture2DLodEXT(soft,x*${(.13 / .28125 / CLOTH).toFixed(5)}+.37,0.).r);
    #endif
    vec4 cloth=texture2DLodEXT(soft,x*${(1 / CLOTH).toFixed(5)},level+${Math.log2(WEFT / CLOTH).toFixed(1)});
    float broad=wide.x, lobe=cloth.g, fine=mix(cloth.b,.5,smoothstep(.06,.2,px)); lobe=mix(lobe,.5,smoothstep(.2,.7,px));
    #ifdef BARE
      px=0.;
    #endif
    STEP=CELL>0.?0.:clamp(px*TONES*1.1,.002,1.);
    g.dab=broad*.2+lobe*.5+fine*.3; g.broad=broad;
    float edge=worn.x+(lobe-.5)*.42+(fine-.5)*.2;
    g.road=cut(.5,edge,w); g.lush=0.;
    // Grass stands in stretches with thin turf between them; none of it on the road.
    if(edge<.44){ float meadow=wide.y*.62+broad*.38; g.lush=cut(.47,meadow+(lobe-.5)*.16,.05+w)*(1.-cut(.36,edge,.08)); }
    // Turf and road are painted apart and laid over each other. What the other covers whole is not worked out: a plate looks
    // at nine neighbours, and it is most of the brushwork.
    bool turf=g.road<1., way=g.road>0.;
    float tone=.62*broad+.3*lobe+.16*fine; tone=mix(tone*.86+.2,tone*.8+.02,g.lush);
    vec3 grass=grassAt(tone);
    #if MARK==1
      // Pen work: a hatched hollow, then a few long strokes thrown down together.
      float dim=1.-smoothstep(.2,.42,tone), rule=abs(fract((x.x*.8+x.y*.6)*4.2+lobe*.5)-.5);
      grass=mix(grass,grass*LINE,(1.-smoothstep(.05,.1+w*3.,rule))*dim*near*.55*step(.36,fine));
      vec2 q=x*1.7, id=floor(q); float r=hash(id+3.7);
      if(near>0.&&r<.16+.5*g.lush){
        vec2 d=q-id-.5-.35*(vec2(hash(id),hash(id+9.1))-.5); float a=1.1+.9*(broad-.5)+.5*(r-.3), pen=9.; vec2 u=vec2(cos(a),sin(a));
        vec2 e=vec2(dot(d,u),dot(d,vec2(-u.y,u.x)));
        for(int i=-2;i<3;i++){ float k=float(i), h=hash(id+k*1.7+.3); vec2 b=e-vec2(.16*(h-.5),.034*k+.012*(h-.5)); pen=min(pen,max(abs(b.x)/(.05+.11*h),abs(b.y)/(.0065*(1.25-abs(b.x)*3.)))); }
        grass=mix(grass,grass*LINE,(1.-smoothstep(.9,1.2+w*30.,pen))*near*.6);
      }
    #elif MARK==2
      // Cells: two tones meet in a narrow checker, and a tuft is three cells in a V.
      vec2 ce=floor(x*CELL+.01); grass=grassAt(tone+(mod(ce.x+ce.y,2.)-.5)*.045);
      vec2 id=floor(ce/7.), at7=ce-id*7.-1.-floor(3.*vec2(hash(id+1.3),hash(id+5.9))); float r=hash(id+3.7);
      if(near>0.&&r<.25+.6*g.lush){
        float leaf=step(abs(at7.y-abs(at7.x-1.)),.1)*step(abs(at7.x-1.),1.1), foot=step(abs(at7.y+1.),.1)*step(abs(at7.x-1.),.1);
        grass=mix(grass,grassAt(tone+.42),leaf*near); grass=mix(grass,grassAt(tone-.3),foot*near);
      }
    #elif MARK==3
      // Cut planes: each keeps one tone, and one in a few catches the sun.
      float far3=1.-smoothstep(26.,60.,dist);
      if(turf&&far3>0.){ vec4 pl=plate(x*.95); grass=grassAt(tone+((pl.z-.5)*.3+step(.86,pl.z)*.16)*far3); }
    #elif MARK==4
      // Round masses, each a ball of leaves: a crisp crescent on the sun's side, shade on the other.
      float far4=1.-smoothstep(20.,42.,dist); if(turf&&far4>0.){
      vec3 pl=ballAt(x*1.15); float size=.3+.16*pl.z, ball=1.-cut(size,length(pl.xy),.02+w);
      float lit=ball*cut(size*.92,length(pl.xy-vec2(-.1,-.15)*(.7+pl.z)),.02+w), on=step(.38,pl.z)*mix(.35,1.,g.lush)*far4;
      grass=mix(grass,grassAt(tone+.3),lit*on); grass=mix(grass,grass*vec3(.86,.94,.95),ball*(1.-lit)*on*.8); }
    #elif MARK==5
      // A tile set: tones meet in a dither, and a few motifs repeat on a steady grid.
      vec2 ce=floor(x*CELL+.01), tl=floor(ce/8.), in8=ce-tl*8.; grass=grassAt(tone+(mod(ce.x+ce.y,2.)-.5)*.07);
      float r=hash(tl+3.7); if(near>0.&&r<.4+.5*g.lush){
        vec2 o=in8-vec2(1.+4.*mod(tl.y,2.),2.); float blade5=0., foot5=0.;
        for(int i=0;i<2;i++){ vec2 e=o-vec2(float(i)*3.,float(i)*3.); float ax=abs(e.x-1.);
          blade5+=step(ax,1.1)*step(abs(e.y-(ax>.5?1.:0.)),.1)+step(ax,1.1)*step(.5,ax)*step(abs(e.y-2.),.1)*step(r,.5); foot5+=step(ax,1.1)*step(abs(e.y+1.),.1); }
        grass=mix(grass,grassAt(tone+.36),min(1.,blade5)*near); grass=mix(grass,grassAt(tone-.34),min(1.,foot5)*near*.8);
      }
    #elif MARK==6
      // Parched: between the stands of dead grass the earth has split into plates that curl at the rim.
      if(turf&&near>0.){ vec4 pl=plate(x*1.7); float dry=(1.-g.lush)*smoothstep(.5,.62,1.-broad), split=1.-smoothstep(.012,.03+w,pl.w*mix(.55,1.5,fine));
      grass=grassAt(tone+(pl.z-.5)*.1*dry*near+.1*dry*near*(smoothstep(.06,.1,pl.w)-smoothstep(.13,.2,pl.w)));
      grass=mix(grass,grass*DARK,split*dry*near*.55);
      float straw=noise2(vec2(x.x*7.+x.y*3.,x.y*1.3)); grass=mix(grass,grassAt(tone+.34),step(.72,straw)*g.lush*near*.7); }
    #else
    vec2 q=x*2.3, id=floor(q); float r=hash(id+3.7);
    if(near>0.&&r<.2+.6*g.lush){ // a few strokes laid side by side, all combed roughly the same way
      vec2 d=q-id-.5-.4*(vec2(hash(id),hash(id+9.1))-.5); float a=.9+1.1*(broad-.5)+.7*(r-.4), leaf=9.; vec2 u=vec2(cos(a),sin(a));
      vec2 e=vec2(dot(d,u),dot(d,vec2(-u.y,u.x)));
      for(int i=-1;i<2;i++){ float k=float(i), l=.24-.07*abs(k); vec2 b=(e-vec2(.05*k,.13*k))/vec2(l,.05); leaf=min(leaf,dot(b,b)); }
      grass=mix(grass,grassAt(tone+(hash(id+1.9)>.35?.34:-.3)),(1.-smoothstep(.85,1.1+w*4.,leaf))*near*.8);
    }
    #endif
    // The turf overhangs: lit along its rim, dark on the earth just below it.
    #if MARK==1
      grass=mix(grass,grass*LINE,cut(.462,edge,w)*(.55+.45*step(.42,fine))); // the rim is a drawn line, heavy and light by turns
    #else
      grass=mix(grass,grassAt(tone+.36),cut(.40,edge,w)*.75);
    #endif
    float mid=smoothstep(.55,1.,worn.x), dirt=.25+.5*lobe*.6+.42*broad*.7+.2*mid; dirt=tones(dirt);
    vec3 path=mix(PATH0,PATH1,dirt); path*=mix(.70,1.,cut(.57,edge,w*1.6))*mix(.9,1.,cut(.68,edge,.05+w));
    #if MARK==1
      // A second line inside the first, and wheel scratches along the worn middle.
      if(way&&near>0.){
        float echo=abs(edge-.66-.05*lobe); path=mix(path,path*LINE,(1.-smoothstep(.006,.016+w,echo))*step(.5,noise2(x*1.1+5.))*near*.45);
        path=mix(path,path*LINE,step(.965,noise2(x*vec2(9.,2.2)+40.))*near*.5);
      }
    #elif MARK==2
      vec2 pc=floor(x*CELL+.01), pi=floor(pc/vec2(5.,3.)); float pr=hash(pi+11.); vec2 pl=pc-pi*vec2(5.,3.);
      if(near>0.&&pr<.13) path=mix(path,pr<.05?mix(PATH1,vec3(1.),.14):path*.88,step(pl.x,2.1)*step(pl.y,1.1)*step(.4,pl.x+pl.y)*near);
    #elif MARK==3
      if(way&&far3>0.){ vec4 pw=plate(x*.7+40.); path*=mix(1.,.93+.13*pw.z,far3); }
    #elif MARK==4
      // Broad washes: one paler pool down the middle of the way, with a rounded edge.
      if(way&&near>0.) path=mix(path,mix(PATH1,vec3(1.),.12),cut(.5,mid*.75+.5-cloth.a*1.2,.02+w)*near*.6);
    #elif MARK==5
      vec2 pc=floor(x*CELL+.01), pt=floor(pc/4.), pi4=pc-pt*4.; float pr=hash(pt+11.);
      if(near>0.&&pr<.2) path=mix(path,pr<.07?mix(PATH1,vec3(1.),.2):path*.84,step(abs(pi4.y-1.),.1)*step(pi4.x,pr<.07?1.1:2.1)*near);
    #elif MARK==6
      // Wind has combed the dust into ripples, broken here and there by a split.
      float rip=fract((x.x*.5+x.y*.87)*2.6+lobe*1.5+broad*2.); path*=1.-.09*cut(.62,rip,.05+w*3.)*near*step(.38,fine);
      if(way&&near>0.){ vec4 pw=plate(x*.8+40.); path=mix(path,path*DARK,(1.-smoothstep(.016,.034+w,pw.w))*step(.52,broad*.4+lobe*.6)*near*.6); }
    #endif
    vec2 s=x*1.5+31.; vec2 is=floor(s); float rs=hash(is);
    if(way&&near>0.&&rs<(.13+.3*cut(.35,1.-mid,.2))*(MARK==0||MARK==3?1.:MARK==5?0.:.45)){ // a pebble pressed into the road, lit from the sun's side
      vec2 d=s-is-.5-.5*(vec2(hash(is+2.3),hash(is+6.1))-.5); float a=3.1*hash(is+4.4); d=mat2(cos(a),sin(a),-sin(a),cos(a))*d*vec2(1.,1.45);
      float k=.07+.11*hash(is+8.8), l=length(d); vec3 stone=mix(PATH1,vec3(.86,.87,.86),.45)*mix(.74,1.06,step(-.1*k,dot(d,vec2(.8,.6))));
      path=mix(path,path*.68,(1.-smoothstep(k,k*1.12+w,length(d+vec2(.022,.016))))*near); path=mix(path,stone,(1.-smoothstep(k*.88,k+w*.5,l))*near);
    }
    #if MARK!=2&&MARK!=5&&!defined(BARE)
    // Close to the eye: crumbs, scuffs and short strokes, painted beforehand (grit.js).
    float by=GRIT*(1.-smoothstep(9.,20.,dist));
    if(by>.01){
      vec4 lie=texture2DLodEXT(grit,x*${(1 / TILE).toFixed(4)},level+${(Math.log2(GRAIN / TILE) - .5).toFixed(1)}+wide.y)*2.-1.; // one copy of the picture passes into the next along a winding line, never a straight one
      if(way){
        // Crumbs gather in hollows and along the edge of the turf.
        float drift=smoothstep(.44,.6,lobe*.6+broad*.4+.4*(1.-smoothstep(.5,.85,edge)));
        path*=1.+by*.06*lie.b; path*=1.-by*.36*drift*max(0.,-lie.r);
        path=mix(path,mix(PATH1,vec3(.8,.82,.84),.35)*(.93+.22*lie.g),by*drift*max(0.,lie.r));
      }
      if(turf) grass=mix(grass,grassAt(tone+(lie.a>0.?.3:-.28)),abs(lie.a)*by*(.42+.4*g.lush));
    }
    #endif
    g.c=mix(grass,path,g.road);
    // Laid stone: slabs in staggered rows with an earth joint.
    if(worn.y>.02){ vec2 b=x*vec2(.8,1.25); b.x+=.5*mod(floor(b.y),2.); vec2 f=abs(fract(b)-.5), ib=floor(b);
      float joint=cut(.455,max(f.x,f.y),.012+w); vec3 slab=mix(ROCK0,ROCK1,tones(.5+.34*hash(ib)+.22*lobe))*1.06;
      g.c=mix(g.c,mix(slab,slab*.6,joint*(1.-smoothstep(16.,34.,dist))),cut(.4,worn.y+(fine-.5)*.3,w+.02)); }
    // A cliff is read on its own face, in ledges. Seen from above alone it was only smears.
    float slope=1.-normalize(n).y; g.steep=cut(.32,slope+(lobe-.5)*.14,.03+w);
    if(g.steep>0.){ vec2 f=vec2((at.x-at.z)*.75,at.y); if(CELL>0.) f=(floor(f*CELL)+.5)/CELL;
      float big=noise2(f*vec2(.55,.5)+7.), chip=noise2(f*vec2(1.5,2.3)), shelf=fract(f.y*.62+big*1.1), v=.24+.5*big+.34*chip;
      v+=.2*cut(.8,shelf,.03+w)-.3*(1.-cut(.13,shelf,.03+w)); 
      #if MARK==1
        // A face is hatched down its fall, closer where it is dark.
        vec3 rock=mix(ROCK0,ROCK1,tones(v)); float fall=abs(fract(f.x*3.4+big*1.6+.12*sin(f.y*3.))-.5);
        rock=mix(rock,rock*LINE,(1.-smoothstep(.05,.12+w*3.,fall))*step(v,.62+.2*chip)*near*.6); rock=mix(rock,rock*LINE,(1.-cut(.07,shelf,.02+w))*.7);
      #elif MARK==2
        // Blocks of stone in courses, each with a lit top row and a dark one under it.
        vec2 bc=floor(f*CELL+.01), row=vec2(0.,floor(bc.y/5.)); vec2 bl=vec2(floor((bc.x+3.*mod(row.y,2.)*1.)/7.),row.y); float by=bc.y-row.y*5., bx=mod(bc.x+3.*mod(row.y,2.),7.);
        v=.3+.42*hash(bl+2.)+.2*big; v+=by>3.5?.22:by<.5||bx<.5?-.3:0.; vec3 rock=mix(ROCK0,ROCK1,tones(v));
      #elif MARK==3
        // Hewn planes, large ones, each at its own slant to the light.
        vec4 pr3=plate(f*vec2(.62,.8)+20.); vec3 rock=mix(ROCK0,ROCK1,clamp(.16+.72*pr3.z+.12*big,0.,1.)); rock*=mix(.86,1.,smoothstep(.0,.05+w,pr3.w));
      #elif MARK==4
        // Boulders pressed together, each with a lit shoulder and a soft dark seam.
        vec4 pr4=plate(f*vec2(.5,.68)+20.+.22*vec2(chip,noise2(f*1.9+3.))); vec3 rock=mix(ROCK0,ROCK1,tones(.48+.62*dot(-pr4.xy,vec2(-.3,.95))+.12*(pr4.z-.5))); rock*=mix(.72,1.,cut(.06,pr4.w,.015+w));
      #elif MARK==5
        // Fluted columns under a lit cap: light on the left of each, dark on the right.
        vec2 bc=floor(f*CELL+.01); float col=floor(bc.x/5.), bx=bc.x-col*5., by=mod(bc.y+floor(5.*hash(vec2(col,3.))),14.);
        v=bx<.5?.62:bx<2.5?.8:bx<3.5?.45:.02; v+=by>12.5?.25:by<.5?-.5:0.; vec3 rock=mix(ROCK0,ROCK1,tones(v));
      #elif MARK==6
        // Layers laid down one on another, thick and thin, with an inked bed line between.
        float lay=f.y*1.7+1.1*big+.2*chip+.1*f.x, bed=floor(lay), at6=fract(lay); v=.18+.7*hash(vec2(bed,5.))+.12*chip;
        vec3 rock=mix(ROCK0,ROCK1,tones(v)); rock=mix(rock,rock*DARK,(1.-cut(.09,at6,.02+w))*.8);
        rock=mix(rock,rock*DARK,(1.-smoothstep(.02,.05+w*2.,abs(fract(f.x*.33+.05*chip+hash(vec2(bed,9.)))-.5)))*step(.6,hash(vec2(bed,1.)))*near*.5);
      #else
        vec3 rock=mix(ROCK0,ROCK1,tones(v));
      #endif
      g.c=mix(g.c,rock,g.steep); }
    g.lush*=1.-g.steep; return g;
  }`;

const vec = a => `vec3(${a.map(n => n.toFixed(4)).join(',')})`;
/** The ground as shader text for one row. Needs noise2(), hash() and hash2(). */
export function groundPaint(paint) {
  const { grass, path, rock, tones, soft, cell, mark, grit = 0 } = paint;
  return `
  #define MARK ${Math.max(0, MARKS.indexOf(mark))}${cell ? '\n  #define CELLED' : ''}
  #define LINE vec3(.30,.36,.52)
  #define DARK vec3(.46,.36,.42)
  #define GRASS0 ${vec(grass[0])}
  #define GRASS1 ${vec(grass[1])}
  #define GRASS2 ${vec(grass[2])}
  #define PATH0 ${vec(path[0])}
  #define PATH1 ${vec(path[1])}
  #define ROCK0 ${vec(rock[0])}
  #define ROCK1 ${vec(rock[1])}
  const float GRIT=${grit.toFixed(2)}, TONES=${tones.toFixed(1)}, SOFT=${soft.toFixed(4)}, CELL=${cell.toFixed(1)};` + FORMS;
}
