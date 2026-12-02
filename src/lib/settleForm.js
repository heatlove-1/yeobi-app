/* ------------------------------------------------------------
   settleForm.js · 여비정산 신청서(별지 제3호서식) — 사용자 양식 틀에 값만 채우기
   - 표 구조 · 글꼴 · 테두리는 settleTemplate.js (사용자 양식에서 추출)를 그대로 쓴다.
   - 운임 행만 구간 수에 맞춰 늘리고 줄인다.
   ------------------------------------------------------------ */

import JSZip from 'jszip'
import { esc } from './hwpx.js'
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
  rows += shiftRow(fillRow(S_ROWS[12], { 2: m.gross, 10: m.card || '' }), shift)
  rows += shiftRow(fillRow(S_ROWS[13], { 10: m.personal }), shift)
  rows += shiftRow(fillRow(S_ROWS[14], { 10: m.total }), shift)
  const foot = S_ROWS[15]
    .replace('{{DATE}}', esc(m.dateLong || ''))
    .replace('{{RANK}}', esc(m.rank || ''))
    .replace('{{NAME}}', esc(spaced(m.name)))
  rows += shiftRow(foot, shift)

  const pre = S_PRE
    .replace('rowCnt="16"', 'rowCnt="' + (14 + N) + '"')
    .replace('width="47885" widthRelTo="ABSOLUTE" height="60113"',
      'width="47885" widthRelTo="ABSOLUTE" height="' + (60113 + shift * LEG_H) + '"')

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
  const section = pre + rows + S_POST_A + detail + postB + extra + '</hs:sec>'

  let items = ''
  bins.forEach(function (b) {
    items += '<opf:item id="' + b.id + '" href="BinData/' + b.id + '.' + b.ext + '" media-type="' + b.mime + '" isEmbeded="1"/>'
  })
  return { section: section, hpf: S_HPF_HEAD + items + S_HPF_TAIL, bins: bins, skipped: imgs.skipped }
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
  return { blob: blob, imageCount: parts.bins.length, skipped: parts.skipped }
}
