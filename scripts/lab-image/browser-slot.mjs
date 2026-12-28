// Each workbox has its own /work mount. An advisory lock on the directory
// survives the flock subprocess via the open descriptor, and is released by
// the kernel even if a test is killed. Nothing is written into the project.
import {openSync,closeSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';

function busy(){
  // A standalone browser started by the author doesn't take the lock.
  // A single page can use more than half the box's 256 tasks on its own.
  try{
    const current=Number(readFileSync('/sys/fs/cgroup/pids.current','utf8'));
    const limit=Number(readFileSync('/sys/fs/cgroup/pids.max','utf8'));
    if(limit>0&&current*2>=limit)return '容器进程和线程已用 '+current+'/'+limit;
  }catch{ /* The lock still serializes toolkit browsers without cgroup v2. */ }
}

export async function withBrowserSlot(run){
  const fd=openSync('/work','r');
  try{
    const end=performance.now()+12000;
    for(;;){
      const reason=busy();
      if(!reason){
        const r=spawnSync('flock',['-n','3'],{stdio:['ignore','ignore','pipe',fd]});
        if(r.error)throw r.error;
        if(r.status===0)return await run();
        if(r.status!==1||r.stderr.length)throw Error('无法获取试玩锁 '+r.stderr);
      }
      if(performance.now()>=end){
        throw Error((reason||'另一次工坊浏览器测试还在运行')+'。已等待 12 秒，本次尚未启动浏览器。请等上一场试玩关闭后再运行。');
      }
      await wait(150);
    }
  }finally{closeSync(fd)}
}
