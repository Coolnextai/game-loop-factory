import { useRef, useState } from 'react';

// The desktop service reports a cumulative output count. Keep only its latest
// value for each reply, while retaining the calls, lookups and their results.
export function useActivity(){
  const start=useRef(0);
  const [rows,setRows]=useState([]);
  const reset=()=>{start.current=Date.now();setRows([]);};
  const add=event=>{
    const row={ms:Date.now()-start.current,command:event.command,detail:event.detail,...(event.threadId?{threadId:event.threadId,model:event.model,effort:event.effort}:{})};
    setRows(old=>[...(row.command==='item/agentMessage/delta' && old.at(-1)?.command===row.command ? old.slice(0,-1) : old),row]);
  };
  return {start:start.current,rows,add,reset};
}
