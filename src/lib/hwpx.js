import JSZip from 'jszip'

/* ------------------------------------------------------------
   HWPX writer  (OWPML / ZIP+XML)
   ------------------------------------------------------------ */

export function esc(v) {
  const s = v === null || v === undefined ? '' : String(v)
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export const CH = { body: 0, bold: 1, title: 2, small: 3, h2: 4, rep: 5, repB: 6 }
export const AL = { just: 0, center: 1, right: 2, titleP: 3, head: 4, left: 5 }

const LSEG = '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="1000" textheight="1000" baseline="850" spacing="600" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray>'

export function p(text, char, para) {
  const c = char === undefined ? CH.body : char
  const a = para === undefined ? AL.just : para
  const lines = String(text === null || text === undefined ? '' : text).split('\n')
  return lines
    .map(function (line) {
      return (
        '<hp:p id="0" paraPrIDRef="' + a + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
        '<hp:run charPrIDRef="' + c + '"><hp:t>' + esc(line) + '</hp:t></hp:run>' +
        LSEG + '</hp:p>'
      )
    })
    .join('')
}

/* 한 문단에 글자 모양이 다른 조각을 이어 쓴다. runs : [[글, 글자모양], …] */
export function pRuns(runs, para) {
  const a = para === undefined ? AL.just : para
  let inner = ''
  ;(runs || []).forEach(function (r) {
    const txt = String(r[0] === null || r[0] === undefined ? '' : r[0])
    if (txt === '') return
    inner += '<hp:run charPrIDRef="' + (r[1] === undefined ? CH.body : r[1]) + '"><hp:t>' + esc(txt) + '</hp:t></hp:run>'
  })
  if (!inner) inner = '<hp:run charPrIDRef="' + CH.body + '"><hp:t></hp:t></hp:run>'
  return '<hp:p id="0" paraPrIDRef="' + a + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' + inner + LSEG + '</hp:p>'
}

function tc(txt, col, row, w, h, colspan, rowspan, head, align, plain, ch) {
  return (
    '<hp:tc name="" header="' + (head ? 1 : 0) + '" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + (plain ? 1 : (head ? 4 : 3)) + '">' +
    '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
    p(txt, ch !== undefined ? ch : (head ? CH.bold : CH.body), align) +
    '</hp:subList>' +
    '<hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/>' +
    '<hp:cellSpan colSpan="' + colspan + '" rowSpan="' + rowspan + '"/>' +
    '<hp:cellSz width="' + w + '" height="' + h + '"/>' +
    '<hp:cellMargin left="283" right="283" top="141" bottom="141"/></hp:tc>'
  )
}

/* rows: [[{t, colspan, rowspan, head, align, ch}]], widths: number[] (HWPUNIT). opt.plain : 테두리 없는 표(줄 맞춤용) */
export function tbl(rows, widths, id, opt) {
  const plain = !!(opt && opt.plain)
  const tid = id === undefined ? 1 : id
  const rowCnt = rows.length
  const colCnt = widths.length
  let total = 0
  for (let i = 0; i < widths.length; i++) total += widths[i]
  const rowH = 1200
  let out = ''
  out += '<hp:p id="0" paraPrIDRef="' + AL.center + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="0">'
  out += '<hp:tbl id="' + tid + '" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="1" rowCnt="' + rowCnt + '" colCnt="' + colCnt + '" cellSpacing="0" borderFillIDRef="' + (plain ? 1 : 2) + '" noAdjust="0">'
  out += '<hp:sz width="' + total + '" height="' + rowH * rowCnt + '" widthRelTo="ABSOLUTE" heightRelTo="ABSOLUTE" protect="0"/>'
  out += '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>'
  out += '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="283" right="283" top="141" bottom="141"/>'

  /* 점유 그리드 : rowspan 으로 가려진 칸은 건너뛴다 */
  const taken = []
  for (let r = 0; r < rowCnt; r++) {
    taken.push(new Array(colCnt).fill(false))
  }

  for (let r = 0; r < rows.length; r++) {
    out += '<hp:tr>'
    let c = 0
    for (let i = 0; i < rows[r].length; i++) {
      const it = rows[r][i] || {}
      const span = it.colspan || 1
      const rspan = it.rowspan || 1
      while (c < colCnt && taken[r][c]) c += 1
      if (c >= colCnt) break
      let w = 0
      for (let k = c; k < c + span && k < colCnt; k++) w += widths[k]
      for (let rr = r; rr < r + rspan && rr < rowCnt; rr++) {
        for (let cc = c; cc < c + span && cc < colCnt; cc++) taken[rr][cc] = true
      }
      out += tc(it.t, c, r, w, rowH * rspan, span, rspan, !!it.head, it.align === undefined ? AL.center : it.align, plain, it.ch)
      c += span
    }
    out += '</hp:tr>'
  }
  out += '</hp:tbl></hp:run>' + LSEG + '</hp:p>'
  return out
}

/* ============================================================
   images  (BinData + <hp:pic>)
   ============================================================ */

export function dataUrlToBytes(dataUrl) {
  const parts = String(dataUrl || '').split(',')
  if (parts.length < 2) return null
  try {
    const bin = atob(parts[1].replace(/\s/g, ''))
    const buf = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i)
    return buf
  } catch (e) {
    return null
  }
}

