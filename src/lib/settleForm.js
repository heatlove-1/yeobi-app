/* ------------------------------------------------------------
   settleForm.js · 여비정산 신청서(별지 제3호서식) — 사용자 양식 틀에 값만 채우기
   - 표 구조 · 글꼴 · 테두리는 settleTemplate.js (사용자 양식에서 추출)를 그대로 쓴다.
   - 운임 행만 구간 수에 맞춰 늘리고 줄인다.
   ------------------------------------------------------------ */

import JSZip from 'jszip'
import { esc, dataUrlToBytes, imageInfo } from './hwpx.js'
import { picXml, fit, collectImages, lseg } from './fareForm.js'
import {
  S_PRE, S_ROWS, S_POST_A, S_POST_B, S_HPF_HEAD, S_HPF_TAIL, S_HEADER_XML,
  S_SETTINGS_XML, S_VERSION_XML, S_CONTAINER_XML, S_CONTAINER_RDF, S_MANIFEST_XML,
} from './settleTemplate.js'

const LEG_H = 2960
const HEAD_H = 2329

function cellsOf(row) { return row.match(/<hp:tc [\s\S]*?<\/hp:tc>/g) || [] }
function addrOf(c) {
  const m = c.match(/<hp:cellAddr colAddr="(\d+)" rowAddr="(\d+)"\/>/)
  return [Number(m[1]), Number(m[2])]
}
function byCol(row) {
  const o = {}
  cellsOf(row).forEach(function (c) { o[addrOf(c)[0]] = c })
  return o
}
function mini(vp, horz) {
  return '<hp:linesegarray><hp:lineseg textpos="0" vertpos="' + vp + '" vertsize="1000" textheight="1000" baseline="850" spacing="600" horzpos="0" horzsize="' +
    (horz || 4000) + '" flags="393216"/></hp:linesegarray>'
}

/* 칸의 문단을 새 글줄로 바꾼다. 문단 · 글자 모양은 칸에 있던 첫 문단의 것을 그대로 쓴다. */
function setLines(cell, lines) {
  const m = cell.match(/(<hp:subList[^>]*>)([\s\S]*?)(<\/hp:subList>)/)
  const ptag = m[2].match(/<hp:p [^>]*>/)[0]
  const cpm = m[2].match(/<hp:run charPrIDRef="(\d+)"/)
  const cp = cpm ? cpm[1] : '0'
  const list = lines && lines.length ? lines : ['']
  let inner = ''
  for (let i = 0; i < list.length; i++) {
    const L = String(list[i] === null || list[i] === undefined ? '' : list[i])
    inner += ptag +
      (L === '' ? '<hp:run charPrIDRef="' + cp + '"/>' : '<hp:run charPrIDRef="' + cp + '"><hp:t>' + esc(L) + '</hp:t></hp:run>') +
      mini(i * 1600) + '</hp:p>'
  }
  return cell.slice(0, m.index) + m[1] + inner + m[3] + cell.slice(m.index + m[0].length)
}
function setAddr(cell, col, row) {
  return cell.replace(/<hp:cellAddr colAddr="\d+" rowAddr="\d+"\/>/, '<hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/>')
}
function setSpanRows(cell, n) {
  return cell.replace(/<hp:cellSpan colSpan="(\d+)" rowSpan="\d+"\/>/, function (m0, c) {
    return '<hp:cellSpan colSpan="' + c + '" rowSpan="' + n + '"/>'
  })
}
function setHeight(cell, h) {
  return cell.replace(/<hp:cellSz width="(\d+)" height="\d+"\/>/, function (m0, w) {
    return '<hp:cellSz width="' + w + '" height="' + h + '"/>'
  })
}
function asLines(v) { return Array.isArray(v) ? v : [v] }

function fillRow(row, map) {
  let out = ''
  cellsOf(row).forEach(function (c) {
    const col = addrOf(c)[0]
    out += map[col] !== undefined ? setLines(c, asLines(map[col])) : c
  })
  return '<hp:tr>' + out + '</hp:tr>'
}
function shiftRow(row, n) {
  if (!n) return row
  return row.replace(/rowAddr="(\d+)"/g, function (m0, r) { return 'rowAddr="' + (Number(r) + n) + '"' })
}

