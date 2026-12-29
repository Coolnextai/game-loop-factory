// Registered native works use the same level and route bytes as the
// published player. Only the isolated workbox gets an editable copy.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

const root=path.resolve(import.meta.dirname,'..');
const json=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const safe=s=>/^[a-z0-9-]{1,48}$/.test(s);
export function projectSource(key,site){
  const project=json(path.join(root,'platform/lab/projects.json')).find(p=>p.key===key);
  if(!site||!project||!safe(key)||!safe(project.level))throw Error('没有找到已发布的原工程');
  const dir=path.join(site,'act'),build=json(path.join(dir,'build.json'));
  const {level}=project,levelFile='levels/'+level+'.json';
  const raw=fs.readFileSync(path.join(dir,levelFile)),data=JSON.parse(raw);
  if(data.name!==level)throw Error('工程登记与原作不符');
  const files={},delta=[];
  function put(file,value){
    const binary=Buffer.isBuffer(value),hash=digest(value);
    files[file]={hash,size:Buffer.byteLength(value),binary,body:binary?value.toString('base64'):value};
    delta.push({file,op:'新增',hash});
  }
  const atlas=build.routes?.[level];
  const entry={start:level,commit:build.commit,...(atlas?{routes:{[level]:atlas}}:{})};
  put(levelFile,JSON.stringify(data,null,2)+'\n');
  put('build.json',JSON.stringify(entry,null,2)+'\n');
  const imports=[],links=[];
  function include(url,file){
    const id='resource'+imports.length;
    imports.push('import '+id+' from '+JSON.stringify('./'+file)+';');
    links.push('localFiles.set('+JSON.stringify(url)+', '+(file.endsWith('.json')?
      'URL.createObjectURL(new Blob([JSON.stringify('+id+')],{type:"application/json"}))':id)+');');
  }
  include('build.json','build.json');
  include(levelFile,levelFile);
  for(const {file} of atlas?.packs||[]){
    if(!/^[a-z0-9-]+\.bin$/.test(file))throw Error('无效的导航文件');
    put(file,fs.readFileSync(path.join(dir,file)));
    include(file,file);
  }
  include('anim/ual.json','src/act/anim/ual.json');
  for(const file of fs.readdirSync(path.join(root,'src/act/assets')).sort()){
    if(/^[\w.-]+\.(glb|gltf|json|bin|png|jpg)$/.test(file))include('assets/'+file,'src/act/assets/'+file);
  }
  const html=fs.readFileSync(path.join(root,'src/act/index.html'),'utf8');
  const body=html.match(/<body>([\s\S]+?)<script/)[1].trim();
  put('resources.js',[...imports,"import {localFiles} from './src/act/release.js';",...links,
    'document.body.insertAdjacentHTML("beforeend",'+JSON.stringify(body)+');',''].join('\n'));
  put('game.js',["import './src/act/style.css';","import './src/act/skin.css';","import './resources.js';",
    "import './src/act/main.js';",''].join('\n'));
  const original={key,levelFile,sha256:digest(raw)};
  return {title:project.title,base:build.commit,files,delta,original,about:data.about};
}
