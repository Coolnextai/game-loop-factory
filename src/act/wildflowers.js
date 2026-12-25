// Paint five cutouts once per page. A camera-facing ribbon per tuft rather than a mesh per leaf.
// Only short foliage in the playable field. Tall firs grow beyond the edge or on very steep faces.
import * as T from 'three';

let atlas;
function brushes(rnd) {
  const canvas = document.createElement('canvas');
  const k = 256;
  canvas.width = k * 5; canvas.height = k;
  const c = canvas.getContext('2d');
  function leaf(x, y, dx, dy, r, hue) {
    c.fillStyle = hue; c.beginPath();
    c.moveTo(x - r, y); c.quadraticCurveTo(x + dx * 0.48 - r, y + dy * 0.76, x + dx, y + dy);
    c.quadraticCurveTo(x + dx * 0.48 + r * 1.17, y + dy * 0.36, x + r, y); c.fill();
  }
  function ellipse(x, y, w, h, a, hex) {
    c.fillStyle = hex; c.beginPath(); c.ellipse(x, y, w, h, a, 0, Math.PI * 2); c.fill();
  }
  for (let tile = 0; tile < 4; tile++) {
    const reed = tile === 3;
    for (let j = 0; j < 26; j++) {
      const x = 53 + rnd() * 136, dx = (x - 128) * 0.39 + rnd() * 54 - 27;
      const h = (1 - Math.abs(x - 128) * 0.005) * (86 + rnd() * (reed ? 146 : 94));
      const gradient = c.createLinearGradient(0, 253, 0, 253 - h);
      gradient.addColorStop(0, reed ? '#165e5a' : '#358040');
      gradient.addColorStop(0.64, reed ? '#549632' : j % 2 ? '#9ecb39' : '#88bc37');
      gradient.addColorStop(1, reed ? '#d0df4a' : j % 2 ? '#ffef71' : '#bef44a');
      leaf(x, 255, dx, -h, 5 + rnd() * 7, gradient);
    }
    if (reed) for (const x of [86, 142, 166]) {
      const y = 31 + rnd() * 74;
      c.fillStyle = '#65852c'; c.fillRect(x, y, 4, 226 - y);
      ellipse(x, y, 7, 28, 0, '#974129'); ellipse(x - 2, y - 5, 2, 17, 0, '#e58c39');
    }
    if (tile === 1 || tile === 2) for (let j = 0; j < 5; j++) {
      const x = 46 + j * 39 + 13 * rnd(), y = 36 + (j % 2) * 69 + rnd() * 37;
      leaf(x - 5, 230, 6, y - 232, 3, '#467b19');
      for (let n = 0; n < 5; n++) {
        const a = n * Math.PI * 0.4;
        ellipse(x + Math.cos(a) * 13, y + Math.sin(a) * 12, 13, 9, a, tile === 1 ? '#fffee9' : j % 2 ? '#ff8a2a' : '#ffd125');
      }
      ellipse(x, y, 10, 9, 0, tile === 1 ? '#ffc031' : '#e3451f');
    }
    c.translate(k, 0);
  }
  c.fillStyle = '#123f49'; c.fillRect(120, 46, 16, 210);
  for (let j = 0; j < 9; j++) {
    const y = 148 - j * 18, len = 115 - j * 11;
    for (const side of [-1, 1]) {
      const ink = ['#123a45', '#174c50', '#206556', '#31845e'][Math.floor(j / 2.51)];
      for (let i = 0; i < 15; i++) {
        const dx = (0.22 + i * 0.052) * len * side;
        leaf(128 + dx * 0.38, y + 4 * rnd(), dx * 0.64, 34 + rnd() * 33, 4 + len * 0.11, ink);
      }
      c.fillStyle = ink; c.beginPath();
      c.moveTo(128, y - 9); c.lineTo(128 + len * side, y + 45); c.lineTo(128, y + 66); c.fill();
    }
  }
  const texture = new T.CanvasTexture(canvas);
  texture.premultiplyAlpha = true;
  return texture;
}

