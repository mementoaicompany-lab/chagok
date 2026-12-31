'use strict';
const $ = (s, scope = document) => scope.querySelector(s);
const app = $('#app'), dialog = $('#dialog');
let today = new Date();
const pad = n => String(n).padStart(2, '0');
const ym = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
let current = ym(today);
const days = m => new Date(+m.slice(0,4), +m.slice(5), 0).getDate();
const offset = (m,n) => ym(new Date(+m.slice(0,4), +m.slice(5) - 1 + n, 1));
const pretty = m => `${m.slice(0,4)}년 ${+m.slice(5)}월`;
const fmt = n => n.toLocaleString('ko-KR');
const won = n => n === null ? '미정' : `${fmt(n)}원`;
const uid = () => crypto.randomUUID();
const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic = (name,size=18) => `<svg aria-hidden="true" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${symbols[name]||''}</svg>`;
const ib = (a,i,title,attrs='',size=18) => `<button type="button" class="iconbtn" data-act="${a}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${ic(i,size)}</button>`;
const sum = rows => rows.reduce((t,e)=>t+(e.amount??0),0);
const groupNames = {Work:['일','BriefcaseBusiness'], Body:['건강','Dumbbell'], Invest:['투자','Sprout'], Routine:['습관','RefreshCw'], Life:['생활','Flower2']};
const cats = {
  home:['생필품','ShoppingBag','#8072da','#f1effe'],
  coffee:['커피·맥주·간식','Coffee','#bb8255','#fbf1e7'],
  dining:['외식비','Utensils','#f18052','#fff0e8'],
  food:['식료품','ShoppingBasket','#22ae83','#e5f8ef'],
  hobby:['취미','Gamepad2','#5688d1','#e9f3ff'],
  event:['경조사','Gift','#e36a91','#ffecf2'],
  transport:['교통비','BusFront','#4f93e6','#e9f3ff'],
  learning:['기술·교육','GraduationCap','#556aca','#edf0ff'],
  social:['인맥 관리','UsersRound','#209eae','#e0f6f8'],
  care:['건강·미용','HeartPulse','#db6d74','#ffedef'],
  other:['기타','Shapes','#818c99','#f0f3f5'],
  fixed:['고정지출','CalendarCheck','#54647c','#edf2f6'],
  subscription:['구독서비스','RefreshCw','#6655a1','#eeebf9'],
  income:['수입','Wallet','#008767','#e5f8ef'],
};
const fixedCats = ['fixed','subscription'];
const spending = Object.keys(cats).filter(k=>k!=='income'&&!fixedCats.includes(k));
const tile = k => `<span class="tile" style="--c:${cats[k][2]};--bg:${cats[k][3]}">${ic(cats[k][1],19)}</span>`;
const emptyBook = () => ({version:1,entries:[],budgets:{},goals:[],balances:{}});
const within = (n,min,max) => Number.isSafeInteger(n)&&n>=min&&n<=max;
const validMonth = v => typeof v==='string' && /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(v);
// A bookmarked start month opens its own book without replacing another ledger.
// Revisiting the link reads the saved book, even after a change of year.
const requestedStart = new URLSearchParams(location.search).get('start');
const startMonth = validMonth(requestedStart) ? requestedStart : '';
const bookSuffix = startMonth ? '.start.' + startMonth : '';
const storeKey = 'chagok.ledger.v1' + bookSuffix;
const homeMonth = () => current < startMonth ? startMonth : current;
const safeText = (v,max=180) => typeof v==='string' && v.length<=max;
const validId = v => safeText(v,100)&&/^[\w-]+$/.test(v);
const limit = 9999999999999;
function checked(book) {
  const bad = () => {throw Error('차곡 가계부 백업 파일의 형식을 확인해 주세요.')};
  if(!book||book.version!==1||!Array.isArray(book.entries)||!book.budgets||typeof book.budgets!=='object'||Array.isArray(book.budgets)||!Array.isArray(book.goals)) bad();
  const out=emptyBook(), ids=new Set();
  out.balances=checkBalances(book.balances,bad);
  const leases=checkLeases(book.leases,bad);
  if(leases.length)out.leases=leases;
  for(const v of book.entries){
    if(!v) bad();
    const {id,month,day,type,cat,title,amount,note,paid}=v;
    if (!validId(id)||ids.has(id)||!validMonth(month)||!within(day,0,days(month))||
        (!Object.hasOwn(cats,cat)||typeFor(cat)!==type)||
        !safeText(title)||!title.trim()||(amount!==null&&!within(amount,-limit,limit))||!safeText(note,600)||typeof paid!=='boolean') bad();
    ids.add(id);
    const item={id,month,day,type,cat,title,amount,note,paid};
    if(type==='flow'){
      if(!flowCats.includes(cat)||!flowStates.includes(v.status)||(amount!==null&&amount<=0)||paid!==(v.status==='done'))bad();
      item.status=v.status;
    }
    if(cat==='subscription'||v.endDate!==undefined){
      if(v.endDate!==undefined&&v.endDate!==null&&typeof v.endDate!=='string')bad();
      try{item.endDate=parseEndDate(v.endDate)}catch{bad()}
    }
    if(v.highlight===true)item.highlight=true;
    if(v.rank!==undefined){
      if(!within(v.rank,0,1000000))bad();
      item.rank=v.rank;
    }
    out.entries.push(item);

  }
  if(book.layout!==undefined){
    if(!Array.isArray(book.layout)||book.layout.length!==defaultLayout.length||
      new Set(book.layout).size!==defaultLayout.length||!book.layout.every(k=>defaultLayout.includes(k)))bad();
    out.layout=book.layout.slice();
  }
  for (const [k,v] of Object.entries(book.budgets)){
    if(!validMonth(k)||!within(v,1,limit)) bad();
    out.budgets[k]=v;
  }
  for(const v of book.goals){
    if(!v) bad();
    const {id,year,group,title,done}=v;
    if(!validId(id)||ids.has(id)||!within(year,1900,2199)||!Object.hasOwn(groupNames,group)||!safeText(title)||!title.trim()||typeof done!=='boolean') bad();
    ids.add(id);
    out.goals.push({id,year,group,title,done});
  }
  return out;
}
let book, raw=null, keyBundle=null, demo=true, temporary=false, mask=false, selected=homeMonth();
let previewFile=null;
let filter='all', query='', allMonths=false, showCount=60, calendarYear;
let toastTimer, modalAction, busy=false;
const lockBus=typeof BroadcastChannel==='function'?new BroadcastChannel('chagok.lock.v1'+bookSuffix):null;
if(lockBus)lockBus.onmessage=e=>{if(e.data==='lock'&&keyBundle)location.reload()};
function refreshDate(){
  const now=new Date();
  if(now.toDateString()===today.toDateString())return;
  const wasCurrent=selected===homeMonth();
  const previousDay=defaultDay();
  today=now;
  current=ym(now);
  if(!dialog.open&&wasCurrent&&!hasDrafts()){
    selected=homeMonth();
    // Keep empty entry fields on today's date if the tab stayed open overnight.
    for(const [key,d] of drafts){
      if(key.startsWith(selected+'/')&&d.day===previousDay)d.day=defaultDay();
    }
  }
  if(book&&!dialog.open)draw();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDate()});
