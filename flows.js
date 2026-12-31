'use strict';

// Amounts are positive within the schedule. The category supplies the direction.
// A date alone never changes a scheduled payment into a settled payment.
const flowTypes={
  rent:['월세','House','#00785a','#e4f4ed'],
  loan:['대출금','Landmark','#335da1','#e9f0fc'],
  card:['카드대금','CreditCard','#47576e','#eef2f7'],
  collect:['기타 입금','ArrowDownLeft','#00785a','#e4f4ed'],
  pay:['기타 출금','ArrowUpRight','#47576e','#eef2f7']
};
Object.assign(cats,flowTypes);
const flowCats=Object.keys(flowTypes), flowStates=['planned','done','late','check'];
const flowGroups={
  flow:{title:'월세 · 대출금',cats:['rent','loan']},
  'flow-other':{title:'기타 입출금',cats:['card','collect','pay']}
};
const flowTableKeys=Object.keys(flowGroups);
const isInflow=k=>k==='rent'||k==='collect';
const signedValue=e=>e.amount!==null&&e.type==='flow'&&!isInflow(e.cat)?-e.amount:e.amount;
const stateLabel=({cat,status})=>({
  planned:isInflow(cat)?'입금 예정':'출금 예정',
  done:isInflow(cat)?'입금 완료':'출금 완료',
  late:isInflow(cat)?'미수':'미납',
  check:'확인 필요'
})[status];
const pastDue=e=>e.status==='planned'&&(e.month<current||(e.month===current&&e.day>0&&e.day<today.getDate()));
const attention=e=>e.status==='late'||e.status==='check'||!!e.highlight;
function flowSummary(items){
  const rows=items.filter(e=>e.type==='flow');
  const subtotal=cat=>{
    const match=rows.filter(e=>e.cat===cat);
    return {done:match.filter(e=>e.paid),open:match.filter(e=>!e.paid),total:sum(match)};
  };
  const rent=subtotal('rent'), loan=subtotal('loan');
  return {rows,rent,loan,net:sum(rent.done)-sum(loan.done),estimate:rent.total-loan.total,
    late:rows.filter(e=>e.status==='late')};
}
function statusOptions(cat,status){
  return flowStates.map(k=>`<option value="${k}" ${status===k?'selected':''}>${stateLabel({cat,status:k})}</option>`).join('');
}
function flowOptions(cat,choices=flowCats){
  return choices.map(k=>`<option value="${k}" ${cat===k?'selected':''}>${cats[k][0]}</option>`).join('');
}
function asSchedule(e,status='planned'){
  if(!flowCats.includes(e.cat))return e;
  if(e.amount!==null&&e.amount<=0)throw Error('입출금 방향은 분류로 정합니다. 금액은 양수로 입력해 주세요.');
  return {...e,type:'flow',status,paid:status==='done'};
}
function updateScheduleRow(row,e){
  row.dataset.status=e.status;
  row.dataset.kind=e.cat;
  row.classList.toggle('inflow',isInflow(e.cat));
  row.classList.toggle('attention',attention(e)&&!!e.id);
  row.classList.toggle('past',!!e.id&&pastDue(e));
  const status=cell(row,'status');
  status.innerHTML=statusOptions(e.cat,e.status);
  status.title=pastDue(e)?'예정일이 지났어요. 실제 입출금 여부를 확인해 주세요.':stateLabel(e);
  $('.sign',row).textContent=mask?'':isInflow(e.cat)?'+':'−';
}
function flowColumnNames({property=false,subscription=false}={}){
  return `<div class="line colnames"><span></span><span class="datehead">${subscription?'종료일':'날짜'}</span><span>구분</span><span class="texthead schedulehead">${property?'<b>건물명 ·&nbsp;</b>':''}항목</span><span class="moneyhead">금액</span><span>상태</span><span class="texthead">메모</span><span></span></div>`;
}
function flowAmountInput(d,name,showSign=true){
  return `<label class="flowmoney"><span class="sign" ${showSign?'':'hidden'} ${d.id&&d.amount===null?'style="visibility:hidden"':''}>${mask?'':isInflow(d.cat)?'+':'−'}</span>${amountInput(d,name)}</label>`;
}
function flowStatusInput(d,name,hidden=false){
  return `<label class="pick flowstate" ${hidden?'hidden':''}><select data-field="status" aria-label="${esc(name)} 상태" title="${d.id&&pastDue(d)?'예정일이 지났어요. 실제 입출금 여부를 확인해 주세요.':stateLabel(d)}">${statusOptions(d.cat,d.status)}</select>${ic('ChevronDown',11)}</label>`;
}
function flowRow(key,e){
  const adding=!e, d=e||draft(key), k=d.cat;
  const name=adding?`${labels(key)} 새 일정`:`${labels(k)} ${dayText(e.day)} ${e.title}`;
  const attr=adding?`data-draft="${key}"`:`data-entry="${e.id}"`;
  return `<div class="line ${adding?'newline':''} ${isInflow(k)?'inflow':''} ${e&&attention(e)?'attention':''} ${e&&pastDue(e)?'past':''}" ${attr} data-kind="${k}" data-status="${d.status}">
    ${rowHandle(e)}
    ${dayInput(d,name)}
    <label class="pick flowtype"><select data-field="cat" aria-label="${esc(name)} 구분">${flowOptions(k,adding?flowGroups[key].cats:flowCats)}</select>${ic('ChevronDown',11)}</label>
    ${titleInput(d,name,'항목 추가')}
    ${flowAmountInput(d,name)}
    ${flowStatusInput(d,name)}
    ${noteInput(d,name)}
    ${rowAction(e,key)}
  </div>${extraDetails(e)}`;
}
function flowNetBadge(rows){
  const missing=rows.filter(e=>e.amount===null).length;
  const net=missing&&missing===rows.length?null:flowSummary(rows).estimate;
  const amount=(!mask&&net>0?'+':'')+cash(net);
  const hint='월세 합계 − 대출금 합계 · 완료 포함'+(missing?` · 금액 미정 ${fmt(missing)}건 제외`:'');
  return `<span class="flow-net" title="${hint}">손익 <strong>${amount}</strong></span>`;
}
function flowBadges(key,rows){
  const net=key==='flow'?flowNetBadge(rows):'';
  if(!rows.length)return net;
  const due=rows.filter(e=>e.status==='late');
  return `${net}<span class="flowcount">${rows.filter(e=>e.paid).length}/${rows.length}건 완료</span>
    ${due.length?`<span class="duecount">${due.some(e=>isInflow(e.cat))?'미수':''}${due.some(e=>isInflow(e.cat))&&due.some(e=>!isInflow(e.cat))?'·':''}${due.some(e=>!isInflow(e.cat))?'미납':''} ${due.length}건</span>`:''}`;
}
function flowTable(key){
  const rows=orderedRows(key), primary=key==='flow';
  const title=labels(key);
  const copy=primary&&rowsIn(offset(selected,-1)).some(e=>flowGroups.flow.cats.includes(e.cat));
  return `<section class="sheet flow" id="cat-${key}" data-cat="${key}" aria-label="${title} 일정">
    <h2>${ic('CalendarClock',16)}<span class="sheet-name">${title}</span><span class="flowbadges">${flowBadges(key,rows)}</span>
      <span class="sheetops">
        ${orderButton(key,rows)}
        ${primary&&!demo&&!book.entries.some(e=>e.type==='flow')?`<button class="copyold" data-act="import">${ic('FolderOpen',13)}일정 가져오기</button>`:''}
        ${copy?`<button class="copyold" data-act="copyFlow" title="지난달 월세와 대출 불러오기">${ic('Copy',13)}지난달</button>`:''}
      </span></h2>
    ${flowColumnNames({property:primary})}
    ${priorityRows(key,rows,e=>flowRow(key,e))}
  </section>`;
}
function copyFlow(){
  const prev=summary(offset(selected,-1)).flows.rows;
  const existing=summary().flows.rows;
  const candidates=[];
  for(const e of prev.filter(e=>flowGroups.flow.cats.includes(e.cat)).sort((a,b)=>Number(a.status==='late')-Number(b.status==='late'))){
    if([...existing,...candidates].some(x=>x.cat===e.cat&&x.title===e.title))continue;
    candidates.push(e);
  }
  if(!candidates.length)return tell('새로 가져올 월세와 대출이 없어요.');
  modal('지난달 월세와 대출 불러오기',`<p>같은 분류와 이름의 일정은 건너뜁니다. 메모는 비우고, 상태는 예정으로 시작합니다. 이번 달에 없는 날짜는 말일로 바뀝니다.</p>
    ${candidates.map(e=>`<label class="check copyrow"><input type="checkbox" name="copy" value="${e.id}" ${e.status==='late'?'':'checked'}>${labels(e.cat)} · ${esc(e.title)} (${dayText(Math.min(e.day,days(selected)))})<b>${cash(e.amount)}</b></label>`).join('')}`,
    '불러오기',async f=>{
      const ids=f.getAll('copy');
      if(!ids.length)throw Error('가져올 항목을 선택해 주세요.');
      await change(next=>{
        for(const e of candidates.filter(item=>ids.includes(item.id))){
          next.entries.push(asSchedule({id:uid(),month:selected,day:Math.min(e.day,days(selected)),cat:e.cat,title:e.title,amount:e.amount,note:''}));
        }
      },'선택한 월세와 대출을 추가했어요');
    });
}