/* 3글자 이름은 양식처럼 '류 동 호' 로 벌려 쓴다 */
function spaced(name) {
  const t = String(name || '')
  return t.length >= 2 && t.length <= 4 ? t.split('').join(' ') : t
}

/* ============================================================
   한 쪽 채우기
   - 한글은 칸 높이를 "정해 둔 높이"와 "내용이 차지하는 높이" 중 큰 쪽으로 그린다.
   - 내용 높이 = 줄 수 × 글자 크기 × 줄 간격 − 마지막 줄의 줄 간격 + 칸 여백(위 · 아래 140씩)
   - 모든 행을 같은 비율로 늘리거나(행이 적을 때) 줄여서(운임 구간이 많을 때) 표가 첫 쪽 본문 높이에 맞게 한다.
   ============================================================ */
const PAGE_BODY = 69788      /* 쪽 본문 높이 = 84188 − 위 · 아래 3600×2 − 머리말 2948 − 꼬리말 4252 */
const BEFORE_TABLE = 5500    /* 표 앞 두 문단([별지 제3호서식] · 제목) */
const TABLE_OUT = 280        /* 표 바깥 여백 위 · 아래 */
const SLACK = 1700           /* 줄바꿈 추정이 한 줄 어긋나도 다음 쪽으로 넘치지 않게 두는 여유 (약 6mm) */
export const TABLE_TARGET = PAGE_BODY - BEFORE_TABLE - TABLE_OUT - SLACK
const CELL_PAD = 280
const MINI_SIG = 'vertsize="1000" textheight="1000" baseline="850" spacing="600"'

let STYLE = null
function styles() {
  if (STYLE) return STYLE
  const ch = {}
  const pp = {}
  ;(S_HEADER_XML.match(/<hh:charPr [^>]*>[\s\S]*?<\/hh:charPr>/g) || []).forEach(function (x) {
    const id = (x.match(/ id="(\d+)"/) || [])[1]
    if (id === undefined) return
    ch[id] = {
      size: Number((x.match(/ height="(\d+)"/) || [0, 1000])[1]),
      ratio: Number((x.match(/<hh:ratio hangul="(\d+)"/) || [0, 100])[1]),
      spacing: Number((x.match(/<hh:spacing hangul="(-?\d+)"/) || [0, 0])[1]),
    }
  })
  ;(S_HEADER_XML.match(/<hh:paraPr [^>]*>[\s\S]*?<\/hh:paraPr>/g) || []).forEach(function (x) {
    const id = (x.match(/ id="(\d+)"/) || [])[1]
    if (id === undefined) return
    const ls = x.match(/<hh:lineSpacing type="(\w+)" value="(\d+)"/)
    pp[id] = {
      pct: ls && ls[1] === 'PERCENT' ? Number(ls[2]) : 160,
      indent: Number((x.match(/<hc:intent value="(-?\d+)"/) || [0, 0])[1]),
      left: Number((x.match(/<hc:left value="(-?\d+)"/) || [0, 0])[1]),
      right: Number((x.match(/<hc:right value="(-?\d+)"/) || [0, 0])[1]),
    }
  })
  STYLE = { ch: ch, pp: pp }
  return STYLE
}

