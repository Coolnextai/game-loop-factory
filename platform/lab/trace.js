// A shell pipeline or a later command can return zero after a failure. Keep
// the actual exit code and surface the diagnostic separately, without treating
// source listings that mention an error class as failed runs.
export function outputWarning(output){
  return output?.match(/Timeout [0-9]+ms exceeded|^(?:✘\s*)?\[ERROR\](?=\s|$)|^NOT FOUND\b|^AssertionError\b|^ERR(?:OR)?[ \t]+(?:\w*Error|DOMException):(?=\s|$)|^(?:[\w.]+: )?(?:Reference|Type|Syntax|Range|URI|Eval)Error:(?=\s|$)/im)?.[0];
}

export function eventTab(command){
  if(command==='exec'||command==='exit')return 'cmd';
  if(command==='diff')return 'code';
  if(command==='view')return 'view';
  if(command==='prompt'||command==='design/request')return 'prompt';
  return 'all';
}

// Match what this tool actually returned. The audit log can be longer than
// the author's context, and workbox_exec is allowed to use head or grep.
export function authorOutput(text){
  return text.length>18000?text.slice(0,12000)+'\n…输出较长，可分段查看…\n'+text.slice(-6000):text;
}

export function projectMatches(rows){
  const initial=rows.find(e=>e.command==='project')?.detail;
  if(!initial)return null;
  let pkg;
  try{pkg=JSON.parse(initial);}catch{return null;}
  if(!pkg?.imports)return null;
  const names=Object.keys(pkg.imports).filter(key=>key.startsWith('#act/')&&!key.includes('*'));
  const api=Object.entries(pkg.api||{}).filter(([,s])=>typeof s==='string'&&s);
  const matches=[];
  for(const {command,detail,by,number} of rows){
    if(command!=='exit'||by!=='Codex'||!detail)continue;
    const text=authorOutput(detail);
    const paths=names.filter(key=>text.includes(JSON.stringify(key)+':'));
    const docs=api.filter(([,line])=>text.includes(line)).map(([name])=>name);
    if(paths.length||docs.length)matches.push({number,paths,docs});
  }
  return {names:names.length,docs:api.length,matches};
}