function be32(u, i) { return ((u[i] << 24) | (u[i + 1] << 16) | (u[i + 2] << 8) | u[i + 3]) >>> 0 }
function be16(u, i) { return (u[i] << 8) | u[i + 1] }
function le16(u, i) { return u[i] | (u[i + 1] << 8) }
function le32(u, i) { return u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24) }

/* 한글이 그림으로 받아들이는 형식만 인식한다. (png / jpg / gif / bmp) */
export function imageInfo(u) {
  if (!u || u.length < 16) return null

  if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) {
    const w = be32(u, 16)
    const h = be32(u, 20)
    if (w > 0 && h > 0) return { ext: 'png', mime: 'image/png', w: w, h: h }
    return null
  }

  if (u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46) {
    const w = le16(u, 6)
    const h = le16(u, 8)
    if (w > 0 && h > 0) return { ext: 'gif', mime: 'image/gif', w: w, h: h }
    return null
  }

  if (u[0] === 0x42 && u[1] === 0x4d) {
    const w = Math.abs(le32(u, 18))
    const h = Math.abs(le32(u, 22))
    if (w > 0 && h > 0) return { ext: 'bmp', mime: 'image/bmp', w: w, h: h }
    return null
  }

  if (u[0] === 0xff && u[1] === 0xd8) {
    let i = 2
    while (i + 9 < u.length) {
      if (u[i] !== 0xff) { i += 1; continue }
      const m = u[i + 1]
      if (m === 0xff) { i += 1; continue }
      if (m === 0x01 || (m >= 0xd0 && m <= 0xd9)) { i += 2; continue }
      const seg = be16(u, i + 2)
      if (seg < 2) break
      const isSOF = m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc
      if (isSOF) {
        const h = be16(u, i + 5)
        const w = be16(u, i + 7)
        if (w > 0 && h > 0) return { ext: 'jpg', mime: 'image/jpeg', w: w, h: h }
        return null
      }
      i += 2 + seg
    }
    return null
  }

  return null
}

let PIC_SEQ = 1500000000
function picId() { PIC_SEQ += 1; return PIC_SEQ }

/* 그림 한 장을 담은 단락. w / h 는 HWPUNIT. */
export function pic(binId, w, h) {
  const cx = Math.round(w / 2)
  const cy = Math.round(h / 2)
  const a = picId()
  const b = picId()
  return (
    '<hp:p id="0" paraPrIDRef="' + AL.center + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
    '<hp:run charPrIDRef="' + CH.body + '">' +
    '<hp:pic textWrap="SQUARE" textFlow="BOTH_SIDES" reverse="0" id="' + a + '" zOrder="0" numberingType="PICTURE" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + b + '">' +
    '<hp:offset x="0" y="0"/>' +
    '<hp:orgSz width="' + w + '" height="' + h + '"/>' +
    '<hp:curSz width="' + w + '" height="' + h + '"/>' +
    '<hp:flip horizontal="0" vertical="0"/>' +
    '<hp:rotationInfo angle="0" centerX="' + cx + '" centerY="' + cy + '" rotateimage="1"/>' +
    '<hp:renderingInfo>' +
    '<hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>' +
    '<hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>' +
    '<hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>' +
    '</hp:renderingInfo>' +
    '<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + w + '" y="0"/><hc:pt2 x="' + w + '" y="' + h + '"/><hc:pt3 x="0" y="' + h + '"/></hp:imgRect>' +
    '<hp:imgClip left="0" right="' + w + '" top="0" bottom="' + h + '"/>' +
    '<hp:inMargin left="0" right="0" top="0" bottom="0"/>' +
    '<hp:imgDim dimwidth="' + w + '" dimheight="' + h + '"/>' +
    '<hc:img binaryItemIDRef="' + esc(binId) + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>' +
    '<hp:effects/>' +
    '<hp:sz width="' + w + '" height="' + h + '" widthRelTo="ABSOLUTE" heightRelTo="ABSOLUTE" protect="0"/>' +
    '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="CENTER" vertOffset="0" horzOffset="0"/>' +
    '<hp:outMargin left="0" right="0" top="0" bottom="0"/>' +
    '<hp:shapeComment/>' +
    '</hp:pic></hp:run>' +
    '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="' + h + '" textheight="' + h + '" baseline="' + Math.round(h * 0.85) + '" spacing="600" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray>' +
    '</hp:p>'
  )
}