// Add only missing schedules to an existing book. The user has to explicitly
// switch to full restore and acknowledge replacement to overwrite anything.
let replaceImported=null;
function missingSchedules(incoming,existing){
  const ids=new Set([...existing.entries,...existing.goals].map(e=>e.id));
  const signature=e=>[e.month,e.day,e.cat,e.title.replace(/\s+/g,''),e.amount].join('/');
  const seen=new Set(existing.entries.map(signature));
  return incoming.filter(e=>{
    if(ids.has(e.id)||seen.has(signature(e)))return false;
    ids.add(e.id);
    seen.add(signature(e));
    return true;
  });
}
function reviewImport(incoming,key=null,notes=[]){
  const flows=incoming.entries.filter(e=>e.type==='flow');
  const hasBalances=Object.keys(incoming.balances||{}).length;
  if(demo||(!flows.length&&!hasBalances&&!incoming.leases?.length))return newBook(incoming,key,notes);
  const knownLeases=new Set(book.leases?.map(lease=>lease.id));
  const leases=(incoming.leases||[]).filter(lease=>!knownLeases.has(lease.id));
  const extra=missingBalances(incoming,book), count=Object.keys(extra).length;
  const add=missingSchedules(flows,book);
  const skipped=flows.length-add.length;
  replaceImported=()=>newBook(incoming,key,notes);
  const title=hasBalances||incoming.leases?.length?'누락된 기록 가져오기':'입출금 일정 가져오기';
  const label=leases.length?'누락된 기록 추가':count?(add.length?'일정과 자산·대출 추가':'자산·대출만 추가'):(add.length?'입출금 일정만 추가':'닫기');
  modal(title,`
    ${hasBalances?`<div class="review"><b>자산·대출 ${count?count+'개월 추가':'추가할 기록 없음'}</b><p>비어 있는 항목만 채우며, 잔액·금리·메모는 접힌 상태로 유지합니다.</p></div>`:''}
    ${incoming.leases?.length?`<div class="review"><b>새 임대차 일정 ${fmt(leases.length)}건</b></div>`:''}
    <div class="review"><b>새 일정 ${fmt(add.length)}건${skipped?` · 중복 ${fmt(skipped)}건 제외`:''}</b>
    <p>${flowCats.map(k=>[labels(k),add.filter(e=>e.cat===k).length]).filter(x=>x[1]).map(([name,n])=>`${name} ${n}건`).join(' · ')||'추가할 일정이 없습니다.'}</p>
    ${add.length?`<details><summary>추가할 일정 확인</summary><ul>${add.map(e=>`<li>${e.month} · ${labels(e.cat)} · ${esc(e.title)} · ${cash(e.amount)}</li>`).join('')}</ul></details>`:''}
    </div>
    <p class="helper">지금 쓰는 가계부의 거래, 메모, 예산과 잠금 설정은 그대로 유지됩니다. 계좌 기록을 확인한 뒤 상태를 완료로 바꾸세요.</p>
    <button type="button" class="textbtn replacefile" data-act="swapImport">가계부 전체 교체로 전환</button>`,
    label,async()=>{
      if(!add.length&&!count&&!leases.length)return closeDialog();
      await record(next=>{
        next.entries.push(...add);
        mergeBalances(next,extra);
        if(leases.length)(next.leases??=[]).push(...leases);
      });
      closeDialog();
      redrawTables(flowTableKeys);
      announce(count||leases.length?'누락된 기록을 추가했어요. 자산·대출 현황을 펼쳐 확인하세요.':`입출금 일정 ${fmt(add.length)}건을 추가했어요`);
    });
}


