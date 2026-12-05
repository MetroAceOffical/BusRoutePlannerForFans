/** Page-local trail. Neither credentials nor SDK service objects belong here. */
export function createTrail(limit=32){
 const stack=[];
 return {get length(){return stack.length},push(view){if(!view||view.screen==='loading')return;stack.push(view);if(stack.length>limit)stack.shift()},
  pop(){return stack.pop()??null},clear(){stack.length=0}};
}
export function chooseDirection(group,id){
 const dirs=group?.directions||[];
 return dirs.find(d=>d.id===id)||dirs.find(d=>d.ready&&d.boardable!==false)||dirs.find(d=>d.boardable!==false&&!d.error)||dirs.find(d=>d.ready)||dirs[0];
}
