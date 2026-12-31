'use strict';

function checkLeases(input,bad){
  if(input===undefined)return [];
  if(!Array.isArray(input)||input.length>1000)bad();
  const ids=new Set();
  return input.map(item=>{
    if(!recordObject(item))bad();
    const {id,title,kind,endDate,completedDate,noticeDate,note}=item;
    if(!validId(id)||ids.has(id)||!safeText(title)||!title.trim()||
      !['home','other'].includes(kind)||!safeText(note,600))bad();
    for(const date of [endDate,completedDate,noticeDate]){
      if(date===null)continue;
      try{if(typeof date==='string'&&parseEndDate(date)===date)continue}catch{}
      bad();
    }
    ids.add(id);
    return {id,title,kind,endDate,completedDate,noticeDate,note};
  });
}

function leaseNoticeWindow(endDate){
  const [year,month,day]=endDate.split('-').map(Number);
  const earlier=months=>{
    const last=new Date(year,month-months,0);
    return `${last.getFullYear()}.${pad(last.getMonth()+1)}.${pad(Math.min(day,last.getDate()))}`;
  };
  return earlier(6)+' ~ '+earlier(2);
}

function leaseNoticePreview(kind,endDate){
  if(kind!=='home')return '';
  return endDate?`주택 통보 기간 참고 · ${leaseNoticeWindow(endDate)}`:'계약 만료일을 입력하면 주택 통보 기간을 볼 수 있어요.';
}

dialog.addEventListener('change',e=>{
  if(!e.target.closest('.lease-fields'))return;
  const {kind,endDate}=e.target.form.elements;
  $('#lease-window-preview').textContent=leaseNoticePreview(kind.value,endDate.validity.valid?endDate.value:'');
});

function leaseDateField(label,name,value){
  return `<label class="field"><span>${label}</span><input type="date" name="${name}" min="1900-01-01" max="2199-12-31" value="${esc(value)}"></label>`;
}

function leasePanel(){
  const items=[...(book.leases||[])].sort((a,b)=>(a.endDate||'9999').localeCompare(b.endDate||'9999'));
  const dateCell=(label,date)=>`<div><dt>${label}</dt><dd>${date?endDateText(date):'—'}</dd></div>`;
  return `<section class="leases" aria-labelledby="lease-title">
    <h3 id="lease-title">임대차 일정 <button type="button" class="btn small" data-act="lease">${ic('Plus',13)}계약 추가</button></h3>
    ${items.map(lease=>`<article class="lease-row">
      <button type="button" class="lease-name" data-act="lease" data-id="${lease.id}" aria-label="${esc(lease.title)} 수정">${esc(lease.title)} ${ic('Pencil',12)}</button>
      <dl class="lease-dates">
        ${dateCell('계약 만료일',lease.endDate)}
        ${dateCell('임차 완료일',lease.completedDate)}
        ${dateCell('통보 예정일',lease.noticeDate)}
        ${lease.kind==='home'&&lease.endDate?`<div class="lease-window"><dt>주택 통보 기간 참고</dt><dd>${leaseNoticeWindow(lease.endDate)}</dd></div>`:''}
        ${lease.note?`<div class="lease-note"><dt>메모</dt><dd>${esc(lease.note)}</dd></div>`:''}
      </dl>
    </article>`).join('')||'<p class="lease-empty">등록된 임대차 일정이 없어요.</p>'}
    <details class="lease-law"><summary>주택 갱신 통보 기준</summary>
      <p>주택 임대인이 갱신을 거절하거나, 조건을 변경하지 않으면 갱신하지 않겠다고 통지하는 기간은 원칙적으로 만료 6개월 전부터 2개월 전까지입니다. 화면의 날짜는 계약 만료일을 기준으로 계산한 참고값입니다. 실제 통보는 상대방에게 도달해야 하며, 갱신요구권이 행사되면 정당한 사유가 있어야 거절할 수 있습니다.</p>
      <p><a href="https://www.law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&amp;lsJoLnkSeq=1031734235" target="_blank" rel="noopener noreferrer">주택임대차보호법 제6조</a> ·
      <a href="https://www.law.go.kr/LSW/lsLinkCommonInfo.do?lsJoLnkSeq=1032068841" target="_blank" rel="noopener noreferrer">제6조의3</a> ·
      <a href="https://www.law.go.kr/LSW/lsLinkProc.do?joNo=011100&amp;lsClsCd=L&amp;lsId=001706&amp;mode=4" target="_blank" rel="noopener noreferrer">민법 제111조</a></p>
    </details>
  </section>`;
}

function finishLeaseEdit(message,id){
  closeDialog();
  if($('#balanceBody')?.hidden)toggleBalances();
  else drawBalances();
  refreshSums();
  $(id?`.lease-name[data-id="${id}"]`:'#lease-title button')?.focus();
  announce(message);
}

function editLease(id){
  const lease=book.leases?.find(item=>item.id===id);
  if(id&&!lease)return;
  modal(lease?'임대차 일정 수정':'임대차 일정 추가',`<div class="lease-fields">
      <label class="field"><span>부동산 이름</span><input name="title" maxlength="180" required autofocus value="${esc(lease?.title)}"></label>
      <label class="field"><span>계약 구분</span><select name="kind"><option value="home">주택</option><option value="other" ${lease?.kind==='other'?'selected':''}>기타·확인 필요</option></select></label>
      ${leaseDateField('계약 만료일','endDate',lease?.endDate)}
      ${leaseDateField('임차 완료일','completedDate',lease?.completedDate)}
      ${leaseDateField('통보 예정일','noticeDate',lease?.noticeDate)}
      <p id="lease-window-preview" class="hint" role="status">${leaseNoticePreview(lease?.kind||'home',lease?.endDate)}</p>
      <label class="field lease-memo-field"><span>연락·통보 메모</span><textarea name="note" rows="3" maxlength="600" placeholder="연락할 날짜, 통보 방법, 상대방이 확인한 날짜">${esc(lease?.note)}</textarea></label>
    </div>`, '저장', async f=>{
    const title=String(f.get('title')).trim();
    if(!title)throw Error('부동산 이름을 입력해 주세요.');
    const item={id:lease?.id||uid(),title,kind:f.get('kind'),
      endDate:parseEndDate(f.get('endDate')),completedDate:parseEndDate(f.get('completedDate')),
      noticeDate:parseEndDate(f.get('noticeDate')),note:String(f.get('note')).trim()};
    await record(next=>{
      const items=next.leases??=[];
      const index=items.findIndex(existing=>existing.id===item.id);
      if(index===-1)items.push(item);
      else items[index]=item;
    });
    finishLeaseEdit('임대차 일정을 저장했어요.',item.id);
  },{remove:lease?`<button type="button" class="btn danger" data-act="deleteLease" data-id="${lease.id}">삭제</button>`:''});
}

function deleteLease(id){
  modal('임대차 일정을 삭제할까요?', '<p>계약 날짜와 연락·통보 메모가 함께 삭제됩니다.</p>', '삭제', async()=>{
    await record(next=>{next.leases=next.leases.filter(lease=>lease.id!==id)});
    finishLeaseEdit('임대차 일정을 삭제했어요.');
  },{narrow:true});
}