function unesc(v) {
  return String(v).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

/* 글의 너비 (HWPUNIT). 한글 · 한자 · 전각 기호는 1칸, 영문 · 숫자 · 반각 기호는 반 칸 남짓으로 본다. */
export function textWidth(text, c) {
  const cp = c || { size: 1000, ratio: 100, spacing: 0 }
  let w = 0
  const t = String(text || '')
  for (let i = 0; i < t.length; i++) {
    const code = t.charCodeAt(i)
    let em
    if (code === 32) em = 0.5
    else if (code < 128) em = (code >= 65 && code <= 90) ? 0.7 : 0.55
    else em = 1
    w += cp.size * (em * cp.ratio / 100 + cp.spacing / 100)
  }
  return w
}

/* 칸 하나의 내용 높이 */
function contentHeight(cell, cellW) {
  const st = styles()
  const sub = cell.match(/<hp:subList[^>]*>([\s\S]*?)<\/hp:subList>/)
  if (!sub) return 0
  const body = sub[1].replace(/<hp:pic[\s\S]*?<\/hp:pic>/g, '')
  const paras = body.match(/<hp:p [\s\S]*?<\/hp:p>/g) || []
  let sum = 0
  let lastGap = 0
  paras.forEach(function (p) {
    const ppr = st.pp[(p.match(/paraPrIDRef="(\d+)"/) || [])[1]] || { pct: 160, indent: 0, left: 0, right: 0 }
    let size = 0
    let cpr = null
    ;(p.match(/<hp:run charPrIDRef="(\d+)"/g) || []).forEach(function (r) {
      const c = st.ch[r.match(/"(\d+)"/)[1]]
      if (c && c.size > size) { size = c.size; cpr = c }
    })
    if (!size) { size = 1000; cpr = { size: 1000, ratio: 100, spacing: 0 } }
    let lines
    const segs = (p.match(/<hp:lineseg /g) || []).length
    if (p.indexOf(MINI_SIG) < 0 && segs > 0) {
      lines = segs                                   /* 양식에 원래 있던 문단 : 저장된 줄 수 그대로 */
    } else {
      const text = unesc((p.replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '').replace(/<hp:fwSpace\/>/g, '\u3000').match(/<hp:t>([\s\S]*?)<\/hp:t>/g) || [])
        .map(function (x) { return x.replace(/<[^>]+>/g, '') }).join(''))
      const avail = Math.max(1000, cellW - CELL_PAD - ppr.left - ppr.right - Math.max(0, ppr.indent))
      lines = Math.max(1, Math.ceil(textWidth(text, cpr) / avail))
    }
    sum += lines * size * ppr.pct / 100
    lastGap = size * (ppr.pct - 100) / 100
  })
  return Math.round(sum - lastGap + CELL_PAD)
}

function spanOf(cell) { return Number((cell.match(/<hp:cellSpan colSpan="\d+" rowSpan="(\d+)"\/>/) || [0, 1])[1]) }
function sizeOf(cell) {
  const m = cell.match(/<hp:cellSz width="(\d+)" height="(\d+)"\/>/)
  return { w: Number(m[1]), h: Number(m[2]) }
}

/* rows(<hp:tr>…) 의 행 높이를 쪽에 맞춰 다시 매긴다. → { rows, height, heights } */
export function fitToPage(rowsXml, target) {
  const goal = target || TABLE_TARGET
  const trs = rowsXml.match(/<hp:tr>[\s\S]*?<\/hp:tr>/g) || []
  const R = trs.length
  const declared = new Array(R).fill(0)
  const content = new Array(R).fill(0)
  const spans = []
  trs.forEach(function (tr) {
    cellsOf(tr).forEach(function (c) {
      const r = addrOf(c)[1]
      const sp = spanOf(c)
      const sz = sizeOf(c)
      const ch = contentHeight(c, sz.w)
      if (sp === 1) {
        declared[r] = Math.max(declared[r], sz.h)
        content[r] = Math.max(content[r], ch)
      } else spans.push({ r: r, sp: sp, ch: ch })
    })
  })
  const base = declared.map(function (d, i) { return Math.max(d, content[i]) })
  /* 여러 행에 걸친 칸의 내용이 더 크면 마지막 행이 그만큼 늘어난다 */
  spans.forEach(function (s) {
    let sum = 0
    for (let k = s.r; k < s.r + s.sp && k < R; k++) sum += base[k]
    if (s.ch > sum) { const last = Math.min(R - 1, s.r + s.sp - 1); base[last] += s.ch - sum; content[last] += s.ch - sum }
  })
  const total = base.reduce(function (a, b) { return a + b }, 0)
  const f = Math.min(1.35, Math.max(0.7, goal / total))
  const floor = content.map(function (c) { return c + 120 })
  const nh = base.map(function (b, i) { return Math.max(floor[i], Math.round(b * f)) })
  /* 줄일 때 : 내용 높이에 걸린 행 때문에 남은 초과분을 여유 있는 행에서 더 덜어 낸다 */
  for (let pass = 0; pass < 6; pass++) {
    const sum = nh.reduce(function (a, b) { return a + b }, 0)
    const over = sum - goal
    if (over <= 0) break
    const room = nh.map(function (h, i) { return Math.max(0, h - floor[i]) })
    const roomAll = room.reduce(function (a, b) { return a + b }, 0)
    if (roomAll <= 0) break
    const cut = Math.min(over, roomAll)
    for (let i = 0; i < R; i++) nh[i] -= Math.floor(room[i] * cut / roomAll)
  }
  /* 늘릴 때 : 반올림으로 남은 몇 단위는 맨 아래 행에 */
  const sumNow = nh.reduce(function (a, b) { return a + b }, 0)
  if (R && sumNow < goal && f < 1.35) nh[R - 1] += goal - sumNow
  const out = trs.map(function (tr) {
    return '<hp:tr>' + cellsOf(tr).map(function (c) {
      const r = addrOf(c)[1]
      let h = 0
      for (let k = r; k < r + spanOf(c) && k < R; k++) h += nh[k]
      return setHeight(c, h)
    }).join('') + '</hp:tr>'
  }).join('')
  return { rows: out, height: nh.reduce(function (a, b) { return a + b }, 0), heights: nh, content: content, base: base }
}

