import { zipSync, unzipSync, strToU8 } from 'fflate'
import { compileCampaign, initialPlan, chapterVersion } from './core/campaign.ts'
import type { Campaign } from './runtime/campaign.ts'
import { type Project, type Revision, gdd, refName, parent } from './core/project.ts'
import { type Library, embedArt, assetPath } from './runtime/art.ts'
import { anonymousGame } from './core/study.ts'
import { portableGame } from './runtime/package.ts'
import { ENGINE } from './core/evaluate.ts'
import { portable } from './core/validate.ts'
import { diff, key } from './core/spec.ts'
import { demonstration } from './core/footage.ts'
import { robotTrace, indexTrace } from './core/replay.ts'
import { api } from './storage.ts'

export function download(filename: string, blob: Blob) {
  const href = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = href
  a.download = filename.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 136)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
async function fetchFile(name: string) {
  const res = await fetch('./' + name)
  if (!res.ok) throw new Error('缺少打包组件，请重新构建。')
  return res
}
export async function makeGame(p: Project, v: Revision, library: Library, campaign?: Campaign) {
  const js = window.__GAME_SCRIPT__ || (await (await fetchFile('player.js')).text())
  const images = await embedArt(
    campaign?.episodes.map(x => x.spec) ?? [v.spec],
    library,
    campaign ? ['odyssey'] : [],
  )
  const html = portableGame(js, {
    name: p.name,
    spec: campaign?.episodes[0].spec ?? v.spec,
    campaign,
    images,
  })
  return { html, images }
}
const json = (x: any) => JSON.stringify(x, null, 2)
async function sha256(data: Uint8Array) {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(data))
  return Array.from(new Uint8Array(digest), c => c.toString(16).padStart(2, '0')).join('')
}
export async function deliver(
  type: 'design' | 'project' | 'game' | 'kit' | 'report' | 'journey' | 'journey-kit',
  p: Project,
  v: Revision,
  lib: Library,
) {
  const campaign = type === 'journey' || type === 'journey-kit' ? compileCampaign(p) : undefined
  if (campaign) v = p.versions.find(x => x.id === chapterVersion(p, (p.plan || initialPlan(p)).stages[0]))!
  const spec = campaign?.episodes[0].spec ?? v.spec
  const stem = p.name + '-' + (campaign ? '远征版' : refName(v))
  const saveText = (ext: string, str: string, mime: string) =>
    download(stem + ext, new Blob([str], { type: mime + ';charset=utf-8' }))
  if (type === 'design') {
    saveText('-设计稿.md', gdd(p, v), 'text/markdown')
    return
  }
  if (type === 'project') {
    saveText('.playfold.json', json(portable(p, lib)), 'application/json')
    return
  }
  const a = parent(p, v)
  const report = p.lab[v.id],
    simulation = report ? { ...report, samples: undefined } : undefined
  const votes = p.votes.filter(x => x.pair.includes(v.id))
  const summary = {
    version: refName(v),
    parent: a && refName(a),
    changes: a ? diff(a.spec, v.spec) : [],
    simulation,
    localBlindTests: {
      sessions: votes.length,
      external: votes.filter(x => x.external).length,
      prefer: votes.filter(x => x.pick === v.id).length,
      neither: votes.filter(x => x.pick === 'none').length,
      exits: votes.filter(x => x.pick === 'exit').length,
    },
  }
  if (type === 'report') {
    saveText(
      '-实验报告.json',
      json({
        ...summary,
        simulation: report,
        experiments: p.experiments.filter(x => x.startId === v.id || x.revision === v.id),
      }),
      'application/json',
    )
    return
  }
  const { html, images } = await makeGame(p, v, lib, campaign)
  if (type === 'game' || type === 'journey') {
    saveText('.html', html, 'text/html')
    return
  }
  const files = unzipSync(
    window.__SOURCE__
      ? decode(window.__SOURCE__)
      : new Uint8Array(await (await fetchFile('source.zip')).arrayBuffer()),
  )
  const assets = []
  for (const [name, src] of Object.entries(images)) {
    const path = 'assets/' + assetPath(name)
    const bytes = decode(src.slice(src.indexOf(',') + 1))
    files[path] = bytes
    assets.push({
      path,
      sha256: await sha256(bytes),
      ...(name === 'suit' || name === 'pilot'
        ? { license: 'CC0-1.0', source: 'https://mint.gg/free-3d-models/astronaut-space-suit' }
        : {}),
      type:
        name === 'suit'
          ? 'astronaut-model'
          : name === 'pilot'
            ? 'runtime-rendered-atlas'
            : name === v.spec.art || campaign?.episodes.some(x => x.spec.art === name)
              ? 'creator-upload'
              : 'generated-environment',
    })
  }
  const info = { name: p.name, spec, campaign }
  files['game.json'] = strToU8(json(info))
  files['design.md'] = strToU8(gdd(p, v))
  files['index.html'] = strToU8(html)
  const records = (campaign?.episodes.map(x => x.spec) || [spec]).map((rules, i) => {
    const collector = robotTrace(rules, 0, 1)
    const trace = collector.meta.win ? collector : demonstration(rules),
      idx = indexTrace(rules, trace)
    const path = i === 0 ? 'replay.json' : 'replay-' + (i + 1) + '.json'
    files[path] = strToU8(json({ ...trace, engine: ENGINE, finalStateHash: idx.hash }))
    return { path, spec: key(rules), terminal: idx.hash }
  })
  files['manifest.json'] = strToU8(
    json({
      engine: ENGINE,
      build: new Date().toISOString(),
      ...(campaign
        ? { chapters: campaign.episodes.map((ep, i) => ({ title: ep.title, ...records[i] })) }
        : summary),
      assets,
      spec: key(spec),
      replaySHA256: await Promise.all(records.map(({ path }) => sha256(files[path]))),
      gameSHA256: await sha256(files['game.json']),
      htmlSHA256: await sha256(files['index.html']),
    }),
  )
  const out = zipSync(files, { level: 5 })
  download(stem + '-源码.zip', new Blob([Uint8Array.from(out)], { type: 'application/zip' }))
}
export type Published = { id: string; rid: string; created: number; name: string }
export const releases = (p: Project): Promise<Published[]> =>
  api('releases?project=' + encodeURIComponent(p.id))
export const publish = (p: Project, v: Revision, journey = false): Promise<Published> =>
  api('releases', 'POST', { project: p.id, revision: journey ? '@journey' : v.id })
export const withdraw = (id: string) => api('releases/' + encodeURIComponent(id), 'DELETE')
export const link = (id: string) => location.origin + '/play/' + id

declare global {
  interface Window {
    __STUDY_SCRIPT__?: string
  }
}
export async function blindPackage(a: Revision, b: Revision, library: Library) {
  const script = window.__STUDY_SCRIPT__ || (await (await fetchFile('trial.js')).text())
  const images = await embedArt([a.spec, b.spec], library)
  const html = anonymousGame(script, images, [a, b])
  download('Playfold-双版本盲测.html', new Blob([html], { type: 'text/html;charset=utf-8' }))
}