window.addEventListener('pageshow',e=>{if(e.persisted&&(keyBundle||temporary))location.reload()});
function tell(message) {
  clearTimeout(toastTimer);
  const el=$('#toast');
  el.textContent=message;
  el.classList.add('show');
  toastTimer=setTimeout(()=>el.classList.remove('show'),2800);
}
function readBook() {
  try {
    raw=localStorage.getItem(storeKey);
    temporary=false;
    demo=raw===null&&!startMonth;
    const value=raw!==null?JSON.parse(raw):demo?demoBook(today):emptyBook();
    if (value.locked===true) return lockScreen();
    book=checked(value);
    draw();
  } catch {
    app.innerHTML=`<main class="lock">${brand()}<h1>가계부를 열 수 없습니다</h1><p>브라우저의 사이트 데이터 저장 권한과 백업 파일을 확인해 주세요. 기존 저장 내용은 변경하지 않았어요.</p><button class="btn" data-act="retry">다시 열기</button>${raw?'<button data-act="backup" class="btn">원본 저장</button>':''}</main>`;
  }
}
async function save(next, {key=keyBundle, personal=!demo&&!temporary}={}) {
  const verified=checked(next);
  if(personal){
    const value=JSON.stringify(key?await Vault.seal(verified,key):verified);
    if(raw!==localStorage.getItem(storeKey)) throw Error('다른 탭에서 가계부가 변경됐습니다. 새로고침 후 다시 시도해 주세요.');
    try {localStorage.setItem(storeKey,value)} catch {throw Error('저장 공간이나 브라우저의 저장 권한을 확인해 주세요. 변경 사항을 저장하지 못했습니다.')}
    raw=value;
    keyBundle=key;
    demo=false;
    temporary=false;
  }
  book=verified;
}
async function change(fn,message) {
  await record(fn);
  closeDialog();
  redrawTables();
  if(message)announce(message);
}
const rowsIn = (m=selected) => book.entries.filter(e=>e.month===m);
const isLivingExpense = e => e.type==='expense'||e.cat==='fixed';
function summary(m=selected) {
  const rows=rowsIn(m);
  const fixed=rows.filter(e=>e.cat==='fixed').sort((a,b)=>(a.day||32)-(b.day||32));
  const expense=rows.filter(e=>e.type==='expense');
  const income=sum(rows.filter(e=>e.type==='income'));
  const total=sum(fixed)+sum(expense);
  return {rows,fixed,expense,income,total,flows:flowSummary(rows),budget:book.budgets[m]||0};
}
const cash = n=>n===null?'미정':mask?'•••••원':won(n);
const brand = () => `<button class="brand" data-act="page" data-val="month" aria-label="차곡 첫 화면"><img src="./mark.svg" alt="" width="33" height="33">차곡</button>`;
function series(m) {
  const arr=Array(days(m)).fill(0);
  let unknown=0;
  for(const e of rowsIn(m)) {
    if(!isLivingExpense(e)||(e.cat==='fixed'&&!e.paid))continue;
    if(e.amount===null)continue;
    if(!e.day) {unknown++;continue}
    arr[e.day-1]+=e.amount;
  }
  const cut=m===current?today.getDate():arr.length;
  return {values:arr.slice(0,cut).map((v,i)=>i?arr[i]+=arr[i-1]:v),unknown};
}
function niceStep(value) {
  const pow=10**Math.floor(Math.log10(Math.max(value,1)));
  return ([1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*pow>=value)||10)*pow;
}
const axisMoney = v=> Math.abs(v)>=1000000000000?fmt(+(v/1000000000000).toFixed(2))+'조':Math.abs(v)>=100000000?fmt(+(v/100000000).toFixed(2))+'억':Math.abs(v)>=10000?`${+(v/10000).toFixed(2)}만`:Math.abs(v)>=1000?`${+(v/1000).toFixed(1)}천`:fmt(v);
function curve(points) {
  return points.map(([x,y],i)=>{
    if(!i)return `M${x},${y}`;
    const [px,py]=points[i-1], d=(x-px)*.45;
    return `C${px+d},${py} ${x-d},${y} ${x},${y}`;
  }).join(' ');
}
function chart() {
  const now=series(selected), prev=series(offset(selected,-1));
  const all=[...now.values,...prev.values,0];
  const last=Math.max(days(selected),prev.values.length);
  const max=Math.max(...all), min=Math.min(...all);
  const step=niceStep((max-min||400000)/4);
  const top=Math.max(step,Math.ceil(max/step)*step), base=Math.floor(min/step)*step;
  const x=i=>100*i/(last-1), y=v=>100*(top-v)/(top-base);
  const coords=arr=>arr.map((v,i)=>[x(i),y(v)]);
  const points=coords(now.values), end=points.at(-1);
  const labels=Array.from({length:Math.round((top-base)/step)+1},(_,i)=>top-step*i);
  const visible=all.some(Boolean)&&!mask;
  return `<section class="panel trend">
    <div class="sectionhead"><h2>누적 생활비 추이 ${ib('explain','Info','추이 계산 기준','',16)}</h2>
    <div class="legend"><span>이번 달</span><span>지난달</span></div></div>
    <div class="plot" tabindex="${visible?0:-1}" role="img" aria-label="${visible?`이번 달 누적 납부액 ${cash(now.values.at(-1))}. 좌우 방향키로 날짜별 비교`:'지출 그래프'}">
      ${labels.map(v=>`<div class="gridline" style="top:${y(v)}%"><span>${mask?'':axisMoney(v)}</span></div>`).join('')}
      ${[1,5,10,15,20,25,last].map(d=>`<span class="xday" style="left:${x(d-1)}%">${d}일</span>`).join('')}
      ${visible?`<svg viewBox="0 0 100 100" preserveAspectRatio="none" class="lines" aria-hidden="true">
        <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#19bb8c" stop-opacity=".19"/><stop offset="1" stop-color="#19bb8c" stop-opacity=".015"/></linearGradient></defs>
        <path d="${curve(points)} L${end[0]},100 L0,100Z" fill="url(#fade)"/>
        ${prev.values.some(Boolean)?`<path d="${curve(coords(prev.values))}" stroke="#bbc6cf" stroke-dasharray="5 5" stroke-width="2" />`:''}
        <path d="${curve(points)}" stroke="#00a47c" stroke-width="3"/>
      </svg>
      <span class="lastdot" style="left:${end[0]}%;top:${end[1]}%"></span><div class="cross" hidden></div><div class="tip" hidden></div>`:`<span class="chartempty">${mask?'금액을 숨겼어요':'기록된 지출이 없어요'}</span>`}
    </div></section>`;
}
function bindChart() {
  const plot=$('.plot'), tip=$('.tip'), cross=$('.cross');
  if(!tip) return;
  const a=series(selected).values, b=series(offset(selected,-1)).values;
  const l=Math.max(days(selected),b.length);
  let pos=a.length-1;
  function show(i) {
    pos=Math.max(0,Math.min(l-1,i));
    const x=pos/(l-1)*plot.clientWidth;
    tip.hidden=cross.hidden=false;
    cross.style.left=x+'px';
    tip.innerHTML=`<b>${pos+1}일</b><span>이번 달 <strong>${a[pos]==null?'–':cash(a[pos])}</strong></span><span>지난달 <strong>${b[pos]==null?'–':cash(b[pos])}</strong></span>`;
    tip.style.left=Math.min(plot.clientWidth-tip.offsetWidth,Math.max(-25,x-tip.offsetWidth/2))+'px';
  }
  plot.onpointermove=plot.onpointerdown=e=>show(Math.round((e.clientX-plot.getBoundingClientRect().left)/plot.clientWidth*(l-1)));
  plot.onmouseleave=plot.onblur=()=>tip.hidden=cross.hidden=true;
  plot.onkeydown=e=>{if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();show(pos+(e.key==='ArrowRight'?1:-1))}else if(e.key==='Escape')plot.onblur()};
}


