import JSZip from 'jszip'
import { buildHwpx, p, pRuns, tbl, pic, pageBreak, dataUrlToBytes, imageInfo, CH, AL } from './hwpx.js'
import { buildFareForm } from './fareForm.js'
import { neisReport } from './neis.js'
import { buildSettleForm } from './settleForm.js'
import { compute, lodgeNoteOf, won, kDate, fmtDateTime, num, transportMeta, periodKText, ratioLabel, ratioWhy, daysText, dayLabel, planFormula } from './calc.js'

/* column widths in HWPUNIT (A4 text area ~ 42520) */
const W4 = [6600, 14660, 6600, 14660]
const W2 = [10600, 31920]
const W_FARE = [5300, 5300, 5300, 5300, 5300, 5300, 5300, 5420]
/* 별지 제3호서식 : 12등분 그리드 */
const W12 = [3543, 3543, 3543, 3543, 3543, 3543, 3543, 3543, 3543, 3543, 3543, 3547]

function label(t, span) { return span ? { t: t, head: true, colspan: span } : { t: t, head: true } }
function cell(t, align) { return { t: t, align: align === undefined ? AL.center : align } }
function left(t) { return { t: t, align: AL.just } }
function money(t) { return { t: t, align: AL.right } }

function periodText(s) {
  const t = periodKText(s.trip.startAt, s.trip.endAt)
  if (t) return t
  const a = fmtDateTime(s.trip.startAt)
  const b = fmtDateTime(s.trip.endAt)
  if (a && b) return a + '  ~  ' + b
  return a || b || ''
}

function companionText(s) {
  const list = s.companions || []
  if (!list.length) return '없음'
  return list
    .map(function (c) {
      const parts = [c.dept, c.rank, c.name].filter(Boolean)
      return parts.join(' ') + (c.role ? '(' + c.role + ')' : '')
    })
    .join(', ')
}

