// One colour/depth pass shared between the optional drawing techniques.
// The camera, held weapon and every cue are still projected in world space.
import * as T from 'three';
import { indexedPalette } from './pixel-art.js';

const vertexShader = `
varying vec2 at;
void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }
`;
// What the drawings share. z(p): how far away what is seen at p stands. ink(p): what colour it is.
const hand = `
float lum(vec3 c){return dot(c,vec3(.26,.61,.13));}
float jumpAt(vec2 uv,vec2 dx,vec2 dy,float depth){ return max(abs(z(uv-dx)+z(uv+dx)-2.*depth),abs(z(uv-dy)+z(uv+dy)-2.*depth))/max(depth,.1); }
// A blade of grass a few pixels wide is a brush mark already. Outlining it turns a meadow into scribble.
float stoutAt(vec2 uv,vec2 dx,float depth){ return 1.-smoothstep(.02,.05,(min(z(uv-dx*3.),z(uv+dx*3.))-depth)/max(depth,2.)); }
float edgeAt(vec2 uv,vec2 dx,vec2 dy){ return length(ink(uv)-.25*(ink(uv-dx)+ink(uv+dx)+ink(uv+dy)+ink(uv-dy))); }`;
// The drawings without cells, each as one function of a pixel: c its finished colour, uv where it is, dx and dy a pixel of line to the
// side and up. ink(p) tells what colour is seen at p, near enough to find an edge between two. The lighting layer puts these on while it
// puts the picture together (light.js), and a whole trip over the screen is saved. A new drawing of that kind only needs its line here.
const STROKES = {
  original: `vec3 stroke(vec3 c,vec2 uv,vec2 dx,vec2 dy,float depth){ return c; }`, // the low-poly look has no hand finish: it comes through here only when it is lit
  cel: `vec3 stroke(vec3 c,vec2 uv,vec2 dx,vec2 dy,float depth){
    float border=depth<27.?smoothstep(.036,.18,jumpAt(uv,dx,dy,depth))*(1.-smoothstep(9.,27.,depth)):0.;
    vec3 lift=mix(vec3(.115,.111,.215),vec3(.98,1.,1.022),c), dye=mix(vec3(lum(lift)),lift,1.105), sun=vec3(1.,.89,.64)*smoothstep(.73,.94,lum(c))*.112;
    return mix(dye+sun,vec3(.133,.087,.206),border*(border>0.?stoutAt(uv,dx,depth):0.)*.46); }`,
  ink: `vec3 stroke(vec3 c,vec2 uv,vec2 dx,vec2 dy,float depth){
    float jump=jumpAt(uv,dx,dy,depth), edge=edgeAt(uv,dx,dy), stout=stoutAt(uv,dx,depth);
    // Keep the foreground line on the nearer side only. Changes of
    // colour within one surface (noise, grass, shadows) are not edges.
    float front=max(max(z(uv-dx),z(uv+dx)),max(z(uv-dy),z(uv+dy)))-depth;
    float fade=1.-smoothstep(10.,45.,depth);
    float silhouette=smoothstep(.025,.095,front/max(depth,2.))*smoothstep(.025,.11,jump);
    float accent=smoothstep(.28,.57,edge)*smoothstep(.01,.07,jump);
    vec3 wash=mix(vec3(.072,.114,.196),vec3(1.02,.99,.914),c);
    c=mix(wash,vec3(lum(wash)*1.03,lum(wash),lum(wash)*.95),.09+.27*(1.-fade));
    return mix(c,vec3(.046,.069,.13),(.078+.79*fade)*max(silhouette,accent*.38)*stout); }`,
  badlands: `vec3 stroke(vec3 c,vec2 uv,vec2 dx,vec2 dy,float depth){
    dx*=1.25; dy*=1.25; float jump=jumpAt(uv,dx,dy,depth), edge=edgeAt(uv,dx,dy), stout=stoutAt(uv,dx,depth), y=lum(c);
    // Black keyline, cool flat shadows and sun-baked ochre. Broad
    // colour separations stay inside the silhouette at long range.
    float fade=1.-smoothstep(11.,65.,depth);
    float front=max(max(z(uv-dx),z(uv+dx)),max(z(uv-dy),z(uv+dy)))-depth;
    float key=max(smoothstep(.043,.132,jump)*smoothstep(.0,.03,front/max(depth,2.)),smoothstep(.239,.47,edge)*.82)*stout;
    vec3 base=mix(vec3(y),c,1.09);
    base=clamp(base*.995+vec3(.015,-.016,-.021),0.,1.);
    vec3 plate=mix(base,floor(base*8.+.48)/8.,.54);
    plate+=vec3(.055,.019,.097)*(1.-smoothstep(.05,.42,y));
    plate+=vec3(.042,.016,.005)*smoothstep(.71,.92,y);
    return mix(plate,vec3(.045,.022,.071),key*(.23+.74*fade)); }`,
};
const fragmentShader = `
uniform sampler2D paint, depthMap, palette;
uniform vec2 texel;
uniform float nearPlane, farPlane, focus, line;
varying vec2 at;
float z(vec2 p) {
  return nearPlane*farPlane / max(.0001,farPlane-texture2D(depthMap,p).x*(farPlane-nearPlane));
}
#ifdef ENCODED
vec3 ink(vec2 p) { return texture2D(paint,p).rgb; } // the lighting layer hands over display colours
#else
vec3 ink(vec2 p) { return sRGBTransferOETF(texture2D(paint,p)).rgb; }
#endif
${hand}
#ifdef STROKE
@STROKE@
#endif
void main() {
  vec2 uv=at;
  vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
  float depth=z(uv);
  vec3 c=ink(uv);
  #if !defined(RETRO) && !defined(PIXEL)
    // A line keeps its width on the screen however finely the picture is drawn.
    dx*=line; dy*=line;
  #endif
  #ifdef STROKE
    c=stroke(c,uv,dx,dy,depth);
  #elif defined(RETRO)
    // One-pixel silhouettes at depth discontinuities, not at every grass fleck.
    float edge=max(max(z(uv+dx),z(uv-dx)),max(z(uv+dy),z(uv-dy)))-depth;
    // The same surface must not change swatches as it crosses odd/even cells.
    vec3 rgb=mix(vec3(lum(c)),c,1.16)*1.04+vec3(.01,-.015,.018);
    float contour=smoothstep(max(.29,depth*.05),max(.56,depth*.12),edge);
    rgb=mix(rgb,vec3(.097,.071,.21),contour*mix(.79,.27,smoothstep(6.,44.,depth)));
    vec3 q=floor(clamp(rgb,0.,1.)*31.+.5);
    c=texture2D(palette,(vec2(q.r+q.g*32.,q.b)+.5)/vec2(1024.,32.)).rgb;
  #elif defined(PIXEL)
    // Tilt-shift on the horizon must not spread a distant fighter into
    // its background. Only sample adjacent cells on the same surface.
    vec3 light=vec3(0.);
    for(int i=0;i<4;i++) {
      vec2 off=(i<2?dx:dy)*(i%2==0?1.:-1.);
      vec3 n=ink(uv+off);
      float same=1.-smoothstep(.14,.57,abs(z(uv+off)-depth));
      light+=n*smoothstep(.72,1.,lum(n))*same;
    }
    float falloff=smoothstep(focus+7.,focus+32.,depth);
    c=floor(c*23.+.5)/23.*vec3(1.035,1.022,1.01)+vec3(.023,.012,.046);
    c+=light*vec3(.032,.021,.012)*(1.-.83*falloff);
    c*=1.-.29*dot(uv-.5,uv-.5);
  #endif
  gl_FragColor=vec4(c,1.);
  gl_FragDepth=texture2D(depthMap,uv).x;
}`;

