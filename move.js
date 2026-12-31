'use strict';

const canSettle=e=>e?.type==='flow'||e?.type==='fixed';
const reopenLabel=e=>e.type==='flow'?'예정으로':'납부 취소';
function orderedRows(key,source=book){
  return source.entries.filter(e=>e.month===selected&&tableKey(e.cat)===key)
    .sort((a,b)=>(canSettle(a)?Number(a.paid)-Number(b.paid):0)||
      (a.rank??Infinity)-(b.rank??Infinity)||
      (key==='subscription'?(a.endDate||'9999').localeCompare(b.endDate||'9999'):
        flowTableKeys.includes(key)?a.day-b.day:(a.day||32)-(b.day||32)));
}
function orderButton(key,rows){
  return rows.some(e=>e.rank!==undefined)?ib('dateOrder','ArrowDownWideNarrow',key==='subscription'?'종료일순으로 정렬':'날짜순으로 정렬',`data-val="${key}"`,14):'';
}
function rowHandle(e){
  if(!e)return '<span class="emptygrip"></span>';
  const hint=e.type==='flow'?(e.paid?'위로 끌어 완료 해제 · 눌러서 이동':'완료 줄에 끌어 놓기 · 눌러서 이동'):
    e.type==='fixed'&&!e.paid?'미완료 · 눌러서 완료 처리':'끌어서 이동하거나 눌러서 분류·순서 변경';
  return `<button type="button" class="grip" data-act="move" data-id="${e.id}" aria-label="${esc(e.title)} 이동" title="${hint}" aria-expanded="false" aria-haspopup="dialog">${ic('GripVertical',14)}</button>`;
}
function sectionHandle(k){
  return `<button class="grip sectiongrip" data-act="swap" data-val="${k}" title="끌어서 다른 표와 자리 바꾸기" aria-label="${labels(k)} 표 위치 변경" aria-expanded="false" aria-haspopup="dialog">${ic('GripVertical',15)}</button>`;
}
function convertEntry(e,cat){
  if(e.cat===cat)return;
  const changesTable=tableKey(e.cat)!==tableKey(cat);
  const was=e.type;
  const next=typeFor(cat);
  if(next==='flow'){
    if(e.amount!==null&&e.amount<=0)throw Error('0원과 환불은 입출금 일정으로 옮길 수 없어요.');
    const state=was==='flow'&&isInflow(e.cat)===isInflow(cat)?e.status:'check';
    Object.assign(e,asSchedule({...e,cat},state));
  }else{
    e.paid=true;
    delete e.status;
    Object.assign(e,{cat,type:next});
  }
  if(changesTable)delete e.rank;
}
function markMoved(node,focus){
  if(!node)return;
  node.classList.add('recent');
  if(focus){
    node.scrollIntoView({block:'nearest',inline:'nearest'});
    $('.grip',node)?.focus({preventScroll:true});
  }
}
async function relocate(id,cat,index=null,focus=true){
  const before=findEntry(id);
  if(!before||before.month!==selected||!Object.hasOwn(cats,cat))return;
  const source=tableKey(before.cat), dest=tableKey(cat);
  if(before.cat===cat&&(index===null||index===shownRows(source).findIndex(e=>e.id===id)))return;
  if(detailDrafts.has(id))throw Error('수정 중인 내용을 먼저 저장하거나 취소해 주세요.');
  await record(next=>{
    const item=findEntry(id,next);
    convertEntry(item,cat);
    if(index!==null){
      const list=shownRows(dest,orderedRows(dest,next)).filter(e=>e.id!==id);
      list.splice(Math.max(0,index),0,item);
      list.forEach((e,i)=>e.rank=i);
    }
  });
  redrawTables([source,dest]);
  markMoved($(`[data-entry="${id}"]`),focus);
  announce(before.cat===cat?'순서를 바꿨어요':`분류 변경 · ${labels(cat)}${findEntry(id).status==='check'?' · 상태를 확인해 주세요':''}`);
}
async function settleEntry(id,done,focus){
  const entry=findEntry(id);
  if(!canSettle(entry)||entry.month!==selected||entry.paid===done||entry.type==='fixed'&&!done)return;
  await record(next=>{
    const item=findEntry(id,next);
    if(item.type==='flow')Object.assign(item,asSchedule(item,done?'done':'planned'));
    else item.paid=done;
  });
  redrawTables([entry.cat]);
  const row=$(`[data-entry="${id}"]`);
  if(focus&&row){
    row.querySelector('.grip').focus({preventScroll:true});
    row.scrollIntoView({block:'nearest'});
  }
  announce(done?'완료로 옮겼어요. 실행 취소로 되돌릴 수 있어요.':entry.type==='flow'?'예정으로 되돌렸어요':'납부 표시를 해제했어요');
}
async function tradeTables(a,b,focus=true){
  if(a===b||!defaultLayout.includes(a)||!defaultLayout.includes(b))return;
  await record(next=>{
    next.layout=(next.layout||defaultLayout).map(k=>k===a?b:k===b?a:k);
  });
  redrawTables();
  markMoved($(`#cat-${a} h2`),focus);
  announce(`${labels(a)} · ${labels(b)} 위치를 바꿨어요`);
}

