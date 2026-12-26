
'use strict';

// Each category has its own running total and a fresh row, like a monthly worksheet.
const columns = [
  ['fixed','income','transport','other'],
  ['home','hobby','event','social'],
  ['coffee','food'],
  ['dining','learning','care']
];
const orderKeys=columns.flat();
const drafts=new Map(), detailDrafts=new Map(), opened=new Set(), undoStack=[];
let writes=Promise.resolve(), outstanding=0, exportScope='month', quickCat='dining';
const typeFor=k=>k==='fixed'||k==='income'?k:'expense';
const defaultDay=()=>selected===current?today.getDate():1;
const draftKey=k=>`${selected}/${k}`;
function draft(k){
  const key=draftKey(k);
  if(!drafts.has(key))drafts.set(key,{day:defaultDay(),title:'',amount:'',note:'',paid:false,cat:k==='quick'?quickCat:k});
  return drafts.get(key);
}
function hasDrafts(){
  return outstanding>0||detailDrafts.size>0||[...drafts.values()].some(d=>d.title||d.amount||d.note);
}
function personalDraft(){
  const next=emptyBook();
  if(!book)return next;
  next.entries=book.entries.filter(e=>!e.id.startsWith('demo-'));
  next.goals=book.goals.filter(e=>!e.id.startsWith('demo-'));
  const original=demoBook(today);
  for(const [m,amount] of Object.entries(book.budgets))if(amount!==original.budgets[m])next.budgets[m]=amount;
  return next;
}
function clearSession(){
  drafts.clear(); detailDrafts.clear(); undoStack.length=0; opened.clear(); quickCat='dining';
  clearTimeout(toastTimer);
  const toast=$('#toast');
  toast.classList.remove('show');toast.textContent='';
}
window.addEventListener('beforeunload',e=>{
  if(hasDrafts()||(demo&&book&&undoStack.length)){e.preventDefault();e.returnValue=''}
});
function record(fn,undo=false) {
  outstanding++;
  const op=writes.then(async ()=>{
    if(!book) throw Error('먼저 가계부 잠금을 해제해 주세요.');
    const before=book;
    const next=undo?undoStack.at(-1):structuredClone(before);
    if(!next)return;
    if(!undo)fn(next);
    await save(next);
    if(undo){undoStack.pop();for(const id of detailDrafts.keys())if(!findEntry(id))detailDrafts.delete(id)}
    else {
      undoStack.push(before);
      if(undoStack.length>20)undoStack.shift();
    }
  }).finally(()=>{outstanding--});
  writes=op.catch(()=>{});
  return op;
}
function labels(k){
  return cats[k][0];
}
function categoryOptions(cat) {
  return `<option value="fixed" ${cat==='fixed'?'selected':''}>고정지출</option><option value="income" ${cat==='income'?'selected':''}>수입</option><optgroup label="소비지출">${spending.map(k=>`<option value="${k}" ${k===cat?'selected':''}>${labels(k)}</option>`).join('')}</optgroup>`;
}
function startButton(){
  if(!demo)return `<span class="saved">${ic('CheckCheck',16)}자동 저장</span>`;
  const ready=personalDraft();
  const hasNew=ready.entries.length+ready.goals.length+Object.keys(ready.budgets).length;
  return `<button data-act="start" class="example" title="새로고침하면 예시 변경 사항이 사라집니다"><i></i>예시 모드 ${ic('ChevronDown',13)}</button>
    <button data-act="${hasNew?'keep':'start'}" class="startbtn">${hasNew?'입력한 기록 저장':'내 가계부 시작'}</button>`;
}
function header(){
  return `<header><div class="wrap head">
    ${brand()}<span class="separator"></span>
    <div class="period">
      ${ib('prev','ChevronLeft','이전 달','',19)}
      <h1><button data-act="calendar" title="월 선택">${pretty(selected)}</button></h1>
      ${ib('next','ChevronRight','다음 달','',19)}
      <button class="btn small" data-act="today">이번 달</button>
    </div>
    <div class="tools">
      <span id="savestate">${startButton()}</span>
      ${ib('mask',mask?'EyeOff':'Eye',mask?'금액 보기':'금액 숨기기')}
      ${ib('export','Download','내보내기')}
      ${keyBundle?ib('lock','LockKeyhole','지금 잠그기'):''}
      ${ib('settings','Settings','설정 및 백업','',19)}
    </div>
  </div></header>`;
}
function overview(){
  const {total,fixed,expense,income,budget}=summary();
  const part=(k,name,n)=>`<button class="metric ${k}" data-act="jump" data-val="${k}"><span>${name}</span><strong>${cash(n)}</strong></button>`;
  return `<div class="metric total"><span>총지출 ${ib('explain','Info','지출 계산 기준','',15)}</span><strong>${cash(total)}</strong></div>
    ${part('fixed','고정지출',sum(fixed))}${part('expense','소비지출',sum(expense))}${part('income','수입',income)}
    <button class="metric budget ${budget&&total>budget?'excess':''}" data-act="budget" title="예산 입력">
      <span>${budget?(total>budget?'초과 예산':'남은 예산'):'월 예산'} ${ic('Pencil',13)}</span>
      ${budget?`<strong>${cash(Math.abs(budget-total))}</strong>`:`<b>예산 설정</b>`}
      ${budget&&!mask?`<span class="meter"><i style="width:${Math.min(100,Math.max(0,total/budget*100))}%"></i></span>`:''}
    </button>`;
}
function quickEntry(){
  const d=draft('quick');
  return `<form id="quick" class="quick" autocomplete="off" data-draft="quick">
    <b>${ic('Pencil',16)}빠른 입력</b>
    <label class="choose daypick">${ic('CalendarDays',16)}<select data-field="day" aria-label="빠른 입력 날짜">${dayOptions(selected,d.day)}</select>${ic('ChevronDown',14)}</label>
    <label class="choose catpick"><select data-field="cat" aria-label="빠른 입력 분류">${categoryOptions(d.cat)}</select>${ic('ChevronDown',14)}</label>
    <input data-field="title" aria-label="빠른 입력 항목" maxlength="180" placeholder="항목 입력" value="${esc(d.title)}">
    <label class="qamount"><input data-field="amount" aria-label="빠른 입력 금액" inputmode="numeric" placeholder="금액" value="${mask?'':esc(d.amount)}" ${mask?'disabled':''}><span>원</span></label>
    <input data-field="note" aria-label="빠른 입력 메모" placeholder="메모 (선택)" maxlength="600" value="${esc(d.note)}">
    <button class="btn primary" type="submit">${ic('Plus',17)}추가</button>
  </form>`;
}
function rowCheck(key,d,adding){
  if(key!=='fixed')return '';
  return `<label class="paidcell"><input type="checkbox" data-field="paid" aria-label="${adding?'새 고정지출':esc(d.title)} 납부" ${d.paid?'checked':''}><i>${ic('Check',13)}</i></label>`;
}
function dayText(day){
  return day?String(day).replace(/일$/,'')+'일':'미정';
}
function entryRow(k,e) {
  const adding=!e, d=e||draft(k);
  const name=labels(k)+' '+(adding?'새 행':dayText(e.day)+' '+e.title);
  const attr=adding?`data-draft="${k}"`:`data-entry="${e.id}"`;
  const amount=adding?(mask?'':d.amount):(mask?'•••••':fmt(e.amount));
  const menu=adding
    ?ib('insert','Plus',labels(k)+' 행 추가',`data-val="${k}"`,16)
    :ib('detail','Ellipsis',e.title+' 메모 및 관리',`data-id="${e.id}" aria-expanded="${detailDrafts.has(e.id)}"`,16);
  return `<div class="line ${adding?'newline':''} ${d.note?'noted':''} ${String(amount).length>9?'wideamount':''}" ${attr}>
    ${rowCheck(k,d,adding)}
    <input data-field="day" aria-label="${esc(name)} 날짜" inputmode="numeric" enterkeyhint="next" maxlength="4" value="${esc(adding&&d.day===''?'':dayText(d.day))}" placeholder="일" title="날짜를 모르면 비워 두세요">
    <input data-field="title" aria-label="${esc(name)} 항목" value="${esc(d.title)}" title="${esc(d.title)}" placeholder="항목 추가" maxlength="180" enterkeyhint="next" autocomplete="off">
    <input data-field="amount" aria-label="${esc(name)} 금액" inputmode="numeric" enterkeyhint="done" value="${esc(amount)}" placeholder="금액" autocomplete="off" ${mask?'disabled':''}>
    ${menu}
  </div>${e&&detailDrafts.has(e.id)?detailRow({...e,...detailDrafts.get(e.id)}):''}`;
}
function detailRow(e) {
  return `<div class="editline" data-detail="${e.id}">
    <label>메모<textarea rows="2" data-field="note" aria-label="메모" maxlength="600" placeholder="메모 입력">${esc(e.note)}</textarea></label>
    <div class="detailmove">
      <label>분류<select data-field="cat" aria-label="분류 이동">${categoryOptions(e.cat)}</select></label>
      <label>월<input type="month" data-field="month" aria-label="거래 월" value="${e.month}" min="1900-01" max="2199-12"></label>
    </div>
    <div class="editbuttons"><button data-act="deleteRow" data-id="${e.id}" class="danger">${ic('Trash2',14)}삭제</button>
    <button class="btn small" data-act="detail" data-id="${e.id}">취소</button>
    <button class="btn small primary" data-act="saveDetail" data-id="${e.id}">저장</button></div>
  </div>`;
}
function headTotal(k,rows) {
  return `<span class="categoryTotal">${cash(sum(rows))}</span>`;
}
function categoryTable(k){
  const rows=rowsIn().filter(e=>e.cat===k).sort((a,b)=>(a.day||32)-(b.day||32));
  const fixed=k==='fixed';
  const prev=fixed&&summary(offset(selected,-1)).fixed;
  return `<section class="sheet ${typeFor(k)}" data-cat="${k}" id="cat-${k}" aria-label="${labels(k)} 내역">
    <h2>${ic(cats[k][1],17)}${labels(k)}${headTotal(k,rows)}</h2>
    <div class="line colnames">${fixed?'<span>납부</span>':''}<span>${fixed?'납부일':'날짜'}</span><span>항목</span><span>금액</span><span></span></div>
    <div class="filled">${rows.map(e=>entryRow(k,e)).join('')}</div>
    ${entryRow(k)}
    ${fixed?`<div class="billfoot"><span id="paidcount">납부 ${rows.filter(e=>e.paid).length}/${rows.length}건</span>
      ${prev.length?`<button data-act="copy">${ic('Copy',14)}지난달 불러오기</button>`:''}</div>`:''}
  </section>`;
}
function board(){
  return columns.map(col=>`<div class="sheetcol">${col.map(categoryTable).join('')}</div>`).join('');
}
function bucketList(){
  const year=+selected.slice(0,4), goals=book.goals.filter(g=>g.year===year);
  return `<div class="goalgrid">${Object.entries(groupNames).map(([group,[name,icon]])=>
    `<section><h3>${ic(icon,17)}${name}<small>${group}</small></h3>
    ${goals.filter(g=>g.group===group).map(g=>`<div class="goal" data-goal="${g.id}"><input type="checkbox" aria-label="${esc(g.title)} 완료" ${g.done?'checked':''}>
    <input type="text" aria-label="${name} 목표 수정" value="${esc(g.title)}" title="${esc(g.title)}" maxlength="180">
    ${ib('delGoal','X','목표 삭제',`data-id="${g.id}"`,15)}</div>`).join('')}
    <div class="goal" data-addgoal="${group}"><input aria-label="${name} 목표 추가" maxlength="180" placeholder="목표 추가" value="${esc(draft('goal-'+group).title)}">${ib('addGoal','Plus',name+' 목표 저장',`data-val="${group}"`,16)}</div></section>`).join('')}</div>`;
}
const supplements={list:['거래 내역 검색','Search',listPage],goals:['버킷리스트','Target',bucketList],report:['지출 추이 · 연간 리포트','ChartColumn',()=>chart()+yearPage()]};
function supplement(k) {
  const [title,icon,body]=supplements[k];
  return `<details class="supplement" id="area-${k}" ${opened.has(k)?'open':''}>
    <summary>${ic(icon,17)}${k==='list'?'':selected.slice(0,4)+'년 '}${title}${ic('ChevronDown',17)}</summary>
    <div class="inside">${opened.has(k)?body():''}</div></details>`;
}
function fillArea(k) {
  const zone=$(`#area-${k}`);
  if(!zone?.open)return;
  $('.inside',zone).innerHTML=supplements[k][2]();
  if(k==='report')bindChart();
}
function refreshList(){fillArea('list')}
function draw(){
  app.innerHTML=`${header()}<main class="wrap">
    <section id="overview" aria-label="월간 합계">${overview()}</section>
    <div id="budgetedit" hidden></div>
    ${quickEntry()}
    <div class="boardbar">
      <h2>월간 내역</h2>
      <select aria-label="분류로 이동" class="mobilejump"><option value="">분류로 이동</option>${categoryOptions('')}</select>
      <span class="guidekeys">셀을 눌러 수정 · Enter로 추가</span>
      <div class="sheettools">
        <button data-act="undo" id="undo" ${undoStack.length?'':'disabled'} title="마지막 변경 실행 취소">${ic('RotateCcw',15)}실행 취소</button>
        <button data-act="area" data-val="list">${ic('Search',15)}검색</button>
        <button data-act="area" data-val="goals">${ic('Target',15)}버킷리스트</button>
        <button data-act="area" data-val="report">${ic('ChartColumn',15)}리포트</button>
      </div>
    </div>
    <div id="board">${board()}</div>
    <div id="extras">${Object.keys(supplements).map(supplement).join('')}</div>
    <footer>${demo?'예시에서 바꾼 내용은 새로고침하면 사라져요.':'이 브라우저에만 '+(keyBundle?'암호화해 ':'')+'저장됩니다.'}<button class="textbtn" data-act="${demo?'start':'settings'}">${demo?'내 가계부 시작':'설정 및 백업'}</button><button class="textbtn" data-act="top">맨 위로 ${ic('ChevronUp',14)}</button></footer>
    </main>`;
  document.title=`${pretty(selected)} 가계부 · 차곡`;
  document.querySelectorAll('.supplement').forEach(zone=>{
    zone.ontoggle=()=>{
      if(!zone.isConnected)return;
      const k=zone.id.slice(5);
      if(zone.open){opened.add(k);if(!$('.inside',zone).innerHTML)fillArea(k)}
      else{opened.delete(k);$('.inside',zone).replaceChildren()}
    };
  });
  if(opened.has('report'))bindChart();
}
function go(m=selected) {
  if(!validMonth(m))return tell('1900년부터 2199년까지 선택할 수 있어요.');
  selected=m;allMonths=false;resetFilter();closeDialog();draw();
  window.scrollTo(0,0);
}
function refreshSums() {
  $('#overview').innerHTML=overview();
  $('#savestate').innerHTML=startButton();
  $('#undo').disabled=!undoStack.length;
  const {rows,fixed}=summary();
  for(const k of orderKeys)$(`#cat-${k} .categoryTotal`).textContent=cash(sum(rows.filter(e=>e.cat===k)));
  $('#paidcount').textContent=`납부 ${fixed.filter(e=>e.paid).length}/${fixed.length}건`;
  if(!$('#area-list').contains(document.activeElement))refreshList();
  fillArea('report');
}
function redrawTables(ks=orderKeys){
  for(const k of new Set(ks))$(`#cat-${k}`).outerHTML=categoryTable(k);
  refreshSums();
}
function focusField(node,scroll=false) {
  if(!node)return;
  if(scroll)node.scrollIntoView({block:'center'});
  node.focus();
  if(node.select)node.select();
}
function jump(k) {
  if(k==='expense')k='home';
  focusField($(`#cat-${k} .newline [data-field=title]`),true);
}
function showArea(k){
  const zone=$(`#area-${k}`);
  zone.open=true;
  opened.add(k);
  fillArea(k);
  zone.scrollIntoView({block:'start'});
  if(k==='list')focusField($('#query'));
}