// The last step of every drawing without cells: from the finished picture to the screen. An outline is worked out from a depth
// that has one value a pixel, so it comes out in steps however finely the scene itself was drawn, and so do the edges of a cast
// shadow. Smooth the steps along the edge they belong to (after Lottes, FXAA), then bring back what stretching or smoothing took.
// A picture smaller than the screen is smoothed and stretched in the same go. Colours are display colours by now, which is what the eye compares.
const finish = `
uniform sampler2D sheet, depthMap;
uniform vec2 texel, step_; // a pixel of the picture, a pixel of the screen
uniform float spare, later; // pixels of picture for every pixel of screen; how much larger the page shows the screen's picture
varying vec2 at;
vec3 get(vec2 p){ return texture2D(sheet,p).rgb; }
float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){
  gl_FragDepth=texture2D(depthMap,at).x;
  // Drawn finer than the screen: four looks share out what one pixel covers.
  if(spare>1.){ vec2 o=step_*.25; gl_FragColor=vec4(.25*(get(at+o)+get(at-o)+get(at+vec2(o.x,-o.y))+get(at+vec2(-o.x,o.y))),1.); return; }
  vec3 c=get(at), n=get(at+vec2(0.,texel.y)), s=get(at-vec2(0.,texel.y)), e=get(at+vec2(texel.x,0.)), w=get(at-vec2(texel.x,0.)), least=min(c,min(min(n,s),min(e,w))), most=max(c,max(max(n,s),max(e,w))), mid=.25*(n+s+e+w), o=c;
  float lo=lum(least), hi=lum(most), stretch=spare<.99||later>1.01?1.:0., crisp=mix(.3,2.,stretch);
  if(hi-lo>max(.05,hi*.13)){
    // Where a step runs is asked of whole pixels of the picture, wherever between them this pixel of the screen lies.
    vec2 m=mix(at,(floor(at/texel)+.5)*texel,stretch), to=vec2(0.);
    float lc=lum(get(m)), ln=lum(get(m+vec2(0.,texel.y))), ls=lum(get(m-vec2(0.,texel.y))), le=lum(get(m+vec2(texel.x,0.))), lw=lum(get(m-vec2(texel.x,0.)));
    float range=max(lc,max(max(ln,ls),max(le,lw)))-min(lc,min(min(ln,ls),min(le,lw)));
    float ne=lum(get(m+texel)), sw=lum(get(m-texel)), nw=lum(get(m+vec2(-texel.x,texel.y))), se=lum(get(m+vec2(texel.x,-texel.y)));
    float level=abs(nw+sw-2.*lw)+2.*abs(ln+ls-2.*lc)+abs(ne+se-2.*le), upright=abs(nw+ne-2.*ln)+2.*abs(lw+le-2.*lc)+abs(sw+se-2.*ls);
    bool flat_=level>=upright; float a=flat_?ls:lw, b=flat_?ln:le, ga=abs(a-lc), gb=abs(b-lc), size=flat_?texel.y:texel.x; if(ga>=gb) size=-size;
    float mean=.5*(lc+(ga>=gb?a:b)), grade=.25*max(ga,gb); to=flat_?vec2(0.,size):vec2(size,0.); vec2 along=flat_?vec2(texel.x,0.):vec2(0.,texel.y), r=m+to*.5, u=r-along, v=r+along;
    float du=lum(get(u))-mean, dv=lum(get(v))-mean; bool eu=abs(du)>=grade, ev=abs(dv)>=grade;
    for(int i=0;i<7&&!(eu&&ev);i++){ float k=i<2?1.5:i<5?2.:4.; if(!eu){ u-=along*k; du=lum(get(u))-mean; eu=abs(du)>=grade; } if(!ev){ v+=along*k; dv=lum(get(v))-mean; ev=abs(dv)>=grade; } }
    float lu=flat_?at.x-u.x:at.y-u.y, lv=flat_?v.x-at.x:v.y-at.y; bool nearer=lu<lv; bool wrong=((nearer?du:dv)<0.)==(lc<mean);
    float off=wrong?0.:.5-min(lu,lv)/(lu+lv), sub=smoothstep(0.,1.,abs((2.*(ln+ls+le+lw)+ne+nw+se+sw)/12.-lc)/max(range,.001));
    o=get(at+to*max(off,sub*sub*.5)); crisp=mix(.12,1.4,stretch);
  }
  gl_FragColor=vec4(clamp(o+(o-mid)*crisp,least,most),1.);
}`;

