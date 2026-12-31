'use strict';

// Monthly snapshots are separate from transactions. Rates are stored in
// hundredths of a percentage point and principal amounts are whole won.
const balanceNames={property:'부동산',credit:'신용',business:'사업',public:'정부',assets:'자산'};
const balanceKeys=Object.keys(balanceNames);
const blankBalance=()=>({amount:null,rate:null,note:''});
const balanceScale=100000000;
const recordObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);

function checkBalances(input,bad){
  const clean={};
  if(input===undefined)return clean;
  if(!recordObject(input))bad();
  for(const [month,values] of Object.entries(input)){
    if(!validMonth(month)||!recordObject(values))bad();
    const copy={};
    for(const [name,value] of Object.entries(values)){
      if(!recordObject(value))bad();
      if(name==='reference'){
        const {expense,fixed}=value;
        if(![expense,fixed].every(n=>n===null||within(n,-limit,limit)))bad();
        copy.reference={expense,fixed};
        continue;
      }
      if(!Object.hasOwn(balanceNames,name))bad();
      const {amount,rate,note,approx}=value;
      if(!(amount===null||within(amount,0,limit))||!(rate===null||within(rate,0,10000))||
        (name==='assets'&&rate!==null)||!safeText(note,600)||
        (approx!==undefined&&(name!=='assets'||typeof approx!=='boolean')))bad();
      if(amount!==null||rate!==null||note||approx){
        copy[name]={amount,rate,note};
        if(approx)copy[name].approx=true;
      }
    }
    if(Object.keys(copy).length)clean[month]=copy;
  }
  return clean;
}