function listPage() {
  return `<section class="panel listpanel">
    <div class="listh"><button class="btn small" data-act="export" data-val="list">검색 결과 CSV</button><label class="search">${ic('Search',17)}<input type="search" id="query" value="${esc(query)}" placeholder="항목, 메모 검색" aria-label="항목, 메모 검색"></label></div>
    <div class="listtools"><div class="filters">
    ${[['all','전체'],['expense','소비지출'],['fixed','고정지출·구독'],['income','일반 수입'],['flow','입출금 일정']].map(([v,t])=>`<button class="${filter===v?'selected':''}" data-act="filter" data-val="${v}">${t}</button>`).join('')}</div>
    <div class="inline">
    <select aria-label="카테고리 선택" id="filtercat" class="inputmini"><option value="all">모든 분류</option>${[...flowCats,'subscription',...spending].map(k=>`<option ${filter===k?'selected':''} value="${k}">${cats[k][0]}</option>`).join('')}</select>
    <select aria-label="조회 기간" id="period" class="inputmini"><option value="month">${pretty(selected)}</option><option value="all" ${allMonths?'selected':''}>전체 기간</option></select></div></div>
    <div id="results">${results()}</div>
  </section>`;
}
function dayName(e){
  if(e.cat==='subscription')return e.endDate?`${e.endDate.replaceAll('-','.')} 종료`:'종료일 미정';
  return e.day?`${+e.month.slice(5)}월 ${e.day}일`:`${+e.month.slice(5)}월 미정`;
}
function filtered() {
  return (allMonths?[...book.entries]:rowsIn()).reverse()
    .filter(e=>(filter==='all'||e.type===filter||e.cat===filter)&&
    (e.title+' '+e.note+' '+cats[e.cat][0]+' '+(e.type==='flow'?stateLabel(e)+(e.cat==='rent'?' 임대료':''):'')).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>b.month.localeCompare(a.month)||b.day-a.day);
}
function results(){
  const rows=filtered();
  const income=sum(rows.filter(e=>e.type==='income'));
  const spent=sum(rows.filter(isLivingExpense));
  return `<div class="resultinfo"><span>총 ${fmt(rows.length)}건</span><span>일반 수입 <b>${cash(income)}</b></span><span>생활비 <b>${cash(spent)}</b></span></div>
  ${rows.slice(0,showCount).map(e=>`<button class="tx ${canSettle(e)&&e.paid?'settled-tx':''}" data-act="edit" data-id="${e.id}">
    <span class="txdate">${allMonths&&e.cat!=='subscription'?e.month.slice(0,4)+'년 ':''}${dayName(e)}</span>
    <span class="catname">${tile(e.cat)}${cats[e.cat][0]}</span>
    <span class="txname">${esc(e.title)}${e.note?`<small>${esc(e.note)}</small>`:''}</span>
    <span class="txamount ${e.type==='income'||isInflow(e.cat)?'green':''}">${!mask&&signedValue(e)>0&&(e.type==='income'||e.type==='flow')?'+':''}${cash(signedValue(e))}${e.type==='fixed'?`<small>${e.paid?'납부 완료':'납부 미확인'}</small>`:e.type==='flow'?`<small>${stateLabel(e)}</small>`:''}</span>
    ${ic('ChevronRight',16)}</button>`).join('')||`<div class="empty"><p>조건에 맞는 내역이 없어요.</p><button data-act="${query||filter!=='all'?'clearfilter':'add'}" class="textbtn">${query||filter!=='all'?'검색 조건 초기화':'입력란으로 이동'}</button></div>`}
  ${rows.length>showCount?`<button data-act="more" class="copy">더 보기 ${ic('ChevronDown',15)}</button>`:''}`;
}
function yearPage() {
  const list=Array.from({length:12},(_,i)=>({m:selected.slice(0,5)+pad(i+1),...summary(selected.slice(0,5)+pad(i+1))}));
  const income=list.reduce((t,r)=>t+r.income,0), spent=list.reduce((t,r)=>t+r.total,0);
  const max=Math.max(...list.map(r=>r.total),1);
  const net=income-spent;
  return `<section class="panel annual"><button class="btn small" data-act="export" data-val="year">연간 CSV</button><div class="totals">
    ${[['일반 수입',income],['생활비',spent],['수입 − 생활비',net]].map(([l,v])=>`<div>${l}<b>${cash(v)}</b></div>`).join('')}
  </div>
  <div class="yearrow tableheader"><span>월</span><span>일반 수입</span><span>소비지출</span><span>고정지출</span><span>생활비 합계</span><span class="comparison">생활비 비교</span></div>
  ${list.map(r=>`<button class="yearrow" data-act="openMonth" data-val="${r.m}">
    <b>${+r.m.slice(5)}월</b><span>${cash(r.income)}</span><span>${cash(sum(r.expense))}</span><span>${cash(sum(r.fixed))}</span>
    <strong>${cash(r.total)}</strong><span class="track comparison"><i style="width:${mask?0:Math.max(0,r.total/max*100)}%"></i></span>${ic('ChevronRight',16)}
  </button>`).join('')}</section>`;
}
function resetFilter(){filter='all';query='';showCount=60}
function closeDialog() {
  if(dialog.open)dialog.close();
  dialog.innerHTML='';
  modalAction=null;
  replaceImported=null;
  previewFile=null;
}
function modal(title,body,submit,onSubmit,{remove='',narrow=false}={}){
  foldBalances();
  modalAction=onSubmit;
  dialog.className=narrow?'narrow':'';
  dialog.innerHTML=`<form id="modalform">
    <div class="modalhead"><h2 id="dialog-title">${title}</h2>${ib('close','X','닫기','',21)}</div>
    <div class="modalbody">${body}<div class="error" role="alert"></div></div>
    ${submit?`<div class="modalfoot"><button type="submit" class="btn primary">${submit}</button><button type="button" class="btn" data-act="close">취소</button>${remove}</div>`:''}
  </form>`;
  if(!dialog.open)dialog.showModal();
  $('input[autofocus]',dialog)?.focus();
  dialog.scrollTop=0;
}
const rowButton=(a,i,title,sub='',v='')=>`<button class="rowbtn" type="button" data-act="${a}" data-val="${v}">${ic(i,21)}<span>${title}${sub?`<small>${sub}</small>`:''}</span>${ic('ChevronRight',17)}</button>`;
function pickPeriod(year=+selected.slice(0,4)){
  calendarYear=year;
  modal('월 선택',`<div class="yearpick">${ib('calprev','ChevronLeft','이전 연도')}<span>${year}년</span>${ib('calnext','ChevronRight','다음 연도')}</div>
    <div class="months">${Array.from({length:12},(_,i)=>{
      const m=year+'-'+pad(i+1);
      return `<button type="button" data-act="pick" data-val="${m}" class="${m===selected?'chosen':''} ${rowsIn(m).length?'has':''}">${i+1}월</button>`;
    }).join('')}</div>`,'',null,{narrow:true});
}
function dayOptions(m,day){
  return `<option value="0" ${day===0?'selected':''}>미정</option>`+
    Array.from({length:days(m)},(_,i)=>`<option value="${i+1}" ${i+1===Math.min(days(m),day)?'selected':''}>${i+1}일</option>`).join('');
}
function copyFixed(cat='fixed'){
  const name=labels(cat);
  const prev=rowsIn(offset(selected,-1)).filter(e=>e.cat===cat);
  const existing=rowsIn().filter(e=>e.cat===cat);
  const candidates=prev.filter(e=>!existing.some(x=>x.title===e.title));
  if(!candidates.length)return tell(`가져올 새 ${name} 항목이 없어요.`);
  modal(`지난달 ${name} 불러오기`,`<p>같은 이름의 항목은 제외했어요. 선택한 항목은 납부 전 상태로 등록됩니다.</p>
    ${candidates.map(e=>`<label class="check copyrow"><input type="checkbox" name="copy" value="${e.id}" checked>${esc(e.title)}<b>${cash(e.amount)}</b></label>`).join('')}`,
    '불러오기',async f=>{
      const ids=f.getAll('copy');
      if(!ids.length)throw Error('가져올 항목을 선택해 주세요.');
      await change(next=>candidates.filter(e=>ids.includes(e.id)).forEach(e=>next.entries.push({...e,id:uid(),month:selected,day:Math.min(days(selected),e.day),note:'',paid:false})),`${name} 내역을 불러왔어요`);
    });
}