function sizeText(n) {
  const v = Number(n) || 0
  if (v >= 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + 'MB'
  if (v >= 1024) return Math.round(v / 1024) + 'KB'
  return v + 'B'
}

function receiptList(s) {
  const list = s.receipts || []
  if (!list.length) return '없음'
  return list
    .map(function (r, i) {
      const kind = String(r.type || '').indexOf('image') === 0 ? '이미지' : '파일'
      return (i + 1) + '. ' + r.name + ' (' + kind + ' · ' + sizeText(r.size) + ')'
    })
    .join('\n')
}

/* ============================================================
   증빙 이미지 -> HWPX BinData
   본문 폭 42520 HWPUNIT 기준
   ============================================================ */

const IMG_MAX_W = 38000
const IMG_MAX_H = 50000

/* 감액 사유 문구. 비고에 이미 그 비율(예: 1/2)이 적혀 있으면 사유를 되풀이하지 않는다. */
function whyOf(kind, ratio, note, custom) {
  /* 직접 고르거나 적은 사유가 있으면 그것을 그대로 쓴다 */
  const c = String(custom || '').trim()
  if (c) return c
  const w = ratioWhy(kind, ratio)
  if (!w) return ''
  return String(note || '').indexOf(String(ratio)) >= 0 ? '' : w
}
/* 비고에 적는 감액 줄.
   - 반복(매일 같음) : '× 1/2 (사유)' 한 줄 (단가 칸에 감액 적용 단가를 적는 설정이면 생략)
   - 일별로 다름     : '1일차 전액', '2일차 × 1/2 (사유)' 처럼 날짜순으로 */
function planRemarks(kind, plan, ratio, note, applied) {
  if (plan && plan.mixed) {
    return plan.groups.map(function (g) {
      if (g.ratio === '1/1') return dayLabel(g.days) + ' 전액'
      const why = whyOf(kind, g.ratio, note, g.why)
      return dayLabel(g.days) + ' × ' + g.ratio + (why ? ' (' + why + ')' : '')
    })
  }
  const rl = ratioLabel(ratio)
  if (!rl || applied) return []
  const why = whyOf(kind, ratio, note, plan && plan.why)
  return ['× ' + rl + (why ? ' (' + why + ')' : '')]
}

function kindOf(name) {
  const n = String(name || '')
  return n.indexOf('숙박') >= 0 ? 'lodge' : (n.indexOf('식') >= 0 ? 'meal' : 'daily')
}

export function prepareImages(s) {
  const list = s.receipts || []
  const bins = []
  const skipped = []
  let n = 0
  for (let i = 0; i < list.length; i++) {
    const r = list[i] || {}
    const bytes = dataUrlToBytes(r.data)
    const info = bytes ? imageInfo(bytes) : null
    if (!info) {
      if (r.name) skipped.push(r.name)
      continue
    }
    n += 1
    let w = IMG_MAX_W
    let h = Math.round(IMG_MAX_W * info.h / info.w)
    if (h > IMG_MAX_H) {
      h = IMG_MAX_H
      w = Math.round(IMG_MAX_H * info.w / info.h)
    }
    bins.push({
      id: 'BIN' + String(n).padStart(4, '0'),
      ext: info.ext,
      mime: info.mime,
      bytes: bytes,
      w: w,
      h: h,
      name: r.name || ('증빙' + n),
      px: info.w + '×' + info.h,
    })
  }
  return { bins: bins, skipped: skipped }
}

/* 증빙 이미지 페이지 XML */
function imagePages(prep, heading) {
  const bins = (prep && prep.bins) || []
  const skipped = (prep && prep.skipped) || []
  if (!bins.length && !skipped.length) return ''
  let b = ''
  b += pageBreak()
  b += p(heading, CH.h2, AL.head)
  b += p('')
  for (let i = 0; i < bins.length; i++) {
    b += p('[증빙 ' + (i + 1) + '] ' + bins[i].name, CH.bold, AL.just)
    b += pic(bins[i].id, bins[i].w, bins[i].h)
    b += p('')
  }
  if (skipped.length) {
    b += p('○ 본문에 넣을 수 없는 첨부 (파일로 별첨)', CH.bold, AL.just)
    b += p(skipped.map(function (n2, i2) { return (i2 + 1) + '. ' + n2 }).join('\n'), CH.small, AL.just)
    b += p('PDF 등 그림이 아닌 파일은 한글 본문에 넣을 수 없어 ZIP 의 증빙자료 폴더에 함께 담았습니다.', CH.small, AL.just)
  }
  return b
}

function fareBasis(s, c) {
  const parts = []
  if (c.showCar) {
    parts.push((s.car.carType || '자가용') + ' ' + c.dist + 'km · 연료비 ' + won(c.fuel) +
      ' + 통행료 ' + won(c.toll) + ' + 주차료 ' + won(c.parking))
  }
  if (c.showFare) {
    const rows = c.fareRows || []
    const txt = rows.length
      ? rows.map(function (r) {
          return r.label + (r.unit > 0 ? ' ' + won(r.unit) + '원 × ' + r.qty : '') + ' = ' + won(r.amount) + '원'
        }).join(' / ')
      : (s.fare.fareNote || (s.trip.transport || '대중교통') + ' 운임')
    parts.push((s.trip.transport || '') + ' ' + txt)
  }
  if (!parts.length) return '-'
  return parts.join('\n') + '  (별지 산출내역 참조)'
}

/* ============================================================
   1. 여비 정산 신청서
   ============================================================ */

export function docSettlement(s, prep) {
  const c = compute(s)
  const allow = s.allow || {}
  const basic = s.basic || {}

  function remark(note, card, ratio, kind, plan) {
    const out = []
    if (card) out.push('법인카드 일괄결제')
    planRemarks(kind, plan, ratio, note, allow.appliedRateCol).forEach(function (t) { out.push(t) })
    if (String(note || '').trim()) out.push(String(note).trim())
    return out.length ? out.join('\n') : ''
  }

  /* 정액 여비 행 : 구분(3) 지급일수(2) 단가(2) 청구액(2) 비고(3) */
  function fixedRow(name, days, unit, rate, claim, note, card, ratio, plan) {
    const has = num(days) > 0
    return [
      { t: name, head: true, colspan: 3 },
      { t: has ? daysText(days, unit) : '-', colspan: 2 },
      { t: has ? won(rate) + '원' : '-', colspan: 2, align: AL.right },
      { t: has ? won(claim) + '원' : '-', colspan: 2, align: AL.right },
      { t: remark(note, card, ratio, kindOf(name), plan), colspan: 3, align: AL.just },
    ]
  }

  const rows = []

  /* 1. 신청인 */
  rows.push([
    label('소 속'), { t: basic.org || '', colspan: 2 },
    label('팀 명'), { t: basic.dept || '', colspan: 2 },
    label('직 급\n(직위)'), { t: basic.rank || '', colspan: 2 },
    label('성 명'), { t: basic.name || '', colspan: 2 },
  ])

  /* 2. 출장일정 */
  rows.push([
    { t: '출 장\n일 정', head: true, rowspan: 3 },
    { t: '일 시', head: true, colspan: 2 },
    { t: periodText(s), colspan: 9 },
  ])
  rows.push([
    { t: '출장지', head: true, colspan: 2 },
    { t: s.trip.dest || '', colspan: 9 },
  ])
  rows.push([
    { t: '출장목적', head: true, colspan: 2 },
    { t: s.trip.purpose || '', colspan: 9, align: AL.just },
  ])

  /* 3. 여비 항목 머리 */
  rows.push([
    label('구 분', 3), { t: '지급일수', head: true, colspan: 2 },
    { t: '단가', head: true, colspan: 2 }, { t: '청구액', head: true, colspan: 2 },
    { t: '비고', head: true, colspan: 3 },
  ])

  rows.push(fixedRow('숙박비 ⒜', allow.lodgeNights, '박', c.lodgeShown, c.lodge, lodgeNoteOf(allow, c), allow.lodgeCard, allow.lodgeRatio))
  rows.push(fixedRow('식 비 ⒝', allow.mealDays, '일', c.mealShown, c.meal, allow.mealNote, allow.mealCard, c.mealPlan.ratio, c.mealPlan))
  rows.push(fixedRow('일 비 ⒞', allow.dailyDays, '일', c.dailyShown, c.daily, allow.dailyNote, allow.dailyCard, c.dailyPlan.ratio, c.dailyPlan))

  /* 4. 운임 ⒟ : 일자 교통편 출발지 도착지 등급 금액 비고 */
  const legs = c.legs || []
  rows.push([
    { t: '운 임\n⒟', head: true, rowspan: legs.length + 2 },
    { t: '일 자', head: true, colspan: 2 },
    { t: '교통편', head: true, colspan: 2 },
    { t: '출발지', head: true, colspan: 2 },
    { t: '도착지', head: true },
    { t: '등급', head: true },
    { t: '금 액', head: true, colspan: 2 },
    { t: '비고', head: true },
  ])
  if (legs.length) {
    legs.forEach(function (g) {
      rows.push([
        { t: kDate(g.date), colspan: 2 },
        { t: g.mode || '', colspan: 2 },
        { t: g.from || '', colspan: 2 },
        { t: g.to || '' },
        { t: g.grade || '' },
        { t: won(g.amount) + '원', colspan: 2, align: AL.right },
        { t: g.note || '' },
      ])
    })
  } else {
    rows.push([
      { t: '-', colspan: 2 }, { t: '-', colspan: 2 }, { t: '-', colspan: 2 },
      { t: '-' }, { t: '-' }, { t: '-', colspan: 2, align: AL.right }, { t: '' },
    ])
  }
  rows.push([
    { t: '합 계', head: true, colspan: 2 },
    { t: '', colspan: 6 },
    { t: won(c.transport) + '원', head: true, colspan: 2, align: AL.right },
    { t: '' },
  ])

  /* 5. 여비지급액 ⒠ */
  rows.push([
    { t: '여비지급액\n⒠ = ⒜+⒝+⒞+⒟', head: true, colspan: 3, rowspan: 3 },
    { t: won(c.gross) + '원', colspan: 5, rowspan: 3, align: AL.center },
    { t: '청구액', head: true, rowspan: 3 },
    { t: '법인카드', head: true, colspan: 2 },
    { t: c.cardClaim > 0 ? won(c.cardClaim) : '', align: AL.center },
  ])
  rows.push([
    { t: '개 인', head: true, colspan: 2 },
    { t: won(c.personal), align: AL.center },
  ])
  rows.push([
    { t: '합 계', head: true, colspan: 2 },
    { t: won(c.total), align: AL.center },
  ])

  /* 6. 근거 문구 · 신청인 */
  const foot =
    '\u300c공무원여비규정\u300d제16조 제1항 및 제2항의 규정에 의하여 관계서류를 첨부하여 위와 같이 여비의 정산을 신청합니다.\n\n' +
    kDateLong(basic.applyDate) + '\n\n' +
    '신 청 인   직급(직위) ' + (basic.rank || '') + '   성 명 ' + (basic.name || '') + ' (인)'
  rows.push([{ t: foot, colspan: 12, align: AL.center }])

  let b = ''
  b += p('')
  b += p('[별지 제3호서식]', CH.body, AL.just)
  b += p('')
  b += tbl(rows, W12, 1)

  /* ---------- 여비 내역 서술 ---------- */
  b += p('')
  b += p('\u25cb 여비 내역', CH.h2, AL.head)
  detailLines(s, c).forEach(function (t) {
    b += p('- ' + t, CH.body, AL.just)
  })

  const atts = (s.receipts || []).length
  b += p('')
  b += p('붙임  ' + (atts ? '신용카드 매출전표 등 증빙자료 ' + atts + '부.' : '관계 증빙서류 1부.'), CH.body, AL.just)

  b += imagePages(prep, '○ 증빙자료 (첨부 영수증)')
  return { title: '여비정산 신청서', body: b, bins: (prep && prep.bins) || [] }
}

function kDateLong(v) {
  const t = String(v || '').slice(0, 10)
  if (t.length !== 10) return t
  return Number(t.slice(0, 4)) + '년 ' + Number(t.slice(5, 7)) + '월 ' + Number(t.slice(8, 10)) + '일'
}

/* 여비 내역 서술 : 숙박비: 680,000원(85,000원×8박) 형태 */
function detailLines(s, c) {
  const allow = s.allow || {}
  const out = []

  function line(name, rate, cnt, unit, ratio, raw, card, note, plan) {
    if (num(cnt) <= 0) return
    const r = String(ratio || '1/1')
    const mixed = !!(plan && plan.mixed)
    let t = name + ': ' + won(raw) + '원(' + (mixed
      ? planFormula(rate, cnt, unit, plan, '×')
      : won(rate) + '원×' + num(cnt) + unit + (r !== '1/1' ? '×' + r : '')) + ')'
    const why = []
    if (mixed) {
      /* 날마다 다른 경우 : 감액한 날과 사유를 날짜순으로 */
      plan.groups.forEach(function (g) {
        if (g.ratio === '1/1') return
        const w = whyOf(kindOf(name), g.ratio, note, g.why)
        why.push(dayLabel(g.days) + ' ' + g.ratio + (w ? ' ' + w : ''))
      })
    } else if (r !== '1/1' && whyOf(kindOf(name), r, note, plan && plan.why)) why.push(whyOf(kindOf(name), r, note, plan && plan.why))
    if (card) why.push('법인카드 일괄결제로 청구액 0원')
    if (String(note || '').trim()) why.push(String(note).trim())
    if (why.length) t += '  \u203b ' + why.join(' / ')
    out.push(t)
  }

  line('숙박비', c.lodgeUnit, allow.lodgeNights, '박', allow.lodgeRatio, c.lodgeRaw, allow.lodgeCard, lodgeNoteOf(allow, c))
  line('식비', allow.mealRate, allow.mealDays, '일', c.mealPlan.ratio, c.mealRaw, allow.mealCard, allow.mealNote, c.mealPlan)
  line('일비', allow.dailyRate, allow.dailyDays, '일', c.dailyPlan.ratio, c.dailyRaw, allow.dailyCard, allow.dailyNote, c.dailyPlan)

  if (c.showCar) {
    out.push('운임(차량): ' + won(c.carTotal) + '원 = 연료비 ' + won(c.fuel) + '원 + 통행료 ' +
      won(c.toll) + '원 + 주차료 ' + won(c.parking) + '원  \u203b 별지 운임비 산출내역 참조')
  }
  (c.fareRows || []).forEach(function (r) {
    const seg = [r.from, r.to].filter(Boolean).join('→')
    out.push('운임(' + (r.mode || s.trip.transport || '') + '): ' + won(r.amount) + '원' +
      (seg ? ' (' + seg + (r.grade ? ' ' + r.grade : '') + ')' : '') +
      (r.card ? '  \u203b 법인카드 일괄결제' : ''))
  })
  if (num(c.etc) > 0) {
    out.push('기타: ' + won(c.etc) + '원' + (allow.etcNote ? ' (' + allow.etcNote + ')' : ''))
  }
  if (num(c.prepaid) > 0) out.push('선지급액 ' + won(c.prepaid) + '원 차감')
  if (!out.length) out.push('해당 없음')
  return out
}

/* 사용자 양식(별지 제3호서식) 틀에 채울 값 */
export function settleModel(s) {
  const c = compute(s)
  const allow = s.allow || {}
  const basic = s.basic || {}

  function remark(note, card, ratio, kind, plan) {
    const out = []
    if (card) out.push('법인카드 일괄결제')
    planRemarks(kind, plan, ratio, note, allow.appliedRateCol).forEach(function (t) { out.push(t) })
    if (String(note || '').trim()) out.push(String(note).trim())
    return out
  }
  function fixed(days, unit, rate, claim, note, card, ratio, kind, plan) {
    const has = num(days) > 0
    return {
      days: has ? daysText(days, unit) : '-',
      unit: has ? won(rate) + '원' : '-',
      claim: has ? won(claim) + '원' : '-',
      remark: remark(note, card, ratio, kind, plan),
    }
  }
  const legs = (c.legs || []).map(function (g) {
    return {
      date: kDate(g.date), mode: g.mode || '', from: g.from || '', to: g.to || '',
      grade: g.grade || '', amount: won(g.amount) + '원', note: g.note || '',
    }
  })
  const d = String(basic.applyDate || '').slice(0, 10)
  const dateLong = d.length === 10
    ? Number(d.slice(0, 4)) + '년  ' + Number(d.slice(5, 7)) + '월  ' + Number(d.slice(8, 10)) + '일'
    : d
  return {
    org: basic.org || '', dept: basic.dept || '', rank: basic.rank || '', name: basic.name || '',
    period: periodText(s), dest: s.trip.dest || '', purpose: s.trip.purpose || '',
    fixed: [
      fixed(allow.lodgeNights, '박', c.lodgeShown, c.lodge, lodgeNoteOf(allow, c), allow.lodgeCard, allow.lodgeRatio, 'lodge'),
      fixed(allow.mealDays, '일', c.mealShown, c.meal, allow.mealNote, allow.mealCard, c.mealPlan.ratio, 'meal', c.mealPlan),
      fixed(allow.dailyDays, '일', c.dailyShown, c.daily, allow.dailyNote, allow.dailyCard, c.dailyPlan.ratio, 'daily', c.dailyPlan),
    ],
    legs: legs,
    transport: won(c.transport) + '원',
    gross: won(c.gross) + '원',
    card: c.cardClaim > 0 ? won(c.cardClaim) : '',
    personal: won(c.personal),
    total: won(c.total),
    dateLong: dateLong,
    detail: detailLines(s, c),
  }
}

/* ============================================================
   2. 관외출장 운임비 산출내역
   ============================================================ */

export function docFare(s, prep) {
  const c = compute(s)
  const car = s.car || {}
  const m = transportMeta(s.trip.transport)
  const tollItems = (car.tollItems || []).filter(function (x) { return x && num(x.amount) })
  const parkItems = (car.parkItems || []).filter(function (x) { return x && num(x.amount) })
  let b = ''
  b += p('')

  const head = [
    [label('성명'), cell(s.basic.name || ''), label('소속'), cell(s.basic.dept || s.basic.org || '')],
    [label('출장일'), { t: periodText(s), colspan: 3, align: AL.center }],
    [label('출장지'), { t: (s.trip.origin || '') + ' → ' + (s.trip.dest || ''), colspan: 3, align: AL.center }],
    [label('교통수단'), cell(s.trip.transport || ''), label('왕복 여부'), cell(s.trip.roundTrip ? '왕복' : '편도')],
  ]
  if (c.showCar) {
    head.push([label('기준일'), { t: kDate(car.baseDate || s.basic.applyDate) + '  (유가 · 연비 적용 기준)', colspan: 3, align: AL.center }])
  }
  b += tbl(head, W4, 1)

  let tn = 2

  /* ---------- 차량 : 연료비 산출 ---------- */
  if (c.showCar) {
    b += p('')
    b += p('○ 차량 운임비 산출내역', CH.h2, AL.head)
    const calcTxt = car.mode === 'unit'
      ? '거리×왕복×km단가\n=' + num(car.distance) + '×' + (s.trip.roundTrip ? 2 : 1) + '×' + won(car.unitRate)
      : '거리×유가÷연비\n=' + num(car.distance) + (s.trip.roundTrip ? '×2' : '') + '×' + won(car.fuelPrice) + '\n÷' + num(car.efficiency)
    b += tbl([
      [
        label('출장지'), label('거리(km)\n(A)'), label('왕복\n(B)'), label('차종(유종*)'),
        label('유가(원/L)\n(C)'), label('연비\n(D)'),
        label(car.mode === 'unit' ? '운임 계산법\nE=A×B×단가' : '연료비 계산법\nE=A×B×C÷D'),
        label('연료비\n(E)'), label('통행료\n(F)'), label('주차료\n(G)'),
        label('운임비\n(E+F+G)'), label('운전자'),
      ],
      [
        { t: '기준일: ' + kDate(car.baseDate || s.basic.applyDate), colspan: 12, align: AL.just },
      ],
      [
        cell(s.trip.dest || ''),
        money(String(num(car.distance))),
        cell(s.trip.roundTrip ? '왕복' : '-'),
        cell((car.carType || '승용차') + (car.fuelType ? '\n(' + car.fuelType + ')' : '')),
        money(car.mode === 'unit' ? won(car.unitRate) + '/km' : String(num(car.fuelPrice))),
        money(car.mode === 'unit' ? '-' : String(num(car.efficiency))),
        { t: calcTxt, align: AL.just },
        money(won(c.fuel)),
        money(c.toll ? won(c.toll) : '-'),
        money(c.parking ? won(c.parking) : '-'),
        { t: won(c.carTotal), head: true, align: AL.right },
        cell(car.driver || s.basic.name || ''),
      ],
    ], [5200, 2900, 2200, 4200, 3600, 2600, 6400, 3400, 3000, 3000, 3500, 2520], tn++)

    b += p('* 유종: 휘발유, 경유, LPG, 하이브리드, 플러그인 하이브리드, 전기, 수소', CH.body, AL.just)

    b += p('')
    b += p('○ 연료비 계산식', CH.h2, AL.head)
    const basis = car.mode === 'unit'
      ? '연료비 = 총 운행거리 × km당 단가\n       = ' + c.dist + 'km × ' + won(car.unitRate) + '원/km = ' + won(c.fuel) + '원'
      : '연료비 = 거리(A) × 왕복(B) × 유가(C) ÷ 연비(D)\n       = ' + num(car.distance) + 'km × ' + (s.trip.roundTrip ? 2 : 1) +
        ' × ' + won(car.fuelPrice) + '원 ÷ ' + num(car.efficiency) + ' = ' + won(c.fuel) + '원  (10원 단위 절사)'
    b += p(basis, CH.body, AL.just)

    const srcText = car.distSource === 'api'
      ? '지도 경로 조회(자동)'
      : car.distSource === 'saved'
        ? '저장된 경로 거리 적용'
        : car.distSource === 'estimate'
          ? '지역 좌표표 기반 자동 산출'
          : '직접 입력'
    b += p('거리 산정 : ' + (s.trip.origin || '') + ' → ' + (s.trip.dest || '') +
      ' · 편도 ' + num(car.distance) + 'km · 총 ' + c.dist + 'km (' + srcText + ')', CH.body, AL.just)

    if (tollItems.length || parkItems.length) {
      b += p('')
      b += p('○ 통행료 · 주차료 세부내역 (영수증 기준)', CH.h2, AL.head)
      const rows = [[label('구분'), label('내역'), label('금액(원)')]]
      tollItems.forEach(function (x) {
        rows.push([cell('통행료'), left(x.label || '-'), money(won(x.amount))])
      })
      parkItems.forEach(function (x) {
        rows.push([cell('주차료'), left(x.label || '-'), money(won(x.amount))])
      })
      rows.push([label('합계'), { t: '', head: true }, { t: won(c.toll + c.parking), head: true, align: AL.right }])
      b += tbl(rows, [6600, 24660, 11260], tn++)
    } else if (c.toll || c.parking) {
      b += p('통행료 ' + won(c.toll) + '원, 주차료 ' + won(c.parking) + '원은 첨부 영수증에 따름.', CH.body, AL.just)
    }

    if (car.driver) {
      b += p('')
      b += p('운전자 : ' + car.driver, CH.body, AL.just)
    }
  }

  /* ---------- 대중교통 · 기타 : 영수증 운임 ---------- */
  if (c.showFare) {
    b += p('')
    b += p('○ ' + (s.trip.transport || '대중교통') + ' 운임 산출내역', CH.h2, AL.head)
    const rows = [[
      label('일자'), label('교통편'), label('출발지'), label('도착지'),
      label('등급'), label('금액(원)'), label('비고'),
    ]]
    if (c.fareRows.length) {
      c.fareRows.forEach(function (r) {
        rows.push([
          cell(kDate(r.date) || '-'),
          cell(r.mode || s.trip.transport || ''),
          cell(r.from || (r.label || '-')),
          cell(r.to || '-'),
          cell(r.grade || '-'),
          money(won(r.amount)),
          cell(r.note || (r.card ? '법인카드' : '')),
        ])
      })
    } else {
      rows.push([
        cell('-'), cell(s.trip.transport || ''),
        cell(s.trip.origin || '-'), cell(s.trip.dest || '-'), cell('-'),
        money(won(c.publicFare)), cell(s.fare.fareNote || ''),
      ])
    }
    rows.push([
      label('합계'), { t: '', head: true }, { t: '', head: true }, { t: '', head: true }, { t: '', head: true },
      { t: won(c.publicFare + c.publicFareCard), head: true, align: AL.right },
      { t: '', head: true },
    ])
    b += tbl(rows, [5600, 6600, 6600, 6600, 3800, 6600, 6720], tn++)

    if (String(s.fare.fareNote || '').trim()) {
      b += p('')
      b += p('산출 근거 : ' + s.fare.fareNote, CH.body, AL.just)
    }
    b += p('위 금액은 첨부한 승차권 · 영수증 금액에 따름.', CH.body, AL.just)
  }

  /* ---------- 합산 ---------- */
  if (c.showCar && c.showFare) {
    b += p('')
    b += p('○ 운임 합계', CH.h2, AL.head)
    b += tbl([
      [label('구분'), label('금액(원)')],
      [cell('차량 운임비'), money(won(c.carTotal))],
      [cell((s.trip.transport || '') + ' 운임'), money(won(c.publicFare))],
      [label('합계'), { t: won(c.transport), head: true, align: AL.right }],
    ], [21260, 21260], tn++)
  }

  b += p('')
  b += p('붙임  영수증 1부.', CH.body, AL.just)
  b += p('')
  b += p('위와 같이 관외출장 운임비를 산출하였습니다.', CH.body, AL.center)
  b += p('')
  b += p(kDate(s.basic.applyDate), CH.body, AL.center)
  b += p('작성자 : ' + (s.basic.name || '') + '  (인)', CH.body, AL.right)
  b += imagePages(prep, '○ 운임 증빙 (영수증)')
  return { title: '관외출장 운임비 산출내역', body: b, bins: (prep && prep.bins) || [] }
}

/* ============================================================
   3. 출장보고서
   ============================================================ */

export function docReport(s, prep) {
  /* 나이스 출장보고서 출력물과 같은 구성 : 출장지 · 출장기간 / 1. 출장목적 / 2. 출장내용(가~라) */
  const n = neisReport(s)
  let b = ''
  b += p('')
  b += tbl([[
    label('출장지'), cell(n.place), label('출장기간'),
    cell(n.periodFrom ? n.periodFrom + '부터 (' + n.days + '일간)' + (n.periodTo && n.days > 1 ? ' ' + n.periodTo + '까지' : '') : ''),
  ]], W4, 1)
  b += p('')
  b += pRuns([['1. 출장목적 : ', CH.h2], [n.purpose, CH.rep]], AL.head)
  b += p('2. 출장내용', CH.h2, AL.head)
  /* 가 ~ 라 : 머리(가. 일 시 :)는 굵게, 내용은 보통. 주요 내용 항목은 한 칸 더 들여 쓴다. */
  for (let i = 0; i < n.lines.length; i++) {
    const L = n.lines[i]
    b += pRuns([[' ' + L.head + (L.value ? ' ' : ''), CH.repB], [L.value, CH.rep]], AL.left)
    for (let k = 0; k < L.below.length; k++) b += p(L.below[k] ? ' ' + L.below[k] : '', CH.rep, AL.left)
  }
  b += p('')
  b += p('')
  b += p('위와 같이 보고합니다.', CH.rep, AL.center)
  b += p('')
  b += p(n.reportDate, CH.rep, AL.center)
  b += p('')
  /* 출장자 : 같이 간 사람은 아래 줄에 이어서 (직 · 성명 줄 맞춤) */
  const tv = n.travelers && n.travelers.length ? n.travelers : [{ rank: n.rank, name: n.name }]
  if (tv.length === 1) {
    b += p('출장자 직 ' + tv[0].rank + '    성명 ' + tv[0].name, CH.rep, AL.center)
  } else {
    const len = function (k) { return Math.max.apply(null, tv.map(function (x) { return String(x[k] || '').length })) }
    const wRank = Math.max(3600, len('rank') * 1250 + 900)
    const wName = Math.max(3600, len('name') * 1250 + 900)
    b += tbl(tv.map(function (x, i) {
      return [
        { t: i === 0 ? '출장자' : '', ch: CH.rep, align: AL.right },
        { t: '직', ch: CH.rep, align: AL.center },
        { t: x.rank, ch: CH.rep, align: AL.left },
        { t: '성명', ch: CH.rep, align: AL.center },
        { t: x.name, ch: CH.rep, align: AL.left },
      ]
    }), [4200, 1700, wRank, 2900, wName], 2, { plain: true })
  }
  return { title: '출장보고서', body: b, bins: [] }
}

/* ============================================================
   build + download
   ============================================================ */

function safe(v) {
  return String(v || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)
}

export function baseName(s) {
  const d = String(s.basic.applyDate || '').replace(/-/g, '')
  const title = String((s.trip && s.trip.title) || '').trim().slice(0, 20).trim()
  return safe((s.basic.name || '출장자') + '_' + d + (title ? '_' + title : ''))
}

export function download(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(function () { URL.revokeObjectURL(url) }, 2000)
}

export async function makeOne(kind, s, prep) {
  /* 여비정산 신청서 : 사용자 양식(별지 제3호서식) 틀에 값만 채운다 */
  if (kind === 'settlement') {
    const f = await buildSettleForm(s, settleModel(s))
    return {
      blob: f.blob,
      filename: '여비정산 신청서(' + baseName(s) + ').hwpx',
      imageCount: f.imageCount,
      skipped: f.skipped || [],
    }
  }
  /* 관외출장 운임비 산출내역 : 차량 이용이면 사용자 양식 틀에 값만 채운다 */
  if (kind === 'fare' && compute(s).showCar) {
    const f = await buildFareForm(s)
    return {
      blob: f.blob,
      filename: '관외출장 운임비 산출내역(' + baseName(s) + ').hwpx',
      imageCount: f.imageCount,
      skipped: f.skipped || [],
    }
  }
  const map = { settlement: docSettlement, fare: docFare, report: docReport }
  const fn = map[kind]
  const useImg = s.opt && s.opt.embedReceipts === false ? false : true
  const prepared = useImg ? (prep || prepareImages(s)) : { bins: [], skipped: [] }
  const d = fn(s, prepared)
  const blob = await buildHwpx(d.title, d.body, d.bins)
  return {
    blob: blob,
    filename: d.title + '(' + baseName(s) + ').hwpx',
    imageCount: (d.bins || []).length,
    skipped: prepared.skipped || [],
  }
}

export async function downloadOne(kind, s) {
  const r = await makeOne(kind, s)
  download(r.blob, r.filename)
  return r
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',')
  if (parts.length < 2) return null
  const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream'
  const bin = atob(parts[1])
  const buf = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
  return new Blob([buf], { type: mime })
}

