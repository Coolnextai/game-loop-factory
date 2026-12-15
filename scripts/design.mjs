// A game's design skeleton and its checkup (docs/24 §2.1, plan SC.5): checks src/act/design/<game>.json
// against the gameplay modules (src/act/mods) and prints what is wrong and what the user has to decide.
//   node scripts/design.mjs [game]            the check (default: harbor)
//   node scripts/design.mjs [game] --write    also writes the checkup page, docs/25-海盗岛骨架.md
import fs from 'node:fs';
import { checkDesign, designPage, modsUsed } from '../src/act/design.js';
import { MODS } from '../src/act/mods/index.js';

export const PAGE = { harbor: 'docs/25-海盗岛骨架.md' };
const args = process.argv.slice(2);
const game = args.find((a) => !a.startsWith('--')) || 'harbor';
const d = JSON.parse(fs.readFileSync(new URL(`../src/act/design/${game}.json`, import.meta.url), 'utf8'));
// the game's levels (its acts'), for where its things come from (SC.18)
const levels = d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${id}.json`, import.meta.url), 'utf8')) }));
const r = checkDesign(d, { mods: MODS, levels, used: modsUsed(levels, MODS) });
for (const b of r.bad) console.log(`错：${b}`);
console.log(`${d.name}：${d.parts.length} 个部件，${r.issues.length} 个没过关（先读作底座缺哪一项）：`);
for (const x of r.issues) console.log(`  ${x.name}（${x.fails.join('、')}）`);
for (const x of r.flows) console.log(`资源 ${x.name}：${x.what}`);
for (const x of r.foes) console.log(`变强的线 ${x.name}：${x.what}`);
for (const x of r.content) console.log(`内容 ${x.name}（${x.level}）：${x.why}`);
if (args.includes('--write') && PAGE[game]) { fs.writeFileSync(new URL(`../${PAGE[game]}`, import.meta.url), designPage(d, { mods: MODS, levels })); console.log(`写了 ${PAGE[game]}`); }
process.exitCode = r.bad.length ? 1 : 0;
