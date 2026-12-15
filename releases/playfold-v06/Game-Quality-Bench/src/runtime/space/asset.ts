// Only decode the bundled, static glTF mesh. Creator uploads are still restricted to images.
export type MeshData = {
  positions: Float32Array
  normals: Float32Array
  uv: Float32Array
  index: Uint32Array
  orm: HTMLImageElement
  normal: HTMLImageElement
}
export const meshData = new WeakMap<HTMLImageElement, MeshData>()
async function bytes(url: string) {
  if (url.startsWith('data:')) {
    const txt = atob(url.slice(url.indexOf(',') + 1))
    const data = new Uint8Array(txt.length)
    for (let i = 0; i < txt.length; i++) data[i] = txt.charCodeAt(i)
    return data.buffer
  }
  const res = await fetch(url)
  if (!res.ok) throw Error('宇航服模型加载失败')
  return res.arrayBuffer()
}
export async function loadSuit(url: string, im: HTMLImageElement) {
  const bin = await bytes(url)
  const v = new DataView(bin)
  if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(4, true) !== 2) throw Error('宇航服格式异常')
  const n = v.getUint32(12, true)
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 20, n)))
  const view = (i: number) => doc.bufferViews[i]
  const offset = (i: number) => 28 + n + (view(i).byteOffset || 0)
  const floats = (i: number) => new Float32Array(bin, offset(i), view(i).byteLength / 4)
  const decode = async (image: HTMLImageElement, id: number) => {
    const path = URL.createObjectURL(
      new Blob([bin.slice(offset(id), offset(id) + view(id).byteLength)], { type: 'image/jpeg' }),
    )
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(Error('无法解码宇航服纹理'))
        image.src = path
      })
      return image
    } finally {
      URL.revokeObjectURL(path)
    }
  }
  const [, orm, normal] = await Promise.all([decode(im, 4), decode(new Image(), 5), decode(new Image(), 6)])
  meshData.set(im, {
    positions: floats(0),
    normals: floats(1),
    uv: floats(2),
    index: new Uint32Array(bin, offset(3), view(3).byteLength / 4),
    orm,
    normal,
  })
  return im
}
