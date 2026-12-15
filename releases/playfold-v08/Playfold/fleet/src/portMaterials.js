import * as T from 'three'
const fragment = `
varying vec3 pos, normalV, scaleV;
varying vec2 panel;
varying vec3 paint;
uniform vec3 sky;
uniform float dusk;
float hash12(vec2 v) {
 vec3 q=fract(vec3(v.xyx)*vec3(.1031,.1099,.1063));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
vec3 haze(vec3 color, float d, vec3 ray) {
 float g=dot(normalize(vec3(-.42,.82,-.65)),ray);
 vec3 haze=sky+vec3(1.,.76,.42)*pow(max(0.,g),6.)*.56;
 return mix(color,haze,1.-exp(-.00083*d-.00000045*d*d));
}
`
export function glass(sky, dusk) {
  return new T.ShaderMaterial({
    uniforms: { sky: { value: sky }, dusk: { value: dusk } },
    vertexShader: `
    varying vec3 pos, normalV, scaleV;
    varying vec2 panel;
    varying vec3 paint;
    void main(){
     vec4 p=instanceMatrix*vec4(position,1.);
     pos=p.xyz; normalV=normalize(mat3(instanceMatrix)*normal);
     scaleV=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
     panel=uv*vec2(abs(normal.x)>.5?scaleV.z:scaleV.x,scaleV.y);
     paint=instanceColor;
     gl_Position=projectionMatrix*viewMatrix*p;
    }`,
    fragmentShader:
      fragment +
      `
    void main(){
     vec3 to=pos-cameraPosition;
     float d=length(to);
     vec3 ray=to/d, n=normalize(normalV);
     vec3 sun=normalize(vec3(-.53,.82,-.42));
     float sunlit=dot(n,sun);
     float top=dot(n,normalize(vec3(-pos.x,355.-pos.y,0.)));
     float light=.20+.92*max(0.,sunlit);
     float edge=abs(dot(ray,n));
     vec3 c=(paint*vec3(1.08,.96,.86))*light;
     c*=.78+.22*smoothstep(0.,35.,min(pos.y,710.-pos.y));
     float x=panel.x*.58, y=panel.y*.633;
     float fine=1.-smoothstep(.45,1.8,max(fwidth(x),fwidth(y)));
     float vertical=step(.057,fract(x));
     float floorline=step(.12,fract(y));
     float rail=step(.935,fract(y*.25));
     float side=abs(top)<.8 ? 1. : 0.;
     float lit=step(.934,hash12(floor(vec2(x,y))+floor(scaleV.xy*10.)));
     vec3 reflection=reflect(ray,n);
     vec3 window=vec3(.032,.102,.138)*(.61+reflection.y*1.12+sunlit*.38)+vec3(.053,.116,.135)*(1.-edge);
     window+=vec3(1.,.68,.35)*lit*(.23+dusk)*fine;
     float glass=side*step(7.,scaleV.y)*step(4.,min(scaleV.x,scaleV.z))*step(.12,paint.r);
     float mask=mix(.52,vertical*floorline*(1.-rail),fine);
     float zone=hash12(floor(scaleV.xz*100.));
     float pillar=step(.911,fract(x*.2));
     window*=vec3(.79,.83,.85)+vec3(.17,.17,.17)*zone;
     c=mix(c,window,mask*glass*.97);
     if(glass>.5 && zone>.58)c=mix(c,paint*light*.67,pillar*fine);
     if(glass>.5 && zone<.18)c*=vec3(.52,.65,.78);
     c+=vec3(1.,.86,.6)*glass*pow(max(0.,dot(reflection,sun)),36.)*1.6;
     float roofAO=1.-max(0.,1.-panel.y/scaleV.y)*.46*side;
     vec3 tint=mix(vec3(1.),vec3(.28,.42,.69),dusk);
     c*=roofAO*tint;
     c+=vec3(.42,.27,.13)*dusk*glass*fine*lit;
     gl_FragColor=vec4(haze(c,d,ray),1.);
    }`,
  })
}
export function water(sky, dusk, clock, mirror) {
  return new T.ShaderMaterial({
    uniforms: {
      sky: { value: sky },
      dusk: { value: dusk },
      clock,
      reflection: { value: mirror.texture },
      resolution: { value: new T.Vector2(1, 1) },
      real: { value: 0 },
    },
    vertexShader: `
    varying vec3 pos;
    varying vec2 panel;
    void main(){
     pos=position;
     panel=uv;
     gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader:
      fragment +
      `
    uniform float clock;
    uniform vec2 resolution;
    uniform float real;
    uniform sampler2D reflection;
    float noise(vec2 p) {
      vec2 a=floor(p), b=fract(p); b=b*b*(3.-2.*b);
      return mix(mix(hash12(a),hash12(a+vec2(1.,0.)),b.x),mix(hash12(a+vec2(0.,1.)),hash12(a+vec2(1.)),b.x),b.y);
    }
    void main(){
     vec3 to=pos-cameraPosition; float d=length(to);
     vec3 ray=to/d;
     vec2 uv=pos.xz*vec2(.51,1.45);
     float fine=1.-smoothstep(70.,400.,d);
     float wave=noise(uv*.51+vec2(clock*.23,0.))*.84+noise(uv*2.1-clock*.77)*.35;
     float w=noise(uv*.81+vec2(-clock*.51,0.));
     vec3 n=normalize(vec3((w-.4)*.21,1.,(wave-.55)*.24));
     vec3 r=reflect(ray,n);
     float fresnel=pow(1.-max(0.,dot(-ray,n)),3.);
     float glint=pow(max(0.,dot(r,normalize(vec3(-.47,.45,-.72)))),68.)*2.;
     float bank=abs(panel.x-.5)*2.;
     vec3 light=vec3(.008,.22,.236)+vec3(.013,.098,.077)*noise(uv*.03);
     light*=.52+.42*wave+.21*bank;
     float dark=step(.36,noise(vec2(r.x*24.+pos.z*.008,4.7)));
     vec3 reflectColor=mix(sky,vec3(.04,.156,.178),dark*max(0.,1.-r.y*1.7)*.87);
     vec2 loc=gl_FragCoord.xy/resolution;
     vec2 q=vec2(loc.x,1.-loc.y)+vec2(w-.3,wave-.54)*vec2(.016,.055)*(.4+.6*fine);
     vec3 environment=texture2D(reflection,clamp(q,vec2(.002),vec2(.998))).rgb;
     reflectColor=mix(reflectColor,environment*.87+light*.18,real);
     float blend=clamp(.16+fresnel*.79+bank*.055,0.,.91);
     vec3 c=mix(light,reflectColor,blend);
     c+=glint*vec3(1.,.82,.48)+fine*max(0.,wave-.99)*1.6;
     c+=vec3(.8,.98,1.)*smoothstep(.93,.999,bank)*(.14+wave*.25);
     for(int i=0;i<10;i++){
       float s=118.+318.*float(i)+cos(float(i)*2.)*51.;
       float l=abs(pos.z+s-23.);
       c*=.46+.54*smoothstep(5.,11.,l);
     }
     c*=mix(vec3(1.),vec3(.28,.39,.6),dusk);
     gl_FragColor=vec4(haze(c,d,ray),1.);
    }`,
    side: T.DoubleSide,
  })
}
export function farmland(rng) {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 1024
  const p = c.getContext('2d', { alpha: false })
  p.fillStyle = '#526457'
  p.fillRect(0, 0, c.width, c.height)
  const swatches = [
    '#4d7453',
    '#747952',
    '#687547',
    '#727f52',
    '#66815e',
    '#ab9c5f',
    '#556f4c',
    '#577d5a',
    '#85985d',
    '#356158',
    '#46775b',
    '#9da970',
    '#506f48',
    '#98794d',
  ]
  for (let x = 0; x < 2048; ) {
    const w = 14 + Math.floor(rng() * 65)
    for (let y = 0; y < 1024; ) {
      const h = 12 + Math.floor(rng() * 60)
      p.fillStyle = swatches[Math.floor(rng() * swatches.length)]
      p.fillRect(x, y, w - 1, h - 1)
      p.fillStyle = '#162c2224'
      for (let z = x; z < x + w; z += 3) p.fillRect(z, y, 1, h)
      if (rng() < 0.3) {
        p.fillStyle = '#bbbcb3'
        p.fillRect(x, y, 1, h)
      }
      y += h
    }
    x += w
  }
  for (let i = 0; i < 42000; i++) {
    p.fillStyle = i % 2 ? '#1c47399c' : '#d8c58449'
    p.fillRect(rng() * 2048, rng() * 1024, 1 + rng() * 3, 1 + rng() * 2)
  }
  const map = new T.CanvasTexture(c)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  map.repeat.set(1, 4)
  map.anisotropy = 4
  return map
}
// Soft, irregular patches over districts at several depths. No still frames or skybox.
export function mistTexture(rng) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const p = c.getContext('2d')
  for (let i = 0; i < 95; i++) {
    const x = 35 + rng() * 186,
      y = 62 + (rng() - 0.5) * 48 * (1 - Math.abs(x - 128) / 135),
      r = 8 + rng() * 30
    const g = p.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,254,246,.19)')
    g.addColorStop(1, 'rgba(244,250,255,0)')
    p.fillStyle = g
    p.fillRect(0, 0, 256, 128)
  }
  return new T.CanvasTexture(c)
}
