/* ------------------------------------------------------------
   state defaults · calculation · local storage
   ------------------------------------------------------------ */

const KEY = 'yeobi.v6.state'
const KEY_ROUTES = 'yeobi.v3.routes'
const KEY_PEOPLE = 'yeobi.v3.people'
const KEY_PREFS = 'yeobi.v3.prefs'

export const DEFAULTS = {
  /* sign = 서명 그림(PNG data URL). 신청서의 (인) 자리에 들어간다. */
  basic: { org: '', dept: '', rank: '', name: '', grade: '제2호', applyDate: today(), sign: '' },
  /* dept = 팀명 (별지 제3호서식의 '팀 명' 칸) */
  trip: {
    title: '', startAt: '', endAt: '', origin: '', dest: '',
    purpose: '', detail: '', transport: '자가용', roundTrip: true, area: '관외',
  },
  companions: [],
  car: {
    useApi: false, apiProvider: 'kakao', apiKey: '',
    carType: '승용차(경유)', fuelType: '경유',
    distance: 0, distSource: '', baseDate: '', baseDateManual: false, priceAsOf: '',
    fuelPrice: 1817.68, efficiency: 12.52, unitRate: 350,
    mode: 'efficiency', toll: 0, parking: 0,
    tollItems: [], parkItems: [], driver: '', fuelPrice2: '',
    /* 경유지(최대 2) · 구간별 거리(상행) · 하행 거리(비우면 상행과 같음) */
    via1: '', via2: '', legKm: ['', '', ''], distBack: '', upFromBack: false,
  },
  fare: { items: [], publicFare: 0, fareNote: '', note: '' },
  /* fare.items = 운임 내역 행 : { date, mode, from, to, grade, amount, note, card } */
  allow: {
    autoDays: true, autoRate: true,
    appliedRateCol: false,
    lodgeRate: 70000, lodgeNights: 0, lodgeArea: '그 외 지역',
    lodgeRatio: '1/1', lodgeNote: '', lodgeCard: false, lodgeActual: '',
    mealRate: 25000, mealDays: 1, mealRatio: '1/1', mealNote: '', mealCard: false,
    dailyRate: 25000, dailyDays: 1, dailyRatio: '1/1', dailyNote: '', dailyCard: false,
    /* 일별 감액 : 날마다 다르면 ByDay = true, Each 에 날짜순으로 감액을 적는다 (2일 이상일 때만) */
    mealByDay: false, mealEach: [], dailyByDay: false, dailyEach: [],
    /* 감액 사유(비고에 적는 문구). 비워 두면 비율에 맞는 기본 문구를 쓴다. 날마다 다르면 EachWhy 에 날짜순으로 */
    mealWhy: '', mealEachWhy: [], dailyWhy: '', dailyEachWhy: [],
    /* 출장 시각과 식사시간대(아침 · 점심 · 저녁)로 식비 감액을 자동으로 정한다. mealMode : contain(전체 포함) | overlap(일부라도 겹침) */
    mealAuto: true, mealMode: 'contain',
    mealTimes: [{ name: '아침', from: '07:00', to: '08:00' }, { name: '점심', from: '12:00', to: '13:00' }, { name: '저녁', from: '17:00', to: '18:00' }],
    etc: 0, etcNote: '',
    cardClaim: 0, deductPrepaid: 0,
  },
  receipts: [],
  report: {
    refs: '', main: '', result: '', followup: '', attachNote: '', attendees: '',
    /* 자동 요약 : autoSum 이 켜져 있고 mainAuto(주요 내용을 직접 고치지 않음)이면 참고자료가 바뀔 때마다 다시 요약 */
    autoSum: true, mainAuto: false, sideAuto: false, sumLevel: 'normal', gaejosik: true, sumMark: 'num',
  },
  opt: { embedReceipts: true },
}

/* ------------------------------------------------------------
   교통수단 분류
   kind : car(차량) · ticket(승차권) · meter(미터기) · mixed(차량+대중교통) · etc
   ------------------------------------------------------------ */