// A drawing in cells shades once per cell. Use one integer address for
// its colour and the depth tested by native labels, even at e.g. 2.5x scale.
function indexedOutput(depth) {
  const cells = new T.WebGLRenderTarget(1,1,{
    depthBuffer:false, magFilter:T.NearestFilter, minFilter:T.NearestFilter,
  });
  const size = new T.Vector2();
  const material = new T.ShaderMaterial({
    uniforms:{ colours:{value:cells.texture}, depths:{value:depth}, outputSize:{value:size} },
    depthFunc:T.AlwaysDepth, vertexShader,
    fragmentShader:`
      uniform sampler2D colours, depths;
      uniform vec2 outputSize;
      void main() {
        ivec2 cell=ivec2(gl_FragCoord.xy*vec2(textureSize(colours,0))/outputSize);
        gl_FragColor=texelFetch(colours,cell,0);
        gl_FragDepth=texelFetch(depths,cell,0).x;
      }`,
  });
  return { cells, material, size };
}

// How many pixels a drawing is painted with. A smooth one gets every pixel the screen has, up to a large laptop's; it was
// once held to 1120 lines, and on a dense screen every drawing came out soft. scale: what a slow device gives up, never
// below the lines that read clearly. Cells are whole screen pixels, or some come out wider than their neighbours.
// most: pixels of picture for every pixel of screen. A phone's screen is finer than its card can fill, so its picture is drawn at
// two to a point and stretched with care; a card with time to spare draws more than the screen shows (light.js), and that is
// what makes thin lines and leaves come out clean.
export function pictureSize(id, width, height, low = false, scale = 1, most = 1) {
  const cells = id === 'retro' ? low ? 288 : 360 : id === 'pixel' ? low ? 360 : 450 : 0, tall = Math.max(height, width * .55);
  let k;
  if (cells) { const cell = tall / cells, whole = Math.floor(cell + .25); k = cell <= 1 ? 1 : 1 / (id === 'pixel' && whole >= 2 ? whole : cell); }
  else { const full = low ? id === 'original' ? 900 : 680 : most > 1 ? 2160 : 1600; k = Math.min(Math.max(1, most), Math.max(Math.min(tall * most, full) * scale, Math.min(full, 690)) / tall); }
  return { k, w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
}

/** Drawn in cells of whole pixels, with hard edges. */
export const celled = id => /^(retro|pixel)/.test(id);

export function drawingPass(renderer, scene, low, foes, worldText, warm = false) {
  // Keep the one-quad bars at native pixel resolution, including the fill and border.
  const overlays = new T.Scene();
  // Copy scene depth in the resolve pass so native text still hides behind geometry.
  overlays.add(worldText);
  for (const f of foes) overlays.add(f.bar.mesh);
  const sample = {};
  const depth = new T.DepthTexture(1,1,T.UnsignedIntType);
  const target = new T.WebGLRenderTarget(1,1,{depthTexture:depth,magFilter:T.NearestFilter,minFilter:T.NearestFilter});
  const display = new T.Scene(), eye = new T.OrthographicCamera(-1,1,1,-1,0,1);
  const uniforms = {
    palette:{value:null},paint:{value:target.texture},depthMap:{value:depth},texel:{value:new T.Vector2()},
    nearPlane:{value:0},farPlane:{value:0},focus:{value:0},line:{value:1},
  };
  const shaders = new Map(), quad = new T.Mesh(new T.PlaneGeometry(2,2),null);
  quad.frustumCulled=false;display.add(quad);
  const sheet = new T.WebGLRenderTarget(1,1,{depthBuffer:false,magFilter:T.LinearFilter,minFilter:T.LinearFilter});
  const last = new T.Scene(), ends = {sheet:{value:sheet.texture},depthMap:{value:depth},texel:uniforms.texel,step_:{value:new T.Vector2()},spare:{value:1},later:{value:1}};
  const page = new T.Mesh(quad.geometry,new T.ShaderMaterial({uniforms:ends,vertexShader,fragmentShader:finish,depthFunc:T.AlwaysDepth}));
  page.frustumCulled=false;last.add(page);
  let indexed, prepared, waiting = false, lit = false;
  const variants = new T.Group();
  if (warm) {
    // Selection rings, the translucent build ghost and the fading roofs.
    // Retain the programs while their real meshes come and go between zones.
    // The projected area has positions only. The selection ring also has normals.
    for (const geometry of [new T.BufferGeometry(),new T.RingGeometry(0.8,1,3)]) {
      variants.add(new T.Mesh(geometry,new T.MeshBasicMaterial({transparent:true,side:T.DoubleSide})));
    }
    // Translucent shields appear only when a fighter raises them.
    const dot = new T.DataTexture(new Uint8Array(4).fill(255),1,1), plane = new T.PlaneGeometry();
    const {DoubleSide} = T, clear = {transparent:true,depthWrite:false};
    for (const spec of [{transparent:true,vertexColors:true},{...clear},{...clear,side:DoubleSide},{...clear,vertexColors:true,side:DoubleSide},
      {...clear,map:dot},{...clear,map:dot,side:DoubleSide},{...clear,blending:T.AdditiveBlending},{...clear,blending:T.AdditiveBlending,side:DoubleSide},{},{vertexColors:true}]) {
      // Shots, stones, rings of dust, marks and light: gone again in a second, and never there when the game starts.
      variants.add(new T.Mesh(plane,new T.MeshBasicMaterial(spec)));
    }
    for (const spec of [{transparent:true,vertexColors:true},{transparent:true},{vertexColors:true},{}]) variants.add(new T.Mesh(plane,new T.MeshLambertMaterial(spec)));
    // The name over a companion or a resident is lettering: it is drawn over the picture, without the light.
    const name = new T.Sprite(new T.SpriteMaterial({map:dot,depthWrite:false}));
    name.visible = false; overlays.add(name);
  }
  function prepare(camera, light, worn) {
    // The light changes every program it touches: what is only being prepared has to wear it too.
    light?.clothe?.(variants);
    // Batch links before the first expensive draw, with the actual scene
    // lighting, output colour space, overlays and postprocess target.
    const jobs = [], parallel = renderer.extensions.has('KHR_parallel_shader_compile');
    const compile = (...args) => {
      if (parallel) jobs.push(renderer.compileAsync(...args));
      else renderer.compile(...args);
    };
    const ready = () => {
      // Three defers uniform and attribute discovery until first bind. Do
      // that here, before a query could wait on a full world frame.
      for (const p of renderer.info.programs) {
        p.getUniforms?.();
        p.getAttributes?.();
      }
      waiting = false;
    };
    renderer.setRenderTarget(target);
    try {
      compile(scene,camera);
      compile(variants,camera,scene);
    } finally { renderer.setRenderTarget(null); }
    if (celled(prepared)) compile(display,eye);
    else {
      renderer.setRenderTarget(sheet);
      try { compile(worn ? light.wearing(worn) : display,eye); } finally { renderer.setRenderTarget(null); }
      compile(last,eye);
    }
    compile(overlays,camera);
    if (!parallel) ready();
    else {
      waiting = true;
      Promise.all(jobs).then(ready, () => { waiting = false; });
    }
    sample.parallel = parallel;
    sample.prepared = renderer.info.programs.length;
  }

  return {
    sample,
    add(actor) { overlays.add(actor.bar.mesh); },
    /** later: how much larger the page shows the canvas. What that takes from the lines is given back beforehand. */
    draw(id,camera,hero,light=null,later=1) {
      const retro=id==='retro', el=renderer.domElement;
      const ratio=renderer.getPixelRatio(), usual=Math.min(1,2/ratio), most=light?.target.spare ? Math.max(1,1.5/ratio) : usual;
      const {k,w,h} = pictureSize(id,el.width,el.height,low,light ? light.target.scale : 1,most), smooth=!celled(id);
      const filter=light ? light.target.filter : T.NearestFilter;
      const encoded=!!light?.target.encoded;
      const worn=encoded && STROKES[id] && light.wearing ? { id, text:hand+STROKES[id] } : null, look=id+(encoded ? '+' : '');
      if(target.texture.magFilter!==filter || lit!==!!light) {
        lit=!!light; target.dispose();
        Object.assign(target.texture,{magFilter:filter,minFilter:filter});
      }
      target.setSize(w,h);
      if(!worn && !shaders.has(look)) shaders.set(look,new T.ShaderMaterial({
        uniforms,vertexShader,fragmentShader:fragmentShader.replace('@STROKE@',STROKES[id]||''),defines:{ [id.toUpperCase()]:1, ...(STROKES[id] ? { STROKE:1 } : {}), ...(encoded ? { ENCODED:1 } : {}) },depthWrite:true,depthTest:true,depthFunc:T.AlwaysDepth,
      }));
      if(!worn) quad.material=shaders.get(look);
      uniforms.texel.value.set(1/w,1/h);
      uniforms.nearPlane.value=camera.near;uniforms.farPlane.value=camera.far;
      uniforms.line.value=Math.max(1,h/(id==='badlands' ? 690 : 1000));
      if(smooth){ sheet.setSize(w,h); ends.step_.value.set(1/el.width,1/el.height); ends.spare.value=k; ends.later.value=later; if(worn) worn.line=uniforms.line.value; }
      uniforms.focus.value=camera.position.distanceTo(hero.root.position);
      if (retro) uniforms.palette.value ??= indexedPalette();
      if ((warm || light) && prepared !== look+lit) {
        prepared = look+lit;
        prepare(camera, light, worn);
      }
      if (waiting) return;
      const auto = renderer.autoClear, reset = renderer.info.autoReset;
      renderer.info.autoReset = false;
      renderer.info.reset();
      try {
        if (light) ends.depthMap.value=light.paint(worn ? sheet : target,camera,worn) || depth;
        else { renderer.setRenderTarget(target); renderer.render(scene,camera); }
        // A cell is worked out once, not again for each of the four or nine pixels of the screen it covers.
        if (!smooth && (w !== el.width || h !== el.height)) {
          indexed ??= indexedOutput(depth);
          indexed.cells.setSize(w,h);
          indexed.size.set(el.width,el.height);
          renderer.setRenderTarget(indexed.cells);
          renderer.render(display,eye);
          quad.material=indexed.material;
        }
        if (smooth && !worn) { renderer.setRenderTarget(sheet); renderer.render(display,eye); }
        renderer.setRenderTarget(null);
        renderer.render(smooth ? last : display,eye);
        renderer.autoClear = false;
        if (overlays.children.some(m => m.visible)) renderer.render(overlays,camera);
        const { calls, triangles } = renderer.info.render;
        Object.assign(sample, { calls, triangles, width:w, height:h, fine: !smooth ? 1 : Math.min(1,k/pictureSize(id,el.width,el.height,low,1,usual).k), articulated: hero.root.visible });
      } finally {
        renderer.autoClear = auto;
        renderer.info.autoReset = reset;
        renderer.setRenderTarget(null);
      }
    },
    release() {
      scene.add(worldText);
      for (const f of foes) scene.add(f.bar.mesh);
      for (const material of shaders.values()) material.dispose();
      indexed?.cells.dispose(); indexed?.material.dispose();
      for (const m of variants.children) { m.geometry.dispose(); m.material.dispose(); }
      quad.geometry.dispose(); page.material.dispose(); sheet.dispose(); target.dispose();uniforms.palette.value?.dispose();
    },
  };
}