/* ============================================================
   서명 : 신청인 줄의 (인) 위에 겹쳐 놓는다 (글 앞으로 · 한글에서 끌어서 옮길 수 있음)
   ============================================================ */
const SIGN_LINE_CH = 44      /* 신청인 줄 글자 모양 */
const SIGN_MAX_H = 2900      /* 약 10mm */
const SIGN_MAX_W = 7200      /* 약 25mm */

function signBin(s) {
  const data = s && s.basic && s.basic.sign
  if (!data) return null
  const bytes = dataUrlToBytes(data)
  const info = bytes ? imageInfo(bytes) : null
  if (!info) return null
  return { id: 'sign1', ext: info.ext, mime: info.mime, bytes: bytes, w: info.w, h: info.h, name: '서명' }
}

/* 근거 문구 칸(마지막 행)에 서명 그림을 넣는다. lineText : 신청인 줄에 실제로 들어가는 글 */
function addSign(foot, bin, lineText) {
  const st = styles()
  let h = SIGN_MAX_H
  let w = Math.round(h * bin.w / bin.h)
  if (w > SIGN_MAX_W) { w = SIGN_MAX_W; h = Math.round(w * bin.h / bin.w) }
  const cp = st.ch[SIGN_LINE_CH] || { size: 1200, ratio: 95, spacing: 0 }
  const pp = st.pp[48] || { indent: 1000, left: 500, right: 500 }
  const inner = 47885 - CELL_PAD
  const boxL = pp.left + Math.max(0, pp.indent)
  const boxW = inner - pp.left - pp.right - Math.max(0, pp.indent)
  const W = textWidth(lineText, cp)
  const inW = textWidth('(인)', cp)
  const center = boxL + boxW / 2 + W / 2 - inW / 2          /* 가운데 정렬된 줄에서 (인)의 가운데 */
  const x = Math.min(inner - w - 200, Math.max(0, center + 500 - w / 2))   /* 이름을 덜 가리게 조금 오른쪽으로 */
  /* 신청인 줄 바로 위 빈 문단에 걸어 둔다. 그 문단(1200 × 160%) 아래가 신청인 줄, 글자 가운데는 줄 위에서 600 */
  const y = 1920 + 600 - h / 2
  const mark = '<hp:run charPrIDRef="41"/>'
  const at = foot.lastIndexOf(mark, foot.indexOf('신 청 인'))
  if (at < 0) return foot
  return foot.slice(0, at) + '<hp:run charPrIDRef="41">' + picXml(bin.id, w, h, { x: x, y: y }) + '<hp:t/></hp:run>' + foot.slice(at + mark.length)
}