export const TRANSPORT_META = {
  '자가용': {
    kind: 'car', step: '거리 · 유류비',
    desc: '거리 · 유가 · 연비로 연료비를 산정하고 통행료 · 주차료를 더합니다.',
  },
  '공용차량': {
    kind: 'car', step: '거리 · 유류비',
    desc: '기관 차량 이용. 산정 방식은 자가용과 같습니다.',
  },
  '철도': {
    kind: 'ticket', step: '승차권 운임',
    unitName: '1매 운임', qtyName: '매수',
    ph: '예) 부산 → 서울 KTX 일반실',
    desc: '승차권 영수증 금액을 구간별로 입력합니다. 유가 · 연비 · 통행료는 쓰이지 않습니다.',
  },
  '버스': {
    kind: 'ticket', step: '승차권 운임',
    unitName: '1매 운임', qtyName: '매수',
    ph: '예) 부산서부터미널 → 김해 시외버스',
    desc: '승차권 영수증 금액을 구간별로 입력합니다.',
  },
  '항공': {
    kind: 'ticket', step: '항공 운임',
    unitName: '1인 운임', qtyName: '인원',
    ph: '예) 김해공항 → 제주공항 (유류할증료 · 공항이용료 포함)',
    desc: '항공료는 유류할증료와 공항이용료 포함 여부를 내역에 적어 두세요.',
  },
  '선박': {
    kind: 'ticket', step: '선박 운임',
    unitName: '1매 운임', qtyName: '매수',
    ph: '예) 여객선 2등실 편도',
    desc: '승선권 영수증 금액을 구간별로 입력합니다.',
  },
  '택시': {
    kind: 'meter', step: '미터기 요금',
    unitName: '건당 요금', qtyName: '건수',
    ph: '예) 서울역 → 교육부 택시',
    desc: '미터기 영수증 금액을 그대로 입력합니다. 거리는 참고용으로만 산출됩니다.',
  },
  '자가용+대중교통': {
    kind: 'mixed', step: '유류비 + 운임',
    unitName: '1매 운임', qtyName: '매수',
    ph: '예) 부산 → 서울 KTX 일반실',
    desc: '차량 유류비와 대중교통 운임을 함께 합산합니다.',
  },
  '기타': {
    kind: 'etc', step: '운임 직접 입력',
    unitName: '단가', qtyName: '수량',
    ph: '예) 현지 셔틀버스 이용료',
    desc: '해당하는 산정 방식이 없을 때 금액과 근거를 직접 입력합니다.',
  },
}

export const TRANSPORTS = Object.keys(TRANSPORT_META)

export function transportKind(t) {
  const m = TRANSPORT_META[t]
  return m ? m.kind : 'etc'
}

export function transportMeta(t) {
  return TRANSPORT_META[t] || TRANSPORT_META['기타']
}

export function fareRowAmount(r) {
  if (!r) return 0
  const unit = num(r.unit)
  const qty = num(r.qty) > 0 ? num(r.qty) : 1
  return unit > 0 ? Math.round(unit * qty) : num(r.amount)
}

export function fareList(fare) {
  const list = (fare && fare.items) ? fare.items : []
  return list
    .filter(function (r) {
      if (!r) return false
      return String(r.mode || '').trim() !== '' ||
        String(r.from || '').trim() !== '' ||
        String(r.to || '').trim() !== '' ||
        String(r.label || '').trim() !== '' ||
        num(r.unit) > 0 || num(r.amount) > 0
    })
    .map(function (r) {
      return {
        date: String(r.date || ''),
        mode: String(r.mode || ''),
        from: String(r.from || ''),
        to: String(r.to || ''),
        grade: String(r.grade || ''),
        label: String(r.label || ''),
        unit: num(r.unit),
        qty: num(r.qty) > 0 ? num(r.qty) : 1,
        amount: fareRowAmount(r),
        note: String(r.note || ''),
        card: !!r.card,
      }
    })
}

/* ------------------------------------------------------------
   감액 비율 (공무원여비규정 : 식사 제공 · 차량 제공 시 감액)
   ------------------------------------------------------------ */

export const RATIOS = [
  { v: '1/1', t: '전액 (1/1)', why: '감액 없음' },
  { v: '2/3', t: '2/3 (1식 제외)', why: '1식 제공받은 경우' },
  { v: '1/3', t: '1/3 (1식만)', why: '1식만 본인 부담' },
  { v: '1/2', t: '1/2 감액', why: '차량 임차 · 공용차량 이용 등' },
  { v: '0/1', t: '미지급 (0)', why: '전액 제공받은 경우' },
]

