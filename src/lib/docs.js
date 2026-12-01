import JSZip from 'jszip'
import { buildHwpx, p, tbl, CH, AL } from './hwpx.js'
import { compute, won, kDate, fmtDateTime, num } from './calc.js'

/* column widths in HWPUNIT (A4 text area ~ 42520) */
const W4 = [6600, 14660, 6600, 14660]
const W2 = [10600, 31920]
const W_FARE = [5300, 5300, 5300, 5300, 5300, 5300, 5300, 5420]

function label(t) { return { t: t, head: true } }
function cell(t, align) { return { t: t, align: align === undefined ? AL.center : align } }
function left(t) { return { t: t, align: AL.just } }
function money(t) { return { t: t, align: AL.right } }

function periodText(s) {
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

function receiptList(s) {
  const list = s.receipts || []
  if (!list.length) return '없음'
  return list
    .map(function (r, i) { return (i + 1) + '. ' + r.name })
    .join('\n')
}

/* ============================================================
   1. 여비 정산 신청서
   ============================================================ */

export function docSettlement(s) {
  const c = compute(s)
  let b = ''
  b += p('')
  b += tbl([
    [label('소속'), cell(s.basic.org || ''), label('부서'), cell(s.basic.dept || '')],
    [label('직급'), cell(s.basic.rank || ''), label('성명'), cell(s.basic.name || '')],
    [label('출장기간'), { t: periodText(s), colspan: 3, align: AL.center }],
    [label('출장지'), { t: (s.trip.origin || '') + ' → ' + (s.trip.dest || '') + (s.trip.roundTrip ? ' (왕복)' : ' (편도)'), colspan: 3, align: AL.center }],
    [label('출장목적'), { t: s.trip.purpose || '', colspan: 3, align: AL.just }],
    [label('교통수단'), cell(s.trip.transport || ''), label('여비구분'), cell(s.basic.grade || '')],
  ], W4, 1)

  b += p('')
  b += p('○ 여비 정산 내역', CH.h2, AL.head)
  b += tbl([
    [label('구분'), label('산출 내역'), label('금액(원)')],
    [cell('운임'), left(c.isCar
      ? '자가용 ' + c.dist + 'km · 유류비 ' + won(c.fuel) + ' + 통행료 ' + won(c.toll) + ' + 주차료 ' + won(c.parking)
      : (s.fare.fareNote || '대중교통 운임')), money(won(c.transport))],
    [cell('일비'), left(won(s.allow.dailyRate) + '원 × ' + num(s.allow.dailyDays) + '일'), money(won(c.daily))],
    [cell('식비'), left(won(s.allow.mealRate) + '원 × ' + num(s.allow.mealDays) + '일'), money(won(c.meal))],
    [cell('숙박비'), left(won(s.allow.lodgeRate) + '원 × ' + num(s.allow.lodgeNights) + '박'), money(won(c.lodge))],
    [cell('기타'), left(s.allow.etcNote || '-'), money(won(c.etc))],
    [label('소계'), { t: '', head: true }, { t: won(c.gross), head: true, align: AL.right }],
    [cell('공제'), left('법인카드 ' + won(s.allow.deductCard) + '원 + 선지급 ' + won(s.allow.deductPrepaid) + '원'), money('-' + won(c.deduct))],
    [label('정산 지급액'), { t: '', head: true }, { t: won(c.total) + '원', head: true, align: AL.right }],
  ], [6600, 24660, 11260], 2)

  b += p('')
  b += p('○ 증빙 첨부', CH.h2, AL.head)
  b += p(receiptList(s), CH.body, AL.just)

  b += p('')
  b += p('위와 같이 국내 출장 여비를 정산 신청합니다.', CH.body, AL.center)
  b += p('')
  b += p(kDate(s.basic.applyDate), CH.body, AL.center)
  b += p('')
  b += p('신청인 : ' + (s.basic.name || '') + '  (서명)', CH.body, AL.right)
  return { title: '여비 정산 신청서', body: b }
}

/* ============================================================
   2. 관외출장 운임비 산출내역
   ============================================================ */

export function docFare(s) {
  const c = compute(s)
  let b = ''
  b += p('')
  b += tbl([
    [label('성명'), cell(s.basic.name || ''), label('소속'), cell(s.basic.dept || s.basic.org || '')],
    [label('출장일'), { t: periodText(s), colspan: 3, align: AL.center }],
    [label('출장지'), { t: s.trip.dest || '', colspan: 3, align: AL.center }],
  ], W4, 1)

  b += p('')
  b += p('○ 교통비 산정 세부내역', CH.h2, AL.head)
  b += tbl([
    [label('출발지'), label('목적지'), label('편도(km)'), label('왕복'), label('총거리(km)'), label('산정방식'), label('단가'), label('유류비(원)')],
    [
      cell(s.trip.origin || ''),
      cell(s.trip.dest || ''),
      money(String(num(s.car.distance))),
      cell(s.trip.roundTrip ? '왕복' : '편도'),
      money(String(c.dist)),
      cell(s.car.mode === 'unit' ? 'km 단가' : '연비'),
      money(s.car.mode === 'unit'
        ? won(s.car.unitRate) + '원/km'
        : won(s.car.fuelPrice) + '원/L, ' + num(s.car.efficiency) + 'km/L'),
      money(won(c.fuel)),
    ],
  ], W_FARE, 2)

  b += p('')
  b += p('○ 운임비 합계', CH.h2, AL.head)
  b += tbl([
    [label('유류비'), label('통행료'), label('주차료'), label('합계')],
    [money(won(c.fuel)), money(won(c.toll)), money(won(c.parking)), { t: won(c.carTotal) + '원', head: true, align: AL.right }],
  ], W4, 3)

  b += p('')
  b += p('○ 산출 근거', CH.h2, AL.head)
  const basis = s.car.mode === 'unit'
    ? '유류비 = 총 운행거리(km) × km당 단가\n       = ' + c.dist + 'km × ' + won(s.car.unitRate) + '원/km = ' + won(c.fuel) + '원'
    : '유류비 = (총 운행거리 ÷ 연비) × 유가\n       = (' + c.dist + 'km ÷ ' + num(s.car.efficiency) + 'km/L) × ' + won(s.car.fuelPrice) + '원/L = ' + won(c.fuel) + '원'
  b += p(basis, CH.body, AL.just)
  b += p('거리 산정 방법 : ' + (s.car.useApi ? '지도 경로 조회(자동)' : '내부 거리표 또는 직접 입력'), CH.body, AL.just)
  b += p('통행료 ' + won(c.toll) + '원, 주차료 ' + won(c.parking) + '원은 증빙자료에 따름.', CH.body, AL.just)
  b += p('')
  b += p('위와 같이 관외출장 운임비를 산출하였습니다.', CH.body, AL.center)
  b += p('')
  b += p(kDate(s.basic.applyDate), CH.body, AL.center)
  b += p('작성자 : ' + (s.basic.name || '') + '  (서명)', CH.body, AL.right)
  return { title: '관외출장 운임비 산출내역', body: b }
}

/* ============================================================
   3. 출장보고서
   ============================================================ */

export function docReport(s) {
  let b = ''
  b += p('')
  b += tbl([
    [label('출장자'), cell([s.basic.dept, s.basic.rank, s.basic.name].filter(Boolean).join(' ')), label('작성일'), cell(kDate(s.basic.applyDate))],
    [label('동행자'), { t: companionText(s), colspan: 3, align: AL.just }],
    [label('출장기간'), { t: periodText(s), colspan: 3, align: AL.center }],
    [label('출장장소'), { t: s.trip.dest || '', colspan: 3, align: AL.center }],
    [label('출장목적'), { t: s.trip.purpose || '', colspan: 3, align: AL.just }],
  ], W4, 1)

  b += p('')
  b += p('1. 출장 개요', CH.h2, AL.head)
  b += p(s.trip.detail || s.trip.purpose || '', CH.body, AL.just)

  b += p('')
  b += p('2. 주요 추진 내용', CH.h2, AL.head)
  b += p(s.report.main || '', CH.body, AL.just)

  b += p('')
  b += p('3. 결과 및 시사점', CH.h2, AL.head)
  b += p(s.report.result || '', CH.body, AL.just)

  b += p('')
  b += p('4. 향후 조치사항', CH.h2, AL.head)
  b += p(s.report.followup || '', CH.body, AL.just)

  if (String(s.report.refs || '').trim()) {
    b += p('')
    b += p('5. 참고자료 요약', CH.h2, AL.head)
    b += p(s.report.refs, CH.body, AL.just)
  }

  b += p('')
  b += p('○ 첨부', CH.h2, AL.head)
  b += p(receiptList(s) + (String(s.report.attachNote || '').trim() ? '\n' + s.report.attachNote : ''), CH.body, AL.just)
  b += p('')
  b += p('보고자 : ' + (s.basic.name || '') + '  (서명)', CH.body, AL.right)
  return { title: '출장보고서', body: b }
}

/* ============================================================
   build + download
   ============================================================ */

function safe(v) {
  return String(v || '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)
}

export function baseName(s) {
  const d = String(s.basic.applyDate || '').replace(/-/g, '')
  return safe((s.basic.name || '출장자') + '_' + d)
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

export async function makeOne(kind, s) {
  const map = { settlement: docSettlement, fare: docFare, report: docReport }
  const fn = map[kind]
  const d = fn(s)
  const blob = await buildHwpx(d.title, d.body)
  return { blob: blob, filename: d.title + '(' + baseName(s) + ').hwpx' }
}

export async function downloadOne(kind, s) {
  const r = await makeOne(kind, s)
  download(r.blob, r.filename)
  return r.filename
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
  const kinds = ['settlement', 'report']
  const c = compute(s)
  if (c.isCar) kinds.splice(1, 0, 'fare')

  for (let i = 0; i < kinds.length; i++) {
    const r = await makeOne(kinds[i], s)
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
    zip.file('정산데이터.json', JSON.stringify(copy, null, 2))
  }

  const blob = await zip.generateAsync({ type: 'blob' })
  download(blob, '출장정산_' + baseName(s) + '.zip')
  return kinds.length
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
    .map(function (r) {
      return '<figure><img src="' + r.data + '"><figcaption>' + esc2(r.name) + '</figcaption></figure>'
    })
    .join('')

  const rows = [
    ['운임', c.transport], ['일비', c.daily], ['식비', c.meal],
    ['숙박비', c.lodge], ['기타', c.etc],
  ].map(function (r) {
    return '<tr><th>' + r[0] + '</th><td class="n">' + won(r[1]) + '</td></tr>'
  }).join('')

  const html = '<!doctype html><html lang="ko"><head><meta charset="utf-8">' +
    '<title>출장정산 ' + esc2(s.basic.name) + '</title><style>' +
    '@page{size:A4;margin:18mm 16mm}' +
    'body{font-family:Pretendard,-apple-system,"Malgun Gothic",sans-serif;color:#111;font-size:11pt;line-height:1.6}' +
    'h1{font-size:17pt;text-align:center;margin:0 0 14px;letter-spacing:-.5px}' +
    'h2{font-size:12pt;margin:18px 0 7px;padding-bottom:4px;border-bottom:1px solid #111}' +
    'table{width:100%;border-collapse:collapse;margin:6px 0}' +
    'th,td{border:1px solid #333;padding:6px 8px;font-size:10.5pt;vertical-align:middle}' +
    'th{background:#f0f0f0;font-weight:700;width:22%;text-align:center}' +
    'td.n{text-align:right;font-variant-numeric:tabular-nums}' +
    '.sum th,.sum td{background:#eaeaea;font-weight:700}' +
    'figure{margin:10px 0;page-break-inside:avoid}' +
    'figure img{max-width:100%;border:1px solid #bbb}' +
    'figcaption{font-size:9pt;color:#555;margin-top:3px}' +
    '.sign{text-align:right;margin-top:22px}' +
    '.page{page-break-before:always}' +
    '</style></head><body>' +
    '<h1>여비 정산 신청서</h1>' +
    '<table><tr><th>소속</th><td>' + esc2(s.basic.org) + '</td><th>부서</th><td>' + esc2(s.basic.dept) + '</td></tr>' +
    '<tr><th>직급</th><td>' + esc2(s.basic.rank) + '</td><th>성명</th><td>' + esc2(s.basic.name) + '</td></tr>' +
    '<tr><th>출장기간</th><td colspan="3">' + esc2(periodText(s)) + '</td></tr>' +
    '<tr><th>출장지</th><td colspan="3">' + esc2(s.trip.origin) + ' → ' + esc2(s.trip.dest) + '</td></tr>' +
    '<tr><th>출장목적</th><td colspan="3">' + nl(s.trip.purpose) + '</td></tr></table>' +
    '<h2>여비 정산 내역</h2><table>' + rows +
    '<tr class="sum"><th>소계</th><td class="n">' + won(c.gross) + '</td></tr>' +
    '<tr><th>공제</th><td class="n">-' + won(c.deduct) + '</td></tr>' +
    '<tr class="sum"><th>정산 지급액</th><td class="n">' + won(c.total) + '원</td></tr></table>' +
    (c.isCar
      ? '<h2>관외출장 운임비 산출내역</h2><table>' +
        '<tr><th>총 운행거리</th><td class="n">' + c.dist + ' km</td><th>유류비</th><td class="n">' + won(c.fuel) + '</td></tr>' +
        '<tr><th>통행료</th><td class="n">' + won(c.toll) + '</td><th>주차료</th><td class="n">' + won(c.parking) + '</td></tr>' +
        '<tr class="sum"><th>운임 합계</th><td class="n" colspan="3">' + won(c.carTotal) + '원</td></tr></table>'
      : '') +
    '<div class="sign">' + esc2(kDate(s.basic.applyDate)) + '<br>신청인 : ' + esc2(s.basic.name) + ' (서명)</div>' +
    '<div class="page"></div><h1>출장보고서</h1>' +
    '<table><tr><th>출장자</th><td>' + esc2(s.basic.name) + '</td><th>동행자</th><td>' + esc2(companionText(s)) + '</td></tr>' +
    '<tr><th>출장기간</th><td colspan="3">' + esc2(periodText(s)) + '</td></tr>' +
    '<tr><th>출장장소</th><td colspan="3">' + esc2(s.trip.dest) + '</td></tr></table>' +
    '<h2>1. 출장 개요</h2><div>' + nl(s.trip.detail || s.trip.purpose) + '</div>' +
    '<h2>2. 주요 추진 내용</h2><div>' + nl(s.report.main) + '</div>' +
    '<h2>3. 결과 및 시사점</h2><div>' + nl(s.report.result) + '</div>' +
    '<h2>4. 향후 조치사항</h2><div>' + nl(s.report.followup) + '</div>' +
    (String(s.report.refs || '').trim() ? '<h2>5. 참고자료 요약</h2><div>' + nl(s.report.refs) + '</div>' : '') +
    (imgs ? '<div class="page"></div><h1>증빙자료</h1>' + imgs : '') +
    '</body></html>'

  const w = window.open('', '_blank')
  if (!w) throw new Error('팝업이 차단되었습니다. 팝업 허용 후 다시 시도하세요.')
  w.document.open()
  w.document.write(html)
  w.document.close()
  return true
}
