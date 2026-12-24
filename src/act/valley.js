// Summer daylight. Keep the real terrain, paint, waterline, weather and collision geometry.
// A small static texture stores soft contact shade, shore depth and reflected silhouettes.
// All randomness is local to the renderer.
import * as T from 'three';
import { furnish } from './artkit.js';
import { scatter } from './wildflowers.js';

function field(t, level, signals) {
  const n = 384, data = new Uint8Array(n * n * 4);
  const w = (t.nx - 1) * t.cell, d = (t.nz - 1) * t.cell;
  const area = new T.Vector4(t.x0, t.z0, 1 / w, 1 / d);
  const lakes = level.waters.filter(v => !v.tide);
  const shore = (x, z) => lakes.find(v => x > v.min[0] && x < v.max[0] && z > v.min[2] && z < v.max[2]);
  for (const lake of lakes) {
    const left = Math.max(0, Math.floor((lake.min[0] - t.x0) * n / w));
    const top = Math.max(0, Math.floor((lake.min[2] - t.z0) * n / d));
    for (let j = top; j < n && j < (lake.max[2] - t.z0) * n / d; j++) {
      for (let i = left; i < n && i < (lake.max[0] - t.x0) * n / w; i++) {
        const y = t.heightAt(t.x0 + (i + 0.5) * w / n, t.z0 + (j + 0.5) * d / n);
        data[4 * (j * n + i) + 1] = Math.max(0, Math.min(255, (lake.max[1] - y) * 340));
      }
    }
  }
  function shade(x, z, a, b, strength, channel = 0) {
    const u = (x - t.x0) * n / w, v = (z - t.z0) * n / d;
    const r = Math.max(1, a * n / w), s = Math.max(1, b * n / d);
    for (let j = Math.max(0, Math.floor(v - s)); j < Math.min(n, v + s); j++) {
      for (let i = Math.max(0, Math.floor(u - r)); i < Math.min(n, u + r); i++) {
        const k = (i + j * n) * 4 + channel;
        const f = Math.min(1, (1 - ((i - u) / r) ** 2 - ((j - v) / s) ** 2) * 2.6);
        data[k] = Math.max(data[k], 255 * strength * f);
      }
    }
  }
  for (const p of level.props) {
    const [x, , z] = p.at, [a, h, b] = p.size;
    if (p.kind === 'lantern') shade(x, z, 4.2, 4.2, 0.8, 3);
    shade(x, z, a * 0.73, b * 0.73, 0.72);
    shade(x - h * 0.46, z - h * 0.24, a * 0.84, b * 0.73, 0.79);
  }
  if (level.line?.guard?.at) {
    const [x, z] = level.line.guard.at;
    shade(x, z, 5.5, 5.5, 1, 3);
  }
  // The light already stored in the terrain atlas can also describe
  // the lanterns along a road. These are not additional point lights.
  if(signals)for(const [x,z,yaw] of signals){
    shade(x+.694*Math.cos(yaw),z-.694*Math.sin(yaw),2.55,2.55,.91,3);
  }
  for (const r of level.rooms || []) {
    shade(r.at[0] - 1, r.at[2] - 0.81, r.w, r.d, 0.85);
    if(signals){
      const yaw=r.yaw*Math.PI/180;
      shade(r.at[0]-Math.sin(yaw)*2.42,r.at[2]-Math.cos(yaw)*2.42,3.34,3.34,.83,3);
    }
  }
  for (const s of level.solids) {
    if (s.prop || s.shape === 'mesh' || s.fn) continue;
    const a = s.r || s.half?.[0], b = s.r || s.half?.[2], h = s.h || (s.half?.[1] * 2);
    if (!a || !b || !h) continue;
    const [x, , z] = s.at;
    shade(x, z, a + 0.48, b + 0.42, 0.84);
    for (let j = 1; j < 7; j++) shade(x - h * j * 0.086, z - h * j * 0.045, a + 0.15, b + 0.15, 0.68);
    shade(x, z, a + 0.26, b + 0.26, 1, 2);
  }
  const map = new T.DataTexture(data, n, n);
  map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true;
  return { map, area, shore, shade };
}