/* model : docs.js 의 settleModel(s) */
export function buildSettleParts(s, m) {
  const N = Math.max(1, (m.legs || []).length)
  const shift = N - 2
  let rows = ''

  rows += fillRow(S_ROWS[0], { 1: m.org, 3: m.dept, 7: m.rank, 11: m.name })
  rows += fillRow(S_ROWS[1], { 2: m.period })
  rows += fillRow(S_ROWS[2], { 2: m.dest })
  rows += fillRow(S_ROWS[3], { 2: m.purpose })
  rows += S_ROWS[4]
  for (let i = 0; i < 3; i++) {
    const f = m.fixed[i]
    rows += fillRow(S_ROWS[5 + i], { 2: f.days, 4: f.unit, 7: f.claim, 10: f.remark && f.remark.length ? f.remark : [''] })
  }

  /* 운임 ⒟ 머리 행 : 라벨 칸이 (구간 수 + 2)행에 걸치도록 */
  const head = cellsOf(S_ROWS[8]).map(function (c) {
    if (addrOf(c)[0] === 0) return setHeight(setSpanRows(c, N + 2), HEAD_H * 2 + LEG_H * N)
    return c
  }).join('')
  rows += '<hp:tr>' + head + '</hp:tr>'

  /* 운임 구간 행 */
  const mid = byCol(S_ROWS[9])
  const last = byCol(S_ROWS[10])
  const legs = (m.legs && m.legs.length) ? m.legs : [null]
  const notes = []
  legs.forEach(function (g) { if (g && g.note && notes.indexOf(g.note) < 0) notes.push(g.note) })
  const merged = N >= 2 && notes.length <= 1
  for (let i = 0; i < N; i++) {
    const g = legs[i]
    const pat = i === N - 1 ? last : mid
    const row = 9 + i
    const vals = g
      ? { 1: g.date, 2: g.mode, 4: g.from, 5: g.to, 7: g.grade, 8: g.amount }
      : { 1: '-', 2: '-', 4: '-', 5: '-', 7: '-', 8: '-' }
    let cs = ''
    ;[1, 2, 4, 5, 7, 8].forEach(function (col) {
      cs += setLines(setAddr(pat[col], col, row), [vals[col]])
    })
    if (merged) {
      if (i === 0) {
        cs += setLines(setHeight(setSpanRows(setAddr(mid[10], 10, row), N), LEG_H * N), notes.length ? notes[0].split('\n') : [''])
      }
    } else {
      const nt = g && g.note ? String(g.note).split('\n') : ['']
      cs += setLines(setHeight(setSpanRows(setAddr(mid[10], 10, row), 1), LEG_H), nt)
    }
    rows += '<hp:tr>' + cs + '</hp:tr>'
  }

  /* 합계 · 여비지급액 · 청구액 · 근거 문구 (행 번호만 밀린다) */
  rows += shiftRow(fillRow(S_ROWS[11], { 7: m.transport }), shift)
  /* 청구액(법인카드 · 개인 · 합계) 금액 칸 : 양식 원본은 오른쪽 정렬(문단 모양 43)이지만 다른 금액 칸처럼 가운데(39)로 맞춘다 */
  const centered = function (row) { return row.replace(/paraPrIDRef="43"/g, 'paraPrIDRef="39"') }
  rows += shiftRow(fillRow(centered(S_ROWS[12]), { 2: m.gross, 10: m.card || '' }), shift)
  rows += shiftRow(fillRow(centered(S_ROWS[13]), { 10: m.personal }), shift)
  rows += shiftRow(fillRow(centered(S_ROWS[14]), { 10: m.total }), shift)
  let foot = S_ROWS[15]
    .replace('{{DATE}}', esc(m.dateLong || ''))
    .replace('{{RANK}}', esc(m.rank || ''))
    .replace('{{NAME}}', esc(spaced(m.name)))
  const sign = signBin(m.state)
  if (sign) {
    foot = addSign(foot, sign, '신 청 인  직급(직위)  ' + (m.rank || '') + '    성 명   \u3000\u3000' + spaced(m.name) + ' (인)')
  }
  rows += shiftRow(foot, shift)

  /* 표가 첫 쪽을 채우도록 행 높이를 다시 매긴다 */
  const fitted = fitToPage(rows)
  rows = fitted.rows
  const lineH = fitted.height + TABLE_OUT

  const pre = S_PRE
    .replace('rowCnt="16"', 'rowCnt="' + (14 + N) + '"')
    .replace('width="47885" widthRelTo="ABSOLUTE" height="60113"',
      'width="47885" widthRelTo="ABSOLUTE" height="' + fitted.height + '"')

  /* 표 뒤 : 빈 줄 두 개를 빼고 "여비 내역"은 항상 다음 쪽 맨 위에서 시작 */
  let postA = S_POST_A.replace('vertsize="60393" textheight="60393" baseline="51334"',
    'vertsize="' + lineH + '" textheight="' + lineH + '" baseline="' + Math.round(lineH * 0.85) + '"')
  const tEnd = postA.indexOf('</hp:p>') + 7
  const tStart = postA.lastIndexOf('<hp:p ', postA.indexOf('<hp:t>여비 내역'))
  if (tEnd > 6 && tStart >= tEnd) {
    const head = postA.slice(tStart, postA.indexOf('>', tStart) + 1)
    postA = postA.slice(0, tEnd) + head.replace('pageBreak="0"', 'pageBreak="1"') + postA.slice(tStart + head.length)
  }

  /* 여비 내역 서술 */
  let detail = ''
  ;(m.detail || []).forEach(function (t) {
    detail += '<hp:p id="0" paraPrIDRef="51" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
      '<hp:run charPrIDRef="35"><hp:t>  - </hp:t></hp:run><hp:run charPrIDRef="36"><hp:t>' + esc(t) + '</hp:t></hp:run>' + mini(0) + '</hp:p>'
  })

  /* 증빙 이미지 쪽 (영수증) */
  const embed = !(m.embed === false)
  const imgs = collectImages(m.state)
  const bins = embed ? imgs.other : []
  let extra = ''
  for (let i = 0; i < bins.length; i++) {
    const sz = fit(bins[i], 42000, 62000)
    extra += '<hp:p id="0" paraPrIDRef="51" styleIDRef="0" pageBreak="1" columnBreak="0" merged="0"><hp:run charPrIDRef="36"><hp:t>' +
      esc('[증빙 ' + (i + 1) + '] ' + bins[i].name) + '</hp:t></hp:run>' + mini(0) + '</hp:p>' +
      '<hp:p id="0" paraPrIDRef="47" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="36">' +
      picXml(bins[i].id, sz.w, sz.h) + '</hp:run>' + lseg(0, sz.h, 42000) + '</hp:p>'
  }
  const postB = S_POST_B.replace(/<\/hs:sec>\s*$/, '')
  const section = pre + rows + postA + detail + postB + extra + '</hs:sec>'

  let items = ''
  const allBins = sign ? [sign].concat(bins) : bins
  allBins.forEach(function (b) {
    items += '<opf:item id="' + b.id + '" href="BinData/' + b.id + '.' + b.ext + '" media-type="' + b.mime + '" isEmbeded="1"/>'
  })
  return { section: section, hpf: S_HPF_HEAD + items + S_HPF_TAIL, bins: allBins, imageCount: bins.length, signed: !!sign, skipped: imgs.skipped, fit: fitted }
}

export async function buildSettleForm(s, model) {
  const m = Object.assign({}, model, { state: s, embed: !(s.opt && s.opt.embedReceipts === false) })
  const parts = buildSettleParts(s, m)
  const zip = new JSZip()
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' })
  zip.file('version.xml', S_VERSION_XML)
  zip.file('settings.xml', S_SETTINGS_XML)
  const meta = zip.folder('META-INF')
  meta.file('container.xml', S_CONTAINER_XML)
  meta.file('container.rdf', S_CONTAINER_RDF)
  meta.file('manifest.xml', S_MANIFEST_XML)
  const cont = zip.folder('Contents')
  cont.file('content.hpf', parts.hpf)
  cont.file('header.xml', S_HEADER_XML)
  cont.file('section0.xml', parts.section)
  if (parts.bins.length) {
    const bd = zip.folder('BinData')
    parts.bins.forEach(function (b) { bd.file(b.id + '.' + b.ext, b.bytes, { binary: true }) })
  }
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip' })
  return { blob: blob, imageCount: parts.imageCount, signed: parts.signed, skipped: parts.skipped }
}
