/* ------------------------------------------------------------
   fareForm.js · 관외출장 운임비 산출내역 — 사용자 양식 틀에 값만 채우기
   - 양식(.hwpx)의 글꼴 · 여백 · 표 모양은 fareTemplate.js 에 그대로 담겨 있다.
   - 표의 행(구간)과 거리 · 유가 캡처 그림, 영수증 쪽만 새로 만든다.
   ------------------------------------------------------------ */

import JSZip from 'jszip'
import { esc, dataUrlToBytes, imageInfo } from './hwpx.js'
import { compute, fuelLegs, won, num } from './calc.js'
import {
  SEC_PRE, SEC_MID, SEC_TAIL, HPF_HEAD, HPF_TAIL, HEADER_XML,
  SETTINGS_XML, VERSION_XML, CONTAINER_XML, CONTAINER_RDF, MANIFEST_XML,
} from './fareTemplate.js'

const COLW = [7085, 5387, 4538, 6519, 8212, 5099, 3689, 10193, 4822, 4822, 4822, 4822, 4822]
const ROW_H = 4482
const HEAD_H = 3881
const PIC_CELL_W = 17760   // 거리 칸 그림 최대 너비 (양식과 같음)
const PIC_WIDE_W = 36500   // 유가 칸 그림 최대 너비
const PIC_MAX_H = 26000
const PAGE_W = 70000
const PAGE_H = 46000

let SEQ = 1700000000
function nid() { SEQ += 1; return SEQ }

/* ---------- 작은 조각 ---------- */

function run(text, cp) {
  const c = cp === undefined ? 0 : cp
  if (text === '' || text === null || text === undefined) return '<hp:run charPrIDRef="' + c + '"/>'
  return '<hp:run charPrIDRef="' + c + '"><hp:t>' + esc(text) + '</hp:t></hp:run>'
}

export function lseg(vp, size, horz) {
  return '<hp:linesegarray><hp:lineseg textpos="0" vertpos="' + vp + '" vertsize="' + size +
    '" textheight="' + size + '" baseline="' + Math.round(size * 0.85) + '" spacing="600" horzpos="0" horzsize="' +
    horz + '" flags="393216"/></hp:linesegarray>'
}

function para(runs, horz, vp, pp, extra) {
  return '<hp:p id="0" paraPrIDRef="' + (pp === undefined ? 20 : pp) + '" styleIDRef="0" pageBreak="' +
    (extra && extra.pageBreak ? 1 : 0) + '" columnBreak="0" merged="0">' + runs + lseg(vp || 0, 1000, horz) + '</hp:p>'
}

function tc(col, row, colSpan, rowSpan, w, h, inner) {
  return '<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="3">' +
    '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
    inner + '</hp:subList>' +
    '<hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/>' +
    '<hp:cellSpan colSpan="' + colSpan + '" rowSpan="' + rowSpan + '"/>' +
    '<hp:cellSz width="' + w + '" height="' + h + '"/>' +
    '<hp:cellMargin left="510" right="510" top="141" bottom="141"/></hp:tc>'
}

function textCell(col, row, rowSpan, h, lines) {
  const w = COLW[col]
  const horz = Math.max(1000, w - 1020)
  const list = Array.isArray(lines) ? lines : [lines]
  let inner = ''
  for (let i = 0; i < list.length; i++) {
    const L = list[i]
    const runs = Array.isArray(L)
      ? L.map(function (r) { return run(r[0], r[1]) }).join('')
      : run(L, 0)
    inner += para(runs, horz, i * 1600)
  }
  return tc(col, row, 1, rowSpan, w, h, inner)
}

/* ---------- 값 서식 ---------- */

