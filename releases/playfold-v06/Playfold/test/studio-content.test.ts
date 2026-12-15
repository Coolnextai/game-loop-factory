import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { requestContent, publicModels } from '../server/content.ts'
import { pictureInfo } from '../src/tide/picture.ts'
import { localMesh, readMesh } from '../src/tide/mesh.ts'
import { assetsFor, encodeBytes, makeAsset, validateMedia, installMedia } from '../src/tide/media.ts'
import { materialChange, requestedMedia, pickTool } from '../src/pipeline/materials.ts'
import { requestFrom, commissioned } from '../src/pipeline/producer.ts'
import { checkLine, importLine, portable } from '../src/pipeline/check.ts'
import { produce, restore, complete, block } from '../src/pipeline/line.ts'
import { packHtml } from '../src/tide/package.ts'
import { images } from '../src/tide/art.ts'
const signal = new AbortController().signal
const wait = async () => {}
const glb = localMesh('prism', 7)
const json = (v: unknown) => Response.json(v)
const webp = readFileSync('public/assets/bellsun.webp')
const scene = webp.toString('base64')
const key = 'fixture-key'
const env = { PLAYFOLD_IMAGE_MODEL: 'fixture-image', PLAYFOLD_IMAGE_KEY: key, MESHY_API_KEY: key }
test('provider directory has no keys or URLs and accepts only operator-selected models', async () => {
  const list = publicModels(env)
  assert.deepEqual(
    list.map(x => x.id),
    ['openai-image', 'meshy'],
  )
  assert(!JSON.stringify(list).includes(key))
  assert.deepEqual(publicModels({}), [])
  assert.throws(() => publicModels({ PLAYFOLD_CONTENT_MODELS: '{}' }))
  const custom = {
    kind: 'prop',
    label: 'fixture',
    model: 'mesh',
    protocol: 'gateway',
    keyEnv: 'PLAYFOLD_TEST_KEY',
    id: 'custom-a',
    url: 'http://127.0.0.1:3909/asset',
  }
  const mocked = { PLAYFOLD_CONTENT_MODELS: JSON.stringify([custom]), PLAYFOLD_TEST_KEY: key }
  assert.equal(publicModels(mocked).length, 1)
  assert.equal(publicModels({ ...mocked, PLAYFOLD_TEST_KEY: '' }).length, 0)
  for (const patch of [
    { url: 'file:///tmp/test' },
    { url: 'http://example.test' },
    { url: 'https://example.test/p?auth=x' },
    { keyEnv: 'HOME' },
    { protocol: 'images' },
    { id: 'meshy' },
  ])
    assert.throws(() => publicModels({ PLAYFOLD_CONTENT_MODELS: JSON.stringify([{ ...custom, ...patch }]) }))
  let captured: unknown
  const result = await requestContent(
    { id: 'custom-a', prompt: '棱晶' },
    signal,
    mocked,
    async (url, opt) => {
      captured = [
        url,
        JSON.parse(String(opt?.body)),
        new Headers(opt?.headers).get('Authorization'),
        opt?.redirect,
      ]
      return json({ base64: encodeBytes(glb) })
    },
  )
  assert.deepEqual(captured, [
    custom.url,
    { kind: 'prop', prompt: '棱晶', model: 'mesh', format: 'glb' },
    'Bearer ' + key,
    'error',
  ])
  assert.equal(result.mime, 'model/gltf-binary')
  assert.equal(result.data, encodeBytes(glb))
})
test('images response is bounded and carries a real raster; invalid requests never reach transport', async () => {
  const request = { id: 'openai-image', prompt: '远处的云海' }
  let calls = 0
  const f: typeof fetch = async (url, opts) => {
    calls++
    assert.equal(url, 'https://api.openai.com/v1/images/generations')
    assert.deepEqual(JSON.parse(String(opts?.body)), {
      prompt: request.prompt,
      model: env.PLAYFOLD_IMAGE_MODEL,
      size: '1536x1024',
      n: 1,
    })
    return json({ data: [{ b64_json: scene }] })
  }
  assert.equal((await requestContent(request, signal, env, f)).mime, 'image/webp')
  assert.equal(pictureInfo(webp)?.mime, 'image/webp')
  await assert.rejects(requestContent({ ...request, prompt: ' ' }, signal, env, f), /描述/)
  await assert.rejects(requestContent({ ...request, id: 'external' }, signal, env, f), /未配置/)
  await assert.rejects(requestContent(request, AbortSignal.abort(), env, f), /取消/)
  assert.equal(calls, 1)
  await assert.rejects(
    requestContent(request, signal, env, async () => json({ data: [{ url: 'https://example.test' }] })),
    /Base64/,
  )
  await assert.rejects(
    requestContent(request, signal, env, async () => json({ data: [{ b64_json: encodeBytes(glb) }] })),
    /2D/,
  )
  await assert.rejects(
    requestContent(request, signal, env, async () => new Response('', { status: 429 })),
    /额度/,
  )
  await assert.rejects(
    requestContent(request, signal, env, async () => new Response('', { status: 403 })),
    /密钥/,
  )
  const huge = Buffer.alloc(100)
  huge.set([137, 80, 78, 71, 13, 10, 26, 10])
  huge.write('IHDR', 12)
  huge.writeUInt32BE(100000, 16)
  huge.writeUInt32BE(720, 20)
  assert.equal(pictureInfo(huge), undefined)
})
test('mesh polling authenticates only API requests and rejects an unexpected asset host', async () => {
  const urls: string[] = [],
    auth: (string | null)[] = []
  let origin = 'https://assets.meshy.ai'
  const f: typeof fetch = async (url, opts) => {
    urls.push(String(url))
    auth.push(new Headers(opts?.headers).get('Authorization'))
    if (opts?.method === 'POST') return json({ id: 'abc-1' })
    if (urls.length === 2) return json({ status: 'IN_PROGRESS' })
    if (opts?.method === 'GET')
      return json({
        status: 'SUCCEEDED',
        output: { model_urls: { glb: origin + '/test.glb?sig=temporary' } },
      })
    return new Response(glb)
  }
  const input = { id: 'meshy', prompt: '小灯' }
  const result = await requestContent(input, signal, env, f, wait)
  assert.equal(result.data, encodeBytes(glb))
  assert.deepEqual(auth, ['Bearer ' + key, 'Bearer ' + key, 'Bearer ' + key, null])
  assert.equal(urls[0], 'https://api.meshy.ai/openapi/v2/text-to-3d')
  assert.equal(urls[1], 'https://api.meshy.ai/openapi/v2/tasks/abc-1')
  assert(!JSON.stringify(result).includes('sig='))
  origin = 'https://bad.example.test'
  await assert.rejects(requestContent(input, signal, env, f, wait), /未授权/)
  assert.equal(urls.length, 6)
  await assert.rejects(
    requestContent(input, signal, env, async () => json({ id: 'x', status: 'FAILED' }), wait),
    /未完成/,
  )
})
test('material changes preserve the level proof, previous version, local files and portable game', async () => {
  const first = makeAsset('prop', 'prism', encodeBytes(glb))
  const second = makeAsset('prop', 'beacon', encodeBytes(localMesh('beacon', 12)))
  const initial = commissioned({ ...requestFrom('做一个双船云海冒险'), mode: 'auto', rounds: 1 })
  const p = await produce(materialChange({ ...initial, studio: true }, [first], undefined, true))
  checkLine(p, true)
  assert(complete(p) && p.versions.every(v => v.d.materials?.prop === first.id))
  assert.equal(materialChange(p, [first]), p)
  assert.throws(() => materialChange(block(p, 'materials'), [second]), /锁定/)
  const revised = materialChange(p, [second])
  assert(!revised.deliveries.build)
  assert.deepEqual(revised.deliveries.box, p.deliveries.box)
  const next = await produce(revised)
  checkLine(next, true)
  assert.equal(next.media?.length, 2)
  const restored = restore(next, 1)
  const copy = importLine(portable(restored))
  assert.equal(copy.d.materials?.prop, first.id)
  assert.deepEqual(copy.media, [first, second])
  assert.throws(() => checkLine({ ...copy, media: [first] }, true), /素材/)
  await installMedia(copy.media)
  assert.deepEqual(assetsFor(copy.d), [first])
  const atlas = Object.fromEntries(images.map(k => [k, 'data:image/webp;base64,' + k]))
  const html = packHtml('', 'test', copy.d, atlas)
  assert(html.includes(first.data) && !html.includes(second.data))
  const { id, kind, data, model } = first
  assert.equal(html, packHtml('', 'test', copy.d, atlas, undefined, [{ id, kind, data, model }]))
  assert.throws(() => packHtml('', 'test', copy.d, atlas, undefined, []), /缺少/)
  const reverted = materialChange(copy, [], 'prop')
  assert(!reverted.d.materials)
  assert.equal(reverted.media?.length, 2)
})
test('malformed GLB or swapped identity is rejected even after a file was cached', () => {
  assert(readMesh(glb).indices.length > 0)
  assert.throws(() => readMesh(glb.subarray(0, 100)))
  assert.throws(() => readMesh(new Uint8Array(4200001)))
  const file = makeAsset('prop', 'test', encodeBytes(glb))
  assert.throws(() => validateMedia([file, file]), /重复/)
  const bad = { ...file, data: encodeBytes(localMesh('beacon', 3)) }
  assert.throws(() => validateMedia([bad]), /不符/)
  file.id = 'prop-bad-1'
  assert.throws(() => validateMedia([file]), /不符/)
  assert.throws(() => makeAsset('scene', 'x', encodeBytes(glb)), /图像/)
})
test('only an explicit asset request selects an external model', () => {
  const choice = { prop: publicModels(env)[1] }
  const both = '做一款冒险，生成2D星轨背景和3D棱晶道具。'
  assert.deepEqual(requestedMedia(both), ['scene', 'prop'])
  assert.equal(pickTool('scene', both).id, 'orbit')
  assert.equal(pickTool('prop', both).id, 'prism')
  assert.equal(pickTool('prop', both, choice).id, 'meshy')
  for (const s of [
    '做个 3D 游戏',
    '怎么生成 3D 模型？',
    '不需要生成2D背景',
    '只想看 3D 道具',
    '不要生成图片和3D模型',
    '优化一下美术和角色',
  ])
    assert.deepEqual(requestedMedia(s), [])
})
