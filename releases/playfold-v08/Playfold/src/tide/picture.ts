// Inspect dimensions before creating an Image. Only still rasters go into a project.
export function pictureInfo(buf: Uint8Array) {
  const len = buf.length
  function sized(mime: string, width: number, height: number) {
    if (width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 16777216)
      return { mime, width, height }
  }
  if (len < 64 || len > 8400000) return
  const bytes = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  const match = (i: number, token: string) => [...token].every((c, j) => buf[i + j] === c.charCodeAt(0))
  if (match(0, '\x89PNG\r\n\x1a\n') && match(12, 'IHDR')) {
    return sized('image/png', bytes.getUint32(16), bytes.getUint32(20))
  }
  if (match(0, 'RIFF') && match(8, 'WEBP')) {
    if (match(12, 'VP8 ') && match(23, '\x9d\x01\x2a'))
      return sized('image/webp', bytes.getUint16(26, true) & 16383, bytes.getUint16(28, true) & 16383)
    if (match(12, 'VP8L') && buf[20] === 47) {
      const dims = bytes.getUint32(21, true)
      return sized('image/webp', (dims & 16383) + 1, ((dims >>> 14) & 16383) + 1)
    }
    if (match(12, 'VP8X') && !(buf[20] & 2)) {
      const u24 = (k: number) => buf[k] + buf[k + 1] * 256 + buf[k + 2] * 65536
      return sized('image/webp', u24(24) + 1, u24(27) + 1)
    }
    return
  }
  if (!match(0, '\xff\xd8\xff') || !match(len - 2, '\xff\xd9')) return
  for (let p = 2; p + 9 < len; ) {
    if (buf[p] !== 255) return
    while (p < len && buf[p] === 255) p++
    if (p + 8 >= len) return
    const marker = buf[p++],
      size = bytes.getUint16(p)
    if (size < 2 || p + size > len || marker === 218 || marker === 217) return
    if (marker === 192 || marker === 193 || marker === 194) {
      if (size < 8) return
      return sized('image/jpeg', bytes.getUint16(p + 5), bytes.getUint16(p + 3))
    }
    p += size
  }
}