/* 다음 쪽으로 넘기는 빈 단락 */
export function pageBreak() {
  return '<hp:p id="0" paraPrIDRef="' + AL.just + '" styleIDRef="0" pageBreak="1" columnBreak="0" merged="0">' +
    '<hp:run charPrIDRef="' + CH.body + '"><hp:t/></hp:run>' + LSEG + '</hp:p>'
}

/* ---------- static parts ---------- */

const VERSION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.4" application="yeobi-app" appVersion="6.0"/>'

const CONTAINER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>'

const MANIFEST = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" odf:version="1.2"><odf:file-entry odf:full-path="/" odf:media-type="application/hwp+zip"/><odf:file-entry odf:full-path="Contents/header.xml" odf:media-type="application/xml"/><odf:file-entry odf:full-path="Contents/section0.xml" odf:media-type="application/xml"/><odf:file-entry odf:full-path="settings.xml" odf:media-type="application/xml"/></odf:manifest>'

const SETTINGS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="http://www.hancom.co.kr/hwpml/2011/config"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/><config:config-item-set name="unknown"/></ha:HWPApplicationSetting>'

/* content.hpf 의 BinData 항목 */
function binItems(bins) {
  const list = bins || []
  let out = ''
  for (let i = 0; i < list.length; i++) {
    out += '<opf:item id="' + esc(list[i].id) + '" href="BinData/' + esc(list[i].id) + '.' + esc(list[i].ext) +
      '" media-type="' + esc(list[i].mime) + '" isEmbeded="1"/>'
  }
  return out
}

/* header.xml 의 BinData 선언 (refList 의 마지막) */
function binDataList(bins) {
  const list = bins || []
  if (!list.length) return ''
  let out = '<hh:binDataList itemCnt="' + list.length + '">'
  for (let i = 0; i < list.length; i++) {
    out += '<hh:binItem id="' + i + '" Type="Embedding" BinData="' + esc(list[i].id) + '.' + esc(list[i].ext) +
      '" Format="' + esc(list[i].ext) + '"/>'
  }
  return out + '</hh:binDataList>'
}

function hpf(title, bins) {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<hpf:HWPApplicationSetting xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container">' +
    '<opf:package version="" unique-identifier="" id=""><opf:metadata>' +
    '<opf:title>' + esc(title) + '</opf:title><opf:language>ko</opf:language>' +
    '<opf:meta name="creator" content="yeobi-app"/></opf:metadata>' +
    '<opf:manifest>' +
    '<opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
    '<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>' +
    '<opf:item id="settings" href="settings.xml" media-type="application/xml"/>' +
    binItems(bins) +
    '</opf:manifest><opf:spine>' +
    '<opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/>' +
    '</opf:spine></opf:package></hpf:HWPApplicationSetting>'
}

function fontfaces() {
  const langs = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER']
  const faces = ['함초롬바탕', '함초롬돋움']
  let out = '<hh:fontfaces itemCnt="' + langs.length + '">'
  for (let i = 0; i < langs.length; i++) {
    out += '<hh:fontface lang="' + langs[i] + '" fontCnt="' + faces.length + '">'
    for (let j = 0; j < faces.length; j++) {
      out += '<hh:font id="' + j + '" face="' + faces[j] + '" type="TTF" isEmbedded="0">' +
        '<hh:typeInfo familyType="FCAT_GOTHIC" weight="0" proportion="0" contrast="0" strokeVariation="0" armStyle="0" letterform="0" midline="0" xHeight="0"/></hh:font>'
    }
    out += '</hh:fontface>'
  }
  return out + '</hh:fontfaces>'
}

function charPr(id, height, bold, face) {
  const f = face || 0
  return '<hh:charPr id="' + id + '" height="' + height + '" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">' +
    '<hh:fontRef hangul="' + f + '" latin="' + f + '" hanja="' + f + '" japanese="' + f + '" other="' + f + '" symbol="' + f + '" user="' + f + '"/>' +
    '<hh:ratio hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:spacing hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    '<hh:relSz hangul="100" latin="100" hanja="100" japanese="100" other="100" symbol="100" user="100"/>' +
    '<hh:offset hangul="0" latin="0" hanja="0" japanese="0" other="0" symbol="0" user="0"/>' +
    (bold ? '<hh:bold/>' : '') +
    '<hh:underline type="NONE" shape="SOLID" color="#000000"/>' +
    '<hh:strikeout shape="NONE" color="#000000"/>' +
    '<hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/>' +
    '</hh:charPr>'
}

