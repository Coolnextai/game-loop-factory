// Only run once, inside an unused container, before the author gets access.
// The base was unpacked by git archive. Never extract an archive supplied by
// a work, execute project code, or accept a host path, links or file modes.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {files,delta}=JSON.parse(fs.readFileSync(0,'utf8'));
if(!Object.hasOwn(files,'game.js')||!Array.isArray(delta)||delta.length>5000)throw Error('无可恢复源码');
const seen=new Set();
let size=0;
for(const {file,op,hash} of delta){
  if(typeof file!=='string'||file.length>350||seen.has(file)||/[\\\x00-\x1f]/.test(file)||
     file.split('/').some(p=>!p||['.','..','.git','node_modules'].includes(p))||file==='play.html')throw Error('原作文件名无效');
  seen.add(file);
  let current='.';
  for(const part of file.split('/')){
    current=path.join(current,part);
    if(fs.lstatSync(current,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('拒绝链接');
  }
  if(op==='删除'){
    if(Object.hasOwn(files,file))throw Error('原稿删除记录冲突');
    fs.rmSync(file,{force:true});
    continue;
  }
  if(!['新增','修改'].includes(op)||!Object.hasOwn(files,file))throw Error('原稿差异不完整');
  const entry=files[file];
  const buf=Buffer.from(entry.body,entry.binary?'base64':'utf8');
  if(entry.hash!==hash||createHash('sha256').update(buf).digest('hex')!==hash)throw Error('原稿校验不符 '+file);
  if(buf.length>12*1024**2||(size+=buf.length)>38*1024**2)throw Error('原稿太大');
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,buf);
}
if(Object.keys(files).some(file=>!seen.has(file)))throw Error('原稿文件未登记');