function plain(n) {
  const v = Math.round(num(n) * 100) / 100
  return String(v)
}
function comma(n) {
  return (Math.round(num(n) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })
}
function dotDate(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return ''
  return m[1] + '.' + Number(m[2]) + '.' + Number(m[3]) + '.'
}
function splitCar(name) {
  const m = String(name || '').match(/^([^(]*)(\(.*\))\s*$/)
  if (m) return [m[1].trim(), m[2]]
  return [String(name || ''), '']
}

/* ---------- 표 행 ---------- */

function dataRows(s, c) {
  const car = s.car || {}
  const legs = fuelLegs(s)
  const n = legs.length
  const unit = car.mode === 'unit'
  const driver = car.driver || (s.basic && s.basic.name) || ''
  const carParts = splitCar(car.carType || '자가용')
  const dest = String(s.trip.dest || '')
  const dm = dest.match(/^([^(]*)(\(.*\))\s*$/)
  const destLines = dm && dm[1].trim() ? [dm[1].trim(), dm[2]] : [dest]
  const eff = num(car.efficiency)

  let out = ''
  for (let i = 0; i < n; i++) {
    const g = legs[i]
    const row = 2 + i
    const toll = i === 0 ? num(c.toll) : 0
    const park = i === 0 ? num(c.parking) : 0
    const total = g.fuel + toll + park
    const B = g.B > 1 ? String(g.B) : '-'

    let formula
    if (unit) {
      formula = [
        [['거리×' + (g.B > 1 ? '왕복×' : '') + '단가', 13]],
        [['=' + plain(g.A) + (g.B > 1 ? '×' + g.B : '') + '×' + comma(car.unitRate), 7]],
      ]
    } else {
      formula = [
        [['거리×' + (g.B > 1 ? '왕복×' : '') + '유가', 13], ['÷연비', 14]],
        [['=' + plain(g.A) + (g.B > 1 ? '×' + g.B : '') + '×' + comma(g.price), 7]],
        [['÷' + plain(eff), 7]],
      ]
    }

    let cells = ''
    if (i === 0) cells += textCell(0, row, n, ROW_H * n, destLines)
    cells += textCell(1, row, 1, ROW_H, plain(g.A))
    cells += textCell(2, row, 1, ROW_H, B)
    cells += textCell(3, row, 1, ROW_H, carParts[1] ? [carParts[0], carParts[1]] : [carParts[0]])
    cells += textCell(4, row, 1, ROW_H, unit ? '-' : (car.fuelType || ''))
    cells += textCell(5, row, 1, ROW_H, unit ? '-' : plain(g.price))
    cells += textCell(6, row, 1, ROW_H, unit ? '-' : plain(eff))
    cells += textCell(7, row, 1, ROW_H, formula)
    cells += textCell(8, row, 1, ROW_H, won(g.fuel))
    cells += textCell(9, row, 1, ROW_H, toll ? won(toll) : '-')
    cells += textCell(10, row, 1, ROW_H, park ? won(park) : '-')
    cells += textCell(11, row, 1, ROW_H, won(total))
    cells += textCell(12, row, 1, ROW_H, driver)
    out += '<hp:tr>' + cells + '</hp:tr>'
  }
  return { xml: out, n: n }
}

/* ---------- 그림 ---------- */

export function fit(info, maxW, maxH) {
  let w = maxW
  let h = Math.round(maxW * info.h / info.w)
  if (h > maxH) { h = maxH; w = Math.round(maxH * info.w / info.h) }
  return { w: Math.max(w, 1000), h: Math.max(h, 1000) }
}

/* float : { x, y } 를 주면 글자처럼 취급하지 않고 글 앞에 띄워 놓는다 (서명 · 도장처럼 글자 위에 겹치는 그림).
   위치는 그림이 들어간 문단의 위(y) · 칸의 왼쪽(x) 기준, HWPUNIT. */
export function picXml(binId, w, h, float) {
  const cx = Math.round(w / 2)
  const cy = Math.round(h / 2)
  const a = nid()
  const b = nid()
  return '<hp:pic id="' + a + '" zOrder="' + (float ? 3 : 0) + '" numberingType="PICTURE" textWrap="' + (float ? 'IN_FRONT_OF_TEXT' : 'TOP_AND_BOTTOM') + '" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + b + '" reverse="0">' +
    '<hp:offset x="0" y="0"/><hp:orgSz width="' + w + '" height="' + h + '"/><hp:curSz width="' + w + '" height="' + h + '"/>' +
    '<hp:flip horizontal="0" vertical="0"/>' +
    '<hp:rotationInfo angle="0" centerX="' + cx + '" centerY="' + cy + '" rotateimage="1"/>' +
    '<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>' +
    '<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + w + '" y="0"/><hc:pt2 x="' + w + '" y="' + h + '"/><hc:pt3 x="0" y="' + h + '"/></hp:imgRect>' +
    '<hp:imgClip left="0" right="' + w + '" top="0" bottom="' + h + '"/>' +
    '<hp:inMargin left="0" right="0" top="0" bottom="0"/>' +
    '<hp:imgDim dimwidth="' + w + '" dimheight="' + h + '"/>' +
    '<hc:img binaryItemIDRef="' + esc(binId) + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>' +
    '<hp:effects/>' +
    '<hp:sz width="' + w + '" widthRelTo="ABSOLUTE" height="' + h + '" heightRelTo="ABSOLUTE" protect="0"/>' +
    (float
      ? '<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="1" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="' + Math.max(0, Math.round(float.y)) + '" horzOffset="' + Math.max(0, Math.round(float.x)) + '"/>'
      : '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>') +
    '<hp:outMargin left="0" right="0" top="0" bottom="0"/>' +
    '<hp:shapeComment>' + (float ? '서명입니다.' : '그림입니다.') + '</hp:shapeComment></hp:pic>'
}

function picPara(bin, maxW, maxH, horz, pp) {
  const sz = fit(bin, maxW, maxH)
  return {
    h: sz.h,
    xml: '<hp:p id="0" paraPrIDRef="' + (pp === undefined ? 20 : pp) + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
      '<hp:run charPrIDRef="0">' + picXml(bin.id, sz.w, sz.h) + '</hp:run>' + lseg(0, sz.h, horz) + '</hp:p>',
  }
}

/* 증빙(receipts)에서 그림으로 넣을 수 있는 것을 종류별로 가른다. */
export function collectImages(s) {
  const list = s.receipts || []
  const dist = []
  const fuel = []
  const other = []
  const skipped = []
  let n = 0
  for (let i = 0; i < list.length; i++) {
    const r = list[i] || {}
    const bytes = dataUrlToBytes(r.data)
    const info = bytes ? imageInfo(bytes) : null
    if (!info) { if (r.name) skipped.push(r.name); continue }
    n += 1
    const bin = {
      id: 'image' + n, ext: info.ext, mime: info.mime, bytes: bytes,
      w: info.w, h: info.h, name: r.name || ('증빙' + n),
    }
    if (r.tag === 'distance') dist.push(bin)
    else if (r.tag === 'fuel') fuel.push(bin)
    else other.push(bin)
  }
  return { dist: dist, fuel: fuel, other: other, skipped: skipped, all: dist.concat(fuel, other) }
}

function captionPage(text, bin) {
  const pic = picPara(bin, PAGE_W, PAGE_H, 75684, 1)
  return para(run(text, 0), 75684, 0, 0, { pageBreak: true }) + pic.xml
}

/* ---------- 조립 ---------- */

export function buildFareParts(s) {
  const c = compute(s)
  const embed = !(s.opt && s.opt.embedReceipts === false)
  const imgs = collectImages(s)
  const useDist = imgs.dist
  const useFuel = imgs.fuel
  const useOther = embed ? imgs.other : []
  const bins = imgs.dist.concat(imgs.fuel, embed ? imgs.other : [])

  const rows = dataRows(s, c)
  const fuelType = (s.car && s.car.fuelType) || ''
  const baseDate = dotDate(s.car && s.car.baseDate) || dotDate(s.trip && s.trip.startAt)

  /* 1) 위쪽 : 제목 · 머리 행 */
  let pre = SEC_PRE
  pre = pre.replace('rowCnt="4"', 'rowCnt="' + (2 + rows.n) + '"')
  pre = pre.replace(
    '<hp:sz width="74832" widthRelTo="ABSOLUTE" height="12880"',
    '<hp:sz width="74832" widthRelTo="ABSOLUTE" height="' + (HEAD_H + ROW_H * rows.n) + '"')
  pre = pre.replace('기준일: 2026.3.20.', '기준일: ' + (baseDate || ' '))

  /* 2) 가운데 : 표 닫기 · 유종 안내 · 거리/유가 표 머리 */
  const mid = SEC_MID.replace('※ 기간: 출장일 / 경유 적용', '※ 기간: 출장일 / ' + (fuelType || '경유') + ' 적용')

  /* 3) 거리 · 유가 그림 행 */
  const d1 = useDist[0] ? picPara(useDist[0], PIC_CELL_W, PIC_MAX_H, PIC_CELL_W, 20) : null
  const d2 = useDist[1] ? picPara(useDist[1], PIC_CELL_W, PIC_MAX_H, PIC_CELL_W, 20) : null
  const f1 = useFuel[0] ? picPara(useFuel[0], PIC_WIDE_W, PIC_MAX_H, PIC_WIDE_W, 20) : null
  const rowH = Math.max(d1 ? d1.h : 0, d2 ? d2.h : 0, f1 ? f1.h : 0, 3000) + 600
  const empty = function (w) { return para(run(''), w - 1020, 0) }
  const picRow = '<hp:tr>' +
    tc(0, 1, 1, 1, 18780, rowH, d1 ? d1.xml : empty(18780)) +
    tc(1, 1, 1, 1, 18780, rowH, d2 ? d2.xml : empty(18780)) +
    tc(2, 1, 1, 1, 37561, rowH, f1 ? f1.xml : empty(37561)) +
    '</hp:tr>'

  /* 4) 아래쪽 : 붙임 문구 + 넘치는 그림 쪽 */
  const receiptCount = useOther.length || imgs.other.length || 1
  let tail = SEC_TAIL.replace('붙임  영수증 1부. ', '붙임  영수증 ' + receiptCount + '부. ')
  tail = tail.replace(/<\/hs:sec>\s*$/, '')

  let extra = ''
  for (let i = 2; i < useDist.length; i++) extra += captionPage('[거리 확인 캡처 ' + (i + 1) + ']', useDist[i])
  for (let i = 1; i < useFuel.length; i++) extra += captionPage('[유가 확인 캡처 ' + (i + 1) + ']', useFuel[i])
  for (let i = 0; i < useOther.length; i++) extra += captionPage('[증빙 ' + (i + 1) + '] ' + useOther[i].name, useOther[i])

  const section = pre + rows.xml + mid + picRow + tail + extra + '</hs:sec>'

  /* content.hpf */
  let items = ''
  for (let i = 0; i < bins.length; i++) {
    items += '<opf:item id="' + bins[i].id + '" href="BinData/' + bins[i].id + '.' + bins[i].ext +
      '" media-type="' + bins[i].mime + '" isEmbeded="1"/>'
  }
  const hpf = HPF_HEAD + items + HPF_TAIL

  return { section: section, hpf: hpf, bins: bins, skipped: imgs.skipped, rows: rows.n }
}

export async function buildFareForm(s) {
  const parts = buildFareParts(s)
  const zip = new JSZip()
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' })
  zip.file('version.xml', VERSION_XML)
  zip.file('settings.xml', SETTINGS_XML)
  const meta = zip.folder('META-INF')
  meta.file('container.xml', CONTAINER_XML)
  meta.file('container.rdf', CONTAINER_RDF)
  meta.file('manifest.xml', MANIFEST_XML)
  const cont = zip.folder('Contents')
  cont.file('content.hpf', parts.hpf)
  cont.file('header.xml', HEADER_XML)
  cont.file('section0.xml', parts.section)
  if (parts.bins.length) {
    const bd = zip.folder('BinData')
    for (let i = 0; i < parts.bins.length; i++) {
      bd.file(parts.bins[i].id + '.' + parts.bins[i].ext, parts.bins[i].bytes, { binary: true })
    }
  }
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip' })
  return { blob: blob, imageCount: parts.bins.length, skipped: parts.skipped }
}
