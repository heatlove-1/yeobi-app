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

/* 주요 내용의 줄머리표 (-, ○, ·, 1), 가. 등) */
const BULLET = /^\s*(?:[-–—·•○◦●▪■□◇◆▶※*]|\d{1,2}[.)]|[가-하][.)]|[①-⑳])/
const MAIN_INDENT = ' '

/* 주요 내용을 줄 단위로 정리한다.
   - 앞뒤 빈 줄을 버리고, 모든 줄에 공통으로 들어간 앞 공백을 걷어 낸다. (줄 사이의 들여쓰기 차이는 유지)
   - 머리표 뒤의 공백은 한 칸으로 맞춘다. ("-  (장소)" → "- (장소)") */
function mainLinesOf(v) {
  const raw = String(v || '').replace(/\r/g, '').replace(/\t/g, '  ').split('\n').map(function (l) { return l.replace(/\s+$/, '') })
  while (raw.length && !raw[0].trim()) raw.shift()
  while (raw.length && !raw[raw.length - 1].trim()) raw.pop()
  if (!raw.length) return []
  let min = Infinity
  raw.forEach(function (l) { if (l.trim()) min = Math.min(min, l.length - l.replace(/^ +/, '').length) })
  if (!isFinite(min)) min = 0
  return raw.map(function (l) {
    if (!l.trim()) return ''
    return l.slice(min).replace(/^( *[-–—·•○◦●▪■□◇◆▶※*])[ \u3000]+/, '$1 ')
  })
}

/* 직급 순서 (높은 순). 출장자가 여럿일 때 보고서의 출장자 줄 순서를 정하는 데만 쓴다. */
const RANK_ORDER = [
  ['부교육감', 20], ['교육감', 10], ['교육장', 30], ['국장', 30], ['실장', 30], ['원장', 35], ['관장', 35], ['과장', 40],
  ['교육연구관', 50], ['장학관', 50], ['서기관', 50], ['교장', 55], ['팀장', 58], ['사무관', 60],
  ['교육연구사', 62], ['장학사', 62], ['교감', 65], ['원감', 66], ['수석교사', 70], ['부장', 72], ['교사', 75],
  ['주무관', 80], ['주사', 80], ['실무', 90],
]
function rankWeight(rank) {
  const r = String(rank || '').replace(/\s/g, '')
  if (!r) return null
  for (let i = 0; i < RANK_ORDER.length; i++) if (r.indexOf(RANK_ORDER[i][0]) >= 0) return RANK_ORDER[i][1]
  return null
}

/* 출장자 + 동행자. 모두의 직급을 알아볼 수 있으면 직급이 높은 순으로, 아니면 출장자 다음에 입력한 순서대로. */
export function travelers(s) {
  const list = [{ rank: String((s.basic && s.basic.rank) || ''), name: String((s.basic && s.basic.name) || ''), main: true }]
  ;(s.companions || []).forEach(function (c) {
    if (c && String(c.name || '').trim()) list.push({ rank: String(c.rank || '').trim(), name: String(c.name).trim(), main: false })
  })
  const w = list.map(function (x) { return rankWeight(x.rank) })
  if (list.length > 1 && w.every(function (v) { return v !== null })) {
    return list.map(function (x, i) { return { x: x, w: w[i], i: i } })
      .sort(function (a, b) { return a.w - b.w || a.i - b.i }).map(function (o) { return o.x })
  }
  return list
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
  /* 예) 2026. 9. 17.(목) 12:00 ~ 9. 18.(금) 13:00 (1박 2일) — 같은 해면 뒤 날짜의 연도는 줄인다 */
  let when = ''
  if (da) {
    if (da === db) {
      when = ymd(a) + wa + (hm(a) ? ' ' + hm(a) : '') + (hm(b) ? ' ~ ' + hm(b) : '')
    } else {
      const pa = parts(a)
      const pb = parts(b)
      const endDate = pa && pb && pa.y === pb.y ? pb.m + '. ' + pb.d + '.' : ymd(b)
      when = ymd(a) + wa + (hm(a) ? ' ' + hm(a) : '') + ' ~ ' + endDate + wb + (hm(b) ? ' ' + hm(b) : '') +
        ' (' + (days - 1) + '박 ' + days + '일)'
    }
  }

  const attendees = String((s.report && s.report.attendees) || '').trim()
  const mainLines = mainLinesOf(s.report && s.report.main)
  /* 여러 줄이거나 '1)' · '-' · '○' 같은 머리표로 시작하면 "라. 주요 내용" 아래 줄부터 한 칸 들여 넣는다.
     한 줄짜리 평문이면 가 · 나 · 다 와 같이 한 줄에 쓴다. */
  const mainBelow = mainLines.length > 1 || (mainLines.length === 1 && BULLET.test(mainLines[0]))
  const below = mainBelow ? mainLines.map(function (l) { return l ? MAIN_INDENT + l : '' }) : []
  const mk = function (key, label, value, rest) {
    return {
      key: key, label: label, head: label + (rest ? '' : ' :'), value: rest ? '' : value, below: rest || [],
      text: rest ? label + '\n' + rest.join('\n') : label + ' : ' + value,
    }
  }
  const lines = [
    mk('when', '가. 일 시', when),
    mk('place', '나. 장 소', String(s.trip.dest || '')),
    mk('who', '다. 참석자', attendees),
    mainBelow ? mk('main', '라. 주요 내용', '', below) : mk('main', '라. 주요 내용', mainLines[0] || ''),
  ]
  const people = travelers(s)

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
    travelers: people,
  }
}
