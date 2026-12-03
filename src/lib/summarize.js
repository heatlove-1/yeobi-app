/* ------------------------------------------------------------
   summarize.js · 출장보고서 자동 요약 (외부 전송 없음, 브라우저 안에서만 계산)

   공문 · 계획서 · 회의자료 · 연수 안내문 등 "관련 내용"을 붙여넣으면
   - 핵심 문장을 골라 개조식(○ / -)으로 정리한 '주요 내용'
   - 출장 목적 · 참석자 · 장소 · 일시 후보
   - 결과 및 시사점 / 향후 조치 후보
   를 만들어 준다. (요약 모델이 아니라 규칙 기반 추출 요약이므로, 결과는 반드시 한 번 읽어 보고 다듬는다.)
   ------------------------------------------------------------ */

export const SUM_LEVELS = {
  short: { label: '간략', items: 3, chars: 70 },
  normal: { label: '보통', items: 5, chars: 90 },
  detail: { label: '상세', items: 8, chars: 110 },
}

/* ---------- 문서 파일에서 글자만 꺼내기 (.txt .md .hwpx .docx) ---------- */

function decodeXml(s) {
  return String(s || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
}

/* hwpx : Contents/section*.xml 의 <hp:t> 글자를 문단(</hp:p>) 단위로 이어 붙인다 */
export function textFromHwpxXml(xml) {
  const out = []
  const paras = String(xml || '').split(/<\/hp:p>/)
  paras.forEach(function (chunk) {
    let line = ''
    const re = /<hp:t(?:\s[^>]*)?>([\s\S]*?)<\/hp:t>|<hp:t\s*\/>|<hp:lineBreak\s*\/>|<hp:tab\s*\/>/g
    let m
    while ((m = re.exec(chunk)) !== null) {
      if (m[0].indexOf('<hp:lineBreak') === 0) line += '\n'
      else if (m[0].indexOf('<hp:tab') === 0) line += ' '
      else if (m[1] !== undefined) line += m[1].replace(/<[^>]+>/g, '')
    }
    line = decodeXml(line).trim()
    if (line) out.push(line)
  })
  return out.join('\n')
}

/* docx : word/document.xml 의 <w:t> 글자를 문단(</w:p>) 단위로 이어 붙인다 */
export function textFromDocxXml(xml) {
  const out = []
  String(xml || '').split(/<\/w:p>/).forEach(function (chunk) {
    let line = ''
    const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g
    let m
    while ((m = re.exec(chunk)) !== null) {
      if (m[0].indexOf('<w:tab') === 0) line += ' '
      else if (m[0].indexOf('<w:br') === 0) line += '\n'
      else line += m[1]
    }
    line = decodeXml(line).trim()
    if (line) out.push(line)
  })
  return out.join('\n')
}

/* File → 글자. JSZip 은 필요할 때만 불러온다. 지원하지 않는 형식은 Error 를 던진다. */
export async function readTextFromFile(file) {
  const name = String(file && file.name || '').toLowerCase()
  if (/\.(txt|md|csv)$/.test(name) || String(file.type).indexOf('text/') === 0) {
    return await file.text()
  }
  if (/\.(hwpx|docx)$/.test(name)) {
    const JSZip = (await import('jszip')).default
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    if (/\.hwpx$/.test(name)) {
      const names = Object.keys(zip.files)
        .filter(function (n) { return /^Contents\/section\d+\.xml$/i.test(n) })
        .sort()
      if (!names.length) throw new Error('hwpx 본문을 찾지 못했습니다.')
      const parts = []
      for (let i = 0; i < names.length; i++) parts.push(textFromHwpxXml(await zip.file(names[i]).async('string')))
      return parts.join('\n')
    }
    const f = zip.file('word/document.xml')
    if (!f) throw new Error('docx 본문을 찾지 못했습니다.')
    return textFromDocxXml(await f.async('string'))
  }
  if (/\.(hwp|pdf|doc)$/.test(name)) {
    throw new Error('.hwp · .pdf 는 글자를 읽을 수 없습니다. 내용을 복사해 붙여넣거나 .hwpx 로 저장해 올려 주세요.')
  }
  throw new Error('지원하지 않는 형식입니다. (.txt .hwpx .docx 또는 복사 붙여넣기)')
}

/* ---------- 줄 분해 ---------- */

const RE_MARK = /^(\s*)(?:([□■◆◇▣▶▷►]|[ⅠⅡⅢⅣⅤⅥⅦⅧ]+\.?)|([○●◎]|\d{1,2}[.)]|[가-하][.)]|\(\d{1,2}\)|\([가-하]\))|([-–—•·ㆍ▪◦*]|※))\s*/