const vertex = `
  varying vec3 p, norm;
  #ifdef GROUND
    attribute vec2 trail;
    varying vec2 paint;
  #endif
  void main(){
    #ifdef GROUND
      paint=trail;
    #endif
    p=(modelMatrix*vec4(position,1.)).xyz;
    norm=normal;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const hourColor = `
  uniform float watch;
  vec3 atHour(vec3 c) {
    vec3 sunset = mix(c, c * vec3(1.07,.68,.54)+vec3(.07,.018,.05), min(1.,watch));
    return mix(sunset,c * vec3(.36,.45,.72) + vec3(.01,.016,.073),max(0.,watch-1.));
  }`;
const common = hourColor + `
  uniform float time, snowLine, raisedView;
  uniform sampler2D stamps;
  uniform vec4 area;
  uniform vec3 feet, sunAt, moonAt;
  uniform vec4 heaven; // aurora, clouds, mist, and whether the clock moves them
  varying vec3 p, norm;
  float hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z);
  }
  float noise2(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  vec3 stamp(vec2 v){return texture2D(stamps,(v-area.xy)*area.zw).rgb;}
  vec3 haze(vec3 c,float d){
    d*=1.+.8*heaven.z;
    c*=1.-heaven.y*vec3(.19,.13,.07);
    #if defined(LUNAR)
      return mix(c,vec3(.39,.37,.66),smoothstep(8.,68.,d)*.88);
    #elif defined(COAST)
      return mix(c,vec3(.57,.85,.86),smoothstep(14.,65.,d)*.85);
    #elif defined(SNOW)
      return mix(c,vec3(.49,.61,.83),smoothstep(14.,75.,d)*.76);
    #else
      return mix(c,vec3(.60,.823,.936),smoothstep(10.,75.,d)*.83);
    #endif
  }
`;
// Art-directed sRGB ramp in the display shader. World-space brush marks follow sloped paths.
const ground = common + `
  varying vec2 paint;
  #ifdef FIRE_COURT
    uniform vec2 hearth;
  #endif
  #ifdef SHADOWS
  uniform highp sampler2DShadow depth;
  uniform mat4 sunlight;
  float projected(vec3 p){
    vec3 q=(sunlight*vec4(p,1.)).xyz;
    float edge=max(abs(q.x-.5),abs(q.y-.5));
    if(edge>.499 || q.z<0. || q.z>1.) return 0.;
    q.z-=.001;
    vec2 b=vec2(.00073,.00021);
    float shadow=texture(depth,q+vec3(b,0.))+texture(depth,q-vec3(b,0.))
      +texture(depth,q+vec3(-b.y,b.x,0.))+texture(depth,q+vec3(b.y,-b.x,0.));
    return (1.-.25*shadow)*(1.-smoothstep(.39,.49,edge));
  }
  #endif
  void main(){
    vec2 x=p.xz;
    #ifdef RETRO_FIELD
      x=floor(x*6.)/6.;
    #elif defined(PIXEL_FIELD)
      x=floor(x*10.)*.1;
    #endif
    // The height used to see the board is not distance into the mist.
    float dist=max(0.,distance(cameraPosition,p)-raisedView);
    #if defined(PIXEL_FIELD) || defined(RETRO_FIELD)
      dist*=.77;
    #endif
    float broad=noise2(x*.28);
    float dab=noise2(x*.86)*.5+noise2(x*2.7)*.32+noise2(x*7.)*.18;
    float flakes=noise2(x*vec2(11.,17.));
    vec3 grass=mix(vec3(.13,.48,.36),vec3(.61,.834,.325),smoothstep(.16,.91,broad*.48+dab*.6));
    grass+=.015*step(.58,dab)+.043*(flakes-.5);
    vec3 sand=mix(vec3(.78,.52,.32),vec3(1.,.86,.62),dab*.9+broad*.23);
    #ifdef SNOW
    grass=mix(vec3(.32,.47,.71),vec3(.81,.91,1.),broad*.36+dab*.66);
    grass+=step(.82,flakes)*.13;
    sand=mix(vec3(.19,.31,.59),vec3(.47,.72,.87),dab*.91+broad*.19);
    #endif
    #if defined(COAST)
      #ifdef SNOW
        grass=mix(vec3(.45,.69,.81),vec3(1.,.97,.87),grass.g);
        sand=mix(vec3(.31,.59,.71),vec3(.82,.96,.95),dab);
      #else
        grass=mix(vec3(.025,.53,.42),vec3(.76,.91,.41),smoothstep(.22,.89,broad*.4+dab*.79));
        sand=mix(vec3(.89,.68,.46),vec3(1.,.95,.78),dab);
      #endif
    #elif defined(LUNAR)
      #ifdef SNOW
        grass=mix(vec3(.13,.18,.40),vec3(.56,.72,.93),broad*.41+dab*.62);
        sand=mix(vec3(.08,.15,.39),vec3(.16,.46,.65),dab);
      #else
        grass=mix(vec3(.082,.136,.319),vec3(.14,.64,.60),smoothstep(.15,.92,broad*.64+dab*.54));
        grass+=vec3(.04,.19,.15)*step(.80,flakes)*step(.5,dab);
        sand=mix(vec3(.25,.18,.42),vec3(.93,.59,.57),dab*.86);
      #endif
    #endif
    #if !defined(SNOW) && !defined(LUNAR)
      #ifdef CEL_FIELD
        float paintBand=smoothstep(.464,.534,.41*broad+.46*dab+.13*flakes);
        vec3 wash=mix(vec3(.115,.575,.469),vec3(.60,.835,.337),paintBand);
        grass=mix(grass,wash,.64)+step(.78,flakes)*vec3(.13,.088,.039);
        sand=mix(vec3(.927,.69,.457),vec3(.968,.824,.615),smoothstep(.42,.54,dab));
      #elif defined(INK_FIELD)
        grass=mix(vec3(.22,.46,.48),vec3(.63,.754,.518),smoothstep(.12,.93,broad*.75+dab*.25));
        sand=mix(vec3(.765,.615,.5),vec3(.941,.821,.651),.8*broad+.2*dab);
      #elif defined(BADLANDS_FIELD)
        float mesa=smoothstep(.38,.51,.71*broad+.29*dab);
        grass=mix(vec3(.64,.314,.156),vec3(.878,.558,.252),mesa);
        grass=mix(grass,vec3(.278,.469,.333),.84*smoothstep(.71,.831,.61*broad+.39*dab));
        sand=mix(vec3(.721,.459,.298),vec3(.896,.677,.397),smoothstep(.34,.61,dab+.28*broad));
      #elif defined(RETRO_FIELD)
        float patchValue=.5*broad+.42*dab+.08*hash(floor(x*6.));
        grass=mix(vec3(.035,.406,.387),vec3(.66,.84,.30),floor(patchValue*6.)/5.);
        float moss=hash(floor(x*2.));
        grass+=step(.91,moss)*vec3(.1,.093,.02);
        sand=mix(vec3(.799,.423,.29),vec3(1.,.863,.52),floor(dab*4.)/3.);
      #elif defined(PIXEL_FIELD)
        float fleck=hash(floor(x*10.));
        grass=mix(vec3(.044,.324,.39),vec3(.67,.85,.353),floor((.5*broad+.55*dab+.1*fleck)*7.)/6.);
        grass+=step(.95,fleck)*.085;
        sand*=.96+.092*step(.64,fleck);
      #endif
    #endif
    float trail=smoothstep(.33,.68,paint.x+(dab-.5)*.96);
    vec3 c=mix(grass,sand+step(.8,flakes)*.07,trail);
    float steep=smoothstep(.19,.66,1.-normalize(norm).y);
    vec3 rock=mix(vec3(.145,.294,.44),vec3(.54,.69,.75),dab*.54+broad*.46);
    #ifdef BADLANDS_FIELD
      float shelf=smoothstep(.18,.24,fract(p.y*.88+.12*broad));
      rock=mix(vec3(.316,.172,.259),vec3(.725,.334,.177),shelf*(.5+.52*broad));
    #endif
    c=mix(c,rock,max(steep,paint.y));
    #ifdef LIT
      // The lighting layer (light.js) wants the brushwork alone. Light, shadow and haze are its job.
      c=mix(c,mix(vec3(.54,.69,.81),vec3(.89,.96,1.),.49*broad+.51*dab),smoothstep(snowLine,snowLine+.84,p.y)*smoothstep(.45,.95,norm.y)*(1.-.74*trail));
      #ifdef FIRE_COURT
        c=mix(c,mix(vec3(.55,.34,.265),vec3(.93,.681,.442),.76*dab+.24*flakes),(1.-smoothstep(4.7,6.45,length(x-hearth)+(dab-.5)*1.1))*.81);
      #endif
      gl_FragColor=vec4(c,1.);
      return;
    #endif
    float sun=dot(normalize(norm),normalize(vec3(.52,1.,.37)));
    float cloud=noise2(x*.076+vec2(.017*time,1.8));
    float shadow=max(stamp(x+(dab-.5)*.32).r, (1.-smoothstep(.31,.55,cloud))*.65);
    #ifdef SHADOWS
    shadow=max(shadow,projected(p)*.94);
    #else
    vec2 a=x-feet.xz;
    float h=dot(a,vec2(-.88,-.48));
    float body=length(vec2(dot(a,vec2(.48,-.88))*2.8,(h-.41)*1.42));
    shadow=max(shadow,(1.-smoothstep(.58,1.,body))*.78*(1.-smoothstep(.11,.52,abs(p.y-feet.y))));
    #endif
    c*=mix(vec3(.8,.90,1.),vec3(1.09,1.04,1.),smoothstep(.22,.9,sun));
    #ifdef CEL_FIELD
      shadow=mix(shadow,smoothstep(.4,.52,shadow),.74);
    #endif
    c*=mix(vec3(1.),vec3(.39,.56,.84),shadow);
    float pool=texture2D(stamps,(x-area.xy)*area.zw).a;
    #if defined(COAST) || defined(LUNAR)
      pool = smoothstep(.14,.98,pool)*.61;
    #endif
    #ifdef SNOW
      c=mix(c,c*vec3(1.23,.94,.78)+vec3(.36,.19,.045),pool*.8);
      c+=vec3(.085,.12,.15)*smoothstep(.84,.96,flakes)*smoothstep(.28,.72,dab);
    #else
      c+=vec3(.078,.036,.004)*pool;
      c+=vec3(.042,.023,.004)*smoothstep(.57,.82,noise2(x*2.1))*(1.-shadow);
    #endif
    #ifdef LUNAR
      c=mix(c,c*vec3(1.,.84,.71)+vec3(.46,.21,.09),pool*.74);
      float lamp=length(x-feet.xz);
      c+=vec3(.173,.094,.018)*exp(-lamp*.78);
      c=mix(c,vec3(.13,.15,.39)+dab*.09,smoothstep(14.,48.,dist)*.83);
    #else
      c=mix(c,vec3(.22,.46,.63)+dab*.15,smoothstep(28.,58.,dist)*.77);
    #endif
    // Wind-blown snow leaves the worn surface, terrain contours and
    // contact shadows legible on the approach to a mountain pass.
    float cap=smoothstep(snowLine,snowLine+.84,p.y)*smoothstep(.45,.95,norm.y);
    vec3 crust=mix(vec3(.54,.69,.81),vec3(.89,.96,1.),.49*broad+.51*dab);
    crust*=mix(vec3(1.),vec3(.5,.67,.84),shadow);
    c=mix(c,crust,cap*(1.-.74*trail));
    c=atHour(haze(c,dist));
    #ifdef FIRE_COURT
      float r=length(x-hearth);
      float apron=1.-smoothstep(4.7,6.45,r+(dab-.5)*1.1);
      vec3 clay=mix(vec3(.55,.34,.265),vec3(.93,.681,.442),.76*dab+.24*flakes);
      c=mix(c,atHour(haze(clay,dist)),apron*.81);
      c+=vec3(.61,.262,.033)*(1.-smoothstep(2.,7.7,r))*watch*.5*(.94+.06*sin(time*5.));
      c+=vec3(.24,.11,.018)*pool*smoothstep(4.5,6.5,r)*watch*.5;
    #endif
    gl_FragColor=vec4(c,1.);
  }`;
const water = common + `
  void main(){
    vec3 eye=normalize(cameraPosition-p);
    vec2 uv=p.xz*vec2(.68,2.9);
    #ifdef RETRO_FIELD
      uv=floor(uv*4.)*.25;
    #elif defined(PIXEL_FIELD)
      uv=floor(uv*8.)*.125;
    #endif
    float wave=noise2(uv+vec2(time*.37,-time*.42));
    float small=noise2(uv*vec2(4.3,1.8)+vec2(-time*.46,time*.51));
    float depth=stamp(p.xz).g;
    float shoal=depth+wave*.094+small*.04;
    float rim=1.-smoothstep(.10,.19,shoal);
    rim+=.66*(1.-smoothstep(.008,.026,abs(shoal-.286-.035*sin(time*1.74))))*smoothstep(.28,.69,wave);
    vec3 c=mix(vec3(.43,.99,.84),vec3(.018,.48,.60),smoothstep(.05,.87,shoal));
    float fresnel=pow(1.-abs(eye.y),3.);
    c=mix(c,vec3(.35,.85,.95),fresnel*(.47+.57*wave));
    float forest=smoothstep(.0,.12,(.34+.08*noise2(vec2(eye.x*60.,3.)))-abs(eye.y)-.08*small);
    c=mix(c,vec3(.06,.39,.52),forest*.72);
    vec2 drift=vec2((small-.5)*.4,wave*.2);
    float reflection=stamp(p.xz-eye.xz*1.1+drift).b+stamp(p.xz-eye.xz*2.1+drift).b;
    c=mix(c,vec3(.02,.35,.44),min(.61,reflection*.52));
    c+=.11*(wave-.5)+.027*step(.57,small);
    float sparkle=smoothstep(.738,.86,wave*.49+small*.51);
    #ifdef LUNAR
      float reflectionPath=abs(eye.x-.36+wave*.23+small*.09);
      c=mix(vec3(.105,.097,.32),vec3(.2,.53,.64),clamp(1.-shoal+wave*.24,0.,1.));
      c+=vec3(.28,.16,.45)*fresnel;
      c+=vec3(.63,.65,.76)*smoothstep(.43,.83,wave)*exp(-reflectionPath*8.);
      c=mix(c,vec3(.42,1.,.96),min(.91,rim+sparkle));
    #else
      #ifdef COAST
        float lace=sin(p.x*4.+wave*9.)*sin(p.z*4.+small*6.);
        c+=vec3(.064,.17,.11)+.13*smoothstep(.58,.71,lace)*(1.-depth);
        rim+=.48*smoothstep(.8,1.,sin(30.*shoal-time*1.8))*step(shoal,.5);
      #endif
      c=mix(c,vec3(.914,1.,1.),min(1.,rim+sparkle));
    #endif
    gl_FragColor=vec4(atHour(haze(c,max(0.,distance(cameraPosition,p)-raisedView))),.95);
  }`;
const sky = common + `
  void main(){
    vec3 dir=normalize(p-cameraPosition);
    vec2 uv=dir.xz/max(.07,dir.y+.034);
    vec3 c=mix(vec3(.89,.976,1.),vec3(.144,.555,.902),smoothstep(.01,.43,dir.y));
    uv.x+=time*.016;
    float a=noise2(uv*.84)*.58+noise2(uv*1.82)*.27+noise2(uv*4.4)*.11+noise2(uv*10.)*.04;
    a+=.16*heaven.y;
    vec3 clouds=mix(vec3(.78,.9,1.),vec3(1.,.995,.916),smoothstep(.48,.645,a));
    clouds=mix(clouds,vec3(.56,.64,.74)+.2*smoothstep(.6,.86,a),.9*heaven.y);
    c=mix(c,clouds,smoothstep(.485,.517,a));
    float glow=distance(dir,sunAt);
    // Low over the ridge the disc grows and reddens. High, it is as drawn.
    float low=1.-smoothstep(.02,.2,sunAt.y);
    float disc=1.-smoothstep(.041+.034*low,.047+.034*low,glow);
    // A wide halo bleaches the whole sky once the sun is really in view.
    float halo=mix(.44*exp(-6.*glow),.3*exp(-(13.-8.*low)*glow),heaven.w);
    c+=vec3(.96,.68-.2*low,.34-.2*low)*(halo+disc)*(1.-.85*heaven.y);
    c=mix(c,vec3(1.,.93,.62),disc*heaven.w*(1.-.8*heaven.y));
    c=mix(c,vec3(.8,.87,.92),.62*heaven.z*(1.-smoothstep(.02,.4,dir.y)));
    #ifdef SNOW
    vec2 night=dir.xz/max(.13,dir.y+.18);
    float r=smoothstep(-.03,.54,dir.y);
    c=mix(vec3(.93,.67,.55),vec3(.31,.39,.65),smoothstep(-.03,.19,dir.y));
    c=mix(c,vec3(.044,.092,.23),r);
    c+=vec3(.12,.34,.26)*smoothstep(.32,.78,a)*r;
    vec2 grid=night*28.;
    c+=vec3(.87,.98,1.)*(1.-smoothstep(.02,.085,length(fract(grid)-.5)))*
      step(.972,hash(floor(grid)))*smoothstep(.12,.42,dir.y);
    float moon=distance(dir,normalize(vec3(.34,.37,1.)));
    c+=vec3(.77,.89,1.)*(.57*exp(-9.*moon)+1.-smoothstep(.048,.051,moon));
    #endif
    #ifdef LUNAR
      float sy=clamp(dir.y,0.,1.);
      c=mix(vec3(.975,.53,.508),vec3(.22,.146,.44),smoothstep(-.12,.19,dir.y));
      c=mix(c,vec3(.024,.047,.202),smoothstep(.09,.56,sy));
      float curtain=sy-.21-.042*sin(dir.x*9.+time*.22)-.026*sin(dir.x*23.+time*.18);
      c+=mix(vec3(.22,.09,.41),vec3(.046,.66,.58),a)*exp(-abs(curtain)*12.)*(.54+.35*a);
      vec2 starUV=dir.xz/max(.22,sy+.25)*42.;
      vec2 starCell=floor(starUV);
      float starHash=hash(starCell);
      vec2 delta=fract(starUV)-vec2(.2+.58*starHash,.5);
      c+=vec3(.84,.95,1.)*(1.-smoothstep(.024,.131,length(delta)))*
        step(.883,starHash)*smoothstep(.0,.17,sy)*(.87+.13*sin(time+starHash*64.));
      float lunar=distance(dir,normalize(vec3(-.27,.178,1.)));
      c+=vec3(.93,.79,.49)*(.31*exp(-6.*lunar)+(1.-smoothstep(.048,.052,lunar)));
      c=mix(c,vec3(.84,.49,.73),.21*smoothstep(.51,.57,a));
    #elif defined(COAST)
      c=mix(vec3(1.,.966,.79),vec3(.03,.61,.95),smoothstep(-.08,.34,dir.y));
      c=mix(c,vec3(1.,.994,.942),smoothstep(.48,.545,a)*.94);
      float disk=distance(dir,normalize(vec3(.5,.16,1.)));
      c+=vec3(.92,.61,.24)*(.48*exp(-4.5*disk)+1.-smoothstep(.045,.049,disk));
    #endif
    #if defined(BADLANDS_FIELD) && !defined(SNOW)
      c=mix(vec3(1.,.822,.51),vec3(.057,.587,.699),smoothstep(-.018,.384,dir.y));
      c=mix(c,vec3(1.,.918,.739),smoothstep(.514,.547,a)*.89);
      c+=.96*(1.-smoothstep(.076,.081,glow));
    #endif
    if(watch>0.){
      float moon=distance(dir,moonAt);
      vec3 deep=mix(vec3(.38,.4,.65),vec3(.055,.082,.24),smoothstep(-.1,.41,dir.y));
      float shine=.27*exp(-7.*moon) + 1.-smoothstep(.046,.05,moon);
      deep+=vec3(.75,.81,1.)*shine*(1.-.6*heaven.y) + vec3(.09,.08,.13)*smoothstep(.5,.59,a);
      #ifdef WATCH_SKY
        vec2 star=dir.xz/max(.15,dir.y+.27)*33.;
        vec2 pt=fract(star)-.5;
        deep+=vec3(.84,.95,1.)*(1.-smoothstep(.019,.086,length(pt)))*
           step(.921,hash(floor(star)))*smoothstep(.012,.28,dir.y)*(1.-.8*heaven.y);
        // Two hanging curtains. A sharp lower hem, rays that fade upward, the
        // rays drawn along the horizon ring so there is no seam behind you.
        if(heaven.x>0.){
          vec2 ringAt=normalize(dir.xz);
          for(int i=0;i<2;i++){
            float k=float(i);
            float hem=.085+.095*k+.034*sin(ringAt.x*4.1+ringAt.y*2.3+time*.06+k*2.1)
              +.017*sin(ringAt.x*9.-ringAt.y*7.+time*.11+k);
            float up=dir.y-hem;
            if(up<-.004 || up>.46)continue; // most of the dome has no curtain
            vec2 along=ringAt*(17.+6.*k)+vec2(time*.05,-time*.04);
            float rays=.42+.38*noise2(along)+.34*noise2(along*3.1);
            float veil=smoothstep(-.004,.016,up)*exp(-max(0.,up)*(8.5-2.5*k))*rays;
            float sweep=.42+.58*smoothstep(.28,.72,noise2(ringAt*1.7+vec2(time*.012+k*4.,3.)));
            vec3 tone=mix(vec3(.2,1.,.56),vec3(.55,.36,.98),smoothstep(.03,.24,up));
            deep=mix(deep,tone,min(.86,veil*sweep*(1.04-.3*k))*heaven.x*(1.-.8*heaven.y));
          }
        }
      #endif
      vec3 evening=atHour(c);
      // A clocked dusk has a real gradient: ember by the sun, violet overhead.
      vec3 ember=mix(vec3(1.,.63,.36),vec3(.45,.4,.7),smoothstep(-.02,.5,dir.y+.16*glow));
      evening=mix(evening,ember+vec3(1.,.5,.2)*(.3*exp(-3.4*glow)+disc),.66*heaven.w*min(1.,watch));
      c=mix(evening,deep,max(0.,watch-1.));
    }
    gl_FragColor=vec4(c,1.);
  }`;

export function valley(entry, kit, level, pieces, grounds, sun, low, edition) {
  entry.kit = kit;
  entry.edition = edition;
  const style = edition === 'lunar' ? { LUNAR: 1 } : edition === 'coast' ? { COAST: 1 } : {};
  if (kit.drawing) style[kit.drawing.toUpperCase() + '_FIELD'] = 1;
  if(kit.drawing==='cel' && level.waves?.watch?.chapters)style.WATCH_SKY=1;
  furnish(entry, kit, level, pieces);
  if (!entry.sky.visible) return;
  const snow = level.theme?.weather === 'snow';
  const feet = { value: new T.Vector3(0, -1e4, 0) };
  entry.watch = { value: 0 };
  entry.raisedView={value:0};
  entry.heaven = { sunAt: { value: new T.Vector3(.52, .31, 1).normalize() }, moonAt: { value: new T.Vector3(-.32, .2, 1).normalize() }, heaven: { value: new T.Vector4() } };
  const uniforms = { ...entry.heaven, time: entry.time, feet, watch: entry.watch, raisedView: entry.raisedView, snowLine: { value: 1e4 } };
  // The authored ramp is already in display space. The drawing target expects linear inputs.
  const shader = (source, extra = {}) => {
    const fragmentShader = kit.drawing ? source.replace('void main()', 'void fieldColor()') + `
      void main(){fieldColor();gl_FragColor=sRGBTransferEOTF(gl_FragColor);}` : source;
    return new T.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, ...extra });
  };
  entry.sky.material = shader(sky, { side: T.BackSide, depthWrite: false, defines: snow ? { ...style, SNOW: 1 } : style });
  entry.grounds = grounds.map(({ s }) => {
    const t = s.terrain;
    const sheet = field(t, level, entry.signals);
    const local = { ...uniforms, snowLine: { value: t.snowLine ?? 1e4 }, stamps: { value: sheet.map }, area: { value: sheet.area } };
    if (!snow) scatter(entry, t, sheet, low, level.waves?.watch && {hourColor, linear:kit.drawing});
    if (grounds.length === 1) entry.lagoon = shader(water, { defines: style, uniforms: local, transparent: true, depthWrite: false, side: T.FrontSide });
    if (!low) {
      local.sunlight = { value: sun.shadow.matrix };
      local.depth = { value: null };
      entry.shadows = true;
    }
    const defines = { GROUND: 1, ...style };
    if(kit.drawing==='cel' && level.waves?.watch?.chapters && level.line?.guard){
      defines.FIRE_COURT=1;
      local.hearth={value:new T.Vector2(...level.line.guard.at)};
    }
    if (!low) defines.SHADOWS = 1;
    if (snow) defines.SNOW = 1;
    const material = shader(ground, { defines, uniforms: local });
    if (!low) material.onBeforeRender = () => { local.depth.value = sun.shadow.map?.depthTexture ?? null; };
    return material;
  });
  entry.feet = feet;
}
