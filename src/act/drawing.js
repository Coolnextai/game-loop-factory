// One colour/depth pass shared between the optional drawing techniques.
// The camera, held weapon and every cue are still projected in world space.
import * as T from 'three';
import { indexedPalette } from './pixel-art.js';

const vertexShader = `
varying vec2 at;
void main(){ at=uv; gl_Position=vec4(position.xy,0.,1.); }
`;
const fragmentShader = `
uniform sampler2D paint, depthMap, palette;
uniform vec2 texel;
uniform float nearPlane, farPlane, focus, line, sharp;
varying vec2 at;
float z(vec2 p) {
  return nearPlane*farPlane / max(.0001,farPlane-texture2D(depthMap,p).x*(farPlane-nearPlane));
}
#ifdef ENCODED
vec3 ink(vec2 p) { return texture2D(paint,p).rgb; } // the lighting layer hands over display colours
#else
vec3 ink(vec2 p) { return sRGBTransferOETF(texture2D(paint,p)).rgb; }
#endif
float lum(vec3 c){return dot(c,vec3(.26,.61,.13));}
void main() {
  vec2 uv=at;
  vec2 dx=vec2(texel.x,0.),dy=vec2(0.,texel.y);
  float depth=z(uv);
  vec3 c=ink(uv);
  #if !defined(RETRO) && !defined(PIXEL)
    // A picture drawn smaller than the screen is stretched. Bring its edges back, never past what stands beside them.
    if(sharp>0.) {
      vec3 e=ink(uv+dx),w=ink(uv-dx),n=ink(uv+dy),s=ink(uv-dy);
      c=clamp(c+(c-.25*(e+w+n+s))*sharp,min(c,min(min(e,w),min(n,s))),max(c,max(max(e,w),max(n,s))));
    }
    // A line keeps its width on the screen however finely the picture is drawn.
    dx*=line; dy*=line;
  #endif
  #ifdef ORIGINAL
    // The low-poly look has no hand finish. It passes through here only when it is lit (light.js).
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
  #else
    #ifdef BADLANDS
      dx*=1.25;dy*=1.25;
    #endif
    vec3 l=ink(uv-dx),r=ink(uv+dx),t=ink(uv+dy),b=ink(uv-dy);
    float jump=max(abs(z(uv-dx)+z(uv+dx)-2.*depth),abs(z(uv-dy)+z(uv+dy)-2.*depth))/max(depth,.1);
    float edge=length(c-.25*(l+r+t+b));
    // A blade of grass a few pixels wide is a brush mark already. Outlining it turns a meadow into scribble.
    float stout=1.-smoothstep(.02,.05,(min(z(uv-dx*3.),z(uv+dx*3.))-depth)/max(depth,2.));
    float y=lum(c);
    #ifdef INK
      // Keep the foreground line on the nearer side only. Changes of
      // colour within one surface (noise, grass, shadows) are not edges.
      float front=max(max(z(uv-dx),z(uv+dx)),max(z(uv-dy),z(uv+dy)))-depth;
      float fade=1.-smoothstep(10.,45.,depth);
      float silhouette=smoothstep(.025,.095,front/max(depth,2.))*smoothstep(.025,.11,jump);
      float accent=smoothstep(.28,.57,edge)*smoothstep(.01,.07,jump);
      vec3 wash=mix(vec3(.072,.114,.196),vec3(1.02,.99,.914),c);
      c=mix(wash,vec3(lum(wash)*1.03,lum(wash),lum(wash)*.95),.09+.27*(1.-fade));
      c=mix(c,vec3(.046,.069,.13),(.078+.79*fade)*max(silhouette,accent*.38)*stout);
    #elif defined(BADLANDS)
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
      c=mix(plate,vec3(.045,.022,.071),key*(.23+.74*fade));
    #else
      float border=smoothstep(.036,.18,jump)*(1.-smoothstep(9.,27.,depth));
      vec3 lift=mix(vec3(.115,.111,.215),vec3(.98,1.,1.022),c);
      vec3 dye=mix(vec3(lum(lift)),lift,1.105);
      vec3 sun=vec3(1.,.89,.64)*smoothstep(.73,.94,y)*.112;
      c=mix(dye+sun,vec3(.133,.087,.206),border*stout*.46);
    #endif
  #endif
  gl_FragColor=vec4(c,1.);
  gl_FragDepth=texture2D(depthMap,uv).x;
}`;

