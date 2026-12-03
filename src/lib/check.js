/* ------------------------------------------------------------
   check.js · 문서 생성 전 점검
   빠진 값 · 앞뒤가 맞지 않는 값 · 실수하기 쉬운 값을 모아 알려 준다.
   level : err(이대로 내면 잘못된 문서) · warn(확인 권장) · info(참고)
   step  : 고치러 이동할 단계 번호 (App.jsx 의 STEPS 순서)
   ------------------------------------------------------------ */

import { num, dateOnly, won, compute, ratioOdd } from './calc.js'
import { estimateDistance } from './auto.js'
import { autoDays } from './auto.js'

export const STEP = { basic: 0, trip: 1, car: 2, allow: 3, receipt: 4, report: 5, out: 6 }

function daysBetween(a, b) {
  const x = new Date(a + 'T00:00:00')
  const y = new Date(b + 'T00:00:00')
  if (isNaN(x.getTime()) || isNaN(y.getTime())) return null
  return Math.round((y - x) / 86400000)
}

export function checkState(s, c0) {
  const c = c0 || compute(s)
  const out = []
  const add = function (level, step, msg) { out.push({ level: level, step: step, msg: msg }) }
  const b = s.basic || {}
  const t = s.trip || {}
  const car = s.car || {}
  const al = s.allow || {}

  /* ----- 기본정보 ----- */
  if (!String(b.name || '').trim()) add('err', STEP.basic, '출장자 성명이 비어 있습니다.')
  if (!String(b.org || '').trim()) add('err', STEP.basic, '소속이 비어 있습니다. (신청서 소속 칸)')
  if (!String(b.dept || '').trim()) add('warn', STEP.basic, '팀 명이 비어 있습니다. (신청서 팀 명 칸)')
  if (!String(b.rank || '').trim()) add('warn', STEP.basic, '직급(직위)이 비어 있습니다.')

  /* ----- 출장정보 ----- */
  const d1 = dateOnly(t.startAt)
  const d2 = dateOnly(t.endAt) || d1
  if (!d1) add('err', STEP.trip, '출발 일시가 비어 있습니다.')
  if (d1 && t.endAt && String(t.endAt) < String(t.startAt)) {
    add('err', STEP.trip, '도착 일시가 출발 일시보다 앞섭니다. 날짜를 확인하세요.')
  }
  if (d1 && !String(t.startAt).slice(11, 16)) add('warn', STEP.trip, '출발 시각이 없습니다. 신청서 일시 칸에 시각이 빠집니다.')
  if (!String(t.dest || '').trim()) add('err', STEP.trip, '목적지(출장지)가 비어 있습니다.')
  if (!String(t.origin || '').trim()) add('warn', STEP.trip, '출발지가 비어 있습니다.')
  if (!String(t.purpose || '').trim()) add('err', STEP.trip, '출장 목적이 비어 있습니다. (신청서 · 나이스 보고서에 들어갑니다)')
  if (t.area === '관내') {
    add('warn', STEP.trip, '구분이 "관내"입니다. 이 앱의 일비 · 식비 · 운임 산식은 관외출장 기준이니 기관 규정을 확인하세요.')
  }
  if (d1 && d2) {
    const gap = daysBetween(d1, d2)
    if (gap !== null && gap > 14) add('warn', STEP.trip, '출장 기간이 ' + (gap + 1) + '일입니다. 날짜가 맞는지 확인하세요.')
  }

  /* ----- 교통 · 운임 ----- */
  if (c.showCar) {
    const viaSet = String(car.via1 || car.via2 || '').trim() !== ''
    if (num(car.distance) <= 0) add('err', STEP.car, '편도 거리가 0km 입니다. 거리를 입력하세요.')
    else if (car.distSource === 'estimate') {
      add('warn', STEP.car, '거리 ' + num(car.distance) + 'km 는 좌표표 추정값입니다. 지도 확인 후 "이 경로 거리 저장"을 눌러 확정하세요.')
    } else if (num(car.distance) < 2 && !viaSet) {
      add('warn', STEP.car, '편도 거리가 ' + num(car.distance) + 'km 입니다. 캡처에서 잘못 읽은 값일 수 있으니 지도 화면의 총 거리와 대조하세요.')
    } else {
      const est = viaSet ? null : estimateDistance(s.trip.origin, s.trip.dest)
      if (est && est.km > 0 && (num(car.distance) < est.km * 0.4 || num(car.distance) > est.km * 2.5)) {
        add('warn', STEP.car, '편도 거리 ' + num(car.distance) + 'km 가 출발지–목적지 추정 거리(약 ' + Math.round(est.km) + 'km)와 크게 다릅니다. 지도 화면의 총 거리와 대조하세요.')
      }
    }
    if (car.distSource === 'ocr') {
      add('info', STEP.car, '거리 ' + num(car.distance) + 'km 는 캡처에서 자동 인식한 값입니다. 캡처 화면의 거리와 같은지 한 번 대조하세요.')
    }
    if (car.mode === 'unit') {
      if (num(car.unitRate) <= 0) add('err', STEP.car, 'km당 단가가 0원입니다.')
    } else {
      if (num(car.fuelPrice) <= 0) add('err', STEP.car, (car.fuelType === '전기' || car.fuelType === '수소' ? '충전 단가가 0원입니다. 전기 · 수소는 단가를 직접 입력하세요.' : '유가가 0원입니다.'))
      if (num(car.efficiency) <= 0) add('err', STEP.car, '연비가 0 입니다. 연료비가 0원으로 계산됩니다.')
      if (!car.baseDate) add('warn', STEP.car, '유가 기준일이 비어 있습니다.')
      else if (car.priceAsOf && !/^\d{4}-\d{2}-\d{2}/.test(String(car.priceAsOf))) {
        add('warn', STEP.car, '유가가 확인한 적 없는 참고값입니다. 오른쪽 날짜별 유가에 오피넷 캡처를 붙여넣으면 기준일(' + car.baseDate + ') 유가가 자동 입력됩니다.')
      }
      else if (car.priceAsOf && String(car.priceAsOf).slice(0, 10) !== String(car.baseDate).slice(0, 10)) {
        add('warn', STEP.car, '입력된 유가는 ' + car.priceAsOf + ' 값이고 유가 기준일은 ' + car.baseDate + ' 입니다. 오른쪽 날짜별 유가에 오피넷 캡처를 붙여넣으면 기준일 유가가 자동 입력됩니다.')
      }
      if (!(s.receipts || []).some(function (r) { return r.tag === 'fuel' })) {
        add('info', STEP.car, '유가(오피넷) 캡처가 없습니다. 산출내역 양식의 유가 칸이 비어 있게 됩니다.')
      }
    }
    if (!(s.receipts || []).some(function (r) { return r.tag === 'distance' })) {
      add('info', STEP.car, '거리(지도) 캡처가 없습니다. 산출내역 양식의 거리 칸이 비어 있게 됩니다.')
    }
    if (c.carTotal <= 0 && !car.card) add('warn', STEP.car, '차량 운임이 0원입니다.')
  }
  if (c.showFare) {
    const rows = c.fareRows || []
    if (!rows.length && num(s.fare && s.fare.publicFare) <= 0) {
      add('err', STEP.car, s.trip.transport + ' 운임을 입력하세요. (구간별 금액)')
    }
    rows.forEach(function (r, i) {
      if (r.amount <= 0) add('err', STEP.car, '운임 내역 ' + (i + 1) + '번 줄의 금액이 0원입니다. 영수증 금액을 입력하거나 줄을 지우세요.')
      else if (!r.from || !r.to) add('warn', STEP.car, '운임 내역 ' + (i + 1) + '번 줄의 출발지 또는 도착지가 비어 있습니다.')
    })
    if (t.roundTrip && rows.length === 1 && !c.showCar) {
      add('warn', STEP.car, '왕복인데 운임 내역이 1줄뿐입니다. 오는 편이 빠지지 않았는지 확인하세요.')
    }
  }

  /* ----- 여비 항목 ----- */
  const ad = autoDays(t.startAt, t.endAt)
  if (ad && al.autoDays === false) {
    if (num(al.dailyDays) !== ad.days || num(al.mealDays) !== ad.days || num(al.lodgeNights) !== ad.nights) {
      add('info', STEP.allow, '일수를 직접 고쳐 쓰는 중입니다. 출장 일정은 ' + ad.days + '일 · ' + ad.nights + '박 입니다.')
    }
  }
  if (num(al.lodgeNights) > 0 && num(al.lodgeActual) <= 0 && !al.lodgeCard) {
    add('info', STEP.allow, '숙박비는 상한액(' + won(al.lodgeRate) + '원)을 그대로 청구하는 설정입니다. 실제 숙박요금이 더 적으면 "숙박 실비"에 입력하세요.')
  }
  if (ad && ad.sameDay && al.mealRatio === '1/3') {
    add('info', STEP.allow, '당일 출장이라 식비를 1/3 으로 자동 적용했습니다. 기관 규정과 맞는지 확인하세요.')
  }
  /* 날마다 다르게 고른 경우에는 고른 값마다 본다 */
  const ratiosOf = function (plan, one) { return plan && plan.byDay ? plan.groups.map(function (g) { return g.ratio }) : [one] }
  ;[['lodge', '숙박비', [al.lodgeRatio], al.lodgeNights, '숙박 제공 시 미지급'],
    ['meal', '식비', ratiosOf(c.mealPlan, al.mealRatio), al.mealDays, '식사 제공 시 2/3 · 1/3 · 미지급'],
    ['daily', '일비', ratiosOf(c.dailyPlan, al.dailyRatio), al.dailyDays, '공용차량 · 임차차량 이용 시 1/2']].forEach(function (it) {
    if (!(num(it[3]) > 0)) return
    it[2].filter(function (r) { return ratioOdd(it[0], r) }).slice(0, 1).forEach(function (r) {
      add('warn', STEP.allow, it[1] + ' 감액이 ' + r + ' 로 되어 있습니다. ' + it[1] + '에는 없는 감액입니다(' + it[1] + ' : ' + it[4] + '). 감액 칸을 다시 골라 주세요.')
    })
  })
  if ((c.mealPlan && c.mealPlan.mixed) || (c.dailyPlan && c.dailyPlan.mixed)) {
    add('info', STEP.allow, '식비 · 일비를 날마다 다르게 적용했습니다. 신청서 비고에 "1일차 전액 · 2일차 × 1/2"처럼 일별로 적힙니다.')
  }
  if (num(al.lodgeNights) === 0 && num(al.dailyDays) === 0) add('warn', STEP.allow, '일비 · 식비 · 숙박비 일수가 모두 0 입니다.')
  const claimable = c.gross - num(al.deductPrepaid)
  if (num(al.deductPrepaid) > c.gross && c.gross > 0) {
    add('err', STEP.allow, '선지급액(' + won(al.deductPrepaid) + '원)이 여비지급액(' + won(c.gross) + '원)보다 큽니다.')
  }
  if (num(al.cardClaim) > Math.max(0, claimable)) {
    add('err', STEP.allow, '법인카드 청구액(' + won(al.cardClaim) + '원)이 청구 가능액(' + won(Math.max(0, claimable)) + '원)보다 큽니다. 개인 청구액이 음수가 됩니다.')
  }
  if (num(al.cardClaim) > 0 && c.cardPaid > 0) {
    add('warn', STEP.allow, '"카드" 항목 처리(' + won(c.cardPaid) + '원)와 "법인카드 청구액" 입력을 함께 쓰고 있습니다. 같은 금액을 두 번 빼지 않았는지 확인하세요.')
  }
  if (c.total <= 0) add('warn', STEP.allow, '청구 합계가 0원입니다.')

  /* ----- 증빙 ----- */
  const evid = (s.receipts || []).filter(function (r) { return r.tag !== 'distance' && r.tag !== 'fuel' })
  const needReceipt = (c.toll + c.parking > 0) || (c.showFare && c.publicFare + c.publicFareCard > 0) || num(al.lodgeActual) > 0
  if (needReceipt && !evid.length) {
    add('warn', STEP.receipt, '통행료 · 주차료 · 대중교통 · 숙박 영수증 첨부가 없습니다.')
  }
  ;(s.receipts || []).forEach(function (r) {
    if (r.data === '') add('warn', STEP.receipt, '"' + r.name + '" 파일은 저장 용량 때문에 내용이 빠졌습니다. 다시 첨부하세요.')
  })

  /* ----- 출장보고서 ----- */
  const rp = s.report || {}
  if (!String(rp.main || '').trim()) add('warn', STEP.report, '출장보고서 "주요 내용"이 비어 있습니다.')
  if (!String(rp.attendees || '').trim()) add('info', STEP.report, '출장보고서 참석자가 비어 있습니다.')

  const order = { err: 0, warn: 1, info: 2 }
  out.sort(function (a, b) { return order[a.level] - order[b.level] })
  return out
}

export function checkSummary(list) {
  const n = { err: 0, warn: 0, info: 0 }
  list.forEach(function (x) { n[x.level]++ })
  return n
}
