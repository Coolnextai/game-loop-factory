// Stop one command inside the workbox. Killing the host's Docker client
// would lose the result and could leave the shell writing to the project.
const {spawn}=require('node:child_process');
const [limit,command]=process.argv.slice(2);
const child=spawn('/bin/sh',['-c',command],{stdio:'inherit',detached:true});
let timedOut=false;
const timer=setTimeout(()=>{
  if(!child.pid)return;
  try{
    process.kill(-child.pid,'SIGKILL');
    timedOut=true;
    console.error('单条命令超过 '+Number(limit)/1000+' 秒，已停止该命令。工作区保留，可分段继续。');
  }catch(e){if(e.code!=='ESRCH')throw e}
},Number(limit));
child.on('error',e=>console.error(e.message));
child.on('close',code=>{
  clearTimeout(timer);
  process.exitCode=timedOut?124:(code??1);
});