function levelOf(m) {
  if (m[2]) return 1
  if (m[3]) return /^\d/.test(m[3]) ? 1 : 2
  if (m[4]) return m[4] === '※' ? 4 : 3
  return Math.min(3, 1 + Math.floor((m[1] || '').length / 2))
}

const NOISE = [
  /^[-–—\s]*\d+[-–—\s]*$/, /^page\s*\d+/i, /^https?:\/\//i, /^붙임/, /^끝\.?$/, /^\s*\d+\s*\/\s*\d+\s*$/,
  /^(담당|문의|전화|전송|팩스|이메일|e-?mail|☎|Tel|Fax)/i,
]

function splitLines(text) {
  const rows = []
  String(text || '').replace(/\r/g, '').replace(/[​ \t]/g, ' ').split('\n').forEach(function (raw) {
    const line = raw.replace(/\s+$/g, '')
    if (!line.trim()) return
    if (NOISE.some(function (re) { return re.test(line.trim()) })) return
    const m = line.match(RE_MARK)
    const body = line.replace(RE_MARK, '').replace(/\s+/g, ' ').trim()
    if (!body) return
    rows.push({ level: m && (m[2] || m[3] || m[4]) ? levelOf(m) : 0, body: body })
  })
  return rows
}

/* 한 줄이 너무 길면 문장 단위로 쪼갠다 */
function splitSentences(body) {
  if (body.length <= 70) return [body]
  const parts = body.split(/(?<=[.!?。])\s+(?=\S)/).map(function (x) { return x.trim() }).filter(Boolean)
  return parts.length ? parts : [body]
}

/* ---------- 항목(일시 · 장소 · 참석 · 목적 · 제목) 뽑기 ---------- */

const META = [
  { key: 'title', re: /^(제\s*목|건\s*명|사업명|행사명|회의명|연수명|과정명)\s*[:：]\s*(.+)$/ },
  { key: 'purpose', re: /^(목\s*적|취\s*지|추진\s*목적|개최\s*목적)\s*[:：]\s*(.+)$/ },
  { key: 'when', re: /^(일\s*시|기\s*간|일\s*정|때|운영\s*기간)\s*[:：]\s*(.+)$/ },
  { key: 'place', re: /^(장\s*소|위\s*치|개최\s*장소|개최지)\s*[:：]\s*(.+)$/ },
  { key: 'who', re: /^(참석\s*자|참석\s*대상|참가\s*자|참여\s*대상|대\s*상|참석)\s*[:：]\s*(.+)$/ },
]

/* ---------- 말투 정리 : ~합니다 → ~함 (개조식) ---------- */

const ENDINGS = [
  [/하시기 바랍니다\.?$/, '하기 바람'], [/바랍니다\.?$/, '바람'],
  [/드립니다\.?$/, '드림'], [/하겠습니다\.?$/, '할 예정'], [/겠습니다\.?$/, '할 예정'],
  [/하였습니다\.?$/, '함'], [/했습니다\.?$/, '함'], [/되었습니다\.?$/, '됨'], [/됐습니다\.?$/, '됨'],
  [/하였음\.?$/, '함'], [/합니다\.?$/, '함'], [/됩니다\.?$/, '됨'], [/입니다\.?$/, '임'],
  [/있습니다\.?$/, '있음'], [/없습니다\.?$/, '없음'], [/습니다\.?$/, '음'],
  [/하였다\.?$/, '함'], [/했다\.?$/, '함'], [/되었다\.?$/, '됨'], [/된다\.?$/, '됨'], [/한다\.?$/, '함'],
  [/있다\.?$/, '있음'], [/없다\.?$/, '없음'], [/이다\.?$/, '임'], [/하다\.?$/, '함'],
]