export const RATIO_WHY = {
  '1/1': '',
  '2/3': '1식 제공',
  '1/3': '1식만 본인 부담',
  '1/2': '차량 임차 1/2 적용',
  '0/1': '전액 제공',
}

/* 항목별 감액 목록 : 항목마다 해당하는 감액만 보여 준다.
   - 숙박비 : 숙박을 제공받으면 미지급
   - 식비   : 식사 제공 횟수에 따라 2/3 · 1/3 · 미지급
   - 일비   : 공용차량 · 임차차량 이용 시 1/2 (식사 제공과는 관계없음) */
export const RATIOS_BY = {
  lodge: [
    { v: '1/1', t: '전액 (1/1)', why: '' },
    { v: '0/1', t: '미지급 (숙박 제공)', why: '숙박 제공' },
  ],
  meal: [
    { v: '1/1', t: '전액 (1/1)', why: '' },
    { v: '2/3', t: '2/3 (1식 제외)', why: '1식 제공' },
    { v: '1/3', t: '1/3 (1식만)', why: '1식만 본인 부담' },
    { v: '0/1', t: '미지급 (식사 모두 제공)', why: '식사 제공' },
  ],
  daily: [
    { v: '1/1', t: '전액 (1/1)', why: '' },
    { v: '1/2', t: '1/2 (공용차량 · 임차차량 이용)', why: '공용차량 · 임차차량 이용' },
    { v: '0/1', t: '미지급 (0)', why: '미지급' },
  ],
}

/* 그 항목의 목록에 없는 비율인지 (이전 버전에서 잘못 고른 값 등) */
export function ratioOdd(kind, v) {
  const list = RATIOS_BY[kind] || RATIOS
  const cur = String(v || '1/1')
  return !list.some(function (r) { return r.v === cur })
}

/* 화면 목록. 이미 저장된 값이 목록에 없으면 숨기지 않고 "확인 필요"로 함께 보여 준다 (금액과 화면이 어긋나지 않게) */
export function ratioOptions(kind, current) {
  const list = (RATIOS_BY[kind] || RATIOS).slice()
  const cur = String(current || '1/1')
  if (ratioOdd(kind, cur)) list.push({ v: cur, t: cur + ' (이 항목에 없는 감액 · 확인 필요)', why: '' })
  return list
}

/* 사유 입력칸에서 고를 수 있는 예시 (직접 써도 된다) */
export const WHY_PRESETS = {
  meal: {
    '2/3': ['출장시간상 저녁 제외', '출장시간상 점심 제외', '출장시간상 아침 제외', '1식 제공받음'],
    '1/3': ['출장시간상 아침·점심 제외', '출장시간상 점심·저녁 제외', '출장시간상 아침·저녁 제외', '2식 제공받음'],
    '0/1': ['식사 모두 제공', '출장시간 중 식사시간대 없음'],
  },
  daily: {},
  lodge: {},
}
export function whyPresets(kind, v) {
  const k = WHY_PRESETS[kind] || {}
  return k[String(v || '1/1')] || []
}

/* 문서 비고에 쓰는 감액 사유 */
export function ratioWhy(kind, v) {
  const cur = String(v || '1/1')
  const hit = (RATIOS_BY[kind] || []).filter(function (r) { return r.v === cur })[0]
  return hit ? hit.why : (RATIO_WHY[cur] || '')
}

/* ---------- 일별 감액 (식비 · 일비) ----------
   반복 : 감액 하나를 지급일수만큼 되풀이한다 (allow.<kind>Ratio)
   일별 : 날마다 다르게 고른다 (allow.<kind>ByDay = true, allow.<kind>Each = ['1/1', '1/2', …])
   지급일수가 2일 이상인 정수일 때만 일별로 나눌 수 있다. */
