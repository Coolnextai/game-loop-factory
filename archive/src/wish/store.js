// Where wishes live on disk. One folder per wish:
//   <home>/<id>/wish.json     the record: text, status, versions, current job
//   <home>/<id>/events.jsonl  what happened, append-only (progress, problems)
//   <home>/<id>/project/      a normal glf project (git); version N = tag wish/vN
// Builds stay in project/.glf/builds/<buildId>, so `glf eval`, `glf loop` and
// `glf play` work on a wish's project like on any other.
import { promises as fs, existsSync } from 'node:fs';
import path from 'node:path';
import { readJson, writeJson, appendJsonl, readJsonl, newId, GlfError } from '../core/util.js';

const ID = /^wish-[0-9]{8}-[0-9]{6}-[0-9a-f]{6}$/;

export function isWishId(id) {
  return typeof id === 'string' && ID.test(id);
}

export function createWishStore(home) {
  const root = path.resolve(home);
  const dirOf = (id) => {
    if (!isWishId(id)) throw new GlfError('BAD_WISH_ID', `not a wish id: ${String(id).slice(0, 60)}`);
    return path.join(root, id);
  };

  return {
    root,
    dirOf,
    projectDir: (id) => path.join(dirOf(id), 'project'),

    async create({ text, family, job = null }) {
      const id = newId('wish');
      const now = new Date().toISOString();
      const wish = {
        id, text, family, status: 'queued', createdAt: now, updatedAt: now,
        versions: [], current: null, job, error: null,
      };
      await fs.mkdir(dirOf(id), { recursive: true });
      await writeJson(path.join(dirOf(id), 'wish.json'), wish);
      return wish;
    },

    async get(id) {
      const file = path.join(dirOf(id), 'wish.json');
      return existsSync(file) ? readJson(file) : null;
    },

    async save(wish) {
      wish.updatedAt = new Date().toISOString();
      await writeJson(path.join(dirOf(wish.id), 'wish.json'), wish);
      return wish;
    },

    async list() {
      if (!existsSync(root)) return [];
      const ids = (await fs.readdir(root)).filter(isWishId);
      const wishes = [];
      for (const id of ids) {
        const w = await this.get(id).catch(() => null);
        if (w) wishes.push(w);
      }
      return wishes.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },

    async appendEvent(id, event) {
      const e = { t: new Date().toISOString(), ...event };
      await appendJsonl(path.join(dirOf(id), 'events.jsonl'), e);
      return e;
    },

    async events(id, { after = 0 } = {}) {
      return (await readJsonl(path.join(dirOf(id), 'events.jsonl'))).slice(after);
    },
  };
}
