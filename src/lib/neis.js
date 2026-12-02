/* ------------------------------------------------------------
   neis.js · 나이스 출장보고서 입력용 문구
   나이스에 복사 · 붙여넣기 하는 항목(출장지, 출장기간, 출장목적, 출장내용)을 만든다.
   ------------------------------------------------------------ */

import { dateOnly } from './calc.js'

const WD = ['일', '월', '화', '수', '목', '금', '토']

function parts(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/)
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), hh: m[4] || '', mm: m[5] || '' }
}
function ymd(v) {
  const p = parts(v)
  return p ? p.y + '. ' + p.m + '. ' + p.d + '.' : ''
}
function wd(v) {
  const p = parts(v)
  if (!p) return ''
  return WD[new Date(p.y, p.m - 1, p.d).getDay()]
}
function hm(v) {
  const p = parts(v)
  return p && p.hh ? p.hh + ':' + p.mm : ''
}
function kor(v) {
  const p = parts(v)
  return p ? p.y + '년 ' + p.m + '월 ' + p.d + '일' : ''
}

export function neisReport(s) {
  const a = s.trip.startAt
  const b = s.trip.endAt || s.trip.startAt
  const da = dateOnly(a)
  const db = dateOnly(b) || da
  let days = 1
  if (da && db) {
    const diff = Math.round((new Date(db + 'T00:00:00') - new Date(da + 'T00:00:00')) / 86400000)
    days = Math.max(1, diff + 1)
  }
  const wa = wd(a) ? '(' + wd(a) + ')' : ''
  const wb = wd(b) ? '(' + wd(b) + ')' : ''
  let when = ''
  if (da) {
    if (da === db) {
      when = ymd(a) + wa + (hm(a) ? ' ' + hm(a) : '') + (hm(b) ? ' ~ ' + hm(b) : '')
    } else {
      when = ymd(a) + wa + (hm(a) ? ' ' + hm(a) : '') + ' ~ ' + ymd(b) + wb + (hm(b) ? ' ' + hm(b) : '')
    }
  }

  const attendees = String((s.report && s.report.attendees) || '').trim()
  const main = String((s.report && s.report.main) || '').trim()
  const mainLines = main ? main.split('\n') : ['']
  const lines = [
    { key: 'when', label: '가. 일 시', text: '가. 일 시: ' + when },
    { key: 'place', label: '나. 장 소', text: '나. 장 소: ' + String(s.trip.dest || '') },
    { key: 'who', label: '다. 참석자', text: '다. 참석자: ' + attendees },
    {
      key: 'main', label: '라. 주요 내용',
      text: '라. 주요 내용: ' + mainLines[0] + mainLines.slice(1).map(function (l) { return '\n     ' + l }).join(''),
    },
  ]

  return {
    place: String(s.trip.dest || ''),
    periodFrom: kor(a),
    periodTo: kor(b),
    days: days,
    periodText: kor(a) + '부터 (' + days + '일간) ' + (db !== da ? kor(b) + '까지' : ''),
    purpose: String(s.trip.purpose || ''),
    lines: lines,
    content: lines.map(function (l) { return l.text }).join('\n'),
    reportDate: ymd(s.basic.applyDate),
    rank: String(s.basic.rank || ''),
    name: String(s.basic.name || ''),
  }
}
