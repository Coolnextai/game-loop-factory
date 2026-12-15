import pkg from '../package.json' with { type: 'json' }
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFileSync, mkdirSync, existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyRoutes } from '../src/bell/verification.ts'
import { copyGame } from '../src/bell/package.ts'
import { files as bellFiles } from '../src/bell/art.ts'
import { generateCanvas } from './bellModel.ts'
import { requestOrder } from './tideModel.ts'
import { tideJobs } from './tide.ts'
import { canvasJobs } from './canvas.ts'
import { automatic } from './automatic.ts'
import { systemVoices, renderVoice } from './voice.ts'
import { publicModels, requestContent, ContentError } from './content.ts'
import { generate, model } from './astra.ts'
import { checkSpace } from '../src/core/validate.ts'
import { lookup, type Space } from '../src/core/project.ts'
import { verify } from '../src/core/spec.ts'
import { compileCampaign } from '../src/core/campaign.ts'
import { portableGame, type Release } from '../src/runtime/package.ts'
import { assetIds, assetPath, assetMime } from '../src/runtime/art.ts'

const dir = dirname(fileURLToPath(import.meta.url))
const publicDir = join(dir, 'studio')
const dbDir = process.env.PLAYFOLD_DATA || join(dir, '..', 'data')
mkdirSync(dbDir, { recursive: true, mode: 0o700 })
const db = new DatabaseSync(join(dbDir, 'workspace.sqlite'))
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;')
db.exec(
  'CREATE TABLE IF NOT EXISTS space (id INTEGER PRIMARY KEY, seq INTEGER NOT NULL, value TEXT NOT NULL);' +
    'CREATE TABLE IF NOT EXISTS release (id TEXT PRIMARY KEY, pid TEXT, rid TEXT, name TEXT, data TEXT, created INTEGER);' +
    'CREATE TABLE IF NOT EXISTS task (id TEXT PRIMARY KEY, digest TEXT, status TEXT, result TEXT, created INTEGER);',
)
db.exec("UPDATE task SET status='stopped', result='本机服务已重启，请重新发起请求。' WHERE status='running'")
const getSpace = db.prepare('SELECT seq, value FROM space WHERE id=1')
const max = 54 * 1024 * 1024
const port = Number(process.env.PORT || 4387)
const asJSON = (res: ServerResponse, status: number, body: unknown) => {
  if (res.destroyed || res.writableEnded) return
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}
class Problem extends Error {
  code: number
  constructor(code: number, msg: string) {
    super(msg)
    this.code = code
  }
}
function error(code: number, msg: string): never {
  throw new Problem(code, msg)
}
async function body(req: IncomingMessage, limit = max) {
  if (!req.headers['content-type']?.startsWith('application/json')) error(415, '需要 JSON 请求。')
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) error(413, '超过本机保存上限，请导出项目并清理未使用的资源。')
    parts.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    error(400, 'JSON 格式错误。')
  }
}
function send(res: ServerResponse, content: string | Buffer, mime: string) {
  res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' })
  res.end(content)
}
function load() {
  const saved = getSpace.get() as { seq: number; value: string } | undefined
  return { seq: saved?.seq || 0, space: saved ? (JSON.parse(saved.value) as Space) : undefined }
}
const background = automatic(db, load, max)
const line = canvasJobs(db, load, max)
const tide = tideJobs(db, load, max)
function put(data: any) {
  try {
    checkSpace(data.space)
  } catch {
    error(400, '未保存，项目结构或规则无法校验。')
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const seq = Number(db.prepare('SELECT seq FROM space WHERE id=1').get()?.seq || 0)
    if (data.seq !== seq) error(409, '工作区已经更新。')
    const merged = tide.merge(line.merge(background.merge(data.space)))
    const json = JSON.stringify(merged)
    if (Buffer.byteLength(json) > max - 1024) error(413, '工作区已达容量上限，请先导出并整理项目。')
    db.prepare('INSERT OR REPLACE INTO space(id,seq,value) VALUES (1,?,?)').run(seq + 1, json)
    db.exec('COMMIT')
    background.schedule(merged)
    line.schedule(merged)
    tide.schedule(merged)
    return { seq: seq + 1 }
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
const staticTypes: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  glb: 'model/gltf-binary',
  zip: 'application/zip',
}
let generating = 0
async function handle(req: IncomingMessage, res: ServerResponse) {
  const host = req.headers.host
  if (!host || !['localhost:' + port, '127.0.0.1:' + port].includes(host)) error(403, '仅允许本机访问。')
  const url = new URL(req.url || '/', 'http://' + host)
  const route = url.pathname
  const method = req.method
  const api = route.startsWith('/api/')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'" +
      (route.startsWith('/play/') ? " 'unsafe-inline'" : '') +
      "; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src data:; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  )
  if (api) {
    if (
      req.headers['x-playfold'] !== 'studio' ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    )
      error(403, '不接受来自其他页面的写入。')
    if (route === '/api/info' && method === 'GET')
      return asJSON(res, 200, { product: 'Playfold', version: pkg.version })
    if (route === '/api/workspace' && method === 'GET')
      return asJSON(res, 200, { ...load(), connected: !!process.env.OPENAI_API_KEY, model })
    if (route === '/api/workspace' && method === 'PUT') return asJSON(res, 200, put(await body(req)))
    if (route === '/api/tide' && method === 'POST')
      return asJSON(res, 200, tide.status(await body(req, 20000)))
    if (route === '/api/line' && method === 'POST')
      return asJSON(res, 200, line.status(await body(req, 18000)))
    if (route === '/api/automatic' && method === 'POST')
      return asJSON(res, 200, background.status(await body(req, 48000)))
    if (route === '/api/content-models' && method === 'GET') {
      try {
        return asJSON(res, 200, [...systemVoices(), ...publicModels()])
      } catch {
        error(503, '模型配置有误，请检查服务端清单。')
      }
    }
    if (route === '/api/content' && method === 'POST') {
      const { request, id, prompt, script } = await body(req, 6400)
      if (
        typeof request !== 'string' ||
        !/^[a-f0-9-]{36}$/i.test(request) ||
        typeof id !== 'string' ||
        typeof prompt !== 'string' ||
        prompt.length > 600 ||
        (script !== undefined && (typeof script !== 'string' || script.length > 100))
      )
        error(400, '素材请求参数无效。')
      if (generating >= 2) error(429, '已有两个生成任务，请稍后再试。')
      if (db.prepare('SELECT 1 FROM task WHERE id=?').get(request))
        error(422, '该素材请求已处理，不能重复提交。')
      const abort = new AbortController()
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(250000)])
      res.on('close', () => {
        if (!res.writableEnded) abort.abort()
      })
      const digest = createHash('sha256')
        .update(JSON.stringify(['media', id, prompt, script]))
        .digest('hex')
      db.prepare('INSERT INTO task VALUES(?,?,?,?,?)').run(request, digest, 'running', '', Date.now())
      generating++
      try {
        const file = systemVoices().some(v => v.id === id)
          ? {
              kind: 'voice',
              mime: 'audio/wav',
              data: (
                await renderVoice(id, script, prompt, signal).catch(e => {
                  throw new ContentError(e.message)
                })
              ).toString('base64'),
            }
          : await requestContent({ id, prompt, script }, signal)
        db.prepare('UPDATE task SET status=? WHERE id=?').run('completed', request)
        return asJSON(res, 200, file)
      } catch (e) {
        db.prepare('UPDATE task SET status=? WHERE id=?').run('stopped', request)
        error(422, e instanceof ContentError ? e.message : '素材处理失败。')
      } finally {
        generating--
      }
    }
    if (route === '/api/produce' && method === 'POST') {
      const token = (req.headers['x-playfold-key'] || process.env.OPENAI_API_KEY || '') as string
      if (!token || typeof token !== 'string') error(400, '请先在设置中连接 Astra 模型。')
      const { request, task, budget } = await body(req, 48000)
      if (typeof request !== 'string' || !/^[a-f0-9-]{36}$/i.test(request)) error(400, '任务编号不正确。')
      const digest = createHash('sha256')
        .update(JSON.stringify([task, budget]))
        .digest('hex')
      const prev = db.prepare('SELECT * FROM task WHERE id=?').get(request)
      if (prev) {
        if (prev.digest !== digest) error(400, '请使用新的任务编号。')
        if (prev.status === 'completed') return asJSON(res, 200, JSON.parse(String(prev.result)))
        if (prev.status === 'running') error(429, '相同任务还在生成中。')
        error(422, String(prev.result))
      }
      if (generating >= 2) error(429, '本机有两个生成任务进行中，请稍候。')
      const stop = new AbortController()
      res.on('close', () => {
        if (!res.writableEnded) stop.abort()
      })
      db.prepare('INSERT INTO task VALUES(?,?,?,?,?)').run(request, digest, 'running', '', Date.now())
      generating++
      try {
        const answer = {
          ...(task?.kind === 'tide'
            ? await requestOrder(task, token, budget, stop.signal)
            : task?.kind === 'bell'
              ? await generateCanvas(task, token, budget, stop.signal)
              : await generate(task, token, budget, stop.signal)),
          request,
        }
        db.prepare('UPDATE task SET status=?,result=? WHERE id=?').run(
          'completed',
          JSON.stringify(answer),
          request,
        )
        return asJSON(res, 200, answer)
      } catch (e) {
        const reason = e instanceof Error ? e.message : '生成失败。'
        db.prepare('UPDATE task SET status=?,result=? WHERE id=?').run('failed', reason, request)
        error(422, reason)
      } finally {
        generating--
      }
    }
    if (route === '/api/releases' && method === 'GET') {
      const pid = url.searchParams.get('project')
      return asJSON(
        res,
        200,
        db.prepare('SELECT id,rid,name,created FROM release WHERE pid=? ORDER BY created DESC').all(pid),
      )
    }
    if (route === '/api/releases' && method === 'POST') {
      const { project, revision } = await body(req, 4096)
      const { space } = load(),
        p = space?.list.find(a => a.id === project)
      const book = space?.desk?.books.find(a => a.id === project)
      if (book && typeof revision === 'string' && revision.startsWith('bell-')) {
        const v = book.versions.find(v => 'bell-' + v.num === revision)
        if (!v || !v.proof || !verifyRoutes(v.spec, v.proof)) error(400, '请先完成并保存双路线合成。')
        const id = randomUUID(),
          created = Date.now(),
          name = book.title
        const images = Object.fromEntries(
          bellFiles.map(key => [
            key,
            'data:image/webp;base64,' +
              readFileSync(join(publicDir, 'assets', key + '.webp')).toString('base64'),
          ]),
        )
        const html = copyGame(readFileSync(join(publicDir, 'bell.js'), 'utf8'), name, v.spec, images)
        db.prepare('INSERT INTO release VALUES(?,?,?,?,?,?)').run(id, project, revision, name, html, created)
        return asJSON(res, 201, { id, rid: revision, name, created })
      }
      const journey = revision === '@journey'
      if (!space || !p || (journey && p.versions[0].spec.kind !== 'space'))
        error(400, '请等待项目保存后重试。')
      const campaign = journey ? compileCampaign(p) : undefined
      const spec = campaign?.episodes[0].spec || lookup(p, revision)?.spec
      if (!spec) error(400, '请等待项目保存后重试。')
      verify(spec)
      const id = randomUUID(),
        created = Date.now(),
        name = p.name
      const images: Record<string, string> = {}
      const specs = campaign?.episodes.map(x => x.spec) || [spec]
      for (const scene of specs) if (scene.art) images[scene.art] = space.library[scene.art]
      const data: Release = { name, spec, images, campaign }
      // Freeze the player and assets as well as the rules. Later builds cannot silently change a shared game.
      for (const asset of new Set([...specs.flatMap(assetIds), ...(campaign ? ['odyssey'] : [])]))
        if (!images[asset]) {
          images[asset] =
            'data:' +
            assetMime(asset) +
            ';base64,' +
            readFileSync(join(publicDir, 'assets', assetPath(asset))).toString('base64')
        }
      const html = portableGame(readFileSync(join(publicDir, 'player.js'), 'utf8'), data)
      db.prepare('INSERT INTO release VALUES(?,?,?,?,?,?)').run(id, project, revision, name, html, created)
      return asJSON(res, 201, { id, rid: revision, name, created })
    }
    if (/^\/api\/releases\/[0-9a-f-]{36}$/.test(route) && method === 'DELETE') {
      db.prepare('DELETE FROM release WHERE id=?').run(route.split('/').at(-1)!)
      return asJSON(res, 200, { ok: true })
    }
    error(404, '没有这个接口。')
  }
  if (method !== 'GET' && method !== 'HEAD') error(405, '不支持这个操作。')
  if (/^\/play\/[0-9a-f-]{36}$/.test(route)) {
    const saved = db.prepare('SELECT data FROM release WHERE id=?').get(route.split('/').at(-1)!)
    if (!saved)
      return send(
        res,
        '<html lang="zh-CN"><meta charset="utf-8"><title>版本已撤回</title><p>这个试玩版本已撤回。</p></html>',
        staticTypes.html,
      )
    if (String(saved.data).startsWith('<!doctype html>'))
      return send(res, String(saved.data), staticTypes.html)
    // Early local snapshots stored the validated level contract only.
    const game = JSON.parse(String(saved.data)) as Release
    for (const id of assetIds(game.spec))
      if (!game.images[id]) {
        game.images[id] =
          'data:' +
          assetMime(id) +
          ';base64,' +
          readFileSync(join(publicDir, 'assets', assetPath(id))).toString('base64')
      }
    return send(res, portableGame(readFileSync(join(publicDir, 'player.js'), 'utf8'), game), staticTypes.html)
  }
  const path = route === '/' ? 'index.html' : route.slice(1)
  if (
    !/^(index\.html|studio\.(css|js)|favicon\.svg|player\.js|trial\.js|source\.zip|(bell|tide)\.(js|zip)|assets\/[a-z]+\.webp|assets\/suit\.glb)$/.test(
      path,
    )
  )
    error(404, '找不到文件。')
  const file = join(publicDir, path)
  if (!existsSync(file)) error(404, '构建未完成。')
  return send(res, readFileSync(file), staticTypes[path.split('.').at(-1)!])
}
const server = createServer((req, res) =>
  handle(req, res).catch((e: unknown) => {
    if (e instanceof Problem) return asJSON(res, e.code, { error: e.message })
    if (process.env.PLAYFOLD_DEV) console.warn('request failed', e instanceof Error ? e.name : 'unknown')
    asJSON(res, 500, { error: '本机服务暂时不可用，请检查数据目录。' })
  }),
)
server.on('error', (e: any) => {
  console.error(
    e.code === 'EADDRINUSE'
      ? '该端口已有服务，请尝试其他 PORT。'
      : '无法启动，请检查端口和本机网络权限（' + String(e.code) + '）。',
  )
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => {
  console.log('Playfold · http://127.0.0.1:' + port)
  const saved = load()
  if (saved.space) {
    checkSpace(saved.space)
    background.schedule(saved.space)
    line.schedule(saved.space)
    tide.schedule(saved.space)
  }
})
process.once('SIGTERM', () =>
  server.close(() => {
    tide.close()
    line.close()
    background.close()
    db.close()
  }),
)
process.once('SIGINT', () =>
  server.close(() => {
    tide.close()
    line.close()
    background.close()
    db.close()
  }),
)
