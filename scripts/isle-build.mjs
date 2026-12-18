import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { studyPage } from './walk-build.mjs';

export const islePage = () => studyPage('isle');

export async function buildIsle(file) {
  const { version, body } = await islePage();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, body);
  console.log(`风栖岛 ${version} · ${file}`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await buildIsle(path.resolve(process.argv[2] || 'site/isle/index.html'));
}
