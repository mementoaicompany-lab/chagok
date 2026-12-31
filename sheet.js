'use strict';

// Schedule and fixed bills stay at the top. Other groups can trade positions.
const defaultLayout=['home','coffee','dining','income','food','transport','hobby','learning','care','event','social','other'];
const orderKeys=['flow',...fixedCats,...defaultLayout];
const tableKey=cat=>flowCats.includes(cat)?'flow':cat;
const drafts=new Map(), detailDrafts=new Map(), opened=new Set(), undoStack=[];
let writes=Promise.resolve(), outstanding=0, exportScope='month', quickCat='dining';
const typeFor=k=>flowCats.includes(k)?'flow':fixedCats.includes(k)?'fixed':k==='income'?'income':'expense';
const defaultDay=()=>selected===current?today.getDate():1;
const draftKey=k=>`${selected}/${k}`;
function draft(k){
  const key=draftKey(k);
  if(!drafts.has(key))drafts.set(key,{day:defaultDay(),endDate:null,title:'',amount:'',note:'',paid:false,status:'planned',cat:k==='quick'?quickCat:k==='flow'?'rent':k});
  return drafts.get(key);
}
function hasDrafts(){
  return outstanding>0||detailDrafts.size>0||[...drafts.values()].some(d=>d.title||d.amount||d.note||d.endDate);
}
function personalDraft(){
  const next=emptyBook();
  if(!book)return next;
  if(book.layout)next.layout=book.layout.slice();
  next.balances=structuredClone(book.balances);
  next.entries=book.entries.filter(e=>!e.id.startsWith('demo-'));
  next.goals=book.goals.filter(e=>!e.id.startsWith('demo-'));
  const original=demoBook(today);
  for(const [m,amount] of Object.entries(book.budgets))if(amount!==original.budgets[m])next.budgets[m]=amount;
  return next;
}
function clearSession(){
  stopMoving();drafts.clear(); detailDrafts.clear(); undoStack.length=0; opened.clear(); quickCat='dining';
  clearTimeout(toastTimer);
  const toast=$('#toast');
  toast.classList.remove('show');toast.textContent='';
}
window.addEventListener('beforeunload',e=>{
  if(hasDrafts()||((demo||temporary)&&book&&undoStack.length)){e.preventDefault();e.returnValue=''}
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
  return k==='flow'?'입출금 일정':k==='income'?'일반 수입':cats[k][0];
}
function categoryOptions(cat) {
  return `<optgroup label="입출금 일정">${flowOptions(cat)}</optgroup>
    ${fixedCats.map(k=>`<option value="${k}" ${cat===k?'selected':''}>${labels(k)}</option>`).join('')}<option value="income" ${cat==='income'?'selected':''}>일반 수입</option>
    <optgroup label="소비지출">${spending.map(k=>`<option value="${k}" ${k===cat?'selected':''}>${labels(k)}</option>`).join('')}</optgroup>`;
}
function startButton(){
  if(temporary)return `<button data-act="settings" class="example" title="새로고침하면 수정 내용이 사라집니다"><i></i>미리보기</button>
    <button data-act="savePreview" class="startbtn">이 브라우저에 저장</button>`;
  if(!demo)return `<span class="saved">${ic('CheckCheck',16)}자동 저장</span>`;
  const ready=personalDraft();
  const hasNew=ready.layout||Object.keys(ready.balances).length||ready.entries.length+ready.goals.length+Object.keys(ready.budgets).length;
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
      <button class="btn small" data-act="today">${current<startMonth?'시작 월':'이번 달'}</button>
    </div>
    <div class="sheettools">
      <button data-act="undo" id="undo" ${undoStack.length?'':'disabled'} title="마지막 변경 실행 취소">${ic('RotateCcw',15)}실행 취소</button>
      <button data-act="area" data-val="list">${ic('Search',15)}검색</button>
      <button data-act="area" data-val="goals">${ic('Target',15)}버킷리스트</button>
      <button data-act="area" data-val="report">${ic('ChartColumn',15)}리포트</button>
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
  const {rows,total,income,budget,flows:f,expense}=summary();
  const uncertain=rows.filter(e=>e.amount===null).length;
  const part=(k,name,n,sub)=>`<button class="metric ${k}${!n&&f[k]?.open.length?' pending':''}" data-act="jump" data-val="${k}"><span>${name}</span><strong>${cash(n)}</strong><small>${sub}</small></button>`;
  const outstanding=(a,name)=>a.open.length?`${name} ${a.open.every(e=>e.amount===null)?'미정':cash(sum(a.open))}`:a.done.length?'모두 완료':'등록된 일정 없음';
  return `<div class="metricpair">${part('rent','월세 입금 완료',sum(f.rent.done),outstanding(f.rent,'받을 돈'))}
    ${part('loan','대출 출금 완료',sum(f.loan.done),outstanding(f.loan,'나갈 돈'))}</div>
    <div class="metricpair"><div class="metric net${!f.rent.done.length&&!f.loan.done.length&&(f.rent.open.length||f.loan.open.length)?' pending':''}"><span>월세 − 대출 ${ib('explain','Info','금액 계산 기준','',13)}</span><strong>${cash(f.net)}</strong><small>예상 차액 ${cash(f.estimate)}</small></div>
    ${part('income','일반 수입',income,'월세 제외')}</div>
    <div class="metricpair">${part('expense','생활비 합계',total,`소비 ${cash(sum(expense))}${uncertain?` · 금액 미정 ${uncertain}건`:''}`)}
    <button class="metric budget ${budget&&total>budget?'excess':''}" data-act="budget" title="생활비 예산 설정">
      <span>${budget?(total>budget?'예산 초과':'남은 예산'):'생활비 예산'} ${ic('Pencil',12)}</span>
      ${budget?`<strong>${cash(Math.abs(budget-total))}</strong><small>예산 ${cash(budget)}</small>`:`<b>예산 설정</b><small>고정지출 · 구독 · 소비</small>`}
    </button></div>`;
}
function quickEntry(){
  const d=draft('quick'),flow=flowCats.includes(d.cat),subscription=d.cat==='subscription';
  return `<form id="quick" class="quick ${flow?'scheduled':''} ${isInflow(d.cat)?'inflow':''}" autocomplete="off" data-draft="quick">
    <div class="quick-part quick-first"><b>${ic('Pencil',14)}빠른 입력</b>
    <label class="choose daypick" ${subscription?'hidden':''}>${ic('CalendarDays',14)}<select data-field="day" aria-label="빠른 입력 날짜">${dayOptions(selected,d.day)}</select>${ic('ChevronDown',12)}</label>
    ${endDateInput(d,'빠른 입력',true,!subscription)}
    <label class="choose catpick"><select data-field="cat" aria-label="빠른 입력 분류">${categoryOptions(d.cat)}</select>${ic('ChevronDown',12)}</label>
    </div><div class="quick-part quick-value"><input data-field="title" aria-label="빠른 입력 항목" maxlength="180" placeholder="항목 입력" value="${esc(d.title)}">
    <label class="qamount"><input data-field="amount" aria-label="빠른 입력 금액" inputmode="numeric" placeholder="금액" title="비워 두거나 미정을 입력할 수 있어요" value="${mask?'':esc(d.amount)}" ${mask?'disabled':''}><span>원</span></label>
    </div><div class="quick-part quick-last"><label class="choose statepick" ${flow?'':'hidden'}><select data-field="status" aria-label="빠른 입력 상태">${statusOptions(d.cat,d.status)}</select>${ic('ChevronDown',12)}</label>
    <input data-field="note" aria-label="빠른 입력 메모" placeholder="메모" maxlength="600" value="${esc(d.note)}">
    <button class="btn primary" type="submit">${ic('Plus',15)}추가</button></div>
  </form>`;
}
function rowCheck(key,d,adding){
  if(!fixedCats.includes(key))return '';
  return `<label class="paidcell"><input type="checkbox" data-field="paid" aria-label="${adding?'새 '+labels(key):esc(d.title)} 납부" ${d.paid?'checked':''}><i>${ic('Check',13)}</i></label>`;
}
function dayText(day){
  return day?String(day).replace(/일$/,'')+'일':'미정';
}
function dayInput(d,name){
  return `<input data-field="day" aria-label="${esc(name)} 날짜" inputmode="numeric" enterkeyhint="next" maxlength="4" value="${esc(d.day===''?'':dayText(d.day))}" placeholder="미정" aria-haspopup="dialog" aria-expanded="false" title="날짜 또는 미정 선택 · 직접 입력 가능">`;
}
const endDateText=date=>date?date.replaceAll('-','.'): '미정';
function endDateInput(entry,name,quick=false,hide=false){
  return `<label class="enddate-cell ${quick?'choose daypick':''}" ${hide?'hidden':''}>
    <input type="date" data-field="endDate" min="1900-01-01" max="2199-12-31" value="${esc(entry.endDate??'')}" ${hide?'disabled':''}
      aria-label="${esc(name)} 종료일" title="연·월·일 선택 · 비워 두면 미정">
    <span class="enddate-preview" aria-hidden="true">${endDateText(entry.endDate)}</span>
  </label>`;
}
function readEndDate(t){
  if(!t.validity.valid)throw Error('종료일을 연·월·일까지 선택해 주세요.');
  return parseEndDate(t.value);
}
function refreshEndDate(t){
  const preview=$('.enddate-preview',t.parentElement);
  preview.textContent=endDateText(t.value);
}
// Keep direct keyboard input and multi-row paste on the original date cell.
let dateCell=null;
function closeDayMenu(){
  $('#dayMenu')?.remove();
  dateCell?.setAttribute('aria-expanded','false');
  dateCell?.removeAttribute('aria-controls');
  dateCell=null;
}
function openDayMenu(t,keyboard=false){
  closeDayMenu();
  dateCell=t;
  const popup=document.createElement('div');
  popup.id='dayMenu';
  popup.setAttribute('role','dialog');
  popup.setAttribute('aria-label',pretty(selected)+' 날짜 선택');
  t.setAttribute('aria-controls',popup.id);
  t.setAttribute('aria-expanded','true');
  const first=new Date(+selected.slice(0,4),+selected.slice(5)-1,1).getDay();
  const day=Number(t.value.replace(/일|미정/g,''));
  const option=n=>`<button type="button" data-day="${n}" aria-label="${dayText(n)}" aria-pressed="${day===n}" ${n===1?'style="grid-column:'+(first+1)+'"':''}>${n||'미정'}</button>`;
  popup.innerHTML=`<div><b>${pretty(selected)}</b>${option(0)}</div>
    ${[...'일월화수목금토'].map(s=>'<span>'+s+'</span>').join('')}
    ${Array.from({length:days(selected)},(_,i)=>option(i+1)).join('')}`;
  document.body.append(popup);
  const r=t.getBoundingClientRect(), height=popup.offsetHeight;
  popup.style.left=Math.max(6,Math.min(r.left-6,innerWidth-popup.offsetWidth-8))+'px';
  popup.style.top=Math.max(6,Math.min(innerHeight-height-6,
    r.bottom+height+6>innerHeight&&r.top>=height+6?r.top-height-4:r.bottom+4))+'px';
  popup.addEventListener('mousedown',e=>e.preventDefault());
  popup.addEventListener('click',e=>{
    const b=e.target.closest('[data-day]');
    if(!b||!t.isConnected)return;
    const day=Number(b.dataset.day);
    closeDayMenu();
    t.value=dayText(day);
    t.dispatchEvent(new Event('change',{bubbles:true}));
    t.blur();
    if(keyboard)focusField(cell(t.closest('.line'),'title'));
  });
  if(keyboard)($('[aria-pressed=true]',popup)||$('button',popup)).focus({preventScroll:true});
}
app.addEventListener('pointerdown',e=>{
  // On touch screens the month grid takes the place of the software keyboard.
  if(e.target.matches('.line input[data-field=day]'))e.target.inputMode=e.pointerType==='touch'?'none':'numeric';
});
app.addEventListener('click',e=>{
  if(e.target.matches('.line input[data-field=day]'))openDayMenu(e.target);
});
app.addEventListener('input',e=>{if(e.target===dateCell)closeDayMenu()});
function dismissDayMenu(e){
  if(dateCell&&e.target!==dateCell&&!e.target.closest?.('#dayMenu'))closeDayMenu();
}
document.addEventListener('pointerdown',dismissDayMenu,true);
document.addEventListener('focusin',dismissDayMenu,true);
document.addEventListener('keydown',e=>{
  if(e.altKey&&e.key==='ArrowDown'&&e.target.matches?.('.line input[data-field=day]')){
    e.preventDefault();e.stopPropagation();openDayMenu(e.target,true);
  }else if(dateCell&&e.key==='Escape'){
    e.preventDefault();e.stopPropagation();
    const t=dateCell;closeDayMenu();t.focus({preventScroll:true});
  }else if(dateCell&&e.key==='Tab'&&e.target.closest?.('#dayMenu')){
    e.preventDefault();
    const t=dateCell;closeDayMenu();focusField(e.shiftKey?t:cell(t.closest('.line'),'title'));
  }else if(dateCell&&e.target.closest?.('#dayMenu')&&e.key.startsWith('Arrow')){
    e.preventDefault();
    const step={ArrowRight:1,ArrowLeft:-1,ArrowUp:-7,ArrowDown:7}[e.key];
    const n=Math.min(days(selected),Math.max(0,Number(e.target.dataset.day)+step));
    $('#dayMenu [data-day="'+n+'"]').focus({preventScroll:true});
  }
},true);
window.addEventListener('resize',closeDayMenu);
window.addEventListener('scroll',closeDayMenu,{passive:true});
window.addEventListener('blur',closeDayMenu);
function titleInput(d,name,placeholder='항목 추가'){
  return `<div class="writing titlecell" title="${esc(d.title)}"><span class="cell-preview" aria-hidden="true">${esc(d.title)}</span><textarea rows="1" wrap="off" data-field="title" aria-label="${esc(name)} 항목" title="${esc(d.title)}" placeholder="${placeholder}" maxlength="180" enterkeyhint="next" autocomplete="off" spellcheck="false">${esc(d.title)}</textarea></div>`;
}
const amountText=amount=>amount===null?'미정':fmt(amount);
function amountInput(d,name){
  const amount=mask?(d.id?'•••••':''):d.id?amountText(d.amount):d.amount;
  return `<input data-field="amount" aria-label="${esc(name)} 금액" inputmode="numeric" enterkeyhint="done" value="${esc(amount)}" placeholder="금액" title="${d.id&&d.amount!==null&&!mask?esc(amount)+'원':'비워 두거나 미정을 입력할 수 있어요'}" autocomplete="off" ${mask?'disabled':''}>`;
}
function noteInput(d,name){
  return `<div class="writing memocell" title="${esc(d.note)}"><span class="cell-preview" aria-hidden="true">${esc(d.note)}</span><textarea rows="1" wrap="off" data-field="note" aria-label="${esc(name)} 메모" maxlength="600" placeholder="${d.id?'':'메모'}" autocomplete="off" spellcheck="false">${esc(d.note)}</textarea></div>`;
}
function rowAction(e,k){
  return e?ib('detail','Ellipsis',e.title+' 메모 및 관리',`data-id="${e.id}" aria-expanded="${detailDrafts.has(e.id)}"`,15)
    :ib('insert','Plus',labels(k)+' 행 추가',`data-val="${k}"`,16);
}
function extraDetails(e){
  return e&&detailDrafts.has(e.id)?detailRow({...e,...detailDrafts.get(e.id)}):'';
}
function entryName(key,entry){
  if(!entry)return labels(key)+' 새 행';
  const date=key==='subscription'?endDateText(entry.endDate):dayText(entry.day);
  return `${labels(key)} ${date} ${entry.title}`;
}
function entryRow(k,e){
  const d=e||draft(k);
  const name=entryName(k,e);
  const attr=e?`data-entry="${e.id}"`:`data-draft="${k}"`;
  return `<div class="line ${e?'':'newline'} ${e?.highlight?'marked':''} ${e&&amountText(e.amount).length>9?'wideamount':''}" ${attr}>
    ${rowHandle(e)}
    ${k==='subscription'?endDateInput(d,name):dayInput(d,name)}
    ${rowCheck(k,d,!e)}
    ${titleInput(d,name)}
    ${amountInput(d,name)}
    ${noteInput(d,name)}
    ${rowAction(e,k)}
  </div>${extraDetails(e)}`;
}
function detailRow(e) {
  return `<div class="editline" data-detail="${e.id}">
    <strong class="detail-title">${esc(e.title)}</strong>
    <label>메모<textarea rows="2" data-field="note" aria-label="메모" maxlength="600" placeholder="메모 입력">${esc(e.note)}</textarea></label>
    <div class="detailmove">
      <label>분류<select data-field="cat" aria-label="분류 이동">${categoryOptions(e.cat)}</select></label>
      <label>월<input type="month" data-field="month" aria-label="거래 월" value="${e.month}" min="1900-01" max="2199-12"></label>
    </div>
    <div class="editbuttons"><label class="markrow"><input type="checkbox" data-field="highlight" aria-label="중요 표시" ${e.highlight?'checked':''}>중요 표시</label><button data-act="deleteRow" data-id="${e.id}" class="danger">${ic('Trash2',14)}삭제</button>
    <button class="btn small" data-act="detail" data-id="${e.id}">취소</button>
    <button class="btn small primary" data-act="saveDetail" data-id="${e.id}">저장</button></div>
  </div>`;
}
const paidCount=rows=>rows.length?`납부 ${rows.filter(e=>e.paid).length}/${rows.length}건`:'';
function categoryTable(k){
  if(k==='flow')return flowTable();
  const rows=orderedRows(k), fixed=fixedCats.includes(k);
  const canCopy=fixed&&rowsIn(offset(selected,-1)).some(e=>e.cat===k);
  return `<section class="sheet ${typeFor(k)}" data-cat="${k}" id="cat-${k}" aria-label="${labels(k)} 내역">
    <h2>${fixed?'':sectionHandle(k)}${ic(cats[k][1],15)}<span class="sheet-name">${labels(k)}</span>
      ${orderButton(k,rows)}
      ${fixed?`<span class="paidcount">${paidCount(rows)}</span>
        ${canCopy?`<button class="copyold" data-act="copy" data-val="${k}" title="지난달 ${labels(k)} 불러오기">${ic('Copy',13)}지난달</button>`:''}`:''}
      <span class="categoryTotal">${cash(sum(rows))}</span>
    </h2>
    <div class="line colnames"><span></span><span>${k==='subscription'?'종료일':'날짜'}</span>${fixed?'<span>납부</span>':''}<span class="texthead">항목</span><span class="moneyhead">금액</span><span class="texthead">메모</span><span></span></div>
    ${fixed?priorityRows(k,rows,e=>entryRow(k,e)):filledRows(rows,e=>entryRow(k,e))+entryRow(k)}
  </section>`;
}
function board(){
  const layout=book.layout||defaultLayout;
  return `<div class="priority">${flowTable()}${fixedCats.map(categoryTable).join('')}</div>
    <div class="boardbar"><h2>일반 수입 · 소비지출</h2>
      <span class="guidekeys">${ic('GripVertical',14)} 끌어서 이동 · 눌러서 분류 변경</span>
      <select aria-label="분류로 이동" class="mobilejump"><option value="">분류로 이동</option>${categoryOptions('')}</select>
    </div>
    <div id="groups">${layout.map(categoryTable).join('')}</div>`;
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
  closeDayMenu();
  app.innerHTML=`${header()}<main class="wrap">
    <section id="overview" aria-label="월간 합계">${overview()}</section>
    <div id="budgetedit" hidden></div>
    ${balanceCurtain()}
    ${quickEntry()}
    <div id="board">${board()}</div>
    <div id="extras">${Object.keys(supplements).map(supplement).join('')}</div>
    <footer>${temporary?'미리보기 중입니다. 수정한 내용은 저장하기 전까지 이 탭에서만 유지됩니다.':demo?'예시에서 바꾼 내용은 새로고침하면 사라져요.':'이 브라우저에만 '+(keyBundle?'암호화해 ':'')+'저장됩니다.'}<button class="textbtn" data-act="${demo?'start':'settings'}">${demo?'내 가계부 시작':'설정 및 백업'}</button><button class="textbtn" data-act="top">맨 위로 ${ic('ChevronUp',14)}</button></footer>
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
  placeTables();
  fitMemos(app);
}
function go(m=selected) {
  if(!validMonth(m))return tell('1900년부터 2199년까지 선택할 수 있어요.');
  selected=m;allMonths=false;resetFilter();closeDialog();draw();
  window.scrollTo(0,0);
}
function refreshSums() {
  $('#overview').innerHTML=overview();
  if($('#comparison'))$('#comparison').innerHTML=comparisonMarkup();
  $('#savestate').innerHTML=startButton();
  $('#undo').disabled=!undoStack.length;
  const {rows,flows}=summary();
  $('#flowbadges').innerHTML=flowBadges(flows);
  for(const k of orderKeys.slice(1)){
    const entries=rows.filter(e=>e.cat===k);
    const table=$('#cat-'+k);
    $('.categoryTotal',table).textContent=cash(sum(entries));
    if(fixedCats.includes(k))$('.paidcount',table).textContent=paidCount(entries);
  }
  if(!$('#area-list').contains(document.activeElement))refreshList();
  fillArea('report');
}
function redrawTables(ks=orderKeys){
  closeDayMenu();
  if(ks===orderKeys)$('#board').innerHTML=board();
  else for(const k of new Set(ks.map(tableKey)))$(`#cat-${k}`).outerHTML=categoryTable(k);
  placeTables();
  fitMemos($('#board'));
  refreshSums();
}
function focusField(node,scroll=false) {
  if(!node)return;
  if(scroll)node.scrollIntoView({block:'center'});
  node.focus();
  if(node.select)node.select();
}
function jump(k) {
  if(k==='expense')k=(book.layout||defaultLayout).find(v=>v!=='income');
  if(flowCats.includes(k)){
    const row=$(`#cat-flow [data-kind="${k}"][data-entry]`);
    if(row){focusField(cell(row,'title'),true);return}
    const fresh=$('#cat-flow .newline');
    cell(fresh,'cat').value=k;rememberInput(cell(fresh,'cat'));
    k='flow';
  }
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
  if(!str||str==='미정'||str==='0')return 0;
  const n=Number(/^(\d{1,2})\s*일?$/.exec(str)?.[1]);
  if(!within(n,1,days(m)))throw Error(`날짜는 1일부터 ${days(m)}일까지 입력하거나 비워 두세요.`);
  return n;
}
const cell=(parent,key)=>$(`[data-field="${key}"]`,parent);
const findEntry=(id,from=book)=>from.entries.find(r=>r.id===id);

function readEntry(parent){
  const k=parent.dataset.draft, cat=cell(parent,'cat')?.value||k;
  const title=cell(parent,'title').value.trim(), type=typeFor(cat);
  if(!title){focusField(cell(parent,'title'));throw Error('항목을 입력해 주세요.')}
  const date=cell(parent,cat==='subscription'?'endDate':'day');
  let day=0,amount,endDate=null;
  try{
    if(cat==='subscription')endDate=readEndDate(date);
    else day=k==='quick'?Number(date.value):parseDay(date.value);
  }catch(e){focusField(date);throw e}
  try{amount=parseEntryAmount(cell(parent,'amount').value)}
  catch(e){focusField(cell(parent,'amount'));throw e}
  const entry={id:uid(),cat,type,month:selected,day,title,amount,note:cell(parent,'note')?.value.trim()||'',
    paid:type!=='fixed'||!!cell(parent,'paid')?.checked};
  if(cat==='subscription')entry.endDate=endDate;
  return asSchedule(entry,cell(parent,'status')?.value);
}
function announce(message){
  tell(temporary?`${message} · 미리보기 중` : demo?`${message} · 예시 모드`:message);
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
    Object.assign(d,{title:'',amount:'',note:'',endDate:null,day:entry.cat==='subscription'?d.day:entry.day,paid:false,status:'planned',cat:entry.cat});
    if(quick){
      quickCat=entry.cat;
      cell(parent,'status').value='planned';
      cell(parent,'endDate').value='';
      refreshEndDate(cell(parent,'endDate'));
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
  const note=cell(div,'note').value.trim(), highlight=cell(div,'highlight').checked;
  const e=findEntry(id);
  if(!validMonth(month))throw Error('올바른 월을 선택해 주세요.');
  if(e.cat!=='subscription'&&e.day>days(month))throw Error(`${pretty(month)}에는 ${e.day}일이 없어요. 먼저 날짜를 바꿔 주세요.`);
  await record(next=>{
    const item=findEntry(id,next);
    convertEntry(item,cat);
    if(month!==item.month){
      delete item.rank;
      if(e.cat==='subscription')item.day=Math.min(item.day,days(month));
    }
    Object.assign(item,{month,note,highlight});
  });
  detailDrafts.delete(id);redrawTables([e.cat,cat]);announce('변경 사항을 저장했어요');
}
async function changeCell(t,row){
  const f=t.dataset.field, id=row.dataset.entry, e=findEntry(id);
  if(!e)return;
  let val;
  try{
    if(f==='cat'||f==='status'){
      if(e[f]===t.value)return;
      if(f==='cat'&&detailDrafts.has(id))throw Error('수정 중인 내용을 먼저 저장하거나 취소해 주세요.');
      const value=t.value;
      await record(next=>{
        const item=findEntry(id,next);
        if(f==='cat')convertEntry(item,value);
        else Object.assign(item,asSchedule(item,value));
      });
      if(e.paid!==findEntry(id).paid)return refreshPaymentRow(id,t);
      updateScheduleRow(row,findEntry(id));
      refreshRowLabels(row,findEntry(id));
      refreshSums();return;
    }
    if(f==='day')val=parseDay(t.value,e.month);
    if(f==='endDate')val=readEndDate(t);
    if(f==='note')val=t.value;
    if(f==='title'){val=t.value.trim();if(!val)throw Error('항목을 비울 수 없어요. 삭제하려면 더보기에서 삭제를 선택하세요.')}
    if(f==='amount'){
      val=parseEntryAmount(t.value);
      if(e.type==='flow'&&val!==null&&val<=0)throw Error('방향은 구분에서 선택하고 금액은 양수로 입력해 주세요.');
    }
    if(f==='paid')val=t.checked;
    if(e[f]!==val){
      await record(next=>{findEntry(id,next)[f]=val});
      if(f==='paid')return refreshPaymentRow(id,t);
      refreshSums();
    }
  }catch(err){reportError(err);val=e[f]}
  if(f==='cat'||f==='status'){t.value=e[f];return}
  if(f==='paid')t.checked=val;
  else{
    t.value=f==='day'?dayText(val):f==='amount'?amountText(val):(val??'');
    if(f==='endDate')refreshEndDate(t);
    t.defaultValue=t.value;
    if(f==='amount'){
      row.classList.toggle('wideamount',t.value.length>9);
      const sign=$('.sign',row);
      if(sign)sign.style.visibility=val===null?'hidden':'';
      t.title=val===null?'비워 두거나 미정을 입력할 수 있어요':t.value+'원';
    }
    if(f==='title'||f==='note')updateCellPreview(t);
    if(f==='note'){
      const panel=$(`[data-detail="${id}"]`);
      if(panel){cell(panel,'note').value=val;rememberInput(cell(panel,'note'))}
    }
    if(f==='title'||f==='day'||f==='endDate'){
      const item=findEntry(id);
      refreshRowLabels(row,item);
      if(item.type==='flow')updateScheduleRow(row,item);
    }
  }
}
function refreshRowLabels(row,item){
  const prefix=entryName(item.cat,item);
  for(const [key,label] of Object.entries({title:'항목',day:'날짜',endDate:'종료일',amount:'금액',note:'메모',cat:'구분',status:'상태'}))cell(row,key)?.setAttribute('aria-label',prefix+' '+label);
  cell(row,'title').title=item.title;
  const detailTitle=$('.detail-title',row.parentElement);
  if(detailTitle)detailTitle.textContent=item.title;
  cell(row,'paid')?.setAttribute('aria-label',item.title+' 납부');
  const menu=$('[data-act=detail]',row);
  menu.title=item.title+' 메모 및 관리';
  menu.setAttribute('aria-label',menu.title);
  $('[data-act=move]',row).setAttribute('aria-label',item.title+' 이동');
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
    case 'settle':case 'move':case 'swap':case 'moveTo':case 'swapTo':case 'step':case 'dateOrder':case 'moveClose':
      await moveAction(a,v,id);break;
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
      redrawTables();drawBalances();fillArea('goals');announce('마지막 변경을 취소했어요');break;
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
    detailDrafts.set(id,{highlight:cell(section,'highlight').checked,note:cell(section,'note').value,cat:cell(section,'cat').value,month:cell(section,'month').value});
  }
  const area=t.closest('[data-draft]');
  if(area&&t.dataset.field){
    const k=area.dataset.draft, f=t.dataset.field;
    draft(k)[f]=f==='paid'?t.checked:f==='day'&&k==='quick'?Number(t.value):t.value;
    if(f==='cat'&&k==='quick'){
      quickCat=t.value;
      const active=flowCats.includes(t.value);
      area.classList.toggle('scheduled',active);
      area.classList.toggle('inflow',isInflow(t.value));
      $('.statepick',area).hidden=!active;
      const subscription=t.value==='subscription';
      cell(area,'day').parentElement.hidden=subscription;
      const endDate=cell(area,'endDate');
      endDate.parentElement.hidden=!subscription;
      endDate.disabled=!subscription;
      cell(area,'status').innerHTML=statusOptions(quickCat,draft(k).status);
    }
    if(f==='cat'&&k==='flow')updateScheduleRow(area,draft(k));
  }
  const g=t.closest('[data-addgoal]');
  if(g&&t.matches('input'))draft('goal-'+g.dataset.addgoal).title=t.value;
}
app.addEventListener('input',e=>{
  const t=e.target;
  if(t.matches('.line textarea'))updateCellPreview(t);
  if(t.dataset.field==='endDate')refreshEndDate(t);
  if(t.matches('textarea[data-piece]'))fitMemo(t);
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
  if(row&&t.dataset.field)return commitOnce(t,()=>changeCell(t,row));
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
  if(t.dataset.field==='endDate')refreshEndDate(t);
  rememberInput(t);
});
app.addEventListener('focusin',e=>{
  const t=e.target;
  if(!t.matches('input[data-field],.line textarea[data-field=title]')||t.type==='checkbox'||t.type==='month'||t.type==='date')return;
  if(t.dataset.field==='day')t.value=t.value.replace(/일|미정/g,'');
  if(t.closest('.line'))t.select();
});
app.addEventListener('focusout',e=>{
  const t=e.target;
  if(t.matches('.line textarea')){
    updateCellPreview(t);
    const row=t.closest('[data-entry]');
    if(row&&findEntry(row.dataset.entry)?.[t.dataset.field]!==t.value)commitOnce(t,()=>changeCell(t,row));
  }
  if(t.dataset.field==='day'&&t.closest('.line')){
    t.inputMode='numeric';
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
    if($('#moveMenu')){stopMoving(true);return}
    if(t.tagName==='SELECT')return;
    if(t.closest('[data-detail]'))detail(t.closest('[data-detail]').dataset.detail);
    else if(t.closest('#budgetedit'))budgetEdit();
    else if(row?.dataset.entry&&f&&f!=='paid'){t.value=t.defaultValue;t.blur()}
    else if(next&&f&&f!=='paid'&&f!=='cat'&&t.tagName!=='SELECT'){t.value='';rememberInput(t);t.blur()}
    if(f==='endDate')refreshEndDate(t);
    return;
  }
  if(row&&['day','amount','title'].includes(f)&&['ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();
    const lines=[...row.closest('.sheet').querySelectorAll('.line:not(.colnames)')];
    const dest=lines[lines.indexOf(row)+(e.key==='ArrowUp'?-1:1)];
    if(dest)focusField(cell(dest,f));
    return;
  }
  if(e.key!=='Enter'||e.shiftKey||!t.matches('input:not([type="checkbox"]),.line textarea'))return;
  if(t.closest('#budgetedit')){e.preventDefault();$('#budgetedit [data-act=setbudget]').click();return}
  if(t.closest('[data-addgoal]')){e.preventDefault();$('button',t.parentElement).click();return}
  if(t.closest('[data-goal]')){e.preventDefault();t.blur();return}
  if(!row&&!next)return;
  e.preventDefault();
  if(next){
    if(f==='day'||f==='endDate'){focusField(cell(next,'title'));return}
    if(f==='title'&&!cell(next,'amount').value){focusField(cell(next,'amount'));return}
    try{await insert(next)}catch(err){reportError(err)}
  }else if(row.dataset.entry){
    const to=f==='day'||f==='endDate'?cell(row,'title'):f==='title'?cell(row,'amount'):null;
    if(to&&!to.disabled)focusField(to);
    else{
      const lines=[...row.closest('.sheet').querySelectorAll('.line:not(.colnames)')];
      focusField(cell(lines[lines.indexOf(row)+1]||$('.newline',row.closest('.sheet')),'title'));
    }
  }
});
app.addEventListener('paste',async e=>{
  const t=e.target, zone=t.closest('[data-draft]');
  if(!zone||!t.matches('input:not([type=checkbox]),textarea[data-field=title]'))return;
  const raw=e.clipboardData.getData('text/plain');
  if(!raw.includes('\t'))return;
  e.preventDefault();
  try{
    if(mask)throw Error('먼저 금액 보기를 켜 주세요.');
    const k=zone.dataset.draft, cat=cell(zone,'cat')?.value||k;
    const day=cat==='subscription'?0:k==='quick'?+cell(zone,'day').value:parseDay(cell(zone,'day').value);
    const schedules=flowCats.includes(cat)||cat==='subscription'?parseSchedulePaste(raw,selected):null;
    const entries=schedules?missingSchedules(schedules,book):parseLedgerPaste(raw,selected,day,cat==='subscription').map(row=>
      asSchedule({...row,id:uid(),month:selected,cat,type:typeFor(cat),paid:!fixedCats.includes(cat)},cell(zone,'status')?.value));
    if(!entries.length)throw Error('이미 있는 입출금 일정입니다.');
    await record(next=>{for(const entry of entries)next.entries.push(entry)});
    redrawTables(entries.map(e=>e.cat));
    announce(`${schedules?'입출금 일정':labels(cat)}에 ${entries.length}건 추가했어요${schedules?.length>entries.length?' · 중복 제외':''}`);
    focusField(k==='quick'?cell($('#quick'),'title'):$(`#cat-${tableKey(cat)} .newline [data-field=title]`));
  }catch(err){reportError(err)}
});
function updateCellPreview(t){
  const preview=$('.cell-preview',t.parentElement);
  preview.textContent=t.value;
  t.parentElement.title=t.value;
}
function fitMemo(t){
  if(!t||!t.isConnected||t.tagName!=='TEXTAREA')return;
  t.style.height='auto';
  if(t.value)t.style.height=t.scrollHeight+'px';
}
function fitMemos(scope){
  const all=Array.from(scope.querySelectorAll('textarea[data-piece]'));
  for(const t of all)t.style.height='auto';
  const sizes=all.map(t=>t.value?t.scrollHeight:0);
  all.forEach((t,i)=>{if(sizes[i])t.style.height=sizes[i]+'px'});
}
let resizeMemos;
window.addEventListener('resize',()=>{
  clearTimeout(resizeMemos);
  resizeMemos=setTimeout(()=>{placeTables();fitMemos(app)},40);
});
document.fonts?.ready.then(()=>{fitMemos(app);placeTables()});

function filledRows(rows,render,extra=''){
  return `<div class="filled ${extra}">${rows.map(e=>`<div class="record">${render(e)}</div>`).join('')}</div>`;
}
function priorityRows(key,rows,render){
  const done=rows.filter(e=>e.paid);
  return `${filledRows(rows.filter(e=>!e.paid),render)}
    ${render()}
    <div class="done-band" role="group" aria-label="${labels(key)} 완료">
      ${ic('CircleCheck',15)}<b>완료</b><span>${done.length}건</span>
      <span class="done-hint">${ic('GripVertical',13)}여기로 끌어 놓기</span>
    </div>
    ${filledRows(done,render,'settled')}`;
}
function refreshPaymentRow(id,control){
  const item=findEntry(id);
  const restore=control===document.activeElement;
  redrawTables([item.cat]);
  const row=$(`[data-entry="${id}"]`);
  if(restore&&row)cell(row,control.dataset.field)?.focus({preventScroll:true});
  if(row&&restore)row.scrollIntoView({block:'nearest'});
}
// Start each band's input and completion lines at the same height. Completed
// records keep their own aligned tracks, even when notes span several lines.
function fillTracks(table,filled,gap,done){
  const previous=[...filled.querySelectorAll('.blanktrack')];
  if(previous.length===gap)return;
  previous.forEach(node=>node.remove());
  if(!gap)return;
  const cells=$('.colnames',table).childElementCount;
  const action=done?'':`data-act="jump" data-val="${table.dataset.cat}"`;
  const line=`<div class="blanktrack" aria-hidden="true" ${action}>${'<span></span>'.repeat(cells)}</div>`;
  filled.insertAdjacentHTML('beforeend',line.repeat(gap));
}
function placeTables(){
  for(const grid of document.querySelectorAll('.priority,#groups')){
    const across=Number(getComputedStyle(grid).getPropertyValue('--across'))||1;
    const tables=[...grid.children];
    for(let i=0;i<tables.length;i+=across){
      const band=tables.slice(i,i+across).map(table=>{
        const open=$('.filled',table),done=$('.settled',table);
        return {table,open,done,n:open.querySelectorAll('.record').length,
          paid:done?.querySelectorAll('.record').length||0};
      });
      const max=Math.max(...band.map(b=>b.n)), paidMax=Math.max(...band.map(b=>b.paid));
      for(const {table,open,done,n,paid} of band){
        table.style.setProperty('--depth',max+3+(done?1+paidMax:0));
        fillTracks(table,open,max-n,false);
        if(done)fillTracks(table,done,paidMax-paid,true);
      }
    }
  }
}

readBook();
