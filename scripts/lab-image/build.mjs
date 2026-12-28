import {build} from 'esbuild';
import {writeFileSync} from 'node:fs';
import {playDocument} from './player.mjs';

const {outputFiles}=await build({entryPoints:['/work/game.js'],bundle:true,format:'iife',platform:'browser',
  write:false,outfile:'/work/build.js',target:'es2022',logLevel:'warning',charset:'utf8',
  loader:{'.svg':'dataurl','.jpg':'dataurl','.webp':'dataurl','.png':'dataurl','.woff2':'dataurl','.glb':'dataurl'}});
const output=kind=>Buffer.from(outputFiles.find(f=>f.path.endsWith(kind))?.contents||[]).toString('base64');
const pack={js:output('.js'),css:output('.css')};
if(!pack.js||pack.js.length+pack.css.length>16*1024*1024)throw Error('入口为空或打包超出 16 MiB');
if(process.argv.includes('--export'))process.stdout.write(JSON.stringify(pack));
else{
  writeFileSync('/work/play.html',playDocument(pack));
  console.log('play.html ready',pack.js.length+pack.css.length,'bytes');
}