export function scatter(entry, t, { shade, map, area, shore }, low, lighting) {
  let seed = 8001;
  const rnd = () => ((seed = Math.imul(48271, seed) >>> 0) / 4294967296);
  if (!atlas) { atlas = brushes(rnd); seed = 8001; }
  const w = (t.nx - 1) * t.cell, d = (t.nz - 1) * t.cell;
  const inst = [], stones = [], obj = new T.Object3D();
  const count = Math.min(low ? 6000 : 15000, Math.round(w * d * (low ? 1.4 : 3.9)));
  for (let i = 0; i < count; i++) {
    const x = t.x0 + rnd() * w, z = t.z0 + rnd() * d, y = t.heightAt(x, z);
    const lake = shore(x, z);
    if (lake && y < lake.max[1] - 0.095) continue;
    const wet = lake && Math.abs(y - lake.max[1]) < 0.19;
    const patch = Math.sin(x * 1.63 + z * 1.26) + Math.cos(z * 2.07 - x * 0.51) + Math.cos(x * 2.63 - z * 2.38) * 0.57;
    const paint = t.paintAt(x, z);
    const path = paint.path > 0.36 || paint.stone > 0.25;
    if (rnd() < (wet ? 0.26 : path ? 0.047 : 0.018)) {
      const r = wet ? 0.125 + rnd() * 0.336 : path ? 0.047 + rnd() * 0.112 : 0.09 + rnd() * 0.153;
      obj.position.set(x, y - r * 0.017, z);
      obj.rotation.set(0, 6.28 * rnd(), 0);
      obj.scale.set(r * 1.24, r * (path ? 0.144 : 0.53 + rnd() * 0.37), r); obj.updateMatrix();
      stones.push([obj.matrix.clone(), path ? '#ffd99d' : wet ? '#849689' : '#889765']);
      shade(x, z, 1.58 * r, 1.38 * r, path ? 0.24 : 0.78);
    }
    if (path || (!wet && patch < -1.31)) continue;
    const tile = wet && patch > 0.48 ? 3 : patch > 0.56 && rnd() < 0.56 ? Math.sin(x * 0.75 + z) > 0 ? 2 : 1 : 0;
    const h = tile === 3 ? 0.45 + rnd() * 0.37 : 0.22 + rnd() * 0.28;
    inst.push(x, y - h * 0.16, z, tile, h * (1.72 + 0.88 * rnd()), h, rnd());
  }
  // Depth layers in the distance rotate with the eye, never with the map's compass.
  for (let i = 0; i < (low ? 1650 : 2850); i++) {
    const x = t.x0 + w * rnd(), z = t.z0 + d * rnd(), y = t.heightAt(x, z);
    const edge = Math.min(x - t.x0, z - t.z0, t.x0 + w - x, t.z0 + d - z);
    if (edge > Math.min(w, d) * 0.18 || shore(x, z) || t.paintAt(x, z).path > 0.08) continue;
    if (edge > 1.2 && Math.abs(t.heightAt(x + 0.92, z) - y) < 0.86 && Math.abs(t.heightAt(x, z + 0.92) - y) < 0.86) continue;
    const h = 3.4 + 4.9 * rnd();
    inst.push(x, y - h * 0.365, z, 4, h * (0.57 + 0.23 * rnd()), h, rnd());
  }
  if (stones.length) {
    const rocks = new T.InstancedMesh(new T.IcosahedronGeometry(), new T.MeshLambertMaterial({ flatShading: true }), stones.length);
    stones.forEach(([m, c], i) => { rocks.setMatrixAt(i, m); rocks.setColorAt(i, new T.Color(c)); });
    entry.root.add(rocks);
  }
  const plane = new T.PlaneGeometry(1, 1);
  const geo = new T.InstancedBufferGeometry().copy(plane);
  const items = new T.InstancedInterleavedBuffer(new Float32Array(inst), 7);
  geo.setAttribute('site', new T.InterleavedBufferAttribute(items, 4, 0));
  geo.setAttribute('size', new T.InterleavedBufferAttribute(items, 3, 4));
  geo.instanceCount = inst.length / 7;
  items.setUsage(T.DynamicDrawUsage);
  (entry.flowerBeds ??= []).push({ items, geo, map, shade });
  const material = new T.ShaderMaterial({
    uniforms: { time: entry.time, watch: entry.watch, atlas: { value: atlas }, stamps: { value: map }, area: { value: area } },
    defines: entry.edition === 'lunar' ? { LUNAR: 1 } : {},
    side: T.DoubleSide,
    vertexShader: `
      uniform float time;
      uniform sampler2D stamps;
      uniform vec4 area;
      attribute vec4 site;
      attribute vec3 size;
      varying vec2 vUv;
      varying vec3 tint;
      varying float blend;
      varying float fog;
      void main(){
        // A negative tile encodes the old flower and how much of it the mesh replaces.
        float tile=abs(site.w);
        float bloom=site.w<0.?2.*fract(tile):0.;
        vUv=vec2((floor(tile)+uv.x)*.2,uv.y);
        blend=bloom;
        float d=distance(site.xyz,cameraPosition);
        float farTree=step(3.5,site.w);
        float k=mix(1.-smoothstep(16.,28.,d),smoothstep(5.,13.,d),farTree);
        float gust=sin(time*1.44+site.x*.91+site.z*1.08+size.z*.82)*.13;
        vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
        vec3 p=site.xyz+right*(position.x*size.x+gust*size.y*uv.y*uv.y*(1.-.89*farTree))*k;
        p.y+=uv.y*size.y*k;
        float occ=texture2D(stamps,(site.xz-area.xy)*area.zw).r;
        tint=mix(vec3(1.),vec3(.41,.57,.79),occ)*(.83+.24*size.z);
        fog=mix(smoothstep(10.,75.,d)*.83,smoothstep(11.,72.,d)*.8+.23*smoothstep(1.,9.,site.y),farTree);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    // The last atlas cell is a distant fir. Shade its haze with the
    // ground's clock before converting to the drawing pass's colour space.
    fragmentShader: (lighting?.hourColor || '') + `
      varying vec2 vUv;
      varying vec3 tint;
      varying float fog;
      varying float blend;
      uniform sampler2D atlas;
      void main(){
        vec4 leaf=texture2D(atlas,vUv);
        if(blend>0.) leaf=mix(leaf,texture2D(atlas,vec2(fract(vUv.x*5.)*.2,vUv.y)),blend);
        if(leaf.a<.48 || (vUv.x<.8 && vUv.y<.105+.14*abs(fract(vUv.x*5.)-.5))) discard;
        if(vUv.x<.8) leaf.rgb=mix(leaf.rgb,leaf.a*vec3(.51,.716,.257),1.-smoothstep(.1,.37,vUv.y));
        vec3 col=leaf.rgb/leaf.a*tint;
        #ifdef LIT
          // Plain grass sits in the meadow it grows from. Only the blossoms should catch the eye.
          if(vUv.x<.2) col*=vec3(.62,.84,.78);
        #endif
        #ifdef LUNAR
          float petals=smoothstep(.6,.91,col.r)*step(col.g,.97);
          col=mix(col*vec3(.23,.55,.72)+vec3(.022,.038,.14),vec3(.94,.74,1.),petals);
          col=mix(col,vec3(.39,.37,.66),min(fog,1.));
        #else
          col=mix(col,vec3(.60,.823,.936),min(fog,1.));
        #endif
        gl_FragColor=vec4(${lighting ? 'atHour(col)' : 'col'},1.);
        ${lighting?.linear ? 'gl_FragColor=sRGBTransferEOTF(gl_FragColor);' : ''}
      }`,
  });
  const plants = new T.Mesh(geo, material); plants.frustumCulled = false;
  entry.root.add(plants);
}