function parseDay(raw,m=selected) {
  const str=String(raw).trim();
  if(!str||str==='미정')return 0;
  const n=Number(/^(\d{1,2})\s*일?$/.exec(str)?.[1]);
  if(!within(n,1,days(m)))throw Error(`날짜는 1일부터 ${days(m)}일까지 입력하거나 비워 두세요.`);
  return n;
}
const cell=(parent,key)=>$(`[data-field="${key}"]`,parent);
const findEntry=(id,from=book)=>from.entries.find(r=>r.id===id);

function readEntry(parent){
  const k=parent.dataset.draft, cat=k==='quick'?cell(parent,'cat').value:k;
  const title=cell(parent,'title').value.trim(), type=typeFor(cat);
  if(!title){focusField(cell(parent,'title'));throw Error('항목을 입력해 주세요.')}
  let day,amount;
  try{day=k==='quick'?+cell(parent,'day').value:parseDay(cell(parent,'day').value)}
  catch(e){focusField(cell(parent,'day'));throw e}
  try{amount=parseWon(cell(parent,'amount').value)}
  catch(e){focusField(cell(parent,'amount'));throw e}
  return {id:uid(),cat,type,month:selected,day,title,amount,note:cell(parent,'note')?.value.trim()||'',
    paid:type!=='fixed'||!!cell(parent,'paid')?.checked};
}
function announce(message){
  tell(demo?`${message} · 예시 모드`:`${message}`);
}
async function insert(parent){
  if(parent.dataset.saving)return;
  if(mask)return tell('금액 보기를 켠 뒤 입력해 주세요.');
  const k=parent.dataset.draft, quick=k==='quick';
  const entry=readEntry(parent);
  parent.dataset.saving='1';
  try{
    await record(next=>next.entries.push(entry));
    const d=draft(k);
    Object.assign(d,{title:'',amount:'',note:'',day:entry.day,paid:false});
    if(quick){
      quickCat=entry.cat;
      cell(parent,'title').value=cell(parent,'amount').value=cell(parent,'note').value='';
    }
    redrawTables([entry.cat]);
    const target=quick?$('#quick'):$(`#cat-${k} .newline`);
    focusField(cell(target,'title'));
    const row=$(`[data-entry="${entry.id}"]`);
    row?.classList.add('recent');
    announce(`${labels(entry.cat)}에 추가했어요`);
  }finally{delete parent.dataset.saving}
}
async function quickAdd(){
  try{await insert($('#quick'))}catch(e){reportError(e)}
}
function detail(id){
  const row=$(`[data-entry="${id}"]`);
  if(!row)return;
  const active=$(`[data-detail="${id}"]`), btn=$('[data-act=detail]',row);
  if(active){detailDrafts.delete(id);active.remove();btn.setAttribute('aria-expanded','false');return}
  row.insertAdjacentHTML('afterend',detailRow(findEntry(id)));
  btn.setAttribute('aria-expanded','true');
  cell(row.nextElementSibling,'note').focus();
}
async function saveDetail(id){
  const div=$(`[data-detail="${id}"]`);
  const cat=cell(div,'cat').value, month=cell(div,'month').value;
  const note=cell(div,'note').value.trim();
  const e=findEntry(id);
  if(!validMonth(month))throw Error('올바른 월을 선택해 주세요.');
  if(e.day>days(month))throw Error(`${pretty(month)}에는 ${e.day}일이 없어요. 먼저 날짜를 바꿔 주세요.`);
  await record(next=>Object.assign(findEntry(id,next),{cat,month,note,type:typeFor(cat),paid:cat!=='fixed'||(e.cat==='fixed'&&e.paid)}));
  detailDrafts.delete(id);redrawTables([e.cat,cat]);announce('변경 사항을 저장했어요');
}
async function changeCell(t,row){
  const f=t.dataset.field, id=row.dataset.entry, e=findEntry(id);
  if(!e)return;
  let val;
  try{
    if(f==='day')val=parseDay(t.value,e.month);
    if(f==='title'){val=t.value.trim();if(!val)throw Error('항목을 비울 수 없어요. 삭제하려면 더보기에서 삭제를 선택하세요.')}
    if(f==='amount')val=parseWon(t.value);
    if(f==='paid')val=t.checked;
    if(e[f]!==val){
      await record(next=>{findEntry(id,next)[f]=val});
      refreshSums();
    }
  }catch(err){reportError(err);val=e[f]}
  if(f==='paid')t.checked=val;
  else{
    t.value=f==='day'?dayText(val):f==='amount'?fmt(val):val;
    t.defaultValue=t.value;
    if(f==='amount')row.classList.toggle('wideamount',t.value.length>9);
    if(f==='title'||f==='day'){
      const item=findEntry(id);
      const prefix=labels(item.cat)+' '+dayText(item.day)+' '+item.title;
      for(const [name,label] of [['title','항목'],['day','날짜'],['amount','금액']])cell(row,name).setAttribute('aria-label',prefix+' '+label);
      cell(row,'title').title=item.title;
      cell(row,'paid')?.setAttribute('aria-label',item.title+' 납부');
      const menu=$('[data-act=detail]',row);
      menu.title=item.title+' 메모 및 관리';
      menu.setAttribute('aria-label',menu.title);
    }
  }
}
function budgetEdit(){
  if(mask)return tell('금액 보기를 켠 뒤 수정해 주세요.');
  const zone=$('#budgetedit');
  if(!zone.hidden){zone.hidden=true;zone.replaceChildren();return}
  const old=book.budgets[selected];
  zone.hidden=false;
  zone.innerHTML=`<label>월 예산 <input inputmode="numeric" aria-label="월 예산 금액" data-field="amount" placeholder="금액" value="${old?fmt(old):''}">원</label>
    ${old?'<button class="textbtn" data-act="clearbudget">해제</button>':''}
    <button class="btn small" data-act="budget">취소</button>
    <button class="btn small primary" data-act="setbudget">저장</button>`;
  focusField($('input',zone));
}
async function goalAdd(group){
  const box=$(`[data-addgoal="${group}"]`), title=$('input',box).value.trim();
  if(!title){focusField($('input',box));throw Error('목표를 입력해 주세요.')}
  const year=+selected.slice(0,4);
  await record(next=>next.goals.push({id:uid(),title,done:false,group,year}));
  draft('goal-'+group).title='';
  refreshSums();fillArea('goals');focusField($(`[data-addgoal="${group}"] input`));
}
async function sheetAction(a,v,id){
  switch(a){
    case 'top':case 'page':window.scrollTo(0,0);break;
    case 'jump':jump(v);break;
    case 'area':showArea(v);break;
    case 'add':focusField(cell($('#quick'),'title'),true);break;
    case 'edit':{
      const e=findEntry(id);
      if(selected!==e.month)go(e.month);
      const row=$(`[data-entry="${id}"]`);
      focusField(cell(row,'title'),true);break;
    }
    case 'insert':await insert($(`#cat-${v} .newline`));break;
    case 'detail':detail(id);break;
    case 'saveDetail':await saveDetail(id);break;
    case 'deleteRow':{
      const e=findEntry(id);
      await record(next=>{next.entries=next.entries.filter(r=>r.id!==id)});
      detailDrafts.delete(id);redrawTables([e.cat]);tell('삭제했어요. 실행 취소로 복구할 수 있어요.');break;
    }
    case 'budget':budgetEdit();break;
    case 'clearbudget':case 'setbudget':{
      const n=a==='setbudget'?parseWon($('#budgetedit input').value):0;
      if(n<0)throw Error('예산은 양수로 입력해 주세요.');
      await record(next=>{if(n)next.budgets[selected]=n;else delete next.budgets[selected]});
      budgetEdit();refreshSums();break;
    }
    case 'undo':
      if(!undoStack.length)break;
      await record(null,true);
      redrawTables();fillArea('goals');announce('마지막 변경을 취소했어요');break;
    case 'addGoal':await goalAdd(v);break;
    case 'delGoal':
      await record(next=>next.goals=next.goals.filter(g=>g.id!==id));
      refreshSums();fillArea('goals');tell('목표를 삭제했어요. 실행 취소로 복구할 수 있어요.');break;
  }
}
function rememberInput(t){
  const section=t.closest('[data-detail]');
  if(section){
    const id=section.dataset.detail;
    detailDrafts.set(id,{note:cell(section,'note').value,cat:cell(section,'cat').value,month:cell(section,'month').value});
  }
  const area=t.closest('[data-draft]');
  if(area&&t.dataset.field){
    const k=area.dataset.draft, f=t.dataset.field;
    draft(k)[f]=f==='paid'?t.checked:f==='day'&&k==='quick'?Number(t.value):t.value;
    if(f==='cat')quickCat=t.value;
  }
  const g=t.closest('[data-addgoal]');
  if(g&&t.matches('input'))draft('goal-'+g.dataset.addgoal).title=t.value;
}
app.addEventListener('input',e=>{
  const t=e.target;
  const typingDigit=e.inputType==='insertText'&&/^\d$/.test(e.data);
  const validMoney=/^-?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(t.value);
  if(!e.isComposing&&t.dataset.field==='amount'&&/^-?[\d,]+$/.test(t.value)&&(validMoney||typingDigit||e.inputType?.startsWith('delete'))){
    const raw=t.value.replace(/,/g,'');
    if(raw.replace('-','').length<=13&&Number.isSafeInteger(Number(raw))&&Number(raw)!==0){
      const remaining=t.value.slice(t.selectionStart).replace(/,/g,'').length;
      t.value=fmt(Number(raw));
      let pos=t.value.length, rest=remaining;
      while(pos>0&&rest>0){if(t.value[--pos]!==',')rest--}
      t.setSelectionRange(pos,pos);
    }
  }
  rememberInput(t);
});
app.addEventListener('change',async e=>{
  const t=e.target, row=t.closest('[data-entry]'), goal=t.closest('[data-goal]');
  if(t.matches('.mobilejump')&&t.value){jump(t.value);t.value='';return}
  if(row&&t.dataset.field)return changeCell(t,row);
  if(goal){
    const done=t.type==='checkbox', val=done?t.checked:t.value.trim();
    try{
      if(!done&&!val)throw Error('목표를 입력해 주세요.');
      await record(next=>next.goals.find(g=>g.id===goal.dataset.goal)[done?'done':'title']=val);
      refreshSums();
    }catch(err){reportError(err);fillArea('goals')}
  }
  if(t.dataset.field==='day'&&t.closest('.newline')){
    try{const n=parseDay(t.value);t.value=dayText(n);draft(t.closest('.newline').dataset.draft).day=n}
    catch(err){tell(err.message)}
    return;
  }
  rememberInput(t);
});
app.addEventListener('focusin',e=>{
  const t=e.target;
  if(!t.matches('input[data-field]')||t.type==='checkbox'||t.type==='month')return;
  if(t.dataset.field==='day')t.value=t.value.replace(/일|미정/g,'');
  if(t.closest('.line'))t.select();
});
app.addEventListener('focusout',e=>{
  const t=e.target;
  if(t.dataset.field==='day'&&t.closest('.line')){
    try{t.value=dayText(parseDay(t.value))}catch{}
  }
});
app.addEventListener('keydown',async e=>{
  if(e.isComposing||e.keyCode===229||dialog.open)return;
  const t=e.target, f=t.dataset.field, row=t.closest('.line'), next=t.closest('[data-draft]');
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&!t.matches('input,select,textarea')){
    e.preventDefault();$('#undo')?.click();return;
  }
  if(e.key==='Escape'){
    if(t.closest('[data-detail]'))detail(t.closest('[data-detail]').dataset.detail);
    else if(t.closest('#budgetedit'))budgetEdit();
    else if(row?.dataset.entry&&f&&f!=='paid'){t.value=t.defaultValue;t.blur()}
    else if(next&&f&&f!=='paid'&&f!=='cat'&&t.tagName!=='SELECT'){t.value='';rememberInput(t);t.blur()}
    return;
  }
  if(row&&['day','amount','title'].includes(f)&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();
    const lines=[...row.closest('.sheet').querySelectorAll('.line:not(.colnames)')];
    const dest=lines[lines.indexOf(row)+(e.key==='ArrowUp'?-1:1)];
    if(dest)focusField(cell(dest,f));
    return;
  }
  if(e.key!=='Enter'||!t.matches('input:not([type="checkbox"])'))return;
  if(t.closest('#budgetedit')){e.preventDefault();$('#budgetedit [data-act=setbudget]').click();return}
  if(t.closest('[data-addgoal]')){e.preventDefault();$('button',t.parentElement).click();return}
  if(t.closest('[data-goal]')){e.preventDefault();t.blur();return}
  if(!row&&!next)return;
  e.preventDefault();
  if(next){
    if(f==='day'){focusField(cell(next,'title'));return}
    if(f==='title'&&!cell(next,'amount').value){focusField(cell(next,'amount'));return}
    try{await insert(next)}catch(err){reportError(err)}
  }else if(row.dataset.entry){
    const to=f==='day'?cell(row,'title'):f==='title'?cell(row,'amount'):null;
    if(to&&!to.disabled)focusField(to);
    else{
      const lines=[...row.closest('.sheet').querySelectorAll('.line:not(.colnames)')];
      focusField(cell(lines[lines.indexOf(row)+1],'title'));
    }
  }
});
app.addEventListener('paste',async e=>{
  const t=e.target, zone=t.closest('[data-draft]');
  if(!zone||!t.matches('input'))return;
  const raw=e.clipboardData.getData('text/plain');
  if(!raw.includes('\t'))return;
  e.preventDefault();
  try{
    if(mask)throw Error('먼저 금액 보기를 켜 주세요.');
    const k=zone.dataset.draft, cat=k==='quick'?cell(zone,'cat').value:k;
    const day=k==='quick'?+cell(zone,'day').value:parseDay(cell(zone,'day').value);
    const list=parseLedgerPaste(raw,selected,day);
    const entries=list.map(row=>({...row,id:uid(),month:selected,cat,type:typeFor(cat),paid:cat!=='fixed'}));
    await record(next=>{for(const entry of entries)next.entries.push(entry)});
    redrawTables([cat]);
    announce(`${labels(cat)}에 ${list.length}건 추가했어요`);
    focusField(k==='quick'?cell($('#quick'),'title'):$(`#cat-${cat} .newline [data-field=title]`));
  }catch(err){reportError(err)}
});
readBook();