export function ratioPlan(allow, kind) {
  const a = allow || {}
  const days = num(a[kind + 'Days'])
  const base = String(a[kind + 'Ratio'] || '1/1')
  const can = Number.isInteger(days) && days >= 2 && days <= 60
  const byDay = can && !!a[kind + 'ByDay']
  const each = []
  const eachWhy = []
  const groups = []
  if (byDay) {
    const saved = Array.isArray(a[kind + 'Each']) ? a[kind + 'Each'] : []
    const savedWhy = Array.isArray(a[kind + 'EachWhy']) ? a[kind + 'EachWhy'] : []
    for (let i = 0; i < days; i++) {
      const r = String(saved[i] || base)
      /* 전액(1/1)에는 사유가 없다 */
      const w = r === '1/1' ? '' : String(savedWhy[i] || '').trim()
      each.push(r)
      eachWhy.push(w)
      /* 비율과 사유가 모두 같은 날끼리 묶는다 (금액은 비율만으로 정해진다) */
      let g = groups.filter(function (x) { return x.ratio === r && x.why === w })[0]
      if (!g) { g = { ratio: r, why: w, days: [], n: 0 }; groups.push(g) }
      g.days.push(i + 1)
      g.n += 1
    }
  }
  return {
    can: can, byDay: byDay, mixed: groups.length > 1, each: each, eachWhy: eachWhy, groups: groups, days: days,
    /* 일별로 골랐어도 모두 같은 값이면 반복과 같다 */
    ratio: byDay && groups.length === 1 ? groups[0].ratio : base,
    why: byDay && groups.length === 1 ? groups[0].why : (base === '1/1' ? '' : String(a[kind + 'Why'] || '').trim()),
  }
}

/* [1] → '1일차', [2,3,4] → '2~4일차', [1,3] → '1 · 3일차' */
export function dayLabel(days) {
  const list = (days || []).slice().sort(function (x, y) { return x - y })
  const parts = []
  let i = 0
  while (i < list.length) {
    let j = i
    while (j + 1 < list.length && list[j + 1] === list[j] + 1) j += 1
    parts.push(j > i ? list[i] + '~' + list[j] : String(list[i]))
    i = j + 1
  }
  return parts.join(' · ') + '일차'
}

/* 계산식 한 줄 : '25,000원 × 1일 + 25,000원 × 1일 × 1/2' */
export function planFormula(rate, days, unit, plan, sep) {
  const x = sep === undefined ? ' × ' : sep
  if (plan && plan.mixed) {
    /* 비율이 같은 날은 합쳐서 한 항으로 (사유만 다른 날이 따로 나오지 않게) */
    const order = []
    const cnt = {}
    plan.groups.forEach(function (g) {
      if (cnt[g.ratio] === undefined) { cnt[g.ratio] = 0; order.push(g.ratio) }
      cnt[g.ratio] += g.n
    })
    return order.map(function (r) {
      return won(rate) + '원' + x + cnt[r] + unit + (r !== '1/1' ? x + r : '')
    }).join(' + ')
  }
  const r = plan ? plan.ratio : '1/1'
  return won(rate) + '원' + x + num(days) + unit + (r !== '1/1' ? x + r : '')
}

export function parseRatio(v) {
  const t = String(v === undefined || v === null ? '1/1' : v).trim()
  const m = t.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/)
  if (m) {
    const den = Number(m[2])
    if (den === 0) return 1
    return Number(m[1]) / den
  }
  const n = Number(t)
  return isFinite(n) && n >= 0 ? n : 1
}

export function ratioLabel(v) {
  const t = String(v || '1/1')
  return t === '1/1' ? '' : t
}

/* 숙박비 비고 : 입력한 비고 + 실비 정산 표기 */
export function lodgeNoteOf(allow, c) {
  const parts = []
  if (String((allow && allow.lodgeNote) || '').trim()) parts.push(String(allow.lodgeNote).trim())
  if (c && c.lodgeActual > 0) {
    parts.push('실비 정산' + (c.lodgeOver ? ' (상한 ' + won(num(allow.lodgeRate)) + '원/박 적용)' : ''))
  }
  return parts.join(' / ')
}

/* 지급일수 표기 : 숙박은 '박', 그 외는 '일' */
export function daysText(n, unit) {
  const v = num(n)
  if (v <= 0) return '-'
  return v + (unit || '일')
}

export function today() {
  const d = new Date()
  const z = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate())
}

export function num(v) {
  const n = Number(String(v === null || v === undefined ? 0 : v).replace(/[^0-9.-]/g, ''))
  return isFinite(n) ? n : 0
}

export function won(v) {
  return num(v).toLocaleString('ko-KR')
}

export function round10(v) {
  return Math.round(num(v) / 10) * 10
}

/* 여비 산정은 10원 단위 절사 (첨부 산출내역 기준) */
export function floor10(v) {
  return Math.floor(num(v) / 10) * 10
}

export function sumItems(list) {
  return (list || []).reduce(function (a, b) { return a + num(b && b.amount) }, 0)
}

/* ---------- calculation ---------- */