export async function downloadBundle(s, opts) {
  const o = opts || {}
  const zip = new JSZip()
  const kinds = ['settlement', 'fare', 'report']
  void compute(s)

  const useImg = s.opt && s.opt.embedReceipts === false ? false : true
  const prep = useImg ? prepareImages(s) : { bins: [], skipped: [] }
  for (let i = 0; i < kinds.length; i++) {
    const r = await makeOne(kinds[i], s, prep)
    zip.file(r.filename, r.blob)
  }

  const list = s.receipts || []
  if (list.length) {
    const f = zip.folder('증빙자료')
    let idx = 1
    for (let i = 0; i < list.length; i++) {
      const r = list[i]
      const blob = dataUrlToBlob(r.data)
      if (blob) {
        const ext = (r.name.match(/\.[a-zA-Z0-9]+$/) || [''])[0]
        f.file(String(idx).padStart(2, '0') + '_' + safe(r.name.replace(/\.[a-zA-Z0-9]+$/, '')) + ext, blob)
        idx++
      }
    }
  }

  if (o.includeJson !== false) {
    const copy = JSON.parse(JSON.stringify(s))
    copy.receipts = (copy.receipts || []).map(function (r) {
      return { name: r.name, size: r.size, type: r.type }
    })
    if (copy.basic) copy.basic.sign = ''          /* 서명 그림은 묶음 파일의 데이터에 싣지 않는다 */
    zip.file('정산데이터.json', JSON.stringify(copy, null, 2))
  }

  const blob = await zip.generateAsync({ type: 'blob' })
  download(blob, '출장정산_' + baseName(s) + '.zip')
  return { docs: kinds.length, images: prep.bins.length, skipped: prep.skipped.length }
}