// Empty months in an old ledger can receive a balance snapshot independently
// of any previously imported schedules. Existing values always take precedence.
function missingBalances(incoming,existing){
  const result={};
  for(const [month,values] of Object.entries(incoming.balances||{})){
    const fresh={};
    for(const [key,value] of Object.entries(values)){
      if(!existing.balances?.[month]?.[key])fresh[key]=value;
    }
    if(Object.keys(fresh).length)result[month]=fresh;
  }
  return result;
}
function mergeBalances(target,extra){
  for(const [month,values] of Object.entries(extra)){
    target.balances[month]={...values,...target.balances[month]};
  }
}
function amountInEok(n,key){
  if(n===null)return '';
  const digits=String(n%balanceScale).padStart(8,'0').replace(/0+$/,'');
  const fraction=digits.padEnd(key==='assets'&&!digits?0:2,'0');
  return String(Math.floor(n/balanceScale))+(fraction?'.'+fraction:'');
}
const rateText=n=>n===null?'':(n/100).toFixed(2);
function decimalUnits(value,precision,max){
  const m=/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(value);
  if(!m||(m[2]?.length||0)>precision)throw Error('소수점과 입력 단위를 확인해 주세요.');
  const n=Number(m[1].replaceAll(',','')+(m[2]||'').padEnd(precision,'0'));
  if(!within(n,0,max))throw Error('입력 범위를 확인해 주세요.');
  return n;
}
function parseBalance(text,piece){
  const s=String(text).trim();
  if(!s)return null;
  if(piece==='rate')return decimalUnits(s.replace(/\s*%$/,''),2,10000);
  const parts=/^([\d,.]+)\s*(억원|억|만원|만|원)?$/.exec(s);
  if(!parts)throw Error('잔액은 억 단위 숫자 또는 원, 만원 단위를 붙여 입력해 주세요.');
  const precision=parts[2]==='원'?0:parts[2]?.startsWith('만')?4:8;
  return decimalUnits(parts[1],precision,limit);
}
function balanceCurtain(){
  return `<section class="balances" aria-label="자산 및 대출 잔액">
    <button id="balanceToggle" class="balance-toggle" type="button" aria-controls="balanceBody" aria-expanded="false" data-act="balances">
      ${ic('Landmark',15)}<b>자산·대출 현황</b><span class="balance-hint">잔액 · 금리 · 임대차</span>
      <span class="balance-action">펼치기</span>${ic('ChevronDown',15)}
    </button>
    <div id="balanceBody" hidden></div>
  </section>`;
}
function comparisonMarkup(){
  const {fixed,expense}=summary();
  const paid=sum(fixed.filter(e=>e.paid));
  const ref=book.balances[selected]?.reference;
  const cost=(name,n,old)=>`<div class="compare-row"><span>${name}</span><strong>${cash(n)}</strong><span>${old==null?'—':cash(old)}</span></div>`;
  return `<div class="compare-row compare-cols"><span>지출 구분</span><span>차곡</span><span>원본 시트</span></div>
    ${cost('총 소비지출금',sum(expense),ref?.expense)}
    ${cost('총 고정지출금',paid,ref?.fixed)}
    <p>차곡은 납부한 고정비만 이 표에 합산합니다.<br>원본 시트는 가져온 날의 기록입니다.</p>`;
}
function balanceRow(key){
  const v=book.balances[selected]?.[key]||blankBalance();
  const label=balanceNames[key],asset=key==='assets';
  return `<div class="balance-line ${asset?'assets':''}" data-balance="${key}">
    <span class="balance-label">${label}</span>
    <div class="balance-amount">
      ${asset?`<label class="approx"><input type="checkbox" data-piece="approx" aria-label="자산을 추정액으로 표시" ${v.approx?'checked':''}>약</label>`:''}
      <input data-piece="amount" title="억 단위 숫자 또는 원, 만원을 붙여 입력" aria-label="${label} ${asset?'금액':'잔액'} (억 원)" value="${amountInEok(v.amount,key)}" inputmode="decimal" spellcheck="false" autocomplete="off" placeholder="—" maxlength="24">
      <span>억</span>
    </div>
    ${asset?'<span class="balance-rate skip">—</span>':`<div class="balance-rate"><input data-piece="rate" title="금리 (%) · 소수점 둘째 자리까지 입력" aria-label="${label} 금리 (%)" value="${rateText(v.rate)}" inputmode="decimal" placeholder="—" maxlength="9" autocomplete="off"><span>%</span></div>`}
    <textarea rows="1" data-piece="note" placeholder="메모" aria-label="${label} 메모" spellcheck="false" maxlength="600" autocomplete="off">${esc(v.note)}</textarea>
  </div>`;
}
function principalTotal(){
  const data=book.balances[selected];
  const nums=balanceKeys.filter(k=>k!=='assets').map(k=>data?.[k]?.amount).filter(n=>n!=null);
  return nums.length?`대출 합계 ${cash(nums.reduce((n,m)=>n+m,0))}`:'';
}
function copyCandidates(){
  const prev=book.balances[offset(selected,-1)];
  return balanceKeys.filter(k=>(prev?.[k]?.amount!=null||prev?.[k]?.rate!=null)&&!book.balances[selected]?.[k]);
}
function drawBalances(){
  const body=$('#balanceBody');
  if(!body||body.hidden||mask||!book)return;
  body.innerHTML=`${leasePanel()}
    <div class="balance-expenses">
      <h3>월 지출 비교</h3><div id="comparison">${comparisonMarkup()}</div>
    </div>
    <div class="balance-detail">
      <h3>대출과 자산
        <button type="button" class="copyold" data-act="copyBalances" ${copyCandidates().length?'':'hidden'} title="빈 항목에만 지난달 잔액과 금리 복사">${ic('Copy',13)}지난달 복사</button>
        <span id="principalTotal">${principalTotal()}</span>
      </h3>
      <div class="balance-line balance-cols"><span>구분</span><span>금액 (억 원)</span><span>금리 (%)</span><span>메모</span></div>
      ${balanceKeys.map(balanceRow).join('')}
    </div>`;
  fitMemos(body);
}
function foldBalances(restoreFocus=false){
  const body=$('#balanceBody'),button=$('#balanceToggle');
  if(!body||body.hidden)return;
  if(body.contains(document.activeElement))document.activeElement.blur();
  body.hidden=true;
  body.replaceChildren();
  button.setAttribute('aria-expanded','false');
  $('.balance-action',button).textContent='펼치기';
  if(restoreFocus)button.focus({preventScroll:true});
}
function toggleBalances(){
  if(mask)return tell('금액 보기를 켜고 펼쳐 주세요.');
  const body=$('#balanceBody'),button=$('#balanceToggle');
  if(!body.hidden)return foldBalances(true);
  body.hidden=false;
  button.setAttribute('aria-expanded','true');
  $('.balance-action',button).textContent='접기';
  drawBalances();
}
async function copyBalances(){
  const keys=copyCandidates();
  if(!keys.length)return;
  const month=selected;
  await record(next=>{
    const rows=next.balances[month]??={};
    for(const key of keys){
      const v=next.balances[offset(month,-1)]?.[key];
      if(v&&!rows[key])rows[key]={...v,note:''};
    }
  });
  drawBalances();
  refreshSums();
  announce('빈 항목에 지난달 잔액과 금리를 복사했어요');
}
async function editBalance(t){
  const row=t.closest('[data-balance]');
  if(!row||mask||!book)return;
  const key=row.dataset.balance, piece=t.dataset.piece, month=selected;
  const prior=book.balances[month]?.[key]||blankBalance();
  const format=(v)=>piece==='amount'?amountInEok(v,key):piece==='rate'?rateText(v):v;
  let value=prior[piece];
  try{
    const v=piece==='note'?t.value.trim():piece==='approx'?t.checked:parseBalance(t.value,piece);
    if(prior[piece]===v&&piece==='note')return;
    if(prior[piece]!==v){
      await record(next=>{
        const values=next.balances[month]??={};
        const entry=values[key]??=blankBalance();
        entry[piece]=v;
      });
      value=v;
      if(t.isConnected){
        $('#principalTotal').textContent=principalTotal();
        $('[data-act=copyBalances]').hidden=!copyCandidates().length;
        refreshSums();
      }
    }
  }catch(err){reportError(err)}
  if(!t.isConnected)return;
  if(piece==='approx')t.checked=!!value;
  else{
    t.value=format(value);
    t.defaultValue=t.value;
    if(piece==='note')fitMemo(t);
  }
}
// Some input methods commit a textarea on blur without emitting change.
// Share one commit between native change and focusout so undo stays one step.
const pendingEdits=new WeakMap();
async function commitOnce(t,saveEdit){
  const stamp=t.type==='checkbox'?t.checked:t.value;
  if(pendingEdits.get(t)===stamp)return;
  pendingEdits.set(t,stamp);
  try{await saveEdit()}finally{
    if(pendingEdits.get(t)===stamp)pendingEdits.delete(t);
  }
}
app.addEventListener('click',e=>{
  const target=e.target;
  if(target.matches('.balance-amount,.balance-rate:not(.skip),.balance-amount>span,.balance-rate>span')){
    target.closest('.balance-amount,.balance-rate').querySelector('input[data-piece]:not([type=checkbox])')?.focus();
  }
});
function commitBalance(e){
  const t=e.target;
  if(e.type==='focusout'&&t.matches('textarea[data-piece]'))fitMemo(t);
  if(t.dataset.piece&&(e.type==='change'||t.type!=='checkbox')){
    commitOnce(t,()=>editBalance(t));
  }
}
app.addEventListener('change',commitBalance);
app.addEventListener('focusout',commitBalance);

app.addEventListener('focusin',e=>{
  if(e.target.matches('input[data-piece]:not([type=checkbox])'))e.target.select();
  if(e.target.matches('textarea[data-piece]'))fitMemo(e.target);
});
app.addEventListener('keydown',e=>{
  if(e.isComposing||e.keyCode===229||dialog.open||$('#balanceBody')?.hidden!==false)return;
  const t=e.target;
  if(e.key==='Escape'&&(t.closest('#balanceBody')||t.closest('#balanceToggle'))){
    e.preventDefault();
    if(t.dataset.piece&&t.type!=='checkbox')t.value=t.defaultValue;
    foldBalances(true);
  }else if(t.dataset.piece&&e.key==='Enter'&&!e.shiftKey&&t.type!=='checkbox'){
    e.preventDefault();
    const fields=[...document.querySelectorAll('#balanceBody input:not([type=checkbox]),#balanceBody textarea')];
    const next=fields[fields.indexOf(t)+1];
    next?next.focus():t.blur();
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)foldBalances()});
window.addEventListener('pagehide',()=>foldBalances());