/* 연료비 구간 : 가는 날 · 오는 날 유가가 다르면 2행(편도씩), 아니면 1행(왕복이면 B=2) */
export function fuelLegs(s) {
  const car = s.car || {}
  const trip = s.trip || {}
  const A = num(car.distance)
  const round = !!trip.roundTrip
  const eff = num(car.efficiency)
  const p1 = num(car.fuelPrice)
  const p2 = num(car.fuelPrice2)
  const d1 = dateOnly(trip.startAt)
  const d2 = dateOnly(trip.endAt)
  /* 상행(가는 길, 경유지 포함 총거리) · 하행(오는 길). 하행을 비우면 상행과 같다 */
  const back = num(car.distBack) > 0 ? num(car.distBack) : A
  const calc = function (dist, B, price) {
    if (car.mode === 'unit') return floor10(dist * B * num(car.unitRate))
    return eff > 0 ? floor10((dist * B / eff) * price) : 0
  }
  const priceSplit = car.mode !== 'unit' && round && p2 > 0 && p2 !== p1 && d2 && d2 !== d1
  const asym = round && back !== A
  if (priceSplit || asym) {
    const q2 = priceSplit ? p2 : p1
    return [
      { A: A, B: 1, price: p1, date: d1, fuel: calc(A, 1, p1) },
      { A: back, B: 1, price: q2, date: d2, fuel: calc(back, 1, q2) },
    ]
  }
  const B = round ? 2 : 1
  return [{ A: A, B: B, price: p1, date: d1, fuel: calc(A, B, p1) }]
}

