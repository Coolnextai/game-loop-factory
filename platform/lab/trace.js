// A shell pipeline or a later command can return zero after a failure. Keep
// the actual exit code and surface the diagnostic separately, without treating
// source listings that mention an error class as failed runs.
export function outputWarning(output){
  return output?.match(/Timeout [0-9]+ms exceeded|^(?:✘\s*)?\[ERROR\](?=\s|$)|^NOT FOUND\b|^AssertionError\b|^ERR(?:OR)?[ \t]+(?:\w*Error|DOMException):(?=\s|$)|^(?:[\w.]+: )?(?:Reference|Type|Syntax|Range|URI|Eval)Error:(?=\s|$)/im)?.[0];
}

export function eventTab(command){
  if(command==='exec'||command==='exit'||command==='fileChange'||command==='patch')return 'cmd';
  if(command==='diff')return 'code';
  if(command==='view')return 'view';
  if(command==='prompt'||command==='design/request')return 'prompt';
  return 'all';
}

// Work from the events available at this exact point in the timeline.
// In a comparison the inherited request and design precede the new prompt.
export function briefLabel(command,rows){
  const has=key=>rows.some(e=>e.command===key);
  if(command==='design/request')return '沿用的首轮输入';
  if(command==='design'){
    if(has('original'))return '作者的修改方案';
    return has('design/request')?'沿用的原构思':'作者交回的构思';
  }
  if(command==='prompt'){
    const task=has('reject')?'修复要求':has('design')?'开发要求与工程说明':
      has('original')?'修改要求':'创作要求';
    return '本次发给 Codex · '+task;
  }
  return '';
}

// The same title may refer to a fresh design, another implementation of it,
// or a revision that inherited code. Don't guess the source from the title.
export function independentRun(rows){
  const seen=new Set(rows.map(r=>r.command));
  return seen.has('thread/start')&&seen.has('snapshot')&&
    !['thread/fork','original','comparison','design/request','extension'].some(c=>seen.has(c));
}
export function runOrigin(rows){
  const has=key=>rows.some(e=>e.command===key);
  if(has('native'))return '直接开发 · Codex 原生工具';
  if(has('original')&&has('comparison')&&has('design/request'))return '追改对照 · 同一份原作与修改方案';
  if(has('original'))return has('extension')&&has('fork/verified')?
    '续做 · 沿用原作源码和交付前的会话':'追改 · 沿用原作源码';
  if(has('design/request')&&has('comparison')&&has('fork/verified'))
    return '独立对照 · 沿用构思，未继承作品代码'+(has('location')?' · 工程路径说明有变动':'');
  if(independentRun(rows))return '独立构思 · 新建工程';
  return '';
}

// A new round branches from the previous delivery on its own path. A set of
// single-edit controls for the same work stays available at the old URL.
export function revisionGroup(releases,original,series=''){
  const group=original.groups?.find(s=>s.key===series);
  if(series&&!group)throw Error('没有找到这组对照。');
  const copies=releases.filter(r=>r.variantOf===original.key&&(r.series||'')===series);
  return {group,copies};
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
  const offers=(Array.isArray(pkg.optional)?pkg.optional:[]).filter(line=>typeof line==='string'&&line)
    .map(line=>({line,returned:[]}));
  const matches=[];
  for(const {command,detail,by,number} of rows){
    if(command!=='exit'||by!=='Codex'||!detail)continue;
    const text=authorOutput(detail);
    for(const offer of offers){
      if(text.includes(offer.line)||text.includes(JSON.stringify(offer.line)))offer.returned.push(number);
    }
    const paths=names.filter(key=>text.includes(JSON.stringify(key)+':'));
    const docs=api.filter(([,line])=>text.includes(line)).map(([name])=>name);
    if(paths.length||docs.length)matches.push({number,paths,docs});
  }
  return {names:names.length,docs:api.length,matches,...(offers.length?{offers}:{})};
}
