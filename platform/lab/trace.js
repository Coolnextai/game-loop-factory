// A shell pipeline or a later command can return zero after a failure. Keep
// the actual exit code and surface the diagnostic separately, without treating
// source listings that mention an error class as failed runs.
export function outputWarning(output){
  return output?.match(/Timeout [0-9]+ms exceeded|^(?:✘\s*)?\[ERROR\](?=\s|$)|^NOT FOUND\b|^AssertionError\b|^(?:[\w.]+: )?(?:Reference|Type|Syntax|Range|URI|Eval)Error:(?=\s|$)/im)?.[0];
}

export function eventTab(command){
  if(command==='exec'||command==='exit')return 'cmd';
  if(command==='diff')return 'code';
  if(command==='view')return 'view';
  if(command==='prompt'||command==='design/request')return 'prompt';
  return 'all';
}