export function compute(s) {
  const car = s.car || {}
  const allow = s.allow || {}
  const fare = s.fare || {}
  const trip = s.trip || {}

  /* ---------- 차량 ---------- */
  const upKm = num(car.distance)
  /* 57.9 + 69.4 = 127.30000000000001 같은 소수 오차가 화면 · 문서에 나오지 않게 다듬는다 */
  const dist = Math.round((upKm + (trip.roundTrip ? (num(car.distBack) > 0 ? num(car.distBack) : upKm) : 0)) * 100) / 100

  /* 연료비 : 구간(행)별로 10원 단위 절사한 합 — 운임비 산출내역 양식의 행 구성과 같다 */
  const fuel = fuelLegs(s).reduce(function (a, g) { return a + g.fuel }, 0)

  const toll = (car.tollItems && car.tollItems.length) ? sumItems(car.tollItems) : num(car.toll)
  const parking = (car.parkItems && car.parkItems.length) ? sumItems(car.parkItems) : num(car.parking)
  const carTotal = fuel + toll + parking

  const kind = transportKind(trip.transport)
  const showCar = kind === 'car' || kind === 'mixed'
  const showFare = kind !== 'car'
  const fareRows = fareList(fare)
  const publicFare = fareRows.length
    ? fareRows.reduce(function (a, b) { return a + (b.card ? 0 : b.amount) }, 0)
    : num(fare.publicFare)
  const publicFareCard = fareRows.reduce(function (a, b) { return a + (b.card ? b.amount : 0) }, 0)

  /* ---------- 운임 ⒟ 내역 행 (별지 제3호서식 운임 표) ---------- */
  const legs = []
  if (showCar) {
    legs.push({
      date: dateOnly(trip.startAt),
      mode: (car.carType || '자가용') + (trip.roundTrip ? ' (왕복)' : ''),
      from: trip.origin || '',
      to: trip.dest || '',
      grade: '-',
      amount: car.card ? 0 : carTotal,
      raw: carTotal,
      note: (car.card ? '법인카드 결제' : '별지 산출내역') +
        ([car.via1, car.via2].filter(function (v) { return String(v || '').trim() }).length
          ? ' · 경유 ' + [car.via1, car.via2].filter(function (v) { return String(v || '').trim() }).join('·') : ''),
      card: !!car.card,
      auto: true,
    })
  }
  fareRows.forEach(function (r) {
    legs.push({
      date: r.date || dateOnly(trip.startAt),
      mode: r.mode || trip.transport || '',
      from: r.from || '',
      to: r.to || '',
      grade: r.grade || '',
      amount: r.card ? 0 : r.amount,
      raw: r.amount,
      note: r.note || (r.card ? '법인카드 결제' : ''),
      card: !!r.card,
      label: r.label || '',
    })
  })
  if (!legs.length && showFare && num(fare.publicFare) > 0) {
    legs.push({
      date: dateOnly(trip.startAt),
      mode: trip.transport || '',
      from: trip.origin || '',
      to: trip.dest || '',
      grade: '',
      amount: num(fare.publicFare),
      raw: num(fare.publicFare),
      note: fare.fareNote || '',
      card: false,
    })
  }

  const carClaim = car.card ? 0 : (showCar ? carTotal : 0)
  const transport = carClaim + (showFare ? publicFare : 0)
  const transportRaw = (showCar ? carTotal : 0) + (showFare ? publicFare + publicFareCard : 0)

  /* ---------- 정액 여비 (감액 비율 적용) ---------- */
  const lodgeR = parseRatio(allow.lodgeRatio)
  const mealPlan = ratioPlan(allow, 'meal')
  const dailyPlan = ratioPlan(allow, 'daily')
  const mealR = parseRatio(mealPlan.ratio)
  const dailyR = parseRatio(dailyPlan.ratio)
  /* 날마다 다르면 같은 감액끼리 묶어 계산해 더한다 (모두 같으면 반복 계산과 같은 금액이 된다) */
  const planRaw = function (rate, days, plan, r) {
    if (!plan.mixed) return floor10(num(rate) * num(days) * r)
    /* 금액은 비율이 같은 날끼리 합쳐서 계산한다 (사유만 다른 날을 따로 계산해 절사하면 10원 단위가 어긋날 수 있다) */
    const byRatio = {}
    plan.groups.forEach(function (g) { byRatio[g.ratio] = (byRatio[g.ratio] || 0) + g.n })
    return Object.keys(byRatio).reduce(function (sum, k) { return sum + floor10(num(rate) * byRatio[k] * parseRatio(k)) }, 0)
  }

  /* 숙박비 : 상한액(단가 × 박수) 안에서 실제 숙박요금(영수증)이 있으면 그 금액, 없으면 상한액 */
  const lodgeCap = floor10(num(allow.lodgeRate) * num(allow.lodgeNights))
  const lodgeActual = num(allow.lodgeActual)
  const lodgeBase = lodgeActual > 0 ? Math.min(floor10(lodgeActual), lodgeCap) : lodgeCap
  const lodgeOver = lodgeActual > 0 && floor10(lodgeActual) > lodgeCap
  const lodgeRaw = floor10(lodgeBase * lodgeR)
  const mealRaw = planRaw(allow.mealRate, allow.mealDays, mealPlan, mealR)
  const dailyRaw = planRaw(allow.dailyRate, allow.dailyDays, dailyPlan, dailyR)

  const lodge = allow.lodgeCard ? 0 : lodgeRaw
  const meal = allow.mealCard ? 0 : mealRaw
  const daily = allow.dailyCard ? 0 : dailyRaw

  /* 단가 칸 표기값 : 감액 적용 단가로 적을지 선택 */
  const lodgeNights = num(allow.lodgeNights)
  const lodgeUnit = lodgeActual > 0 && lodgeNights > 0 ? floor10(lodgeBase / lodgeNights) : num(allow.lodgeRate)
  const lodgeShown = allow.appliedRateCol ? floor10(lodgeUnit * lodgeR) : lodgeUnit
  /* 날마다 감액이 다르면 '감액 적용 단가' 하나로 적을 수 없으므로 원래 단가를 적고 비고에 일별 감액을 적는다 */
  const mealShown = allow.appliedRateCol && !mealPlan.mixed ? floor10(num(allow.mealRate) * mealR) : num(allow.mealRate)
  const dailyShown = allow.appliedRateCol && !dailyPlan.mixed ? floor10(num(allow.dailyRate) * dailyR) : num(allow.dailyRate)

  const etc = num(allow.etc)

  /* ---------- 지급액 ⒠ = ⒜+⒝+⒞+⒟ ---------- */
  const gross = lodge + meal + daily + transport + etc
  const cardPaid = (allow.lodgeCard ? lodgeRaw : 0) + (allow.mealCard ? mealRaw : 0) +
    (allow.dailyCard ? dailyRaw : 0) + (car.card ? carTotal : 0) + publicFareCard
  const cardClaim = num(allow.cardClaim)
  const prepaid = num(allow.deductPrepaid)
  const personal = gross - cardClaim - prepaid
  const total = gross - prepaid

  return {
    dist, fuel, toll, parking, carTotal, publicFare, publicFareCard, transport, transportRaw,
    legs, carClaim,
    lodge, meal, daily, etc,
    lodgeRaw, mealRaw, dailyRaw, lodgeCap, lodgeActual, lodgeOver,
    lodgeShown, mealShown, dailyShown, lodgeUnit,
    lodgeR, mealR, dailyR, mealPlan, dailyPlan,
    gross, cardPaid, cardClaim, prepaid, personal, total,
    deduct: cardClaim + prepaid,
    isCar: showCar, kind, showCar, showFare, fareRows,
  }
}