let moveOrigin=null, drag=null, swallowClick=false;
function closeMoveMenu(focus=false){
  $('#moveMenu')?.remove();
  moveOrigin?.setAttribute('aria-expanded','false');
  if(focus&&moveOrigin?.isConnected)moveOrigin.focus({preventScroll:true});
  moveOrigin=null;
}
function movePicker(id,section){
  const swapping=!!section;
  const entry=swapping?null:findEntry(id);
  const origin=swapping?$(`#cat-${section} .sectiongrip`):$(`[data-entry="${id}"] .grip`);
  if(origin===moveOrigin)return closeMoveMenu(true);
  closeMoveMenu();
  if(!origin)return;
  const menu=document.createElement('div');
  menu.id='moveMenu';
  menu.setAttribute('role','dialog');
  menu.setAttribute('aria-label',swapping?'표 위치 바꾸기':'항목 이동');
  const currentKey=swapping?section:entry.cat;
  const list=swapping?[]:shownRows(tableKey(currentKey)).filter(e=>entry.type!=='flow'||e.paid===entry.paid);
  const n=list.indexOf(entry);
  const choices=keys=>`<div class="moveoptions">${keys.map(k=>
    `<button data-act="${swapping?'swapTo':'moveTo'}" data-val="${k}" data-id="${swapping?section:id}" ${currentKey===k?'disabled':''}>${labels(k)}</button>`).join('')}</div>`;
  menu.innerHTML=`<div class="movehead"><b>${swapping?labels(section)+' 표 위치 변경':esc(entry.title)+' 이동'}</b>${ib('moveClose','X','이동 메뉴 닫기','',16)}</div>
    ${swapping?'<p>자리를 맞바꿀 표를 선택하세요.</p>':`<div class="step">
      <button data-act="step" data-val="-1" data-id="${id}" ${n<=0?'disabled':''}>${ic('ArrowUp',14)}위로</button>
      <button data-act="step" data-val="1" data-id="${id}" ${n>=list.length-1?'disabled':''}>${ic('ArrowDown',14)}아래로</button>
    </div>`}
    ${canSettle(entry)&&(entry.type==='flow'||!entry.paid)?`<button type="button" class="settle-action" data-act="settle" data-val="${entry.paid?'open':'done'}" data-id="${id}">${ic(entry.paid?'RotateCcw':'CircleCheck',15)}${entry.paid?reopenLabel(entry):'완료'}</button>`:''}
    ${swapping?choices(book.layout||defaultLayout):`<p>입출금 일정</p>${choices(flowCats)}<p>일반 수입 · 지출</p>${choices(['income',...fixedCats,...spending])}`}`;
  document.body.append(menu);
  moveOrigin=origin;
  origin.setAttribute('aria-expanded','true');
  const rect=origin.getBoundingClientRect();
  const x=Math.min(innerWidth-menu.offsetWidth-8,Math.max(8,rect.right+4));
  const y=Math.min(innerHeight-menu.offsetHeight-8,Math.max(8,rect.top-12));
  menu.style.left=x+'px';menu.style.top=y+'px';
  $('button:not(:disabled)',menu).focus({preventScroll:true});
}
async function moveAction(a,v,id){
  if(a==='move')return movePicker(id,null);
  if(a==='swap')return movePicker(null,v);
  if(a==='moveClose')return closeMoveMenu(true);
  closeMoveMenu();
  if(a==='settle')return settleEntry(id,v==='done',true);
  if(a==='moveTo')return relocate(id,v);
  if(a==='swapTo')return tradeTables(id,v);
  if(a==='step'){
    const item=findEntry(id), group=shownRows(tableKey(item.cat));
    return relocate(id,item.cat,group.indexOf(item)+Number(v));
  }
  if(a==='dateOrder'){
    await record(next=>{for(const e of orderedRows(v,next))delete e.rank});
    redrawTables([v]);announce(v==='subscription'?'종료일순으로 정렬했어요':'날짜순으로 정렬했어요');
  }
}

