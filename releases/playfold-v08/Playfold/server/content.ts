import { pictureInfo } from '../src/tide/picture.ts'
import { isAudio, assetMime, mediaKinds, type Medium, type Tool } from '../src/tide/media.ts'
import { readMesh } from '../src/tide/mesh.ts'
import { readClip } from '../src/tide/clips.ts'
import { waveInfo } from '../src/tide/wave.ts'
type Protocol = 'images' | 'meshy' | 'gateway'
type Provider = Tool & { model: string; protocol: Protocol; url: string; key: string }
export class ContentError extends Error {}
const deny = (s: string): never => {
  throw new ContentError(s)
}
// Endpoints and credential names are operator configuration, never browser input.
function providers(env: NodeJS.ProcessEnv): Provider[] {
  const out: Provider[] = []
  const imageKey = env.PLAYFOLD_IMAGE_KEY || env.OPENAI_API_KEY
  if (env.PLAYFOLD_IMAGE_MODEL && imageKey)
    out.push({
      kind: 'scene',
      id: 'openai-image',
      label: 'OpenAI · ' + env.PLAYFOLD_IMAGE_MODEL,
      protocol: 'images',
      model: env.PLAYFOLD_IMAGE_MODEL,
      url: 'https://api.openai.com/v1/images/generations',
      key: imageKey,
      remote: true,
    })
  if (env.MESHY_API_KEY)
    out.push({
      kind: 'prop',
      id: 'meshy',
      label: 'Meshy · ' + (env.PLAYFOLD_MESH_MODEL || 'meshy-t2.5'),
      protocol: 'meshy',
      model: env.PLAYFOLD_MESH_MODEL || 'meshy-t2.5',
      url: 'https://api.meshy.ai/openapi/v2/text-to-3d',
      key: env.MESHY_API_KEY,
      remote: true,
    })
  if (env.PLAYFOLD_CONTENT_MODELS) {
    try {
      const rows = JSON.parse(env.PLAYFOLD_CONTENT_MODELS)
      if (!Array.isArray(rows) || rows.length > 12) throw Error()
      for (const r of rows) {
        const url = new URL(r.url)
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
        if (
          (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          !/^custom-[a-z0-9-]{1,30}$/.test(r.id) ||
          typeof r.id !== 'string' ||
          !mediaKinds.includes(r.kind) ||
          !['images', 'gateway'].includes(r.protocol) ||
          (r.protocol === 'images' && r.kind !== 'scene') ||
          !r.label?.trim() ||
          r.label.length > 48 ||
          !r.model?.trim() ||
          r.model.length > 100 ||
          out.some(p => p.id === r.id) ||
          (r.keyEnv && !/^PLAYFOLD_[A-Z0-9_]+_KEY$/.test(r.keyEnv))
        )
          throw Error()
        const key = (r.keyEnv && env[r.keyEnv]) || ''
        if (r.keyEnv && !key) continue
        out.push({
          id: r.id,
          label: r.label,
          kind: r.kind,
          model: r.model,
          protocol: r.protocol,
          url: url.href,
          key,
          remote: true,
        })
      }
    } catch {
      deny('内容模型配置无效，请检查服务端的模型清单。')
    }
  }
  if (out.some(p => p.label.length > 64)) deny('模型名过长，请检查服务端配置。')
  return out
}
export const publicModels = (env = process.env): Tool[] =>
  providers(env).map(({ id, label, kind }) => ({ id, label, kind, remote: true }))
export type AssetResult = { kind: Medium; mime: string; data: string }
const limit = 8400000
async function bytes(response: Response, max: number) {
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) deny('内容服务拒绝访问，请检查服务端密钥。')
    if (response.status === 402 || response.status === 429) deny('模型额度或调用频率已达上限。')
    deny('内容服务返回错误 ' + response.status + '，请检查服务端模型与配额。')
  }
  const reader = response.body?.getReader()
  if (!reader) return deny('模型未返回数据。')
  const result: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      deny('模型输出超过素材大小限制。')
    }
    result.push(value)
  }
  return Buffer.concat(result)
}
function normalize(kind: Medium, buf: Buffer): AssetResult {
  const data = buf.toString('base64')
  if (kind === 'prop') {
    try {
      readMesh(buf)
    } catch {
      deny('请使用内嵌网格的静态 GLB，三角面上限 12,000，大小上限 4.2 MB。')
    }
    return { kind, mime: 'model/gltf-binary', data }
  }
  if (kind !== 'scene') {
    try {
      if (isAudio(kind)) waveInfo(buf, kind)
      else readClip(kind, buf)
    } catch (e) {
      return deny((e as Error).message)
    }
    return { kind, mime: assetMime[kind], data }
  }
  const image = pictureInfo(buf)
  if (!image) return deny('2D 模型须返回 PNG、JPEG 或 WebP，最大 8.4 MB 和 1600 万像素。')
  return { kind, mime: image.mime, data }
}
async function delay(signal: AbortSignal) {
  await new Promise<void>((resolve, reject) => {
    function done() {
      signal.removeEventListener('abort', stop)
      resolve()
    }
    const id = setTimeout(done, 2500)
    function stop() {
      clearTimeout(id)
      reject(signal.reason)
    }
    signal.addEventListener('abort', stop, { once: true })
    if (signal.aborted) stop()
  })
}
export async function requestContent(
  input: { id: string; prompt: string; script?: string },
  signal: AbortSignal,
  env = process.env,
  transport: typeof fetch = fetch,
  wait = delay,
): Promise<AssetResult> {
  if (signal.aborted) return deny('内容请求已取消。')
  const provider = providers(env).find(x => x.id === input?.id)
  if (!provider) return deny('未配置对应的内容模型，请在制作设置中检查。')
  if (typeof input.prompt !== 'string' || !input.prompt.trim() || input.prompt.length > 600)
    deny('请提供 1 至 600 字的素材描述。')
  const { key, kind, model, protocol, url } = provider
  const auth: Record<string, string> = key ? { Authorization: 'Bearer ' + key } : {}
  const prompt = input.prompt.trim()
  if (
    kind === 'voice' &&
    (typeof input.script !== 'string' || !input.script.trim() || input.script.length > 100)
  )
    return deny('配音需要 1 至 100 字的角色台词。')
  async function json(endpoint: string, data?: object) {
    const response = await transport(endpoint, {
      signal,
      redirect: 'error',
      method: data ? 'POST' : 'GET',
      headers: { ...auth, 'Content-Type': 'application/json' },
      ...(data ? { body: JSON.stringify(data) } : {}),
    })
    const body = await bytes(response, protocol === 'meshy' ? 512000 : Math.ceil(limit * 1.36))
    try {
      return JSON.parse(body.toString('utf8'))
    } catch {
      return deny('内容模型未返回有效 JSON。')
    }
  }
  try {
    if (protocol === 'meshy') {
      const task = await json(url, { prompt, ai_model: model, should_texture: false, target_polycount: 2400 })
      const id = task.id || task.result
      if (typeof id !== 'string' || !/^[A-Za-z0-9-]{1,88}$/.test(id))
        return deny('3D 模型未返回有效任务编号。')
      for (let n = 0; n < 96; n++) {
        signal.throwIfAborted()
        await wait(signal)
        const item = await json('https://api.meshy.ai/openapi/v2/tasks/' + id)
        if (['FAILED', 'CANCELED', 'CANCELLED', 'EXPIRED'].includes(item.status))
          return deny('3D 建模未完成，项目保留原版本。')
        if (item.status !== 'SUCCEEDED') continue
        const location = new URL(item.output?.model_urls?.glb || item.model_urls?.glb)
        if (location.origin !== 'https://assets.meshy.ai' || location.username || location.password)
          return deny('模型文件来自未授权的资源地址。')
        // Signed asset links must never receive the provider key or be persisted.
        return normalize(
          kind,
          await bytes(await transport(location.href, { signal, redirect: 'error' }), 4200000),
        )
      }
      return deny('3D 生成等待超时。请核对平台任务，再决定是否重试。')
    }
    const result = await json(
      url,
      protocol === 'images'
        ? { model, prompt, size: '1536x1024', n: 1 }
        : {
            model,
            prompt,
            kind,
            ...(kind === 'voice' ? { script: input.script } : {}),
            format: kind === 'scene' ? 'png' : kind === 'prop' ? 'glb' : isAudio(kind) ? 'wav' : 'json',
          },
    )
    const data = protocol === 'images' ? result?.data?.[0]?.b64_json : result?.base64
    if (typeof data !== 'string' || !/^[a-zA-Z0-9+/]+={0,2}$/.test(data))
      return deny('模型应直接返回 Base64 素材。')
    return normalize(kind, Buffer.from(data, 'base64'))
  } catch (e) {
    if (e instanceof ContentError) throw e
    if (signal.aborted) return deny('内容请求已中止或超时，供应商仍可能计费。')
    return deny('内容服务暂不可用，请检查配置或网络。')
  }
}
