import * as T from 'three'

// Voxelize each original section as it is lofted. A single 3D texture contains
// the three hull classes and the contact craft in separate colour channels.
// The mip chain supplies compact local cones for contact shade, even in the
// probe reflection. It is shared by every instance, independent of camera size.
const W = 96,
  H = 48,
  D = 192,
  S = 16
export function hullVolume() {
  const data = new Uint8Array(W * H * D * 4)
  const map = new T.Data3DTexture(data, W, H, D)
  map.type = T.UnsignedByteType
  map.format = T.RGBAFormat
  map.unpackAlignment = 1
  map.generateMipmaps = true
  map.minFilter = T.LinearMipMapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
export function addSection(map, slot, a, b) {
  const z1 = a[0][2] * S + D * 0.5,
    z2 = b[0][2] * S + D * 0.5
  if (z1 >= z2) return
  const pixels = map.image.data
  const verts = a.length
  const pts = new Float32Array(2 * verts)
  // Scan-convert a convex polygon at the centre of each occupied slab.
  for (let z = Math.max(0, Math.floor(z1)); z < z2 && z < D; z++) {
    const front = Math.max(z1, z),
      back = Math.min(z2, z + 1)
    const t = ((front + back) * 0.5 - z1) / (z2 - z1)
    let lo = H,
      hi = 0
    for (let i = 0; i < verts; i++) {
      pts[2 * i] = W * 0.5 + S * (a[i][0] + (b[i][0] - a[i][0]) * t)
      const y = (pts[2 * i + 1] = H * 0.5 + S * (a[i][1] + (b[i][1] - a[i][1]) * t))
      if (y < lo) lo = y
      if (y > hi) hi = y
    }
    for (let y = Math.max(0, Math.floor(lo)); y < hi && y < H; y++) {
      const top = Math.min(y + 1, hi),
        bottom = Math.max(y, lo)
      const v = (top + bottom) * 0.5
      let min = W,
        max = 0
      for (let j = 0, i = 2 * verts - 2; j < pts.length; i = j, j += 2) {
        const p = pts[i + 1],
          q = pts[j + 1]
        if (v >= p === v >= q) continue
        const x = pts[i] + ((pts[j] - pts[i]) * (v - p)) / (q - p)
        if (x < min) min = x
        if (x > max) max = x
      }
      const base = (z * H + y) * W * 4 + slot
      const k = 255 * (back - front) * (top - bottom)
      for (let x = Math.max(0, Math.floor(min)); x < max && x < W; x++) {
        const cell = base + x * 4
        const percentage = Math.round(k * (Math.min(max, x + 1) - Math.max(min, x)))
        if (percentage > pixels[cell]) pixels[cell] = percentage
      }
    }
  }
}

export const armorSurface = `
uniform highp sampler3D hullGrid;
float materialAt(vec3 point,int channel,float mip){
   return textureLod(hullGrid,point/vec3(6.,3.,12.)+.5,mip)[channel];
}
float occlusion(vec3 p,vec3 axis,vec3 key,int slot){
   float a=materialAt(p+axis*.073,slot,.42);
   float b=materialAt(p+axis*.148,slot,1.48);
   float c=materialAt(p+axis*.286,slot,2.62);
   float light=clamp(dot(axis,key),0.,1.);
   float e=materialAt(p+axis*.059+key*.142,slot,.69);
   float f=materialAt(p+axis*.088+key*.372,slot,1.65);
   float shadow=(.32*a+.69*b+.69*c)+light*max(e*.54,f*.44);
   return max(.22,1.-shadow);
}
float patina(vec2 p){
   vec3 a=fract(vec3(p.xyx)*vec3(.1072,.0999,.1061));
   a+=dot(a,a.yzx+43.17);
   return fract((a.x+a.y)*a.z);
}
// Map to the dominant original plane. Wear, seams and stencils are anchored
// to the metal and stay put as the ship rotates. Attenuate subpixel features.
vec2 deck(vec3 p,vec3 axis) {
   vec3 n=abs(axis);
   return n.z>.73?p.xy:n.y>n.x?p.zx:p.zy;
}
vec3 enamel(vec2 uv,float footprint,vec3 base,float gain){
   vec2 cell=uv*vec2(3.65,8.64);
   cell.x+=floor(cell.y)*.347;
   vec2 id=floor(cell);
   float a=patina(id);
   vec2 pt=fract(cell);
   vec2 d=min(pt,1.-pt);
   float cut=min(d.x*1.68,d.y);
   float AA=clamp(footprint*4.85,.001,.19);
   float line=1.-smoothstep(.018-AA,.018+AA,cut);
   float border=1.-smoothstep(.011,.025+AA,abs(cut-.036));
   float row=patina(floor(uv*vec2(22.,75.)));
   float trace=patina(floor(uv*vec2(2.,224.)));
   float fine=1.-smoothstep(.006,.026,footprint);
   float pad=smoothstep(.07,.095,d.y)*smoothstep(.03,.052,d.x);
   float sub=step(.67,a)*(.28+.72*patina(id+16.));
   float grooves=1.-smoothstep(.07,.11+AA,abs(fract(pt.x*8.)-.5));
   float score=1.-smoothstep(.01,.05+AA,abs(pt.y-.52));
   float linework=(.103*(trace-.5)+.152*(row-.5)-.112*score-grooves*.42*pad*sub);
   float wear=1.+gain*(.35*(a-.49)-.54*line+.14*border+linework*fine);
   return base*max(wear,.23);
}
`
