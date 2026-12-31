'use strict';

// Never strip a minus sign or decimal separator to "fix" a pasted value.
function parseWon(text) {
  const value = String(text ?? '').trim();
  const match = /^(-?)\s*(?:₩\s*)?(\d+|\d{1,3}(?:,\s*\d{3})+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)\s*원?$/.exec(value);
  if (!match) throw Error('금액은 원 단위 정수로 입력해 주세요. 환불은 금액 앞에 -를 붙여 주세요.');
  const amount = Number(match[1] + match[2].replace(/[,\s]/g, ''));
  if (!amount || Math.abs(amount) > 9999999999999) {
    throw Error('금액은 0원을 제외하고 13자리까지 입력할 수 있어요.');
  }
  return amount;
}

function parseEntryAmount(text){
  const value = String(text ?? '').trim();
  return value === '' || value === '미정' ? null : parseWon(value);
}

function parseEndDate(raw){
  const value=String(raw??'').trim();
  if(!value||value==='미정')return null;
  const parts=/^(\d{4}|\d{2})[.\/-](\d{1,2})[.\/-](\d{1,2})\.?$/.exec(value);
  if(parts){
    const year=parts[1].length===2?'20'+parts[1]:parts[1];
    const month=Number(parts[2]),day=Number(parts[3]);
    if(/^(19|20|21)\d\d$/.test(year)&&month>=1&&month<=12&&day>=1&&day<=new Date(Number(year),month,0).getDate()){
      return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
    }
  }
  throw Error('종료일은 2028-09-24처럼 연·월·일을 적어 주세요.');
}

// Parse the entire clipboard before the caller saves anything. Google Sheets
// quotes cells containing tabs/newlines and doubles literal quotation marks.
function parseLedgerPaste(raw, month, defaultDay = 0, subscription = false) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('먼저 입력할 월을 선택해 주세요.');
  const last = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  function dayOf(value) {
    if (!value || value === '미정' || value === '날짜 미정') return 0;
    const full = /^(\d{4}-\d{2})-(\d{2})$/.exec(value);
    if (full && full[1] !== month) throw Error('선택한 월과 다른 날짜가 있어요. 해당 월에서 붙여넣어 주세요.');
    const day = Number(full ? full[2] : /^(\d{1,2})\s*일?$/.exec(value)?.[1]);
    if (day >= 1 && day <= last) return day;
    throw Error('날짜는 1일부터 ' + last + '일까지 입력해 주세요. 날짜를 모르면 빈칸으로 남겨 주세요.');
  }

  const lines = splitLedgerRows(raw);

  function label(value) {
    const s = value.replace(/\s+/g, '').replace(/\(원\)$/, '');
    if (subscription&&s==='종료일') return 'endDate';
    if (/^(날짜|일|일자|납부일|거래일|사용일)$/.test(s)) return 'day';
    if (/^(금액|지출금액|수입금액|지출액|결제금액|가격)$/.test(s)) return 'amount';
    if (/^(항목|항목명|내역|지출내역|거래내역|내용|품목|사용처|상호명)$/.test(s)) return 'title';
    if (/^(메모|비고)$/.test(s)) return 'note';
    return '';
  }
  let header = lines[0]?.cells.map(label) ?? [];
  if (header.includes('amount') && header.includes('title')) {
    if (header.includes('') || new Set(header).size !== header.length) {
      throw Error('날짜나 종료일, 항목, 금액, 메모 열 이름을 한 번씩만 사용해 주세요.');
    }
    lines.shift();
  } else header = null;
  if (!lines.length) throw Error('붙여넣을 거래 내역을 선택해 주세요.');

  function amountCell(s) {
    try { if (!s) return false; parseEntryAmount(s); return true; } catch { return false; }
  }
  return lines.map(({start, cells}) => {
    try {
      if (cells.length < 2 || cells.length > 4) throw Error('날짜, 항목, 금액, 메모 순서로 표의 칸을 복사해 주세요.');
      let fields = header;
      if (fields) {
        if (cells.length !== fields.length && !(fields.at(-1) === 'note' && cells.length === fields.length - 1)) {
          throw Error('첫 행의 열 이름과 같은 순서로 칸을 맞춰 주세요.');
        }
      } else {
        const dayOnly=/^\d{1,2}\s*일?$/.test(cells[0]);
        fields = cells.length === 2 ? [] : [subscription&&!dayOnly?'endDate':'day'];
        const a = cells[fields.length], b = cells[fields.length + 1];
        const first = amountCell(a), second = amountCell(b);
        if (first && second) throw Error('항목과 금액이 모두 숫자입니다. 열 이름을 포함해서 복사해 주세요.');
        if (!first && !second && b) parseEntryAmount(b);
        fields.push(...(first ? ['amount','title'] : ['title','amount']));
        if (cells.length === 4) fields.push('note');
      }
      const field = name => cells[fields.indexOf(name)] ?? '';
      const title = field('title'), note = field('note');
      if (!title || title.length > 180) throw Error('항목은 1자 이상 180자 이하로 입력해 주세요.');
      if (note.length > 600) throw Error('메모는 600자까지 입력할 수 있어요.');
      const day = fields.includes('day') ? dayOf(field('day')) : Number(defaultDay) === 0 ? 0 : dayOf(String(defaultDay));
      const row={day,title,amount:parseEntryAmount(field('amount')),note};
      if(subscription)row.endDate=parseEndDate(field('endDate'));
      return row;
    } catch (e) {
      throw Error(start + '행에서 확인해 주세요. ' + e.message);
    }
  });
}

function splitLedgerRows(raw) {
  const text = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let quoted = false, cell = '', cells = [], row = 1, start = 1;
  const lines = [];
  for (let i = 0; i <= text.length; i++) {
    const c = i === text.length ? '\n' : text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else if (i + 1 === text.length || /[\t\n]/.test(text[i + 1])) quoted = false;
      else throw Error(start + '행의 따옴표를 확인해 주세요.');
    } else if (!cell && c === '"') quoted = true;
    else if (c === '\t' || c === '\n') {
      cells.push(cell.trim());
      cell = '';
      if (c === '\n') {
        if (cells.some(Boolean)) lines.push({start, cells});
        cells = [];
        start = row + 1;
      }
    } else cell += c;
    if (c === '\n') row++;
  }
  if (quoted) throw Error(start + '행에 닫히지 않은 따옴표가 있어요.');

  return lines;
}