// Restrict gestures to explicit handles so copying cells and touch scrolling
// elsewhere keep their normal behaviour.
function clearDestination(){
  drag?.zone?.classList.remove('drop-ready');
  drag?.table?.classList.remove('dropzone','reopening');
  drag?.line?.classList.remove('dropbefore','dropafter');
  if(drag){drag.zone=null;drag.table=null;drag.line=null;drag.target=null}
}
function stopMoving(focus=false){
  closeMoveMenu(focus);
  if(!drag)return;
  clearDestination();
  if(drag.raf)cancelAnimationFrame(drag.raf);
  drag.ghost?.remove();
  drag.origin.classList.remove('lifting');
  document.body.classList.remove('moving','can-finish');
  if(drag.ghost) {
    swallowClick=true;
    setTimeout(()=>swallowClick=false,350);
  }
  drag=null;
}
function pointDestination(){
  const {x,y,ghost,section,id}=drag;
  const node=document.elementFromPoint(x,y);
  const table=node?.closest('.sheet'), line=node?.closest('[data-entry]');
  clearDestination();
  ghost.style.transform=`translate(${Math.max(4,Math.min(x+12,innerWidth-ghost.offsetWidth-5))}px,${Math.max(4,y-38)}px)`;
  const key=table?.dataset.cat;
  if(!key||section&&(!defaultLayout.includes(key)||key===section)){
    ghost.textContent=section?labels(section):findEntry(id)?.title||'';
    return;
  }
  const item=section?null:findEntry(id);
  const band=node.closest('.done-band');
  const inDone=!!node.closest('.settled');
  const same=item&&tableKey(item.cat)===key;
  // A completion drop never changes category, date, amount or manual rank.
  if(band||(inDone&&(!same||!item?.paid))){
    if(!canSettle(item)||item.paid||(!band&&!same)){
      ghost.textContent=section?labels(section):item?.title||'';
      return;
    }
    drag.zone=$('.done-band',table);
    drag.zone.classList.add('drop-ready');
    drag.target={done:true};
    ghost.textContent=`완료 · ${item.title}`;
    return;
  }
  drag.table=table;
  if(same&&item.type==='flow'&&item.paid&&!inDone){
    if(node.closest('.filled,.newline')){
      table.classList.add('reopening');
      ghost.textContent=`${reopenLabel(item)} · ${item.title}`;
      drag.target={done:false};
    }else ghost.textContent=item.title;
    return;
  }
  table.classList.add('dropzone');

  if(section){
    ghost.textContent=`${labels(section)} ↔ ${labels(key)}`;
    drag.target={key};return;
  }
  if(!item)return;
  const cat=flowTableKeys.includes(key)?(same?item.cat:line?.dataset.kind||draft(key).cat):key;
  ghost.textContent=`${item.title} → ${labels(cat)}`;
  const lines=Array.from(table.querySelectorAll('[data-entry]')).filter(el=>el.dataset.entry!==id);
  if(line?.dataset.entry===id)return;
  let index=lines.findIndex(el=>{
    const r=el.getBoundingClientRect();
    return y<r.top+r.height/2;
  });
  if(index<0)index=lines.length;
  drag.line=lines[index]||(inDone?null:$('.newline',table));
  if(!inDone&&drag.line?.closest('.settled'))drag.line=$('.newline',table);
  if(drag.line)drag.line.classList.add('dropbefore');
  else if(inDone&&lines.length){
    drag.line=lines.at(-1);
    drag.line.classList.add('dropafter');
  }
  drag.target={cat,index};
}
function edgeScroll(){
  if(!drag?.ghost)return;
  const top=$('header').getBoundingClientRect().bottom+32;
  const velocity=drag.y<top?-Math.min(19,(top-drag.y)/3):drag.y>innerHeight-50?Math.min(19,(drag.y-innerHeight+50)/3):0;
  if(velocity){window.scrollBy(0,velocity);pointDestination()}
  drag.raf=requestAnimationFrame(edgeScroll);
}
document.addEventListener('pointerdown',e=>{
  swallowClick=false;
  const node=e.target.closest('.grip');
  if(!e.target.closest('#moveMenu')&&moveOrigin!==node)closeMoveMenu();
  if(drag||!node||e.button!==0||e.isPrimary===false||busy)return;
  const {id,val}=node.dataset;
  drag={node,origin:node.closest(id?'[data-entry]':'h2'),id,section:val,
    pointer:e.pointerId,startX:e.clientX,startY:e.clientY};
});
document.addEventListener('pointermove',e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  const x=drag.x=e.clientX,y=drag.y=e.clientY;
  if(!drag.ghost){
    if(Math.hypot(x-drag.startX,y-drag.startY)<6)return;
    if(!drag.node.isConnected)return stopMoving();
    closeMoveMenu();
    drag.node.setPointerCapture?.(e.pointerId);
    document.body.classList.add('moving');
    const item=drag.id&&findEntry(drag.id);
    if(canSettle(item)&&!item.paid)document.body.classList.add('can-finish');
    drag.origin.classList.add('lifting');
    drag.ghost=document.createElement('div');drag.ghost.className='draglabel';
    document.body.append(drag.ghost);
    drag.raf=requestAnimationFrame(edgeScroll);
  }
  e.preventDefault();
  pointDestination();
},{passive:false});
document.addEventListener('pointerup',async e=>{
  if(!drag||drag.pointer!==e.pointerId)return;
  if(!drag.ghost){drag=null;return}
  drag.x=e.clientX;drag.y=e.clientY;
  pointDestination();
  const {target,id,section}=drag;
  stopMoving();
  if(!target)return;
  try{
    await writes;
    if(section)await tradeTables(section,target.key,false);
    else if(target.done!==undefined)await settleEntry(id,target.done,false);
    else await relocate(id,target.cat,target.index,false);
  }catch(error){reportError(error)}
});
document.addEventListener('click',e=>{
  if(swallowClick){e.stopImmediatePropagation();e.preventDefault();swallowClick=false}
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(moveOrigin||drag)){
    e.preventDefault();e.stopPropagation();stopMoving(true);return;
  }
  if(moveOrigin&&e.key==='Tab'){
    const list=Array.from(document.querySelectorAll('#moveMenu button:not(:disabled)'));
    if((e.shiftKey&&e.target===list[0])||(!e.shiftKey&&e.target===list.at(-1))){
      e.preventDefault();list[e.shiftKey?list.length-1:0].focus();
    }
  }
},true);
document.addEventListener('pointercancel',()=>stopMoving());
window.addEventListener('blur',()=>stopMoving());
window.addEventListener('resize',()=>closeMoveMenu());
window.addEventListener('scroll',()=>closeMoveMenu(),{passive:true});
