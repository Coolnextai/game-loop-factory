// Reconstruct the exact message from the shared, anonymised texts.
// Names are for the reader of the report, never part of the model input.
export function message(report,group,round){
  const {wish}=group;
  const candidates=Object.fromEntries(round.order.map((n,i)=>['C'+(i+1),report.candidates[n].text]));
  const history=Object.fromEntries(report.history.map(({text},i)=>['H'+(i+1),text]));
  return report.instruction+'\n\n'+JSON.stringify({wish,candidates,history});
}
export function verdict(report,round){
  const result=JSON.parse(round.answer);
  const names=Object.fromEntries([
    ...round.order.map((n,i)=>['C'+(i+1),report.candidates[n].title]),
    ...report.history.map(({title},i)=>['H'+(i+1),title])
  ]);
  return {...result,names,index:result.pick===null?null:round.order[Number(result.pick.slice(1))-1]};
}

export const named=(text,names)=>text.replace(/[CH]\d+/g,id=>Object.hasOwn(names,id)?'《'+names[id]+'》':id);
