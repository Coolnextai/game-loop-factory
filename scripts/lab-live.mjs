// Local, append-only playable versions. Only the isolated workbox restores files.
// Browser messages may name an existing version, never supply a development tree.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';

export const stepRef=/^step:([a-f0-9-]{36}):([1-9][0-9]?)$/;
export const sampleRef=/^sample:([a-z0-9-]{1,48}):([1-9][0-9]?)$/;
export const livePlan='这是连续开发。创作者已经在玩眼前的白模。请根据原话决定阶段，不套固定路线。在第一轮的 JSON 内同时提供 steps 数组，每项用一句短语写一个玩家可体验的变化。小改动可以只有一步。';
export const liveRequest=`
这是同一个项目的连续创作，创作者正在对话旁操作原来的版本。保留现有白模和 window.__act 的操作入口，在此基础上逐步改变它。每做出一个创作者可见、可操作的变化，立即用 workbox_preview 发布这个阶段，第一步务必尽早交。每次描述如实写这一步的名称、按什么看哪里。多步要求应分多次发布，别积到最后。模型自己决定如何分步、何时需要调整构思。至少交一个可实际操作的变化。
用简短中文持续说清正在做什么、发现的问题、下一步。工具返回里可能带有【创作者补充】，先回应这条实际反馈，调整还没做完的工作，再继续提交新阶段。不需要通关或做无关验证。可提供一小段 demo 键盘动作展示当前改变，使用浏览器 KeyboardEvent.code，包含停顿在内总共不超过 15 秒。只使用游戏按键，不执行脚本代码。
`;
export const stageTool={
  type:'function',name:'workbox_preview',
  description:'立即保存一个可玩阶段。可多次调用。check 写异步 Playwright 函数体，可用 page、ui、frame()、assert、save()、waitSave、reload()，见 /kit/playtest.mjs。真实按键或点击，检查当前改动可见并返回 true。不要输出日志。title 为本阶段短名，how 写试玩方法。demo 可选，按顺序给一组同时按下的游戏键及持续毫秒数，空数组表示松开。',
  inputSchema:{type:'object',properties:{title:{type:'string'},how:{type:'string'},check:{type:'string'},
    demo:{type:'array',items:{type:'object',properties:{keys:{type:'array',items:{type:'string'}},ms:{type:'integer'}},required:['keys','ms'],additionalProperties:false}}},
    required:['title','how','check'],additionalProperties:false}
};
export function demoOf(demo){
  if(!Array.isArray(demo)||!demo.length||demo.length>48)return;
  let duration=0;
  for(const part of demo){
    if(!Array.isArray(part?.keys)||part.keys.length>4||!part.keys.every(k=>typeof k==='string'&&/^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|ShiftLeft)$/.test(k))
      ||!Number.isInteger(part.ms)||part.ms<35||(duration+=part.ms)>15000)return;
  }
  return demo.map(({keys,ms})=>({keys,ms}));
}
export const packId=pack=>createHash('sha256').update(pack.js).update('\0').update(pack.css||'').digest('hex');
export function readStage(directory,id,n){
  if(!stepRef.test('step:'+id+':'+n))return null;
  const file=path.join(directory,id,'step-'+n+'.json');
  return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
}

export function liveRoom(dir,emit,signal){
  let count=0,used=0,last,open=true;
  const notes=[],accepted=new Map();
  return {
    add(key,text,watching){
      const prior=accepted.get(key);
      if(prior){
        if(prior.text!==text||prior.watching!==watching)throw Error('同一条消息内容不同');
        return;
      }
      if(!open||signal.aborted)throw Error('本轮已收尾，可以从选中的版本接着改');
      if(notes.length>=8||accepted.size>=80)throw Error('待处理消息较多，请等本轮回复');
      if(!/^[a-f0-9-]{36}$/.test(key)||typeof text!=='string'||!text.trim()||text.length>1500||
        typeof watching!=='string'||watching.length>100)throw Error('消息无效');
      const note={text,watching,key};
      notes.push(note);accepted.set(key,note);
      emit('feedback',text,{key,watching});
    },
    take(){
      if(!notes.length)return '';
      const items=notes.splice(0);
      emit('feedback/sent','补充已交给本轮作者',{keys:items.map(r=>r.key)});
      return '\n【创作者补充】\n'+items.map(r=>'正在玩「'+r.watching+'」时提出：'+r.text).join('\n');
    },
    seal(){open=false;},
    publish(stage){
      signal.throwIfAborted();
      const hash=packId(stage.pack);
      if(hash===last)throw Error('与上次交付的运行内容相同，请继续下一步');
      const bytes=JSON.stringify(stage);
      if(count>=24||used+Buffer.byteLength(bytes)>384*1024*1024)throw Error('本轮阶段存储已满。请直接完成交付，后续可从此版接着改。');
      const n=count+1;
      const file=path.join(dir,'step-'+n+'.json');
      fs.writeFileSync(file+'.tmp',bytes,{mode:0o600,flag:'wx'});
      fs.renameSync(file+'.tmp',file);
      count=n;last=hash;used+=Buffer.byteLength(bytes);
      emit('stage',stage.how,{step:n,title:stage.title,number:stage.number,hash,demo:stage.demo});
    }
  };
}