// Only the indexed style shades once per cell. Use one integer address for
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
export function pictureSize(id, width, height, low = false, scale = 1) {
  const cells = id === 'retro' ? low ? 288 : 360 : id === 'pixel' ? low ? 360 : 450 : 0, tall = Math.max(height, width * .55);
  let k;
  if (cells) { const cell = tall / cells, whole = Math.floor(cell + .25); k = cell <= 1 ? 1 : 1 / (id === 'pixel' && whole >= 2 ? whole : cell); }
  else { const full = low ? id === 'original' ? 900 : 680 : 1600; k = Math.min(1, Math.max(Math.min(tall, full) * scale, Math.min(full, 690)) / tall); }
  return { k, w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
}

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
    nearPlane:{value:0},farPlane:{value:0},focus:{value:0},line:{value:1},sharp:{value:0},
  };
  const shaders = new Map(), quad = new T.Mesh(new T.PlaneGeometry(2,2),null);
  quad.frustumCulled=false;display.add(quad);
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
  function prepare(camera, light) {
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
    compile(display,eye);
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
    draw(id,camera,hero,light=null) {
      const retro=id==='retro', el=renderer.domElement;
      const {k,w,h} = pictureSize(id,el.width,el.height,low,light ? light.target.scale : 1);
      const filter=light ? light.target.filter : T.NearestFilter;
      const encoded=!!light?.target.encoded, look=id+(encoded ? '+' : '');
      if(target.texture.magFilter!==filter || lit!==!!light) {
        lit=!!light; target.dispose();
        Object.assign(target.texture,{magFilter:filter,minFilter:filter});
      }
      target.setSize(w,h);
      if(!shaders.has(look)) shaders.set(look,new T.ShaderMaterial({
        uniforms,vertexShader,fragmentShader,defines:{ [id.toUpperCase()]:1, ...(encoded ? { ENCODED:1 } : {}) },depthWrite:true,depthTest:true,depthFunc:T.AlwaysDepth,
      }));
      quad.material=shaders.get(look);
      uniforms.texel.value.set(1/w,1/h);
      uniforms.nearPlane.value=camera.near;uniforms.farPlane.value=camera.far;
      uniforms.line.value=Math.max(1,h/(id==='badlands' ? 690 : 1000)); uniforms.sharp.value=k<.99 ? Math.min(1.2,(1-k)*2.4) : 0;
      uniforms.focus.value=camera.position.distanceTo(hero.root.position);
      if (retro) uniforms.palette.value ??= indexedPalette();
      if ((warm || light) && prepared !== id+lit) {
        prepared = id+lit;
        prepare(camera, light);
      }
      if (waiting) return;
      const auto = renderer.autoClear, reset = renderer.info.autoReset;
      renderer.info.autoReset = false;
      renderer.info.reset();
      try {
        if (light) light.paint(target,camera);
        else { renderer.setRenderTarget(target); renderer.render(scene,camera); }
        if (retro && (w !== el.width || h !== el.height)) {
          indexed ??= indexedOutput(depth);
          indexed.cells.setSize(w,h);
          indexed.size.set(el.width,el.height);
          renderer.setRenderTarget(indexed.cells);
          renderer.render(display,eye);
          quad.material=indexed.material;
        }
        renderer.setRenderTarget(null);
        renderer.render(display,eye);
        renderer.autoClear = false;
        if (overlays.children.some(m => m.visible)) renderer.render(overlays,camera);
        const { calls, triangles } = renderer.info.render;
        Object.assign(sample, { calls, triangles, width:w, height:h, fine: filter===T.NearestFilter && light ? 1 : k, articulated: hero.root.visible });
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
      quad.geometry.dispose(); target.dispose();uniforms.palette.value?.dispose();
    },
  };
}