export function toGaejosik(s) {
  let t = String(s || '').trim()
  if (!t) return t
  for (let i = 0; i < ENDINGS.length; i++) {
    if (ENDINGS[i][0].test(t)) { return t.replace(ENDINGS[i][0], ENDINGS[i][1]) }
  }
  return t.replace(/[.。]+$/, '')
}

/* 길이를 줄인다 : 단어 중간에서 자르지 않고 쉼표 · 접속어 앞에서 끊는다 */
function shorten(t, max) {
  if (t.length <= max) return t
  const head = t.slice(0, max + 8)
  const cuts = []
  const re = /[,，;；]|\s(?:및|그리고|또한|등)\s|\s(?:하며|하고|하여|으며|이며)\s/g
  let m
  while ((m = re.exec(head)) !== null) {
    if (m.index >= max * 0.45 && m.index <= max + 4) cuts.push(m.index)
  }
  if (cuts.length) return head.slice(0, cuts[cuts.length - 1]).replace(/[,，;；\s]+$/, '')
  if (t.length <= max * 1.4) return t
  const sp = head.lastIndexOf(' ', max)
  return sp > max * 0.5 ? head.slice(0, sp).replace(/[,，;；\s]+$/, '') + ' 등' : t
}

/* ---------- 점수 ---------- */

const STOP = new Set(('및 등 대한 위한 통한 따라 관련 있는 있음 하는 하여 하고 되는 되어 같은 이번 해당 다음 아래 위와 이에 그리고 또한 ' +
  '다만 있도록 하도록 바랍니다 합니다 입니다 경우 대해 대하여 의한 따른 중 내 외 수 것 때 및 각 본 이 그 저').split(' '))

const JOSA = ['에서는', '으로는', '에게는', '에서', '으로', '에게', '까지', '부터', '이며', '처럼', '보다', '에는', '에도', '와의', '과의',
  '를', '을', '은', '는', '이', '가', '의', '에', '와', '과', '도', '로', '만']

function tokens(s) {
  const out = []
  const m = String(s).match(/[가-힣]{2,}|[A-Za-z]{3,}|\d+[가-힣%]*/g) || []
  m.forEach(function (w) {
    let t = w
    if (/^[가-힣]+$/.test(t) && t.length >= 3) {
      for (let i = 0; i < JOSA.length; i++) {
        const j = JOSA[i]
        if (t.length - j.length >= 2 && t.slice(-j.length) === j) { t = t.slice(0, -j.length); break }
      }
    }
    if (t.length >= 2 && !STOP.has(t)) out.push(t.toLowerCase())
  })
  return out
}

const CUE = /(협의|안건|논의|결정|합의|요청|협조|변경|개선|계획|운영|일정|예산|추진|시행|점검|확인|결과|방안|제출|기한|마감|건의|공유|안내|교육|연수|배부|지원|개최|참여|설명|발표|전달|조정|반영)/g
const RESULT_CUE = /(결과|시사|성과|파악|공감|합의|결정|확인하였|확인함|필요성|효과|개선점|느낀|배운)/
const FOLLOW_CUE = /(향후|예정|추진|계획|제출|요청|협조|조치|후속|까지|반영|공유|전파|안내)/

function jaccard(a, b) {
  if (!a.size || !b.size) return 0
  let inter = 0
  a.forEach(function (x) { if (b.has(x)) inter++ })
  return inter / (a.size + b.size - inter)
}

/* ---------- 메인 ---------- */