function paraPr(id, align, prev) {
  return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">' +
    '<hh:align horizontal="' + align + '" vertical="BASELINE"/>' +
    '<hh:heading type="NONE" idRef="0" level="0"/>' +
    '<hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>' +
    '<hh:margin><hc:intent value="0" unit="HWPUNIT"/><hc:left value="0" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/>' +
    '<hc:prev value="' + (prev || 0) + '" unit="HWPUNIT"/><hc:next value="0" unit="HWPUNIT"/></hh:margin>' +
    '<hh:lineSpacing type="PERCENT" value="160" unit="HWPUNIT"/>' +
    '<hh:border borderFillIDRef="1" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/>' +
    '</hh:paraPr>'
}

function borderFill(id, solid, fill) {
  const t = solid ? 'SOLID' : 'NONE'
  const w = solid ? '0.12 mm' : '0.1 mm'
  const bg = fill
    ? '<hc:fillBrush><hc:winBrush faceColor="' + fill + '" hatchColor="#999999" alpha="0"/></hc:fillBrush>'
    : ''
  return '<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">' +
    '<hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
    '<hh:leftBorder type="' + t + '" width="' + w + '" color="#000000"/>' +
    '<hh:rightBorder type="' + t + '" width="' + w + '" color="#000000"/>' +
    '<hh:topBorder type="' + t + '" width="' + w + '" color="#000000"/>' +
    '<hh:bottomBorder type="' + t + '" width="' + w + '" color="#000000"/>' +
    '<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>' + bg + '</hh:borderFill>'
}

function header(bins) {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" version="1.4" secCnt="1">' +
  '<hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/>' +
  '<hh:refList>' +
  fontfaces() +
  '<hh:borderFills itemCnt="4">' + borderFill(1, false) + borderFill(2, true) + borderFill(3, true) + borderFill(4, true, '#EFEFEF') + '</hh:borderFills>' +
  '<hh:charProperties itemCnt="7">' +
  charPr(0, 1000, false) + charPr(1, 1000, true) + charPr(2, 1700, true, 1) + charPr(3, 900, false) + charPr(4, 1200, true, 1) +
  charPr(5, 1200, false) + charPr(6, 1200, true) +
  '</hh:charProperties>' +
  '<hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties>' +
  '<hh:paraProperties itemCnt="6">' +
  paraPr(0, 'JUSTIFY') + paraPr(1, 'CENTER') + paraPr(2, 'RIGHT') + paraPr(3, 'CENTER', 600) + paraPr(4, 'LEFT', 500) + paraPr(5, 'LEFT') +
  '</hh:paraProperties>' +
  '<hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles>' +
  binDataList(bins) +
  '</hh:refList></hh:head>'
}

const SECPR = '<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="MM" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">' +
  '<hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0" strtnum="0"/>' +
  '<hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>' +
  '<hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>' +
  '<hp:pagePr landscape="WIDELY" width="59528" height="84188" gutterType="LEFT_ONLY">' +
  '<hp:margin header="4252" footer="4252" gutter="0" left="8504" right="8504" top="5668" bottom="4252"/></hp:pagePr>' +
  '<hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>' +
  '<hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/>' +
  '<hp:noteSpacing betweenNotes="850" belowLine="567" aboveLine="850"/>' +
  '<hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr>' +
  '<hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/>' +
  '<hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/>' +
  '<hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/>' +
  '<hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>' +
  '<hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER">' +
  '<hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill></hp:secPr>'

function titlePara(title) {
  return '<hp:p id="0" paraPrIDRef="' + AL.center + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
    '<hp:run charPrIDRef="' + CH.title + '">' + SECPR + '<hp:t>' + esc(title) + '</hp:t></hp:run>' +
    '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" vertsize="1700" textheight="1700" baseline="1445" spacing="1020" horzpos="0" horzsize="42520" flags="393216"/></hp:linesegarray></hp:p>'
}

function section(title, body) {
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core">' +
    titlePara(title) + body + '</hs:sec>'
}

/* Build a .hwpx Blob. `body` is XML built with p() / tbl(). */
export async function buildHwpx(title, body, bins) {
  const list = bins || []
  const zip = new JSZip()
  zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' })
  zip.file('version.xml', VERSION)
  zip.file('settings.xml', SETTINGS)
  zip.folder('META-INF').file('container.xml', CONTAINER)
  zip.folder('META-INF').file('manifest.xml', MANIFEST)
  const c = zip.folder('Contents')
  c.file('content.hpf', hpf(title, list))
  c.file('header.xml', header(list))
  c.file('section0.xml', section(title, body))
  if (list.length) {
    const bd = zip.folder('BinData')
    for (let i = 0; i < list.length; i++) {
      bd.file(list[i].id + '.' + list[i].ext, list[i].bytes, { binary: true })
    }
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip' })
}
