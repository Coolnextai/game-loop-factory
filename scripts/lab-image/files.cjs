// Fixed container-side reader. Never unpack an archive from the workspace on
// the host, follow links, read device files, or run code from the project.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const hash=b=>createHash('sha256').update(b).digest('hex');
const output=Object.create(null);
const known=process.argv[2]==='image'?{}:JSON.parse(fs.readFileSync(0,'utf8')||'{}');
let count=0,bytes=0;
function regular(name,limit){
  const fd=fs.openSync(name,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const s=fs.fstatSync(fd);
    if(!s.isFile()||s.size>limit)throw Error('文件类型或大小不适用');
    const b=Buffer.alloc(s.size);
    return b.subarray(0,fs.readSync(fd,b,0,b.length,0));
  }finally{fs.closeSync(fd)}
}
function scan(dir){
  for(const item of fs.readdirSync(dir,{withFileTypes:true})){
    const key=path.join(dir,item.name);
    if(++count>5000||key.length>350||/[\x00-\x1f]/.test(key))throw Error('工作区文件过多或路径无效');
    if(item.isDirectory()){if(!['node_modules','.git'].includes(item.name))scan(key);continue;}
    if(!item.isFile()||key==='play.html')continue;
    const b=regular(key,12*1024*1024);
    if((bytes+=b.length)>38*1024*1024)throw Error('工作区超过 38 MiB');
    const binary=b.includes(0)||!Buffer.from(b.toString()).equals(b);
    const digest=hash(b);
    output[key]=known[key]===digest?{hash:digest}:{hash:digest,size:b.length,binary,body:binary?b.toString('base64'):b.toString()};
  }
}
if(process.argv[2]==='image'){
  const filename=fs.realpathSync(process.argv[3]);
  if(!/^\/(work|tmp)\//.test(filename))throw Error('只可查看工作区图片');
  const data=regular(filename,4*1024*1024);
  const fmt=data.readUInt32BE(0)===0x89504e47?'png':data.readUInt16BE(0)===0xffd8?'jpeg':null;
  if(!fmt)throw Error('仅支持 PNG 或 JPEG');
  process.stdout.write('data:image/'+fmt+';base64,'+data.toString('base64'));
}else{
  scan('.');
  process.stdout.write(JSON.stringify(output));
}