/* ---------- local storage ---------- */

/* 공용 PC 모드 : 켜면 입력 내용을 sessionStorage 에 두어 탭을 닫으면 사라진다.
   (모드 설정 자체는 localStorage 에 둔다) */
const KEY_SHARED = 'yeobi.v1.shared'
const KEY_RATES_NAME = 'yeobi.v4.rates'

export function isSharedMode() {
  try { return localStorage.getItem(KEY_SHARED) === '1' } catch (e) { return false }
}
function store(forceLocal) {
  try { return !forceLocal && isSharedMode() ? sessionStorage : localStorage } catch (e) { return localStorage }
}
/* 이 브라우저에 남은 입력 · 경로 · 인물 · 단가 · 날짜별 유가를 모두 지운다 (화면 설정은 유지) */
export function wipeAllData() {
  const keys = [KEY, KEY_ROUTES, KEY_PEOPLE, KEY_RATES_NAME, 'yeobi.v1.fuelLog']
  ;[localStorage, sessionStorage].forEach(function (st) {
    try { keys.forEach(function (k) { st.removeItem(k) }) } catch (e) { /* ignore */ }
  })
}
export function setSharedMode(on) {
  try {
    if (on) localStorage.setItem(KEY_SHARED, '1')
    else localStorage.removeItem(KEY_SHARED)
  } catch (e) { /* ignore */ }
}

function read(key, fallback, forceLocal) {
  try {
    const raw = store(forceLocal).getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw)
  } catch (e) {
    return fallback
  }
}

function write(key, value, forceLocal) {
  try {
    store(forceLocal).setItem(key, JSON.stringify(value))
    return true
  } catch (e) {
    return false
  }
}

export function loadState() {
  const saved = read(KEY, null)
  if (!saved) return JSON.parse(JSON.stringify(DEFAULTS))
  const base = JSON.parse(JSON.stringify(DEFAULTS))
  Object.keys(base).forEach(function (k) {
    if (saved[k] === undefined) return
    if (Array.isArray(base[k])) base[k] = saved[k]
    else if (typeof base[k] === 'object') base[k] = Object.assign({}, base[k], saved[k])
    else base[k] = saved[k]
  })
  if (base.allow && base.allow.lodgeArea === '광역시 · 특례시') base.allow.lodgeArea = '광역시'
  return base
}

export function saveState(s) {
  const copy = JSON.parse(JSON.stringify(s))
  // receipts hold base64 data: keep them, but guard quota
  const ok = write(KEY, copy)
  if (!ok) {
    copy.receipts = (copy.receipts || []).map(function (r) {
      return { name: r.name, size: r.size, type: r.type, data: '' }
    })
    write(KEY, copy)
    return 'partial'
  }
  return 'ok'
}

export function clearState() {
  try { store().removeItem(KEY) } catch (e) {}
}

/* ---------- route distance book (local, no network) ---------- */

export function routeKey(a, b) {
  return String(a || '').trim() + ' \u2192 ' + String(b || '').trim()
}

export function loadRoutes() { return read(KEY_ROUTES, {}) }

export function saveRoute(a, b, km) {
  if (!String(a || '').trim() || !String(b || '').trim()) return false
  const r = loadRoutes()
  r[routeKey(a, b)] = num(km)
  r[routeKey(b, a)] = num(km)
  return write(KEY_ROUTES, r)
}

export function lookupRoute(a, b) {
  const r = loadRoutes()
  const v = r[routeKey(a, b)]
  return v === undefined ? null : v
}

export function deleteRoute(key) {
  const r = loadRoutes()
  delete r[key]
  write(KEY_ROUTES, r)
  return r
}

/* ---------- people book ---------- */

export function loadPeople() { return read(KEY_PEOPLE, []) }

