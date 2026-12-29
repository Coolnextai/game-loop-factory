import {build} from 'esbuild';
import {gzipSync} from 'node:zlib';
import {rmSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {playDocument} from './player.mjs';

export const options={bundle:true,format:'esm',platform:'browser',metafile:true,
  write:false,outfile:'/work/build.js',target:'es2022',logLevel:'warning',charset:'utf8',
  loader:{'.svg':'dataurl','.jpg':'dataurl','.webp':'dataurl','.png':'dataurl','.woff2':'dataurl','.glb':'dataurl','.gltf':'dataurl','.bin':'dataurl'}};

// Keep the development map inside the checker. The player gets just the assets.
export async function bundle(source,{trace=false}={}){
  const entry=source===undefined?{entryPoints:['game.js']}:{stdin:{contents:source,resolveDir:process.cwd()}};
  const {outputFiles,metafile}=await build({...options,...entry,sourcemap:trace?'external':false,sourcesContent:false});
  const output=kind=>Buffer.from(outputFiles.find(f=>f.path.endsWith(kind))?.contents||[]);
  const js=output('.js'),css=output('.css'),compress=js.length+css.length>12*1024*1024;
  if(js.length>40*1024*1024)throw Error('解压后的脚本超过 40 MiB');
  const pack={format:'esm',js:(compress?gzipSync(js):js).toString('base64'),css:css.toString('base64'),
    ...(compress?{compression:'gzip'}:{})};
  if(!pack.js||pack.js.length+pack.css.length>16*1024*1024)throw Error('入口为空或打包超出 16 MiB');
  const included=new Map();
  for(const out of Object.values(metafile.outputs))for(const [file,{bytesInOutput:n}] of Object.entries(out.inputs)){
    if(n>0)included.set(file,(included.get(file)||0)+n);
  }
  const modules=[...included].map(([file,bytes])=>({file,bytes}));
  return {pack,modules,map:trace?JSON.parse(output('.js.map')):null};
}

// Build and check use the same entry. A failed build must not leave a
// previous page available as evidence for the new source.
export async function buildPage(){
  rmSync('play.html',{force:true});
  const {pack}=await bundle();
  const html=playDocument(pack);
  writeFileSync('play.html',html,{flag:'wx'});
  return {html,pack};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.includes('--export'))process.stdout.write(JSON.stringify((await bundle()).pack));
  else{
    const {pack}=await buildPage();
    console.log('play.html ready',pack.js.length+pack.css.length,'bytes');
  }
}
