// Fictional example book. A fresh copy is generated independently of saved records.
function demoBook(today) {
  const year = today.getFullYear();
  const entries = [], budgets = {}, goals = [];
  const fixed = [
    [2, '인터넷 요금', 27500],
    [5, '실손보험료', 42800],
    [8, '휴대폰 요금', 59000],
    [13, '음악 스트리밍', 8900],
    [18, '아파트 관리비', 128400],
    [26, '정기 후원', 20000],
    [28, '영상 구독료', 13500]
  ];
  const expenses = [
    [1, 'food', '마트 장보기', 34500],
    [1, 'coffee', '아이스 라테', 4900],
    [2, 'dining', '쌀국수와 춘권', 16000],
    [2, 'transport', '교통카드 충전', 30000],
    [4, 'home', '세탁 세제와 섬유유연제', 24900],
    [4, 'coffee', '동네 빵집', 7600],
    [5, 'learning', '디자인 도서', 24000],
    [5, 'dining', '주말 브런치', 31000],
    [7, 'event', '친구 결혼 축의금', 50000],
    [7, 'coffee', '커피와 조각 케이크', 12700],
    [7, 'food', '과일과 요거트', 23800],
    [8, 'dining', '저녁 치킨 배달', 23500],
    [9, 'home', '욕실 매트와 수건', 29700],
    [9, 'coffee', '바닐라 라테', 5400],
    [11, 'transport', '퇴근 택시', 18600],
    [11, 'food', '달걀과 채소', 28600],
    [11, 'dining', '돈가스 정식', 15000],
    [13, 'dining', '화덕 피자', 32800],
    [13, 'coffee', '베이글과 커피', 11900],
    [14, 'hobby', '도예 원데이 클래스', 36000],
    [14, 'care', '선크림', 22500],
    [16, 'dining', '김치찌개 백반', 9000],
    [16, 'home', '주방 정리용품', 36800],
    [16, 'coffee', '편의점 맥주와 안주', 13000],
    [17, 'food', '정육점', 34900],
    [17, 'transport', '시외버스', 15400],
    [18, 'coffee', '아메리카노', 4300],
    [20, 'dining', '가족 저녁 식사', 42000],
    [20, 'social', '독서 모임 회비', 31000],
    [22, 'dining', '샐러드 포장', 13800],
    [22, 'coffee', '쿠키와 밀크티', 9700],
    [22, 'food', '우유와 시리얼', 19500],
    [23, 'home', '휴지와 물티슈', 24900],
    [23, 'transport', '택시비', 13000],
    [24, 'dining', '파스타와 샐러드', 25800],
    [24, 'care', '미용실', 28000],
    [25, 'dining', '초밥 포장', 26500],
    [25, 'food', '동네 슈퍼', 21800],
    [25, 'coffee', '디저트 카페', 12400],
    [25, 'hobby', '영화 관람', 14500],
    [26, 'dining', '분식 배달', 18000],
    [28, 'food', '온라인 장보기', 32000],
    [28, 'coffee', '초콜릿과 탄산수', 5700],
    [30, 'dining', '점심 덮밥', 17500],
    [30, 'transport', '심야 택시', 12000]
  ];

  const periods = Math.max(today.getMonth() + 1, 6);
  for (let back = periods - 1; back >= 0; back--) {
    const last = new Date(year, today.getMonth() - back + 1, 0);
    const month = last.getFullYear() + '-' + String(last.getMonth() + 1).padStart(2, '0');
    const cutoff = back === 0 ? today.getDate() : last.getDate();
    budgets[month] = 1650000;
    const notes={
      '인터넷 요금':'결합 할인','휴대폰 요금':'자동이체','아파트 관리비':'공과금 포함','정기 후원':'매월 26일',
      '월급':'급여 통장','마트 장보기':'주말 식재료','아이스 라테':'텀블러 할인','쌀국수와 춘권':'점심',
      '교통카드 충전':'정기권','세탁 세제와 섬유유연제':'리필용','친구 결혼 축의금':'예식장',
      '도예 원데이 클래스':'재료비 포함','동네 빵집':'포장','욕실 매트와 수건':'온라인 주문'
    };
    function add(day, type, cat, title, amount) {
      day = Math.min(day, last.getDate());
      if (type !== 'fixed' && day > cutoff) return;
      entries.push({
        id: 'demo-' + entries.length, month, day, type, cat, title, amount,
        note: notes[title]||'', paid: day <= cutoff
      });
    }
    add(1, 'income', 'income', '월급', 3200000);
    fixed.forEach(([day, title, price]) => {
      const utility = day === 18 ? [0, 9300, -7200, 3800, -4300, 15600][back % 6] : 0;
      add(day, 'fixed', 'fixed', title, price + utility);
    });

    // Example properties and cash flows are fictional.
    const schedule=[
      [0,'rent','솔빛빌라 202호',650000,'지난달 잔금',back?'done':'late'],
      [3,'rent','푸른마을 301호',950000,'관리비 별도'],
      [7,'loan','푸른마을 담보대출',585000,'매월 자동이체'],
      [12,'rent','달빛상가 1층',1250000,'부가세 포함'],
      [19,'loan','상가 대출이자',470000,'이자 전용 계좌'],
      [23,'card','생활비 카드',714300,'주거래 통장'],
      [28,'rent','솔빛빌라 202호',650000,'입금일 변경'],
      [31,'loan','솔빛빌라 원리금',495000,'출금 전 잔액 확인',back?'done':'check']
    ];
    for(let [day,cat,title,amount,note,status] of schedule){
      day=Math.min(day,last.getDate());
      status=status||(day<=cutoff?'done':'planned');
      entries.push({id:'demo-'+entries.length,month,day,type:'flow',cat,title,amount,note,status,paid:status==='done'});
    }
    // Vary expenses across months for the spending chart.
    const factor = [1, 1.07, 0.89, 1.13, 0.98, 0.86, 1.03, 1.15, 0.94, 0.91, 1.06, 0.96][back];
    expenses.forEach(([day, cat, title, price], i) => {
      if (back) {
        if (day > 1) day = Math.max(1, day + ((day + back) % 3) - 1);
        const variation = ((i * 11 + back * 7) % 17 - 8) / 100;
        if (cat !== 'event' && title !== '교통카드 충전') {
          price = Math.round(price * (factor + variation) / 100) * 100;
        }
        if (cat === 'event') title = back % 2 ? '가족 생일 선물' : '친구 집들이 선물';
        if (back === 1 && cat === 'care' && day > 20) day = 3;
      }
      add(day, 'expense', cat, title, price);
    });
  }

  const lists = {
    Work: ['포트폴리오 정리하기', '분기마다 새 기술 하나 배우기', '사이드 프로젝트 공개하기'],
    Body: ['매일 30분 걷기', '5km 쉬지 않고 달리기', '일주일에 세 번 근력 운동하기'],
    Invest: ['정기 적금 시작하기', '비상금 300만 원 모으기', '경제 도서 여섯 권 읽기']
  };
  for (const [group, items] of Object.entries(lists)) {
    items.forEach((title, i) => goals.push({
      id: 'demo-goal-' + goals.length, year, group, title, done: i === 0 || (group === 'Work' && i === 1)
    }));
  }
  return { version: 1, entries, budgets, goals };
}