function secondaryLinks(){
  return `<div class="settings-views">
    ${rowButton('area','Search','거래 내역 검색','','list')}
    ${rowButton('area','Target','버킷리스트','','goals')}
    ${rowButton('area','ChartColumn','연간 리포트','','report')}
  </div>`;
}
function settings(start=false){
  if(temporary){
    return modal('개인용 파일 미리보기',`
      <p class="helper">파일을 이 탭에서만 열었습니다. 새로고침하거나 탭을 닫으면 수정 내용이 사라집니다. 원본 파일은 바뀌지 않습니다.</p>
      ${rowButton('savePreview','Check','이 브라우저에 저장','저장 후에는 변경 사항을 자동으로 저장합니다.')}
      ${rowButton('backup','Download','현재 내용 백업','모든 기록을 암호화하지 않은 JSON으로 저장')}
      ${rowButton('exitPreview','X','미리보기 닫기','예시 가계부로 돌아가기')}
      ${secondaryLinks()}`);
  }
  modal(start?'내 가계부 시작하기':'설정 및 백업',`
    <p class="helper">${demo?'지금 보고 있는 금액은 모두 예시입니다. 내 가계부를 시작하면 예시는 사라집니다.':'이 브라우저에만 저장됩니다. 사이트 데이터를 지우거나 기기를 바꾸기 전에 파일로 백업해 주세요.'}</p>
    ${startMonth?`<p class="helper">${pretty(startMonth)}부터 쓰는 가계부입니다. 같은 북마크로 열면 저장한 기록이 유지됩니다.</p>`:''}
    ${demo&&(book.layout||book.leases?.length||Object.keys(book.balances).length||personalDraft().entries.length+personalDraft().goals.length)?rowButton('keep','Check','직접 입력한 기록으로 시작','직접 쓴 거래, 자산·대출, 임대차, 목표와 표 순서를 저장'):''}
    ${demo?rowButton('new','BookOpen','빈 가계부로 시작','오늘부터 직접 기록하기'):''}
    ${rowButton('import','FolderOpen',demo?'기존 가계부 가져오기':'백업 파일 가져오기','차곡 JSON 파일을 선택하거나 화면 위에 끌어 놓으세요')}
    ${demo?'':rowButton('backup','Download','전체 백업 저장',keyBundle?'잠긴 JSON 파일로 다운로드':'자산·대출을 포함한 모든 기록을 암호화 없이 저장')}
    ${demo?'':rowButton('security','LockKeyhole',keyBundle?'잠금 비밀번호 변경':'비밀번호 설정','가계부를 암호화하고 다시 열 때 잠금')}
    ${keyBundle?rowButton('lock','LockKeyholeOpen','지금 잠그기'):''}
    ${start?'':rowButton('mask',mask?'Eye':'EyeOff',mask?'금액 보기':'화면에서 금액 숨기기','목록과 그래프의 금액을 가립니다.')}
    ${start?'':secondaryLinks()}
    <p class="fineprint">자산·대출을 접으면 화면에서 숨겨집니다. 전체 백업에는 포함됩니다. 비밀번호를 설정하면 가계부와 새 백업이 암호화됩니다.</p>
    <p class="fineprint">Google Sheets와 자동으로 동기화되지 않습니다. 차곡은 입력한 내역을 서버로 보내지 않습니다.</p>`);
}
function passwordFields(optional=true) {
  return `${optional?'<label class="check"><input name="secure" type="checkbox" checked>비밀번호로 잠그기</label>':''}
    <div id="passwords">
      <label class="field"><span>새 비밀번호</span><input name="password" type="password" minlength="8" maxlength="255" autocomplete="new-password" required placeholder="8자 이상"></label>
      <label class="field"><span>비밀번호 확인</span><input name="again" type="password" minlength="8" maxlength="255" autocomplete="new-password" required placeholder="한 번 더 입력해 주세요"></label>
      <p class="hint">비밀번호를 잊으면 잠긴 기록을 복구할 수 없습니다.</p>
    </div><p id="unsecured" class="hint" hidden>이 브라우저를 사용하는 사람은 누구나 기록을 볼 수 있습니다.</p>`;
}
async function makeKey(f) {
  if(f.get('password')!==f.get('again'))throw Error('두 비밀번호가 일치하지 않습니다.');
  if((f.get('password')||'').trim().length<8)throw Error('비밀번호는 8자 이상 입력해 주세요.');
  return Vault.create(f.get('password'));
}
function openPreview(){
  if(!demo||!previewFile||undoStack.length||hasDrafts())return;
  const {data,month}=previewFile;
  clearSession();
  book=data;demo=false;temporary=true;mask=false;
  go(month);
}
function exitPreview(){
  if(!temporary)return;
  const leave=()=>{
    clearSession();
    closeDialog();
    mask=false;
    selected=homeMonth();
    resetFilter();
    readBook();
  };
  if(undoStack.length||hasDrafts()){
    modal('미리보기를 닫을까요?',`<p>이 탭에서 바꾼 내용이 사라집니다. 원본 파일은 그대로 유지됩니다.</p>${rowButton('savePreview','Check','변경 내용 저장하기')}`,'저장하지 않고 닫기',leave);
  }else leave();
}
function savePreview(){
  if(!temporary)return;
  if(hasDrafts())throw Error('먼저 작성 중인 행을 추가하거나 수정 중인 내용을 저장해 주세요.');
  const months=Object.keys(book.balances).length;
  modal('이 브라우저에 저장',`<p class="helper">거래 ${fmt(book.entries.length)}건 · 목표 ${fmt(book.goals.length)}개${months?` · 자산·대출 ${months}개월`:''}<br>저장하면 다음부터 이 브라우저에서 바로 열 수 있습니다.</p>${passwordFields()}`,'저장',async f=>{
    const key=f.has('secure')?await makeKey(f):null;
    await save(book,{key,personal:true});
    closeDialog();draw();tell('저장했어요. 이제 이 브라우저에서 자동 저장됩니다.');
  });
}
function newBook(next=emptyBook(),importedKey=null,notes=[],first=false) {
  const statementMonths=Object.keys(next.balances||{});
  const leases=next.leases?.length||0;
  const importing=next.entries.length||next.goals.length||Object.keys(next.budgets).length||statementMonths.length||leases;
  const months=[...new Set([...next.entries.map(e=>e.month),...statementMonths])].sort();
  const targetMonth=months.includes(homeMonth())?homeMonth():months.at(-1)||homeMonth();
  previewFile=demo&&!first&&importing&&!importedKey&&!hasDrafts()&&!undoStack.length?{data:next,month:targetMonth}:null;
  modal(importing&&!first?'가계부 가져오기':'내 가계부 시작',`
    ${importing?`<div class="review"><b>거래 ${fmt(next.entries.length)}건 · 목표 ${fmt(next.goals.length)}개${statementMonths.length?` · 자산·대출 ${statementMonths.length}개월`:''}${leases?` · 임대차 ${fmt(leases)}건`:''}</b>${months.length?`<p>${pretty(months[0])} ~ ${pretty(months.at(-1))} 중 ${months.length}개월</p>`:''}
      ${notes.length?`<details><summary>옮긴 내역과 제외 항목 확인</summary><ul>${notes.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>`:''}</div>`:''}
    ${previewFile?rowButton('preview','Eye','저장 전 미리보기','개인용 파일을 이 탭에서만 열기'):''}
    ${!demo?`<p class="warn">이 브라우저의 거래, 목표, 예산, 자산·대출 및 임대차 기록이 모두 교체됩니다. <button class="textbtn" type="button" data-act="backup">기존 기록 백업</button></p>
    <label class="check"><input required type="checkbox">기존 기록을 교체합니다.</label>`:'<p class="helper">예시 내역은 들어가지 않아요. 이 브라우저에만 저장되므로 정기적으로 백업해 주세요.</p>'}
    ${importedKey?'<p>백업 파일의 비밀번호로 잠금이 유지됩니다.</p>':passwordFields()}`,
    importing&&!first?'가져오기':'시작하기',async f=>{
      const key=importedKey||(f.has('secure')?await makeKey(f):null);
      await save(next,{key,personal:true});
      mask=false;
      resetFilter();
      clearSession();
      go(targetMonth);
      tell(importing&&!first?'가계부를 가져왔어요':'내 가계부를 시작했어요');
    });
}
function lockScreen() {
  clearSession();
  closeDialog();
  keyBundle=null;
  book=null;
  demo=false;
  resetFilter();
  app.innerHTML=`<main class="lock"><div class="brand"><img src="./mark.svg" width="34" height="34" alt="">차곡</div>
    <form id="unlock" class="panel">
      ${ic('LockKeyhole',26)}<h1>잠긴 가계부</h1>
      <label class="field"><span>비밀번호</span><input required type="password" name="password" maxlength="255" autocomplete="current-password"></label>
      <div class="error" role="alert"></div>
      <button class="btn primary" type="submit">열기</button>
    </form></main>`;
  $('#unlock input').focus();
}
async function decrypt(input,pw) {
  try{
    const {data,keyBundle}=await Vault.open(input,pw);
    return {data:checked(data),keyBundle};
  }catch{throw Error('비밀번호가 틀리거나 파일이 손상되었습니다.')}
}
$('#file').addEventListener('change',e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(file)readImport(file);
});
document.addEventListener('dragover',e=>{
  if(!e.dataTransfer?.types.includes('Files'))return;
  e.preventDefault();
  e.dataTransfer.dropEffect=book&&!busy?'copy':'none';
});
document.addEventListener('drop',e=>{
  if(!e.dataTransfer?.types.includes('Files'))return;
  e.preventDefault();
  if(!book||busy)return;
  const files=e.dataTransfer.files;
  if(files.length!==1||!files[0].name.toLowerCase().endsWith('.json'))return tell('차곡 JSON 파일 하나만 끌어 놓아 주세요.');
  if(dialog.open&&!$('[data-act=import]',dialog))return;
  readImport(files[0]);
});
async function readImport(file){
  if(!book||busy)return;
  try {
    if(file.size>16000000)throw Error('16MB보다 큰 파일은 가져올 수 없어요.');
    const obj=JSON.parse(await file.text());
    if(!book)return;
    if(obj?.locked===true){
      modal('백업 잠금 해제','<label class="field"><span>백업 비밀번호</span><input type="password" required autofocus name="password" autocomplete="current-password"></label>','확인',async f=>{
        const x=await decrypt(obj,f.get('password'));
        reviewImport(x.data,x.keyBundle);
      });
    }else{
      const notes=Array.isArray(obj?.importNotes)?obj.importNotes.filter(t=>safeText(t,500)).slice(0,10):[];
      reviewImport(checked(obj),null,notes);
    }
  }catch(err){modal('파일을 열 수 없습니다',`<p>${err instanceof SyntaxError?'올바른 JSON 백업 파일을 선택해 주세요.':esc(err.message)}</p>`+rowButton('import','FolderOpen','다른 파일 선택'))}
}
function download(content,name,type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');
  a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),20000);
}
function csv(){
  const year=exportScope==='year';
  const rows=exportScope==='list'?filtered():year?book.entries.filter(e=>e.month.startsWith(selected.slice(0,4))):rowsIn();
  if(!rows.length)throw Error('내보낼 내역이 없습니다.');
  const lines=[['월','일','구분','분류','항목','금액(원)','상태','메모','종료일'],...rows.map(e=>[
    e.month,e.day||'미정',{expense:'소비지출',fixed:'고정지출',income:'일반 수입',flow:'입출금 일정'}[e.type],cats[e.cat][0],e.title,signedValue(e)??'미정',e.type==='flow'?stateLabel(e):e.type==='fixed'?(e.paid?'납부 완료':'납부 미확인'):'',e.note,e.cat==='subscription'?(e.endDate??'미정'):''])];
  const cell=v=>typeof v==='number'?String(v):`"${String(v).replace(/^[\s]*[=+\-@\t\r]/,s=>"'"+s).replace(/"/g,'""')}"`;
  const suffix=exportScope==='list'&&allMonths?'전체':year?selected.slice(0,4):selected;
  download('\uFEFF'+lines.map(r=>r.map(cell).join(',')).join('\r\n'),`차곡-${suffix}${demo?'-예시':''}.csv`,'text/csv;charset=utf-8');
  closeDialog();
}
async function action(a,v,id){
  refreshDate();
  switch(a){
    case 'calendar':pickPeriod();break;
    case 'calprev':pickPeriod(Math.max(1900,calendarYear-1));break;
    case 'calnext':pickPeriod(Math.min(2199,calendarYear+1));break;
    case 'pick':go(v);break;
    case 'today':go(homeMonth());break;
    case 'prev':case 'next':go(offset(selected,a==='prev'?-1:1));break;
    case 'close':closeDialog();break;
    case 'mask':foldBalances();mask=!mask;closeDialog();draw();break;
    case 'balances':toggleBalances();break;
    case 'copyBalances':await copyBalances();break;
    case 'lease':editLease(id);break;
    case 'deleteLease':deleteLease(id);break;
    case 'filter':filter=v;showCount=60;refreshList();break;
    case 'clearfilter':resetFilter();refreshList();break;
    case 'more':showCount+=60;$('#results').innerHTML=results();break;
    case 'copy':copyFixed(v);break;
    case 'copyFlow':copyFlow();break;
    case 'swapImport':replaceImported?.();break;
    case 'keep':newBook(personalDraft(),null,[],true);break;
    case 'explain':{
      const {unknown}=series(selected);
      modal('금액 계산 기준',`<div class="guide"><b>생활비와 예산</b><p>소비지출과 고정지출의 확정 금액을 더합니다. 납부 전 고정지출도 합계에 포함합니다. 일반 수입은 별도로 표시합니다.</p>
      <b>생활비 누적 추이</b><p>소비지출과 납부한 고정비를 날짜별로 더합니다. 이번 달은 오늘까지 표시합니다. ${unknown?`날짜 미정 ${unknown}건은 그래프에서 제외했어요.`:''}</p></div>`);
      break;
    }
    case 'settings':settings();break;
    case 'start':settings(true);break;
    case 'preview':openPreview();break;
    case 'savePreview':savePreview();break;
    case 'exitPreview':exitPreview();break;
    case 'new':newBook({...emptyBook(),layout:book.layout});break;
    case 'import':$('#file').click();break;
    case 'security':modal('잠금 비밀번호 설정',passwordFields(false),'저장',async f=>{
      const key=await makeKey(f);
      await save(book,{key});
      closeDialog();draw();tell('이 브라우저의 가계부를 암호화했어요');
    });break;
    case 'lock':lockBus?.postMessage('lock');lockScreen();break;
    case 'retry':location.reload();break;
    case 'export':exportScope=v||'month';modal('내보내기',`
      ${rowButton('csv','FileSpreadsheet','거래 내역 CSV',`${exportScope==='year'?selected.slice(0,4)+'년':exportScope==='list'?'현재 조회 범위':pretty(selected)} · 암호화 없이 저장`)}
      ${rowButton('backup','FileJson','전체 백업 JSON',`자산·대출, 거래와 목표 · ${keyBundle?'비밀번호로 잠김':'암호화 없이 저장'}`)}
      <p class="fineprint">${demo?'직접 입력한 내용도 예시 내역과 함께 저장됩니다.':'파일을 다른 사람과 공유하지 않도록 주의하세요.'}</p>`);break;
    case 'csv':csv();break;
    default:await sheetAction(a,v,id);break;
    case 'backup':download(demo||temporary||raw===null?JSON.stringify(book):raw,`차곡-${demo?'예시-':''}백업-${current}-${pad(today.getDate())}.json`,'application/json');break;
  }
}
function reportError(err){
  const where=dialog.open?$('.error',dialog):$('#unlock .error');
  if(where)where.textContent=err.message;
  else tell(err.message||'저장하지 못했어요.');
}
async function runAction(act,val,id){
  if(busy)return;
  busy=true;
  try{await writes;await action(act,val,id)}catch(err){reportError(err)}finally{busy=false}
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]');
  if(!button||busy)return;
  e.preventDefault();
  const {act,val,id}=button.dataset;
  runAction(act,val,id);
});
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||!book||dialog.open||!undoStack.length||e.isComposing||e.shiftKey||!(e.metaKey||e.ctrlKey)||e.key.toLowerCase()!=='z'||e.target.closest?.('input,select,textarea,[contenteditable]'))return;
  e.preventDefault();
  runAction('undo');
});
document.addEventListener('submit',async e=>{
  e.preventDefault();
  if(e.target.id==='quick')return quickAdd();
  if(busy)return;
  const f=new FormData(e.target);
  busy=true;
  const submitter=e.submitter;
  if(submitter)submitter.disabled=true;
  try{
    if(e.target.id==='unlock'){
      const result=await decrypt(JSON.parse(raw),f.get('password'));
      keyBundle=result.keyBundle;
      book=result.data;
      go();
    }else if(modalAction)await modalAction(f,submitter?.value);
  }catch(err){reportError(err)}finally{busy=false;if(submitter)submitter.disabled=false}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='filtercat'){filter=t.value;showCount=60;refreshList()}
  if(t.id==='period'){allMonths=t.value==='all';showCount=60;refreshList()}
  if(t.name==='secure'){
    $('#passwords').hidden=!t.checked;
    $('#unsecured').hidden=t.checked;
    $('#passwords').querySelectorAll('input').forEach(i=>i.disabled=!t.checked);
  }
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='query'){query=t.value;showCount=60;$('#results').innerHTML=results()}
});
dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeDialog()});
window.addEventListener('storage',e=>{
  if(e.key!==storeKey&&e.key!==null)return;
  if(hasDrafts()||((demo||temporary)&&undoStack.length))return tell('다른 탭에서 가계부가 변경됐습니다. 작성 중인 내용을 복사하고 새로고침해 주세요.');
  location.reload();
});
