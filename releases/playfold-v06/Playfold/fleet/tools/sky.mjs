// Build a compact radiance map for the background shader from NASA SVS's galactic EXR.
// Run once on a development machine. Distributed builds include the packed texture.
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
import { FloatType } from 'three'
import { readFileSync, writeFileSync } from 'node:fs'
import { zlibSync } from 'fflate'
const file = readFileSync(process.argv[2]),
  src = new EXRLoader()
    .setDataType(FloatType)
    .parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
const { width: w, height: h, data } = src
const pixels = Buffer.alloc((w * 3 + 1) * h)
for (let y = 0; y < h; ++y) {
  const a = y * (w * 3 + 1) + 1
  for (let x = 0; x < w; ++x) {
    for (let k = 0; k < 3; k++) {
      const value = data[((h - y - 1) * w + x) * 4 + k]
      pixels[a + x * 3 + k] = Math.max(0, Math.min(255, Math.round((255 * Math.log2(1 + value * 34)) / 5.7)))
    }
  }
}
const label = Buffer.alloc(13)
label.writeUInt32BE(w, 0)
label.writeUInt32BE(h, 4)
label[8] = 8
label[9] = 2
function pack(name, bytes) {
  const a = Buffer.alloc(bytes.length + 12)
  a.writeUInt32BE(bytes.length, 0)
  a.write(name, 4)
  a.set(bytes, 8)
  let sum = 0xffffffff
  for (let i = 4; i < bytes.length + 8; i++) {
    sum ^= a[i]
    for (let j = 0; j < 8; j++) sum = (sum >>> 1) ^ (sum & 1 ? 0xedb88320 : 0)
  }
  a.writeUInt32BE((sum ^ 0xffffffff) >>> 0, a.length - 4)
  return a
}
writeFileSync(
  process.argv[3],
  Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pack('IHDR', label),
    pack('IDAT', zlibSync(pixels, { level: 2 })),
    pack('IEND', Buffer.alloc(0)),
  ]),
)