export function savePerson(pp) {
  if (!pp || !String(pp.name || '').trim()) return loadPeople()
  const list = loadPeople().filter(function (x) { return x.name !== pp.name })
  list.unshift({ name: pp.name, dept: pp.dept || '', rank: pp.rank || '' })
  const cut = list.slice(0, 40)
  write(KEY_PEOPLE, cut)
  return cut
}

export function deletePerson(name) {
  const list = loadPeople().filter(function (x) { return x.name !== name })
  write(KEY_PEOPLE, list)
  return list
}

/* ---------- prefs (theme) ---------- */

export function loadPrefs() { return read(KEY_PREFS, { theme: 'light' }, true) }
export function savePrefs(pp) { write(KEY_PREFS, pp, true) }

/* ---------- distance via map API (optional) ---------- */

export async function fetchDistanceKakao(apiKey, origin, dest) {
  if (!apiKey) throw new Error('API 키가 없습니다.')
  const geo = async function (q) {
    const url = 'https://dapi.kakao.com/v2/local/search/keyword.json?query=' + encodeURIComponent(q)
    const res = await fetch(url, { headers: { Authorization: 'KakaoAK ' + apiKey } })
    if (!res.ok) throw new Error('장소 검색 실패 (' + res.status + ')')
    const j = await res.json()
    if (!j.documents || !j.documents.length) throw new Error('장소를 찾지 못했습니다: ' + q)
    return { x: j.documents[0].x, y: j.documents[0].y, name: j.documents[0].place_name }
  }
  const a = await geo(origin)
  const b = await geo(dest)
  const url = 'https://apis-navi.kakaomobility.com/v1/directions?origin=' + a.x + ',' + a.y +
    '&destination=' + b.x + ',' + b.y + '&priority=RECOMMEND'
  const res = await fetch(url, { headers: { Authorization: 'KakaoAK ' + apiKey } })
  if (!res.ok) throw new Error('경로 조회 실패 (' + res.status + ')')
  const j = await res.json()
  const r = j.routes && j.routes[0]
  if (!r || !r.summary) throw new Error('경로 결과가 없습니다.')
  return {
    km: Math.round((r.summary.distance / 1000) * 10) / 10,
    toll: r.summary.fare && r.summary.fare.toll ? r.summary.fare.toll : 0,
    minutes: Math.round(r.summary.duration / 60),
  }
}

/* ---------- misc ---------- */

export function fmtDateTime(v) {
  if (!v) return ''
  const s = String(v).replace('T', ' ')
  return s.length >= 16 ? s.slice(0, 16) : s
}

export function dateOnly(v) {
  if (!v) return ''
  return String(v).slice(0, 10)
}

export function kDate(v) {
  const s = dateOnly(v)
  if (s.length !== 10) return s
  return s.slice(0, 4) + '. ' + s.slice(5, 7) + '. ' + s.slice(8, 10) + '.'
}

export function fileSize(n) {
  const b = num(n)
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB'
  return (b / 1024 / 1024).toFixed(1) + ' MB'
}

/* ------------------------------------------------------------
   별지 제3호서식 '일 시' 칸 표기
   같은 날 : 2026. 4. 16.(금) 09:00 ~ 18:00
   여러 날 : 2026. 10. 14.(수) ~ 10. 22.(목)
   ------------------------------------------------------------ */

const DOW = ['일', '월', '화', '수', '목', '금', '토']

export function dowOf(v) {
  const s = dateOnly(v)
  if (s.length !== 10) return ''
  const d = new Date(s + 'T00:00:00')
  if (isNaN(d.getTime())) return ''
  return DOW[d.getDay()]
}

function timeOf(v) {
  const t = String(v || '')
  return t.length >= 16 ? t.slice(11, 16) : ''
}

export function periodKText(startAt, endAt) {
  const a = dateOnly(startAt)
  const b = dateOnly(endAt) || a
  if (!a) return ''
  const ad = kDate(a) + '(' + dowOf(a) + ')'
  const at = timeOf(startAt)
  const bt = timeOf(endAt)
  if (a === b) {
    if (at && bt) return ad + ' ' + at + ' ~ ' + bt
    return ad
  }
  const bshort = b.slice(5, 7) + '. ' + b.slice(8, 10) + '.'
  return ad + ' ~ ' + bshort + '(' + dowOf(b) + ')'
}