/* 인쇄용 보고서 : 비어 있는 항목은 빼고 번호를 다시 매긴다 */
function reportSections(s) {
  const r = s.report || {}
  const list = [
    ['출장 개요', s.trip.detail || s.trip.purpose],
    ['주요 추진 내용', r.main],
    ['결과 및 시사점', r.result],
    ['향후 조치사항', r.followup],
    ['참고자료 요약', r.refs],
  ]
  return list.filter(function (x) { return String(x[1] || '').trim() })
}

/* ---------- printable HTML (PDF fallback, embeds receipt images) ---------- */

export function openPrintView(s) {
  const c = compute(s)
  const esc2 = function (v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  }
  const nl = function (v) { return esc2(v).replace(/\n/g, '<br>') }
  const imgs = (s.receipts || [])
    .filter(function (r) { return String(r.type || '').indexOf('image') === 0 && r.data })
    .map(function (r, i) {
      return '<figure><img src="' + r.data + '"><figcaption>[증빙 ' + (i + 1) + '] ' +
        esc2(r.name) + '</figcaption></figure>'
    })
    .join('')

  const allow = s.allow || {}
  function fixed(name, days, unit, rate, ratio, claim, card, note, plan) {
    const has = num(days) > 0
    const rk = []
    if (card) rk.push('법인카드 일괄결제')
    planRemarks(kindOf(name), plan, ratio, note, false).forEach(function (t) { rk.push(t) })
    if (String(note || '').trim()) rk.push(String(note).trim())
    return '<tr><th>' + name + '</th><td class="c">' + (has ? num(days) + unit : '-') +
      '</td><td class="n">' + (has ? won(rate) + '원' : '-') +
      '</td><td class="n">' + (has ? won(claim) + '원' : '-') +
      '</td><td>' + esc2(rk.join(' / ')) + '</td></tr>'
  }
  const rows =
    '<tr><th>구 분</th><th>지급일수</th><th>단가</th><th>청구액</th><th>비고</th></tr>' +
    fixed('숙박비 ⒜', allow.lodgeNights, '박', c.lodgeShown, allow.lodgeRatio, c.lodge, allow.lodgeCard, lodgeNoteOf(allow, c)) +
    fixed('식 비 ⒝', allow.mealDays, '일', c.mealShown, c.mealPlan.ratio, c.meal, allow.mealCard, allow.mealNote, c.mealPlan) +
    fixed('일 비 ⒞', allow.dailyDays, '일', c.dailyShown, c.dailyPlan.ratio, c.daily, allow.dailyCard, allow.dailyNote, c.dailyPlan) +
    '<tr><th>운 임 ⒟</th><td class="c">-</td><td class="n">-</td><td class="n">' + won(c.transport) +
    '원</td><td>별지 산출내역</td></tr>' +
    (num(c.etc) > 0 ? '<tr><th>기 타</th><td class="c">-</td><td class="n">-</td><td class="n">' +
      won(c.etc) + '원</td><td>' + esc2(allow.etcNote || '') + '</td></tr>' : '')

  const legRows = (c.legs || []).map(function (g) {
    return '<tr><td class="c">' + esc2(kDate(g.date)) + '</td><td class="c">' + esc2(g.mode) +
      '</td><td class="c">' + esc2(g.from) + '</td><td class="c">' + esc2(g.to) +
      '</td><td class="c">' + esc2(g.grade) + '</td><td class="n">' + won(g.amount) +
      '원</td><td>' + esc2(g.note) + '</td></tr>'
  }).join('')

  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8">' +
    '<title>출장정산 ' + esc2(s.basic.name) + (s.trip.title ? ' · ' + esc2(s.trip.title) : '') + '</title><style>' +
    '@page{size:A4;margin:18mm 16mm}' +
    'body{font-family:Pretendard,-apple-system,"Malgun Gothic",sans-serif;color:#111;font-size:11pt;line-height:1.6}' +
    'h1{font-size:17pt;text-align:center;margin:0 0 14px;letter-spacing:-.5px}' +
    'h2{font-size:12pt;margin:18px 0 7px;padding-bottom:4px;border-bottom:1px solid #111}' +
    'table{width:100%;border-collapse:collapse;margin:6px 0}' +
    'th,td{border:1px solid #333;padding:6px 8px;font-size:10.5pt;vertical-align:middle}' +
    'th{background:#f0f0f0;font-weight:700;width:22%;text-align:center}' +
    'td.n{text-align:right;font-variant-numeric:tabular-nums}' +
    'td.c{text-align:center}' +
    'table.w5 th{width:auto}table.w5 th:first-child{width:18%}' +
    'table.w7 th{width:auto}' +
    '.sum th,.sum td{background:#eaeaea;font-weight:700}' +
    'figure{margin:10px 0;page-break-inside:avoid}' +
    'figure img{max-width:100%;border:1px solid #bbb}' +
    'figcaption{font-size:9pt;color:#555;margin-top:3px}' +
    '.sign{text-align:right;margin-top:22px}' +
    '.page{page-break-before:always}' +
    '</style></head><body>' +
    '<div style="font-size:9.5pt;color:#444">[별지 제3호서식]</div>' +
    '<h1>여비정산 신청서</h1>' +
    '<table><tr><th>소 속</th><td>' + esc2(s.basic.org) + '</td><th>팀 명</th><td>' + esc2(s.basic.dept) + '</td></tr>' +
    '<tr><th>직급(직위)</th><td>' + esc2(s.basic.rank) + '</td><th>성 명</th><td>' + esc2(s.basic.name) + '</td></tr>' +
    '<tr><th>출장기간</th><td colspan="3">' + esc2(periodText(s)) + '</td></tr>' +
    '<tr><th>출장지</th><td colspan="3">' + esc2(s.trip.dest) + '</td></tr>' +
    '<tr><th>출장목적</th><td colspan="3">' + nl(s.trip.purpose) + '</td></tr></table>' +
    '<h2>여비 정산 내역</h2><table class="w5">' + rows +
    '<tr class="sum"><th>여비지급액 ⒠</th><td class="c">-</td><td class="n">-</td><td class="n">' +
    won(c.gross) + '원</td><td>⒜+⒝+⒞+⒟</td></tr>' +
    '<tr><th>법인카드</th><td class="c">-</td><td class="n">-</td><td class="n">' +
    (c.cardClaim ? won(c.cardClaim) + '원' : '-') + '</td><td></td></tr>' +
    '<tr><th>개 인</th><td class="c">-</td><td class="n">-</td><td class="n">' + won(c.personal) + '원</td><td></td></tr>' +
    '<tr class="sum"><th>합 계</th><td class="c">-</td><td class="n">-</td><td class="n">' +
    won(c.total) + '원</td><td></td></tr></table>' +
    '<h2>운임 ⒟ 내역</h2><table class="w7">' +
    '<tr><th>일자</th><th>교통편</th><th>출발지</th><th>도착지</th><th>등급</th><th>금액</th><th>비고</th></tr>' +
    (legRows || '<tr><td class="c" colspan="7">-</td></tr>') +
    '<tr class="sum"><td colspan="5">합 계</td><td class="n">' + won(c.transport) + '원</td><td></td></tr></table>' +
    '<h2>관외출장 운임비 산출내역</h2>' +
    '<table><tr><th>교통수단</th><td>' + esc2(s.trip.transport) + '</td><th>왕복 여부</th><td>' +
    (s.trip.roundTrip ? '왕복' : '편도') + '</td></tr></table>' +
    (c.showCar
      ? '<table>' +
        '<tr><th>총 운행거리</th><td class="n">' + c.dist + ' km</td><th>유류비</th><td class="n">' + won(c.fuel) + '</td></tr>' +
        '<tr><th>통행료</th><td class="n">' + won(c.toll) + '</td><th>주차료</th><td class="n">' + won(c.parking) + '</td></tr>' +
        '<tr class="sum"><th>차량 운임 합계</th><td class="n" colspan="3">' + won(c.carTotal) + '원</td></tr></table>'
      : '') +
    (c.showFare
      ? '<table><tr><th style="width:34%">내역 · 구간</th><th style="width:18%">단가</th><th style="width:14%">수량</th><th style="width:18%">금액</th></tr>' +
        (c.fareRows.length
          ? c.fareRows.map(function (r) {
              return '<tr><td>' + esc2(r.label) + '</td><td class="n">' + (r.unit > 0 ? won(r.unit) : '-') +
                '</td><td class="n">' + (r.unit > 0 ? r.qty : '-') + '</td><td class="n">' + won(r.amount) + '</td></tr>'
            }).join('')
          : '<tr><td>' + esc2(s.fare.fareNote || '운임 총액') + '</td><td class="n">-</td><td class="n">-</td><td class="n">' +
            won(c.publicFare) + '</td></tr>') +
        '<tr class="sum"><td>' + esc2(s.trip.transport) + ' 운임 합계</td><td class="n" colspan="3">' +
        won(c.publicFare) + '원</td></tr></table>'
      : '') +
    '<div style="margin-top:14px;font-size:10.5pt">「공무원여비규정」제16조 제1항 및 제2항의 규정에 의하여 관계서류를 첨부하여 위와 같이 여비의 정산을 신청합니다.</div>' +
    '<div style="text-align:center;margin-top:14px">' + esc2(kDateLong(s.basic.applyDate)) + '</div>' +
    '<div class="sign">신 청 인  직급(직위) ' + esc2(s.basic.rank) + '  성 명 ' + esc2(s.basic.name) +
      ' <span style="position:relative;display:inline-block">(인)' +
      (s.basic.sign ? '<img src="' + s.basic.sign + '" alt="" style="position:absolute;left:50%;top:50%;transform:translate(-45%,-50%);height:11mm;max-width:none">' : '') +
      '</span></div>' +
    '<div class="page"></div><h1>출장보고서</h1>' +
    '<table><tr><th>출장자</th><td>' + esc2(s.basic.name) + '</td><th>동행자</th><td>' + esc2(companionText(s)) + '</td></tr>' +
    '<tr><th>출장기간</th><td colspan="3">' + esc2(periodText(s)) + '</td></tr>' +
    '<tr><th>출장장소</th><td colspan="3">' + esc2(s.trip.dest) + '</td></tr></table>' +
    reportSections(s).map(function (sec, i) {
      return '<h2>' + (i + 1) + '. ' + sec[0] + '</h2><div>' + nl(sec[1]) + '</div>'
    }).join('') +
    (imgs ? '<div class="page"></div><h1>증빙자료</h1>' + imgs : '') +
    '</body></html>'

  const w = window.open('', '_blank')
  if (!w) throw new Error('팝업이 차단되었습니다. 팝업 허용 후 다시 시도하세요.')
  w.document.open()
  w.document.write(html)
  w.document.close()
  return true
}
