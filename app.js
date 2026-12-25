'use strict';
const $ = (s, scope = document) => scope.querySelector(s);
const app = $('#app'), dialog = $('#dialog');
const storeKey = 'chagok.ledger.v1';
let today = new Date();
const pad = n => String(n).padStart(2, '0');
const ym = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
let current = ym(today);
const days = m => new Date(+m.slice(0,4), +m.slice(5), 0).getDate();
const offset = (m,n) => ym(new Date(+m.slice(0,4), +m.slice(5) - 1 + n, 1));
const pretty = m => `${m.slice(0,4)}년 ${+m.slice(5)}월`;
const fmt = n => n.toLocaleString('ko-KR');
const won = n => `${fmt(n)}원`;
const uid = () => crypto.randomUUID();
const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic = (name,size=18) => `<svg aria-hidden="true" class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${symbols[name]||''}</svg>`;
const ib = (a,i,title,attrs='',size=18) => `<button type="button" class="iconbtn" data-act="${a}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${ic(i,size)}</button>`;
const sum = rows => rows.reduce((t,e)=>t+e.amount,0);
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
  income:['수입','Wallet','#008767','#e5f8ef'],
};
const spending = Object.keys(cats).filter(k=>!['fixed','income'].includes(k));
const tile = k => `<span class="tile" style="--c:${cats[k][2]};--bg:${cats[k][3]}">${ic(cats[k][1],19)}</span>`;
const pages = {month:'월간 가계부',list:'거래 내역',year:'연간 리포트',goals:'버킷리스트'};
const emptyBook = () => ({version:1,entries:[],budgets:{},goals:[]});
const within = (n,min,max) => Number.isSafeInteger(n)&&n>=min&&n<=max;
const validMonth = v => typeof v==='string' && /^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(v);
const safeText = (v,max=180) => typeof v==='string' && v.length<=max;
const validId = v => safeText(v,100)&&/^[\w-]+$/.test(v);
const limit = 9999999999999;
function checked(book) {
  const bad = () => {throw Error('차곡 가계부 백업 파일의 형식을 확인해 주세요.')};
  if(!book||book.version!==1||!Array.isArray(book.entries)||!book.budgets||typeof book.budgets!=='object'||Array.isArray(book.budgets)||!Array.isArray(book.goals)) bad();
  const out=emptyBook(), ids=new Set();
  for(const v of book.entries){
    if(!v) bad();
    const {id,month,day,type,cat,title,amount,note,paid}=v;
    if (!validId(id)||ids.has(id)||!validMonth(month)||!within(day,0,days(month))||
        !(type==='expense'?spending.includes(cat):['fixed','income'].includes(type)&&cat===type)||
        !safeText(title)||!title.trim()||!within(amount,-limit,limit)||!safeText(note,600)||typeof paid!=='boolean') bad();
    ids.add(id);
    out.entries.push({id,month,day,type,cat,title,amount,note,paid});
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
let book, raw=null, keyBundle=null, demo=true, mask=false, selected=current, page='month';
let order='amount', filter='all', query='', allMonths=false, showCount=60, calendarYear;
let toastTimer, modalAction, busy=false;
const lockBus=typeof BroadcastChannel==='function'?new BroadcastChannel('chagok.lock.v1'):null;
if(lockBus)lockBus.onmessage=e=>{if(e.data==='lock'&&keyBundle)location.reload()};
function refreshDate(){
  const now=new Date();
  if(now.toDateString()===today.toDateString())return;
  const wasCurrent=selected===current;
  today=now;
  current=ym(now);
  if(!dialog.open&&wasCurrent)selected=current;
  if(book&&!dialog.open)draw();
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDate()});
window.addEventListener('pageshow',e=>{if(e.persisted&&keyBundle)location.reload()});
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
    demo=raw===null;
    const value=demo?demoBook(today):JSON.parse(raw);
    if (value.locked===true) return lockScreen();
    book=checked(value);
    draw();
  } catch {
    app.innerHTML=`<main class="lock">${brand()}<h1>가계부를 열 수 없습니다</h1><p>브라우저의 사이트 데이터 저장 권한과 백업 파일을 확인해 주세요. 기존 저장 내용은 변경하지 않았어요.</p><button class="btn" data-act="retry">다시 열기</button>${raw?'<button data-act="backup" class="btn">원본 저장</button>':''}</main>`;
  }
}
async function save(next, {key=keyBundle, personal=!demo}={}) {
  const verified=checked(next);
  if(personal){
    const value=JSON.stringify(key?await Vault.seal(verified,key):verified);
    if(raw!==localStorage.getItem(storeKey)) throw Error('다른 탭에서 가계부가 변경됐습니다. 새로고침 후 다시 시도해 주세요.');
    try {localStorage.setItem(storeKey,value)} catch {throw Error('저장 공간이나 브라우저의 저장 권한을 확인해 주세요. 변경 사항을 저장하지 못했습니다.')}
    raw=value;
    keyBundle=key;
    demo=false;
  }
  book=verified;
}
async function change(fn,message) {
  const next=structuredClone(book);
  fn(next);
  await save(next);
  closeDialog();
  draw();
  if(message) tell(demo?`${message} · 예시 모드`:message);
}
const rowsIn = (m=selected) => book.entries.filter(e=>e.month===m);
function summary(m=selected) {
  const rows=rowsIn(m);
  const fixed=rows.filter(e=>e.type==='fixed').sort((a,b)=>(a.day||32)-(b.day||32));
  const expense=rows.filter(e=>e.type==='expense');
  const income=sum(rows.filter(e=>e.type==='income'));
  const total=sum(fixed)+sum(expense);
  return {rows,fixed,expense,income,total,budget:book.budgets[m]||0};
}
const cash = n=>mask?'•••••원':won(n);
const brand = () => `<button class="brand" data-act="page" data-val="month" aria-label="차곡 첫 화면"><img src="./mark.svg" alt="" width="33" height="33">차곡</button>`;
function header() {
  return `<header><div class="wrap head">
      ${brand()}
      <nav>${Object.entries(pages).map(([id,label])=>`<button data-act="page" data-val="${id}" ${id===page?'aria-current="page"':''}>${label}</button>`).join('')}</nav>
      <div class="tools">
      ${demo?`<button class="mode" data-act="start"><i></i>예시 모드 ${ic('ChevronDown',14)}</button>`:`<button class="mode personal" data-act="settings">${ic(keyBundle?'LockKeyhole':'Laptop',15)} 내 가계부</button>`}
      ${keyBundle?ib('lock','LockKeyhole','지금 잠그기'):''}
      ${ib('settings','Settings','설정 및 백업','',21)}</div>
  </div></header>`;
}
function bar() {
  const yearMode=['year','goals'].includes(page);
  return `<div class="toolbar">
    <div class="period">
      ${ib('prev','ChevronLeft',yearMode?'이전 해':'이전 달','',21)}
      <h1><button data-act="calendar">${yearMode?selected.slice(0,4)+'년':pretty(selected)}</button></h1>
      ${ib('next','ChevronRight',yearMode?'다음 해':'다음 달','',21)}
      <button class="btn small" data-act="today">${yearMode?'올해':'이번 달'}</button>
    </div>
    <div class="actions">
      ${page==='goals'?'':`<button class="btn" data-act="export" aria-label="내보내기">${ic('Download',17)}<span>내보내기</span></button>`}
      <button class="btn primary" data-act="${page==='goals'?'goal':'add'}">${ic('Plus',19)}${page==='goals'?'목표 추가':'내역 추가'}</button>
    </div></div>`;
}
function overview({total,budget}) {
  const previous=summary(offset(selected,-1));
  const diff=total-previous.total;
  const pct=budget?Math.round(total/budget*100):0;
  const delta=previous.rows.some(e=>e.type!=='income')
    ?`<div class="change">${diff?'지난달보다':'지난달과'} <b>${diff?ic(diff>0?'TrendingUp':'TrendingDown',16)+cash(Math.abs(diff))+(diff>0?' 많아요':' 적어요'):'같아요'}</b></div>`:
    `<div class="change">납부 예정인 고정비 포함</div>`;
  return `<section class="summary panel ${Math.abs(total)>9999999999?'large-sum':''}">
    <img src="./pig.svg" class="pig" alt="">
    <div class="sumcontent"><h2>이번 달 총지출 ${ib('mask',mask?'EyeOff':'Eye',mask?'금액 보기':'금액 숨기기','',17)}</h2>
    <div class="bigmoney ${Math.abs(total)>99999999?'long':''}">${mask?'••••••':fmt(total)}<span>원</span></div>
    ${delta}</div>
    <div class="budget">
      <div class="budgetline"><button data-act="budget">${budget?'월 예산 '+cash(budget):'월 예산 설정'} ${ic('Pencil',13)}</button><strong>${budget&&!mask?pct+'%':''}</strong></div>
      <div class="gauge"><div style="width:${budget&&!mask?Math.min(100,Math.max(0,total/budget*100)):0}%;${total>budget&&budget?'background:#ffcb86':''}"></div></div>
      <div class="remainder">${budget?`${total>budget?'예산 초과':'남은 예산'} <b>${cash(Math.abs(budget-total))}</b>`:'예산을 정하면 남은 금액을 볼 수 있어요.'}</div>
    </div></section>`;
}
function series(m) {
  const arr=Array(days(m)).fill(0);
  let unknown=0;
  for(const e of rowsIn(m)) {
    if(e.type==='income'||(e.type==='fixed'&&!e.paid)) continue;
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
    <div class="sectionhead"><h2>누적 지출 추이 ${ib('explain','Info','추이 계산 기준','',16)}</h2>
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


function sectionTitle(label,total,buttons) {
  return `<div class="sectionhead"><h2>${label} <span class="submoney">${cash(total)}</span></h2>${buttons}</div>`;
}
const box = (on,action,id,label) => `<button class="box ${on?'on':''}" type="button" role="checkbox" aria-checked="${on}" aria-label="${esc(label)}" data-act="${action}" data-id="${esc(id)}">${on?ic('Check',14):''}</button>`;
function fixedPanel({fixed}) {
  const count=fixed.filter(e=>e.paid).length;
  const previous=summary(offset(selected,-1)).fixed;
  return `<section class="panel tablepanel fixed">
    ${sectionTitle('고정지출',sum(fixed),`<div class="inline"><span class="count">납부 <b>${count}</b>/${fixed.length}</span>${ib('bill','Plus','고정지출 추가')}</div>`)}
    <div class="tableheader billrow"><span>납부</span><span>납부일</span><span>항목</span><span>금액</span></div>
    <div class="billlist">${fixed.map(e=>`<div class="billrow">
      ${box(e.paid,'paid',e.id,e.title+' 납부')}
      <button class="billbody" data-act="edit" data-id="${e.id}">
        <span class="due">${e.day?e.day+'일':'미정'}</span>
        <span class="desc" title="${esc(e.title)}">${esc(e.title)}</span>
        <strong>${cash(e.amount)}</strong>${ic('ChevronRight',15)}
      </button></div>`).join('')||`<div class="empty"><p>등록한 고정지출이 없어요.</p><button class="textbtn" data-act="bill">첫 고정지출 추가</button></div>`}</div>
    ${previous.length?`<button class="copy" data-act="copy">${ic('Copy',15)}지난달 고정지출 불러오기</button>`:''}
  </section>`;
}
function consumption({expense}) {
  const total=sum(expense);
  const options=spending.map(k=>{
    const list=expense.filter(e=>e.cat===k);
    return {k,n:list.length,v:sum(list)};
  }).filter(o=>o.k!=='other'||o.n);
  if(order==='amount') options.sort((a,b)=>b.v-a.v);
  if(order==='count') options.sort((a,b)=>b.n-a.n);
  return `<section class="panel tablepanel consumption">
    ${sectionTitle('소비지출',total,`<div class="inline"><label class="sort"><select id="sort" aria-label="분류 정렬">${[['amount','금액순'],['count','건수순'],['default','기본순']].map(([v,label])=>`<option value="${v}" ${v===order?'selected':''}>${label}</option>`).join('')}</select>${ic('ChevronDown',14)}</label>${ib('add','Plus','소비지출 추가')}</div>`)}
    <div class="tableheader catrow"><span>카테고리</span><span>건수</span><span>지출 비중</span><span>금액</span></div>
    ${options.map(({k,n,v})=>{
      const percent=total>0?Math.round(v/total*100):0;
      return `<button class="catrow" data-act="category" data-val="${k}">
        <span class="catname">${tile(k)}${cats[k][0]}</span><span class="n">${n}건</span>
        <span class="share"><span class="track"><i style="width:${mask?0:Math.max(0,Math.min(100,percent))}%;background:${cats[k][2]}"></i></span>${mask?'–':percent+'%'}</span>
        <strong>${cash(v)}</strong>${ic('ChevronRight',15)}
      </button>`;
    }).join('')}
  </section>`;
}
function listPage() {
  return `<section class="panel listpanel">
    <div class="listh"><h2>거래 내역</h2><label class="search">${ic('Search',17)}<input type="search" id="query" value="${esc(query)}" placeholder="항목, 메모 검색" aria-label="항목, 메모 검색"></label></div>
    <div class="listtools"><div class="filters">
    ${[['all','전체'],['expense','소비지출'],['fixed','고정지출'],['income','수입']].map(([v,t])=>`<button class="${filter===v?'selected':''}" data-act="filter" data-val="${v}">${t}</button>`).join('')}</div>
    <div class="inline">
    <select aria-label="카테고리 선택" id="filtercat" class="inputmini"><option value="all">모든 분류</option>${spending.map(k=>`<option ${filter===k?'selected':''} value="${k}">${cats[k][0]}</option>`).join('')}</select>
    <select aria-label="조회 기간" id="period" class="inputmini"><option value="month">${pretty(selected)}</option><option value="all" ${allMonths?'selected':''}>전체 기간</option></select></div></div>
    <div id="results">${results()}</div>
  </section>`;
}
const dayName = e=>e.day?`${+e.month.slice(5)}월 ${e.day}일`:`${+e.month.slice(5)}월 미정`;
function filtered() {
  return (allMonths?[...book.entries]:rowsIn()).reverse()
    .filter(e=>(filter==='all'||e.type===filter||e.cat===filter)&&
    (e.title+' '+e.note+' '+cats[e.cat][0]).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>b.month.localeCompare(a.month)||b.day-a.day);
}
function results(){
  const rows=filtered();
  const income=sum(rows.filter(e=>e.type==='income'));
  const spent=sum(rows.filter(e=>e.type!=='income'));
  return `<div class="resultinfo"><span>총 ${fmt(rows.length)}건</span><span>수입 <b>${cash(income)}</b></span><span>지출 <b>${cash(spent)}</b></span></div>
  ${rows.slice(0,showCount).map(e=>`<button class="tx" data-act="edit" data-id="${e.id}">
    <span class="txdate">${allMonths?e.month.slice(0,4)+'년 ':''}${dayName(e)}</span>
    <span class="catname">${tile(e.cat)}${cats[e.cat][0]}</span>
    <span class="txname">${esc(e.title)}${e.note?`<small>${esc(e.note)}</small>`:''}</span>
    <span class="txamount ${e.type==='income'?'green':''}">${e.type==='income'&&e.amount>0?'+':''}${cash(e.amount)}${e.type==='fixed'?`<small>${e.paid?'납부 완료':'납부 미확인'}</small>`:''}</span>
    ${ic('ChevronRight',16)}</button>`).join('')||`<div class="empty"><p>조건에 맞는 내역이 없어요.</p><button data-act="${query||filter!=='all'?'clearfilter':'add'}" class="textbtn">${query||filter!=='all'?'검색 조건 초기화':'내역 추가'}</button></div>`}
  ${rows.length>showCount?`<button data-act="more" class="copy">더 보기 ${ic('ChevronDown',15)}</button>`:''}`;
}
function yearPage() {
  const list=Array.from({length:12},(_,i)=>({m:selected.slice(0,5)+pad(i+1),...summary(selected.slice(0,5)+pad(i+1))}));
  const income=list.reduce((t,r)=>t+r.income,0), spent=list.reduce((t,r)=>t+r.total,0);
  const max=Math.max(...list.map(r=>r.total),1);
  return `<section class="panel annual"><h2>연간 리포트</h2><div class="totals">
    ${[['총수입',income],['총지출',spent],['수입 − 지출',income-spent]].map(([l,v])=>`<div>${l}<b>${cash(v)}</b></div>`).join('')}
  </div>
  <div class="yearrow tableheader"><span>월</span><span>수입</span><span>고정지출</span><span>소비지출</span><span>총지출</span><span>월별 지출 비교</span></div>
  ${list.map(r=>`<button class="yearrow" data-act="pick" data-val="${r.m}">
    <b>${+r.m.slice(5)}월</b><span>${cash(r.income)}</span><span>${cash(sum(r.fixed))}</span><span>${cash(sum(r.expense))}</span>
    <strong>${cash(r.total)}</strong><span class="track"><i style="width:${mask?0:Math.max(0,r.total/max*100)}%"></i></span>${ic('ChevronRight',16)}
  </button>`).join('')}</section>`;
}
function goalPage(){
  const year=+selected.slice(0,4), all=book.goals.filter(g=>g.year===year);
  const done=all.filter(g=>g.done).length;
  return `<section class="panel goals"><div class="sectionhead"><h2>버킷리스트</h2><span class="count"><b>${done}</b> / ${all.length} 달성</span></div>
    <div class="track"><i style="width:${all.length?done/all.length*100:0}%"></i></div>
    <div class="goalgrid">${Object.entries(groupNames).map(([group,[name,icon]])=>{
      const items=all.filter(g=>g.group===group);
      return `<div><h3>${ic(icon,19)}${name}<small>${group}</small>${ib('goal','Plus',name+' 목표 추가',`data-val="${group}"`)}</h3>
        ${items.map(g=>`<div class="goal">${box(g.done,'done',g.id,g.title)}<button class="goaltext ${g.done?'complete':''}" data-act="goal" data-id="${g.id}">${esc(g.title)}</button></div>`).join('')||`<button class="blankgoal" data-act="goal" data-val="${group}">목표 추가</button>`}</div>`;
    }).join('')}</div></section>`;
}
function draw() {
  const s=summary();
  const main=page==='month'?`<div class="dashboard">${overview(s)}${chart()}${fixedPanel(s)}${consumption(s)}</div>`:
    page==='list'?listPage():page==='goals'?goalPage():yearPage();
  app.innerHTML=`${header()}<main class="wrap">${bar()}${main}</main>
  <footer class="wrap">${ic(demo?'Info':keyBundle?'LockKeyhole':'Laptop',15)}${demo?'예시 모드의 변경 사항은 새로고침하면 사라져요. <button class="textbtn" data-act="start">내 가계부 시작하기</button>':'이 브라우저에만 '+(keyBundle?'암호화해 ':'')+'저장됩니다. <button class="textbtn" data-act="settings">백업 관리</button>'}</footer>`;
  document.title=`${pages[page]} · 차곡`;
  if(page==='month') bindChart();
}
function go(p=page,m=selected) {
  if(!validMonth(m)) return tell('1900년부터 2199년까지 선택할 수 있어요.');
  page=p; selected=m; allMonths=false; showCount=60;
  closeDialog();
  draw();
  window.scrollTo(0,0);
}
function resetFilter(){filter='all';query='';showCount=60}
function closeDialog() {
  if(dialog.open)dialog.close();
  dialog.innerHTML='';
  modalAction=null;
}
function modal(title,body,submit,onSubmit,{remove='',narrow=false}={}){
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
const delBtn=(id,what='entry')=>`<button class="danger" type="button" data-act="remove" data-id="${id}" data-val="${what}">${ic('Trash2',16)}삭제</button>`;
const rowButton=(a,i,title,sub='',v='')=>`<button class="rowbtn" type="button" data-act="${a}" data-val="${v}">${ic(i,21)}<span>${title}${sub?`<small>${sub}</small>`:''}</span>${ic('ChevronRight',17)}</button>`;
function pickPeriod(year=+selected.slice(0,4)){
  calendarYear=year;
  const years=['year','goals'].includes(page);
  modal(years?'연도 선택':'월 선택',`<div class="yearpick">${ib('calprev','ChevronLeft','이전 연도')}<span>${year}년</span>${ib('calnext','ChevronRight','다음 연도')}</div>`+
    (years?'':`<div class="months">${Array.from({length:12},(_,i)=>{
      const m=year+'-'+pad(i+1);
      return `<button type="button" data-act="pick" data-val="${m}" class="${m===selected?'chosen':''} ${rowsIn(m).length?'has':''}">${i+1}월</button>`;
    }).join('')}</div>`),years?'선택':'',()=>go(page,year+selected.slice(4)),{narrow:true});
}
const field=(label,name,v,ph='',attrs='')=>`<label class="field"><span>${label}</span><input type="text" name="${name}" value="${esc(v)}" placeholder="${esc(ph)}" ${attrs}></label>`;
const moneyField=(title,value)=>field(title,'amount',value?fmt(value):'','0','inputmode="numeric" maxlength="20" required autocomplete="off"');
function money(f){
  const rawAmount=f.get('amount').trim();
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(rawAmount))throw Error('금액은 원 단위 숫자로 입력해 주세요. 환불은 차감란에 표시해 주세요.');
  const n=Number(rawAmount.replaceAll(',',''));
  if(!within(n,1,limit)) throw Error('금액은 1원부터 13자리까지 입력해 주세요.');
  return n;
}
function edit(id,type='expense',cat='dining') {
  const old=book.entries.find(e=>e.id===id);
  const dateMonth=old?.month||selected;
  const day=old?.day??(dateMonth===current?today.getDate():1);
  type=old?.type||type;
  cat=old?.cat||cat;
  const types=[['expense','소비지출'],['fixed','고정지출'],['income','수입']];
  modal(old?'내역 수정':'내역 추가',`
    <div class="segments">${types.map(([v,l])=>`<label><input type="radio" name="type" value="${v}" ${v===type?'checked':''}><span>${l}</span></label>`).join('')}</div>
    ${field('항목','title',old?.title,'예) 마트 장보기','required maxlength="180" autofocus autocomplete="off"')}
    <div class="two"><label class="field"><span>월</span><input type="month" name="month" min="1900-01" max="2199-12" value="${dateMonth}" required></label>
    <label class="field"><span id="daylabel">${type==='fixed'?'납부일':'날짜'}</span><select name="day">${dayOptions(dateMonth,day)}</select></label></div>
    <div class="two">${moneyField('금액 (원)',Math.abs(old?.amount||0))}
    <label class="field" id="catfield" ${type!=='expense'?'hidden':''}><span>카테고리</span><select name="cat">${spending.map(k=>`<option ${cat===k?'selected':''} value="${k}">${cats[k][0]}</option>`).join('')}</select></label>
    <label class="check" id="paidfield" ${type!=='fixed'?'hidden':''}><input type="checkbox" name="paid" ${old?.paid?'checked':''}>납부 완료</label></div>
    <label class="check refund"><input type="checkbox" name="negative" ${old?.amount<0?'checked':''}>환불 또는 취소 금액으로 차감</label>
    <label class="field"><span>메모 <em>선택</em></span><textarea rows="2" name="note" placeholder="남겨둘 내용이 있나요?" maxlength="600">${esc(old?.note)}</textarea></label>
    ${demo?'<p class="hint">'+(old?'예시 수정은 새로고침하면 사라집니다.':'내 가계부에 저장하면 이 내역 한 건으로 새로 시작합니다. 예시로 추가한 내역은 새로고침하면 사라집니다.')+'</p>':''}`,
    old?'수정 저장':demo?'내 가계부에 저장':'추가하기',async (f,mode)=>{
      if(!f.get('title').trim())throw Error('항목명을 입력해 주세요.');
      const t=f.get('type'), m=f.get('month');
      if(!validMonth(m))throw Error('올바른 월을 선택해 주세요.');
      const e={id:old?.id||uid(),type:t,month:m,day:+f.get('day'),cat:t==='expense'?f.get('cat'):t,
        title:f.get('title').trim(),note:f.get('note').trim(),amount:money(f)*(f.has('negative')?-1:1),
        paid:t!=='fixed'||f.has('paid')};
      if(demo&&!old&&mode!=='demo')return newBook({...emptyBook(),entries:[e]},null,[],true);
      await change(next=>{
        if(old)next.entries[next.entries.findIndex(o=>o.id===id)]=e;
        else next.entries.push(e);
      },old?'내역을 수정했어요':'내역을 추가했어요');
      if(!allMonths) selected=m;
      if(!old&&page==='list')resetFilter();
      draw();
    },{remove:old?delBtn(id):demo?'<button type="submit" value="demo" class="textbtn try">예시로 추가</button>':''});
}
function dayOptions(m,day){
  return `<option value="0" ${day===0?'selected':''}>날짜 미정</option>`+
    Array.from({length:days(m)},(_,i)=>`<option value="${i+1}" ${i+1===Math.min(days(m),day)?'selected':''}>${i+1}일</option>`).join('');
}
function goalForm(id,group='Work'){
  const old=book.goals.find(e=>e.id===id);
  modal(old?'목표 수정':'목표 추가',`<label class="field"><span>분류</span><select name="group">${Object.entries(groupNames).map(([v,[l]])=>`<option value="${v}" ${v===(old?.group||group)?'selected':''}>${l} · ${v}</option>`).join('')}</select></label>
  ${field('목표','title',old?.title,'올해 이루고 싶은 목표','maxlength="180" required autofocus')}`,
  '저장',async f=>{
    const title=f.get('title').trim();
    if(!title)throw Error('목표를 입력해 주세요.');
    const goal={id:old?.id||uid(),year:+selected.slice(0,4),group:f.get('group'),done:old?.done||false,title};
    await change(next=>{if(old)next.goals[next.goals.findIndex(e=>e.id===id)]=goal;else next.goals.push(goal)},'목표를 저장했어요');
  },{remove:old?delBtn(id,'goal'):''});
}
function copyFixed(){
  const prev=summary(offset(selected,-1)).fixed, existing=summary().fixed;
  const candidates=prev.filter(e=>!existing.some(x=>x.title===e.title));
  if(!candidates.length)return tell('가져올 새 고정지출이 없어요.');
  modal('지난달 고정지출 불러오기',`<p>같은 이름의 항목은 제외했어요. 선택한 항목은 납부 전 상태로 등록됩니다.</p>
    ${candidates.map(e=>`<label class="check copyrow"><input type="checkbox" name="copy" value="${e.id}" checked>${esc(e.title)}<b>${cash(e.amount)}</b></label>`).join('')}`,
    '불러오기',async f=>{
      const ids=f.getAll('copy');
      if(!ids.length)throw Error('가져올 항목을 선택해 주세요.');
      await change(next=>candidates.filter(e=>ids.includes(e.id)).forEach(e=>next.entries.push({...e,id:uid(),month:selected,day:Math.min(days(selected),e.day),note:'',paid:false})),'고정지출을 불러왔어요');
    });
}


function settings(start=false){
  modal(start?'내 가계부 시작하기':'설정 및 백업',`
    <p class="helper">${demo?'지금 보고 있는 금액은 모두 예시입니다. 내 가계부를 시작하면 예시는 사라집니다.':'이 브라우저에만 저장됩니다. 사이트 데이터를 지우거나 기기를 바꾸기 전에 파일로 백업해 주세요.'}</p>
    ${demo?rowButton('new','BookOpen','빈 가계부로 시작','오늘부터 직접 기록하기'):''}
    ${rowButton('import','FolderOpen',demo?'기존 가계부 가져오기':'백업 파일 가져오기','차곡 JSON 파일을 이 브라우저에서 열기')}
    ${demo?'':rowButton('backup','Download','전체 백업 저장',keyBundle?'잠긴 JSON 파일로 다운로드':'모든 내역과 목표를 JSON 파일로 다운로드')}
    ${demo?'':rowButton('security','LockKeyhole',keyBundle?'잠금 비밀번호 변경':'비밀번호 설정','가계부를 암호화하고 다시 열 때 잠금')}
    ${keyBundle?rowButton('lock','LockKeyholeOpen','지금 잠그기'):''}
    ${start?'':rowButton('mask',mask?'Eye':'EyeOff',mask?'금액 보기':'화면에서 금액 숨기기','목록과 그래프의 금액을 가립니다.')}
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
function newBook(next=emptyBook(),importedKey=null,notes=[],first=false) {
  const importing=next.entries.length||next.goals.length||Object.keys(next.budgets).length;
  const months=[...new Set(next.entries.map(e=>e.month))].sort();
  modal(importing&&!first?'가계부 가져오기':'내 가계부 시작',`
    ${importing?`<div class="review"><b>거래 ${fmt(next.entries.length)}건 · 목표 ${fmt(next.goals.length)}개</b>${months.length?`<p>${pretty(months[0])} ~ ${pretty(months.at(-1))} 중 ${months.length}개월</p>`:''}
      ${notes.length?`<details><summary>옮긴 내역과 제외 항목 확인</summary><ul>${notes.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>`:''}</div>`:''}
    ${!demo?`<p class="warn">지금 브라우저의 내역과 목표가 모두 교체됩니다. <button class="textbtn" type="button" data-act="backup">기존 기록 백업</button></p>
    <label class="check"><input required type="checkbox">기존 기록을 교체합니다.</label>`:'<p class="helper">예시 내역은 들어가지 않아요. 이 브라우저에만 저장되므로 정기적으로 백업해 주세요.</p>'}
    ${importedKey?'<p>백업 파일의 비밀번호로 잠금이 유지됩니다.</p>':passwordFields()}`,
    importing&&!first?'가져오기':'시작하기',async f=>{
      const key=importedKey||(f.has('secure')?await makeKey(f):null);
      await save(next,{key,personal:true});
      mask=false;
      resetFilter();
      go('month',months.includes(current)?current:months.at(-1)||current);
      tell(importing&&!first?'가계부를 가져왔어요':'내 가계부를 시작했어요');
    });
}
function lockScreen() {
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
$('#file').addEventListener('change',async e=>{
  const file=e.target.files[0];
  if(!file)return;
  e.target.value='';
  try {
    if(file.size>16000000)throw Error('16MB보다 큰 파일은 가져올 수 없어요.');
    const obj=JSON.parse(await file.text());
    if(!book)return;
    if(obj?.locked===true){
      modal('백업 잠금 해제','<label class="field"><span>백업 비밀번호</span><input type="password" required autofocus name="password" autocomplete="current-password"></label>','확인',async f=>{
        const x=await decrypt(obj,f.get('password'));
        newBook(x.data,x.keyBundle);
      });
    }else{
      const notes=Array.isArray(obj?.importNotes)?obj.importNotes.filter(t=>safeText(t,500)).slice(0,10):[];
      newBook(checked(obj),null,notes);
    }
  }catch(err){modal('파일을 열 수 없습니다',`<p>${err instanceof SyntaxError?'올바른 JSON 백업 파일을 선택해 주세요.':esc(err.message)}</p>`+rowButton('import','FolderOpen','다른 파일 선택'))}
});
function download(content,name,type) {
  const url=URL.createObjectURL(new Blob([content],{type}));
  const a=document.createElement('a');
  a.href=url; a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),20000);
}
function csv(){
  const year=page==='year';
  const rows=page==='list'?filtered():year?book.entries.filter(e=>e.month.startsWith(selected.slice(0,4))):rowsIn();
  if(!rows.length)throw Error('내보낼 내역이 없습니다.');
  const lines=[['월','일','구분','분류','항목','금액(원)','납부 상태','메모'],...rows.map(e=>[
    e.month,e.day||'미정',{expense:'소비지출',fixed:'고정지출',income:'수입'}[e.type],cats[e.cat][0],e.title,e.amount,e.type==='fixed'?(e.paid?'납부 완료':'납부 미확인'):'',e.note])];
  const cell=v=>typeof v==='number'?String(v):`"${String(v).replace(/^[\s]*[=+\-@\t\r]/,s=>"'"+s).replace(/"/g,'""')}"`;
  const suffix=page==='list'&&allMonths?'전체':year?selected.slice(0,4):selected;
  download('\uFEFF'+lines.map(r=>r.map(cell).join(',')).join('\r\n'),`차곡-${suffix}${demo?'-예시':''}.csv`,'text/csv;charset=utf-8');
  closeDialog();
}
async function action(a,v,id){
  refreshDate();
  switch(a){
    case 'page':resetFilter();go(v);break;
    case 'calendar':pickPeriod();break;
    case 'calprev':pickPeriod(Math.max(1900,calendarYear-1));break;
    case 'calnext':pickPeriod(Math.min(2199,calendarYear+1));break;
    case 'pick':go(page==='year'?'month':page,v);break;
    case 'today':go(page,current);break;
    case 'prev':case 'next':go(page,offset(selected,(a==='prev'?-1:1)*(['goals','year'].includes(page)?12:1)));break;
    case 'close':closeDialog();break;
    case 'mask':mask=!mask;closeDialog();draw();break;
    case 'add':edit(null,'expense',spending.includes(filter)&&page==='list'?filter:'dining');break;
    case 'bill':edit(null,'fixed');break;
    case 'edit':edit(id);break;
    case 'goal':goalForm(id,v||'Work');break;
    case 'category':resetFilter();filter=v;go('list');break;
    case 'filter':filter=v;showCount=60;draw();break;
    case 'clearfilter':resetFilter();draw();break;
    case 'more':showCount+=60;$('#results').innerHTML=results();break;
    case 'copy':copyFixed();break;
    case 'paid':case 'done':{
      const field=a==='paid'?'entries':'goals';
      await change(next=>{
        const item=next[field].find(e=>e.id===id);
        item[a]=!item[a];
      });
      $(`[data-act="${a}"][data-id="${id}"]`)?.focus({preventScroll:true});
      break;
    }
    case 'remove':{
      const field=v==='goal'?'goals':'entries';
      const item=book[field].find(e=>e.id===id);
      modal(v==='goal'?'목표 삭제':'내역 삭제',`<p>‘${esc(item.title)}’ 항목을 삭제할까요?</p>`,'삭제',()=>change(next=>next[field]=next[field].filter(e=>e.id!==id),'삭제했어요'),{narrow:true});
      break;
    }
    case 'budget':{
      const old=book.budgets[selected];
      modal('월 예산 설정',moneyField(pretty(selected)+' 예산 (원)',old)+'<p class="hint">총지출에는 고정지출 예정액과 소비지출이 포함됩니다.</p>',
      '저장',f=>change(next=>next.budgets[selected]=money(f),'예산을 저장했어요'),{narrow:true,remove:old?'<button type="button" class="danger" data-act="nobudget">예산 해제</button>':''});
      break;
    }
    case 'nobudget':await change(next=>delete next.budgets[selected],'예산 설정을 해제했어요');break;
    case 'explain':{
      const {unknown}=series(selected);
      modal('지출 계산 기준',`<div class="guide"><b>이번 달 총지출</b><p>소비지출과 고정지출의 합입니다. 납부 전 고정비도 포함하며, 지난달 전체 금액과 비교합니다.</p>
      <b>누적 지출 추이</b><p>날짜가 있는 소비지출과 납부 완료한 고정비를 일별로 누적합니다. 이번 달은 오늘까지 표시합니다. ${unknown?`날짜 미정 ${unknown}건은 그래프에서 제외했어요.`:''}</p>
      <b>수입과 남은 금액</b><p>연간 리포트에서 확인할 수 있어요. 수입에서 총지출을 뺀 금액입니다.</p></div>`);
      break;
    }
    case 'settings':settings();break;
    case 'start':settings(true);break;
    case 'new':newBook();break;
    case 'import':$('#file').click();break;
    case 'security':modal('잠금 비밀번호 설정',passwordFields(false),'저장',async f=>{
      const key=await makeKey(f);
      await save(book,{key});
      closeDialog();draw();tell('이 브라우저의 가계부를 암호화했어요');
    });break;
    case 'lock':lockBus?.postMessage('lock');lockScreen();break;
    case 'retry':location.reload();break;
    case 'export':modal('내보내기',`
      ${rowButton('csv','FileSpreadsheet','거래 내역 CSV',`${page==='year'?selected.slice(0,4)+'년':page==='list'?'현재 조회 범위':pretty(selected)} · 암호화 없이 저장`)}
      ${rowButton('backup','FileJson','전체 백업 JSON',`모든 내역과 목표 · ${keyBundle?'비밀번호로 잠김':'암호화 없이 저장'}`)}
      <p class="fineprint">${demo?'예시 데이터만 저장합니다.':'파일을 다른 사람과 공유하지 않도록 주의하세요.'}</p>`);break;
    case 'csv':csv();break;
    case 'backup':download(demo?JSON.stringify(book):raw,`차곡-${demo?'예시-':''}백업-${current}-${pad(today.getDate())}.json`,'application/json');break;
  }
}
function reportError(err){
  const where=dialog.open?$('.error',dialog):$('#unlock .error');
  if(where)where.textContent=err.message;
  else tell(err.message||'저장하지 못했어요.');
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');
  if(!b||busy)return;
  e.preventDefault();
  const {act,val,id}=b.dataset;
  busy=true;
  try{await action(act,val,id)}catch(err){reportError(err)}finally{busy=false}
});
document.addEventListener('submit',async e=>{
  e.preventDefault();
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
  if(t.id==='sort'){order=t.value;draw()}
  if(t.id==='filtercat'){filter=t.value;showCount=60;draw()}
  if(t.id==='period'){allMonths=t.value==='all';showCount=60;draw()}
  if(t.name==='month'&&validMonth(t.value)){
    const d=$('[name=day]',dialog);
    d.innerHTML=dayOptions(t.value,+d.value);
  }
  if(t.name==='type'){
    $('#catfield').hidden=t.value!=='expense';
    $('#paidfield').hidden=t.value!=='fixed';
    $('#daylabel').textContent=t.value==='fixed'?'납부일':'날짜';
  }
  if(t.name==='secure'){
    $('#passwords').hidden=!t.checked;
    $('#unsecured').hidden=t.checked;
    $('#passwords').querySelectorAll('input').forEach(i=>i.disabled=!t.checked);
  }
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='query'){query=t.value;showCount=60;$('#results').innerHTML=results()}
  if(t.name==='amount'){
    if(!/^[\d,]*$/.test(t.value)||t.value.replace(/,/g,'').length>13)return;
    const before=t.value.slice(0,t.selectionStart).replace(/\D/g,'').length;
    const value=t.value.replace(/\D/g,'');
    t.value=value?fmt(Number(value)):'';
    let n=0,pos=0;
    while(n<before&&pos<t.value.length){if(t.value[pos++]!==',')n++}
    t.setSelectionRange(pos,pos);
  }
});
dialog.addEventListener('cancel',e=>{e.preventDefault();if(!busy)closeDialog()});
window.addEventListener('storage',e=>{if(e.key===storeKey||e.key===null)location.reload()});
readBook();
