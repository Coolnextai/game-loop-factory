import {build} from 'esbuild';
import {writeFileSync} from 'node:fs';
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
  const pack={format:'esm',js:output('.js').toString('base64'),css:output('.css').toString('base64')};
  if(!pack.js||pack.js.length+pack.css.length>16*1024*1024)throw Error('入口为空或打包超出 16 MiB');
  const included=new Map();
  for(const out of Object.values(metafile.outputs))for(const [file,{bytesInOutput:n}] of Object.entries(out.inputs)){
    if(n>0)included.set(file,(included.get(file)||0)+n);
  }
  const modules=[...included].map(([file,bytes])=>({file,bytes}));
  return {pack,modules,map:trace?JSON.parse(output('.js.map')):null};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {pack}=await bundle();
  if(process.argv.includes('--export'))process.stdout.write(JSON.stringify(pack));
  else{
    writeFileSync('/work/play.html',playDocument(pack));
    console.log('play.html ready',pack.js.length+pack.css.length,'bytes');
  }
}