// Support the four-column block used in a monthly sheet, where the second
// cell can contain both a property name and a date. Validate the full block
// before saving and never infer a settlement just from a past due date.
function parseSchedulePaste(raw,m){
  const lines=splitLedgerRows(raw);
  const hasExplicitSign=lines.some(r=>/^\([+\-−]\)/.test(r.cells[2]||''));
  if(!hasExplicitSign&&!lines.some(r=>/^(?:월세|임대료|대출금|구독서비스)/.test(r.cells[0])&&r.cells.length>=3))return null;
  if(/^구분|^종류/.test(lines[0]?.cells[0])&&/금액/.test(lines[0].cells[2]))lines.shift();
  return lines.map(({start,cells})=>{
    try{
      if(cells.length<3||cells.length>4)throw Error('구분, 건물명과 날짜, 금액, 메모 순으로 복사해 주세요.');
      const [label,property,rawAmount,note='']=cells;
      const sign=/^\(([+\-−])\)\s*/.exec(rawAmount);
      const amount=parseEntryAmount(sign?rawAmount.slice(sign[0].length):rawAmount);
      if(amount<0)throw Error('출금은 금액 앞에 (-)를 써 주세요.');
      const incoming=sign?.[1]==='+';
      const rent=/^(월세|임대료)/.test(label);
      const loan=/^대출금/.test(label);
      const card=/^\d{1,2}일$/.test(label)&&/카드/.test(property);
      const subscription=/^구독서비스/.test(label);
      if(!rent&&!loan&&!card&&!subscription&&!sign)throw Error('입출금 방향을 표시해 주세요.');
      const cat=subscription?'subscription':rent?'rent':loan?'loan':card?'card':incoming?'collect':'pay';
      if(sign&&incoming!==isInflow(cat))throw Error('구분과 금액의 부호가 일치하지 않아요.');
      const time=card?null:/(?:(\d{1,2})월\s*)?(\d{1,2}일|중|미정)$/.exec(property);
      if(time?.[1]&&Number(time[1])!==Number(m.slice(5)))throw Error('날짜와 선택한 월이 다릅니다.');
      const day=card?parseDay(label,m):time&&time[2].endsWith('일')?parseDay(time[2],m):0;
      const name=time?property.slice(0,time.index).trim():property;
      const title=rent||loan||card||subscription?name||label:label||name;
      const memo=[!rent&&!loan&&!card&&!subscription&&name&&name!==title?name:'',note].filter(Boolean).join(' · ');
      if(!title||title.length>180||memo.length>600)throw Error('항목이나 메모 길이를 확인해 주세요.');
      let status='check';
      if(/미납|미수|연체/.test(label))status='late';
      else if(/(?:수령|납부|입금|출금)\s*완료$/.test(label))status='done';
      else if(rent||card||(loan&&/예정/.test(label)))status='planned';
      const entry={id:uid(),month:m,cat,day,title,amount,note:memo};
      if(subscription)return {...entry,type:'fixed',paid:status==='done'};
      return asSchedule(entry,status);
    }catch(err){throw Error(`${start}행에서 확인해 주세요. ${err.message}`)}
  });
}