export function summarizeForReport(text, opts) {
  const o = opts || {}
  const lv = SUM_LEVELS[o.level] || SUM_LEVELS.normal
  const gae = o.gaejosik !== false

  const rows = splitLines(text)
  const meta = {}
  const body = []

  /* 문서 맨 윗줄이 마침표 없는 짧은 제목이면 제목 후보로만 쓰고 본문에서는 뺀다 */
  if (rows.length > 2 && rows[0].level === 0 && rows[0].body.length <= 45 && !/[.다음임함]$/.test(rows[0].body)) {
    meta.title = rows[0].body
    rows.shift()
  }

  /* 1) 일시 · 장소 · 참석 · 목적 · 제목 줄은 따로 뽑고 본문 후보에서는 뺀다 */
  rows.forEach(function (r) {
    for (let i = 0; i < META.length; i++) {
      const m = r.body.match(META[i].re)
      if (m) { if (!meta[META[i].key]) meta[META[i].key] = m[2].trim(); return }
    }
    body.push(r)
  })

  /* 2) 후보 문장 만들기. 소제목(짧고 아래에 하위 항목이 이어지는 줄)은 묶음 이름으로 쓴다 */
  const cands = []
  let heading = ''
  body.forEach(function (r, idx) {
    const next = body[idx + 1]
    const isHead = r.level > 0 && r.level <= 2 && r.body.length <= 32 &&
      !/[.다음임함]$/.test(r.body) && next && next.level > r.level
    if (isHead) { heading = r.body.replace(/[:：]$/, ''); return }
    if (r.level === 1) heading = ''
    splitSentences(r.body).forEach(function (sent) {
      const t = sent.trim()
      if (t.length < 6 || !/[가-힣\d]/.test(t)) return
      cands.push({ text: t, level: r.level, heading: heading, order: cands.length })
    })
  })

  const tf = {}
  cands.forEach(function (c) {
    c.tok = tokens(c.text)
    c.set = new Set(c.tok)
    c.set.forEach(function (t) { tf[t] = (tf[t] || 0) + 1 })
  })

  cands.forEach(function (c) {
    let base = 0
    c.set.forEach(function (t) { base += tf[t] })
    let sc = c.set.size ? base / Math.pow(c.set.size, 0.6) : 0
    const cues = (c.text.match(CUE) || []).length
    sc += Math.min(cues, 3) * 2
    if (/\d/.test(c.text)) sc += 2
    if (c.order < 3) sc += 2
    if (c.level === 1 || c.level === 2) sc += 1
    if (c.text.length > 140) sc -= 3
    else if (c.text.length < 12) sc -= 1.5
    if (c.level === 4) sc -= 2
    c.score = sc
  })

  /* 3) 점수 순으로 고르되 비슷한 문장은 건너뛴다 */
  const ranked = cands.slice().sort(function (a, b) { return b.score - a.score })
  const pick = []
  ranked.forEach(function (c) {
    if (pick.length >= lv.items) return
    for (let i = 0; i < pick.length; i++) if (jaccard(c.set, pick[i].set) > 0.6) return
    pick.push(c)
  })
  pick.sort(function (a, b) { return a.order - b.order })

  const fmt = function (t) {
    return shorten(gae ? toGaejosik(t) : t, lv.chars)
  }

  /* 4) 개조식 출력 : 소제목이 있으면 ○ 소제목 아래 - 항목, 없으면 ○ 항목 */
  /* 머리표 : 'num' 이면 1) 2) 3) … (나이스 출장보고서에 흔히 쓰는 모양), 아니면 ○ */
  const numbered = o.mark === 'num'
  let seq = 0
  const top = function () { seq += 1; return numbered ? seq + ') ' : '○ ' }
  const lines = []
  const seen = {}
  pick.forEach(function (c) {
    if (c.heading) {
      if (!seen[c.heading]) { seen[c.heading] = 1; lines.push(top() + c.heading) }
      lines.push('  - ' + fmt(c.text))
    } else {
      lines.push(top() + fmt(c.text))
    }
  })

  /* 5) 결과 · 향후 조치 후보 (이미 고른 문장과 겹치지 않게) */
  const chosen = {}
  pick.forEach(function (c) { chosen[c.order] = 1 })
  const rest = cands.filter(function (c) { return !chosen[c.order] })
  const take = function (re, n) {
    return rest.filter(function (c) { return re.test(c.text) }).sort(function (a, b) { return b.score - a.score })
      .slice(0, n).sort(function (a, b) { return a.order - b.order })
      .map(function (c) { return '○ ' + fmt(c.text) })
  }
  const resultLines = take(RESULT_CUE, 3)
  const followLines = take(FOLLOW_CUE, 3).filter(function (l) { return resultLines.indexOf(l) < 0 })

  const clean = function (v) { return String(v || '').replace(/\s+/g, ' ').trim() }
  return {
    main: lines.join('\n'),
    result: resultLines.join('\n'),
    followup: followLines.join('\n'),
    meta: {
      title: clean(meta.title), purpose: clean(meta.purpose), when: clean(meta.when),
      place: clean(meta.place), who: clean(meta.who),
    },
    stats: { sourceLines: rows.length, candidates: cands.length, picked: pick.length },
  }
}
