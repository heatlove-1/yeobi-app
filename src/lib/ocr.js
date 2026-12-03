/* ------------------------------------------------------------
   ocr.js · 지도 길찾기 캡처에서 거리(km) 읽기
   - 이미지는 브라우저 안에서만 처리한다 (tesseract.js, 영문 숫자 인식).
   - 처음 한 번 인식 엔진 · 언어 데이터가 인터넷에서 내려받아진다. (이미지는 전송되지 않음)
   - 한글(kor)까지 읽으면 "통행료 8,400원"도 찾는다. 한글 데이터는 처음 한 번 내려받는 양이 크다.
   ------------------------------------------------------------ */

/* OCR 이 자주 틀리는 글자를 바로잡는다 */
function normalize(t) {
  return String(t || '')
    .replace(/㎞/g, 'km')
    .replace(/\b(\d+(?:\.\d+)?)\s*[kK][rR][nN]\b/g, '$1km')
    .replace(/\b(\d+(?:\.\d+)?)\s*[kK][mM]\b/g, '$1km')
    .replace(/(\d)[oO](?=\d)/g, '$10')
    .replace(/(\d),(\d)(?=\s*km)/gi, '$1.$2')
}

/* 글에서 거리 후보를 위에서부터 순서대로 뽑는다.
   km 값이 있으면 km 만, 없으면 m 값(1000m 미만)을 km 로 바꿔 돌려준다. */
export function parseRouteText(text) {
  const t = normalize(text)
  const kms = []
  const reKm = /(\d{1,4}(?:\.\d{1,2})?)\s*km/gi
  let m
  while ((m = reKm.exec(t)) !== null) {
    const v = Number(m[1])
    if (v >= 0.1 && v <= 2000 && kms.indexOf(v) < 0) kms.push(v)
  }
  if (!kms.length) {
    const reM = /(?:^|[^\d.,])(\d{2,3})\s*m(?![a-zA-Z가-힣])/g
    while ((m = reM.exec(t)) !== null) {
      const v = Math.round(Number(m[1]) / 100) / 10
      if (v >= 0.1 && kms.indexOf(v) < 0) kms.push(v)
    }
  }
  /* 한글 인식이 켜진 경우 : "통행료 8,400원" (글자 사이 공백이 끼어도 허용) */
  const tolls = []
  const reToll = /통\s*행\s*료\s*[:：]?\s*약?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*원?/g
  while ((m = reToll.exec(t)) !== null) {
    const v = Number(m[1].replace(/,/g, ''))
    if (v >= 100 && v <= 200000 && tolls.indexOf(v) < 0) tolls.push(v)
  }
  return { kms: kms.slice(0, 6), tolls: tolls.slice(0, 4), raw: t }
}

/* 캡처에 적힌 출발 · 도착 이름의 순서로 상행(출발→도착) / 하행(도착→출발)을 알아낸다. 못 알아내면 null */
export function detectDirection(text, origin, dest) {
  const norm = function (v) { return String(v || '').replace(/특별자치시|특별자치도|특별시|광역시/g, '').replace(/[^0-9A-Za-z가-힣]/g, '') }
  const t = norm(text)
  const key = function (v) { const n = norm(v); return n.length >= 3 ? n.slice(0, Math.min(5, n.length)) : '' }
  const ko = key(origin)
  const kd = key(dest)
  if (!ko || !kd || ko === kd) return null
  const io = t.indexOf(ko)
  const id = t.indexOf(kd)
  if (io < 0 || id < 0 || io === id) return null
  return io < id ? 'up' : 'back'
}

/* ---------- 이미지 준비 ---------- */

function loadImage(src) {
  return new Promise(function (resolve, reject) {
    const img = new Image()
    img.onload = function () { resolve(img) }
    img.onerror = function () { reject(new Error('이미지를 열지 못했습니다.')) }
    img.src = src
  })
}

/* 원본 이미지의 (x0,y0)-(x1,y1) 구역을 잘라 scale 배로 키운 캔버스. 흑백 · 대비 보정 + 흰 테두리 */
function zoomCanvas(img, x0, y0, x1, y1, scale, border) {
  const sx = Math.max(0, Math.floor(x0))
  const sy = Math.max(0, Math.floor(y0))
  const sw = Math.max(1, Math.min(img.width, Math.ceil(x1)) - sx)
  const sh = Math.max(1, Math.min(img.height, Math.ceil(y1)) - sy)
  const b = border || 0
  const c = document.createElement('canvas')
  c.width = Math.round(sw * scale) + b * 2
  c.height = Math.round(sh * scale) + b * 2
  const g = c.getContext('2d')
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, c.width, c.height)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.filter = 'grayscale(1) contrast(1.35)'
  g.drawImage(img, sx, sy, sw, sh, b, b, Math.round(sw * scale), Math.round(sh * scale))
  return c
}

/* ---------- 지도 캡처에서 거리 읽기 (2단계) ----------
   1단계 : 화면 전체를 읽어 "69.4km" 처럼 보이는 글자의 위치를 찾는다. (작은 글씨라 숫자가 틀릴 수 있음)
   2단계 : 그 자리만 크게 확대해 한 줄로 다시 읽는다. (숫자만 허용 → 정확도가 크게 올라감)
   2단계로 확인한 값만 refined=true 로 돌려주고, 앱은 그 값만 자동 입력한다. */
/* 인식 엔진 준비.
   - 영문(eng) 엔진 : 숫자 · km 를 가장 정확히 읽는다. 위치 찾기와 확대 재확인에 항상 쓴다.
   - 한글(kor+eng) 엔진 : 지명 · 표의 제목 · 날짜(년월일)를 읽는다. 못 받으면(차단 · 오프라인 · 시간 초과) null. */
async function createFn() {
  const T = await import('tesseract.js')
  const create = T.createWorker || (T.default && T.default.createWorker)
  if (!create) throw new Error('OCR 엔진을 불러오지 못했습니다.')
  return create
}

function progressOf(onProgress) {
  return function (m) {
    if (m && m.status === 'recognizing text' && onProgress) onProgress(m.progress || 0)
  }
}

async function openEng(onProgress) {
  const create = await createFn()
  return create('eng', 1, { logger: progressOf(onProgress) })
}

async function openKor(langs, onProgress) {
  if (!langs || langs === 'eng') return null
  try {
    const create = await createFn()
    const p = create(langs, 1, { logger: progressOf(onProgress) })
    return await new Promise(function (resolve) {
      const timer = setTimeout(function () {
        p.then(function (late) { try { late.terminate() } catch (e) { /* ignore */ } }).catch(function () {})
        resolve(null)
      }, 90000)
      p.then(function (v) { clearTimeout(timer); resolve(v) }, function () { clearTimeout(timer); resolve(null) })
    })
  } catch (e) { return null }
}

async function closeWorker(w) {
  if (!w) return
  try { await w.terminate() } catch (e) { /* ignore */ }
}

async function readPage(worker, canvas, psm) {
  try { await worker.setParameters({ tessedit_pageseg_mode: String(psm), tessedit_char_whitelist: '' }) } catch (e) { /* ignore */ }
  const r = await worker.recognize(canvas)
  const d = (r && r.data) || {}
  return { text: d.text || '', words: Array.isArray(d.words) ? d.words : [] }
}

function overlap(a, b) {
  const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
  const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  return ix > 0 && iy > 0 && iy > 0.4 * Math.min(a.y1 - a.y0, b.y1 - b.y0)
}

/* ---------- 지도 캡처에서 거리 읽기 (2단계) ----------
   1단계 : 화면 전체를 읽어 "69.4km" 처럼 보이는 글자의 위치를 찾는다. (작은 글씨라 숫자가 틀릴 수 있음)
           영문 엔진과 한글 엔진이 찾은 위치를 합친다. (엔진마다 놓치는 글자가 달라 한쪽만 쓰면 빠뜨릴 수 있음)
   2단계 : 그 자리만 크게 확대해 영문 엔진으로 한 줄을 다시 읽는다. (숫자 · km 만 허용 → 정확도가 크게 올라감)
   2단계로 확인한 값만 refined=true 로 돌려주고, 앱은 그 값만 자동 입력한다. */
export async function recognizeRoute(dataUrl, onProgress, langs) {
  const korPromise = openKor(langs, onProgress)
  const eng = await openEng(onProgress)
  let kor = null
  try {
    const img = await loadImage(dataUrl)
    const sc1 = img.width < 1000 ? 2 : 1
    const c1 = zoomCanvas(img, 0, 0, img.width, img.height, sc1, 0)
    const pe = await readPage(eng, c1, 11)
    kor = await korPromise
    const pk = kor ? await readPage(kor, c1, 11) : null
    const text = pk ? pk.text : pe.text
    const parsed = parseRouteText(text)
    const parsedEng = pk ? parseRouteText(pe.text) : parsed

    /* km 처럼 보이는 글자 + 위치. 바로 뒤에 "이동"이 오는 구간 안내(11.9km 이동)는 뺀다 */
    const spots = []
    const moving = []
    const collect = function (words) {
      words.forEach(function (w, i) {
        const tx = String((w && w.text) || '')
        const bb = w && w.bbox
        if (!bb || !/\d/.test(tx) || !/k\s*[mrn]|㎞/i.test(tx)) return
        const box = { x0: bb.x0 / sc1, y0: bb.y0 / sc1, x1: bb.x1 / sc1, y1: bb.y1 / sc1 }
        const nxt = String((words[i + 1] && words[i + 1].text) || '')
        if (/이동/.test(nxt) || /이동/.test(tx)) { moving.push(box); return }
        if (!spots.some(function (s) { return overlap(s, box) })) spots.push(box)
      })
    }
    collect(pe.words)
    if (pk) collect(pk.words)
    const targets = spots.filter(function (s) { return !moving.some(function (m) { return overlap(s, m) }) })
    targets.sort(function (a, b) { return a.y0 - b.y0 })

    /* 2단계 */
    const refined = []
    for (let i = 0; i < Math.min(targets.length, 4); i++) {
      const sp = targets[i]
      const h = Math.max(6, sp.y1 - sp.y0)
      const zoom = Math.min(12, Math.max(2, 160 / h))
      const c2 = zoomCanvas(img, sp.x0 - h * 0.8, sp.y0 - h * 0.4, sp.x1 + h * 0.8, sp.y1 + h * 0.4, zoom, 30)
      try { await eng.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.kmKM' }) } catch (e) { /* ignore */ }
      const r2 = await eng.recognize(c2)
      const m = String((r2 && r2.data && r2.data.text) || '').replace(/\s+/g, '').match(/(\d{1,4}(?:\.\d{1,2})?)[kK][mM]/)
      if (m) {
        const v = Number(m[1])
        if (v >= 0.1 && v <= 2000 && refined.indexOf(v) < 0) refined.push(v)
      }
    }
    const usedLangs = kor ? langs : 'eng'
    if (refined.length) return { kms: refined, refined: true, tolls: parsed.tolls, text: text, langs: usedLangs }
    const loose = parsedEng.kms.concat(parsed.kms.filter(function (v) { return parsedEng.kms.indexOf(v) < 0 })).slice(0, 6)
    return { kms: loose, refined: false, tolls: parsed.tolls, text: text, langs: usedLangs }
  } finally {
    await closeWorker(eng)
    await closeWorker(kor || (await korPromise))
  }
}

/* ============================================================
   오피넷 유가 캡처 읽기
   - 평균판매가격 표(구분 | 고급휘발유 | 보통휘발유 | 자동차용경유 | 실내등유)의 날짜별 · 지역별 행,
     그리고 "휘발유 1,745.02" 처럼 이름 옆에 값이 붙은 화면을 읽는다.
   - 1단계 : 화면 전체를 읽어 행(같은 높이의 글자 묶음)으로 나눈다.
   - 2단계 : 가격이 있는 행의 숫자 부분만 크게 확대해 숫자만 다시 읽고, 1단계와 같을 때만 "확인됨"으로 표시한다.
   ============================================================ */

export const FUEL_REGIONS = ['전국', '서울', '부산', '대구', '인천', '광주', '대전', '울산', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주', '세종']

function pad2(n) { return (n < 10 ? '0' : '') + n }

function okDate(y, m, d) {
  return y >= 2008 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= 31
}

/* 글에서 날짜를 찾는다. sure=true 는 "2026년12월10일" · "2026.12.10" · "20261210" 처럼 형식이 뚜렷한 것 */
export function parseDates(text) {
  const t = String(text || '')
  const out = []
  const push = function (y, m, d, sure, idx) {
    y = Number(y); m = Number(m); d = Number(d)
    if (!okDate(y, m, d)) return
    out.push({ date: y + '-' + pad2(m) + '-' + pad2(d), sure: sure, idx: idx })
  }
  let m
  const re1 = /(20\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g
  while ((m = re1.exec(t)) !== null) push(m[1], m[2], m[3], true, m.index)
  const re2 = /(?:^|[^\d])(20\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?!\d)/g
  while ((m = re2.exec(t)) !== null) push(m[1], m[2], m[3], true, m.index)
  const re3 = /(?:^|[^\d.])(20\d{2})(0[1-9]|1[0-2])([0-3]\d)(?![\d.])/g
  while ((m = re3.exec(t)) !== null) push(m[1], m[2], m[3], true, m.index)
  out.sort(function (a, b) { return a.idx - b.idx })
  return out
}

/* 오피넷 제품 이름 → 앱의 유종. 모르는 글자는 '' */
export function fuelTypeOf(word, prev) {
  const w = String(word || '').replace(/\s/g, '')
  const p = String(prev || '').replace(/\s/g, '')
  if (/부탄|LPG/i.test(w)) return 'LPG'
  if (/휘발유/.test(w)) return (/고급/.test(w) || (/고급/.test(p) && !/휘발유/.test(p))) ? '고급휘발유' : '휘발유'
  if (/등유/.test(w)) return '등유'
  if (/경유/.test(w)) return '경유'
  return ''
}

/* 가격처럼 보이는 글자 → 숫자 (원/리터, 300~4000). dotLost=true 는 소수점이 빠져 보인 경우 */
export function priceOf(word) {
  const w = String(word || '').replace(/[,\s]/g, '').replace(/[oO]/g, '0').replace(/[^\d.]+$/, '').replace(/^[^\d]+/, '')
  let m = w.match(/^(\d{3,4})\.(\d{1,2})$/)
  if (m) {
    const v = Number(m[1] + '.' + m[2])
    return v >= 300 && v <= 4000 ? { v: v, dotLost: false } : null
  }
  m = w.match(/^(\d{5,6})$/)
  if (m) {
    const v = Number(m[1]) / 100
    return v >= 300 && v <= 4000 ? { v: v, dotLost: true } : null
  }
  return null
}

/* 글자(words)를 같은 높이끼리 행으로 묶는다 */
export function groupRows(words) {
  const list = (words || []).filter(function (w) { return w && w.bbox && String(w.text || '').trim() }).map(function (w) {
    const b = w.bbox
    return { text: String(w.text).trim(), x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, yc: (b.y0 + b.y1) / 2, h: Math.max(1, b.y1 - b.y0) }
  })
  list.sort(function (a, b) { return a.yc - b.yc })
  const rows = []
  list.forEach(function (w) {
    const last = rows[rows.length - 1]
    if (last && Math.abs(w.yc - last.yc) < Math.max(4, 0.6 * Math.min(w.h, last.h))) {
      last.words.push(w)
      last.yc = (last.yc * (last.words.length - 1) + w.yc) / last.words.length
      last.h = Math.max(last.h, w.h)
    } else {
      rows.push({ words: [w], yc: w.yc, h: w.h })
    }
  })
  rows.forEach(function (r) {
    r.words.sort(function (a, b) { return a.x0 - b.x0 })
    /* 붙여 읽기 : "2314" "." "08" 처럼 쪼개진 숫자, "고" "급" "휘발유" 처럼 글자 단위로 쪼개진 한글 이름.
       한글과 숫자는 서로 붙이지 않는다 ("휘발유 1,745.02" 를 이름과 값으로 나눠 읽어야 하므로) */
    const merged = []
    const isNum = function (s) { return /^[\d.,]+$/.test(s) }
    const isHan = function (s) { return /[가-힣]/.test(s) && !/\d/.test(s) }
    r.words.forEach(function (w) {
      const p = merged[merged.length - 1]
      const gap = p ? w.x0 - p.x1 : Infinity
      const hh = p ? Math.max(p.h, w.h) : w.h
      if (p && ((isNum(p.text) && isNum(w.text) && gap < 0.25 * hh) || (isHan(p.text) && isHan(w.text) && gap < 0.7 * hh))) {
        p.text += w.text; p.x1 = Math.max(p.x1, w.x1); p.y0 = Math.min(p.y0, w.y0); p.y1 = Math.max(p.y1, w.y1)
      } else merged.push(Object.assign({}, w))
    })
    r.words = merged
    r.y0 = Math.min.apply(null, merged.map(function (w) { return w.y0 }))
    r.y1 = Math.max.apply(null, merged.map(function (w) { return w.y1 }))
  })
  return rows
}

const STD_COLS = ['고급휘발유', '휘발유', '경유', '등유']

/* 행 묶음 → 유가 행. (2단계 확인 전) */
export function readFuelRows(rows) {
  let header = null
  let titleDate = ''
  let titleAmbiguous = false
  const out = []
  rows.forEach(function (r) {
    const ws = r.words
    const labels = []
    const prices = []
    ws.forEach(function (w, i) {
      const ft = fuelTypeOf(w.text, i ? ws[i - 1].text : '')
      if (ft) { labels.push({ type: ft, xc: (w.x0 + w.x1) / 2, x1: w.x1, i: i }); return }
      const pr = priceOf(w.text)
      if (pr) prices.push({ v: pr.v, dotLost: pr.dotLost, xc: (w.x0 + w.x1) / 2, x0: w.x0, x1: w.x1, i: i })
    })
    const firstPriceI = prices.length ? prices[0].i : ws.length
    const lead = ws.slice(0, firstPriceI).map(function (w) { return w.text }).join(' ')

    if (!prices.length) {
      if (labels.length) { header = labels; return }
      const ds = parseDates(ws.map(function (w) { return w.text }).join(' '))
      if (ds.length && !out.length) {
        const uniq = ds.map(function (d) { return d.date }).filter(function (v, i, a) { return a.indexOf(v) === i })
        if (uniq.length === 1) { titleDate = uniq[0]; titleAmbiguous = false } else { titleDate = ''; titleAmbiguous = true }
      }
      return
    }

    const row = {
      date: '', dateSure: false, label: '', prices: null, raw: prices.map(function (p) { return p.v }),
      verified: false, assumed: false, dotLost: prices.some(function (p) { return p.dotLost }),
      box: { x0: prices[0].x0, x1: prices[prices.length - 1].x1, y0: r.y0, y1: r.y1 },
    }
    const ds = parseDates(lead)
    if (ds.length) { row.date = ds[0].date; row.dateSure = ds[0].sure }
    else {
      const lm = lead.match(/^[\s년월일~.()\-\/]*(20\d{2})[\s년월일.\-\/]+(\d{1,2})[\s년월일.\-\/]+(\d{1,2})[\s년월일.()\-\/]*$/)
      if (lm && /년/.test(lead) && /월/.test(lead) && /일/.test(lead) && okDate(Number(lm[1]), Number(lm[2]), Number(lm[3]))) {
        row.date = lm[1] + '-' + pad2(Number(lm[2])) + '-' + pad2(Number(lm[3]))
        row.dateSure = true
      }
    }
    const han = lead.replace(/[^가-힣]/g, '')
    for (let i = 0; i < FUEL_REGIONS.length; i++) {
      if (han.indexOf(FUEL_REGIONS[i]) === 0) { row.label = FUEL_REGIONS[i]; break }
    }

    if (labels.length) {
      /* 이름 옆에 값 : 이름 오른쪽의 첫 값과 짝짓는다 */
      const map = {}
      const used = {}
      labels.forEach(function (lb) {
        for (let k = 0; k < prices.length; k++) {
          if (!used[k] && prices[k].i > lb.i) { used[k] = true; if (map[lb.type] === undefined) map[lb.type] = prices[k].v; break }
        }
      })
      if (Object.keys(map).length) { row.prices = map; row.inline = true }
    } else if (header && header.length) {
      /* 표 : 위쪽 제목 줄의 열 위치와 가장 가까운 값 */
      const map = {}
      const gaps = []
      for (let k = 1; k < header.length; k++) gaps.push(Math.abs(header[k].xc - header[k - 1].xc))
      const tol = gaps.length ? Math.min.apply(null, gaps) / 2 : Infinity
      let bad = false
      prices.forEach(function (p) {
        let best = null
        header.forEach(function (hc) {
          const d = Math.abs(hc.xc - p.xc)
          if (!best || d < best.d) best = { d: d, type: hc.type }
        })
        if (best && best.d <= tol && map[best.type] === undefined) map[best.type] = p.v
        else bad = true
      })
      if (!bad && Object.keys(map).length) row.prices = map
    } else if (prices.length === 4) {
      /* 제목 줄을 못 읽었지만 4열 : 오피넷 표준 순서(고급휘발유 · 보통휘발유 · 자동차용경유 · 실내등유)로 본다 */
      const v = row.raw
      if (v[0] > v[1] && v[3] < v[1] && v[3] < v[2]) {
        const map = {}
        STD_COLS.forEach(function (t, k) { map[t] = v[k] })
        row.prices = map
        row.assumed = true
      }
    }
    out.push(row)
  })
  return { rows: out, titleDate: titleDate, titleAmbiguous: titleAmbiguous }
}

/* 읽은 결과로 무엇을 저장하고 무엇을 물어볼지 정한다 (화면과 분리된 순수 함수)
   save   : 날짜 · 유종 · 값이 모두 뚜렷하고 2단계 확인까지 된 것 → 자동 저장
   cands  : 값은 읽었지만 날짜나 열을 확신하지 못하는 것 → 눌러서 저장
   regions: 지역별 표(지역을 한 번 고르면 다음부터 자동) */
export function planFuel(result, opts) {
  const o = opts || {}
  const rows = []
  ;((result && result.rows) || []).forEach(function (r) {
    const last = rows[rows.length - 1]
    const joinable = function (x) { return x && x.inline && x.prices && x.verified && !x.date && !x.label }
    if (joinable(r) && joinable(last) && !Object.keys(r.prices).some(function (k) { return last.prices[k] !== undefined })) {
      last.prices = Object.assign({}, last.prices, r.prices)
      last.raw = last.raw.concat(r.raw)
    } else rows.push(Object.assign({}, r))
  })
  const save = []
  const cands = []
  let regions = null
  const regionRows = rows.filter(function (r) { return !r.date && r.label })
  let rest = rows
  if (regionRows.length >= 2) {
    rest = rows.filter(function (r) { return regionRows.indexOf(r) < 0 })
    const pick = o.region ? regionRows.filter(function (r) { return r.label === o.region })[0] : null
    if (pick && pick.prices && pick.verified && result.titleDate) {
      save.push({ date: result.titleDate, prices: pick.prices, region: pick.label })
    } else {
      regions = {
        date: result.titleDate || '',
        rows: regionRows.filter(function (r) { return r.prices }).map(function (r) { return { label: r.label, prices: r.prices, verified: r.verified } }),
      }
      if (!regions.rows.length) regions = null
    }
  }
  rest.forEach(function (r) {
    const date = r.date || result.titleDate || ''
    const dateSure = r.date ? r.dateSure : !!result.titleDate
    if (date && dateSure && r.prices && r.verified && !r.dotLost) {
      save.push({ date: date, prices: r.prices, region: r.label || '' })
    } else {
      cands.push({ date: date, label: r.label || '', prices: r.prices, raw: r.raw, verified: r.verified })
    }
  })
  return { save: save, cands: cands, regions: regions }
}

export async function recognizeFuel(dataUrl, onProgress, langs) {
  const korPromise = openKor(langs || 'kor+eng', onProgress)
  const eng = await openEng(onProgress)
  let kor = null
  try {
    const img = await loadImage(dataUrl)
    kor = await korPromise
    /* 1단계 : 한글 엔진(없으면 영문)으로 화면 전체 */
    const sc1 = img.width < 1700 ? 2 : (img.width < 2600 ? 1.5 : 1)
    const c1 = zoomCanvas(img, 0, 0, img.width, img.height, sc1, 0)
    const page = await readPage(kor || eng, c1, 6)
    const text = page.text
    const read = readFuelRows(groupRows(page.words))

    /* 2단계 : 행마다 숫자 부분만 확대해 영문 엔진으로 숫자만 다시 읽는다 (다른 엔진으로 교차 확인) */
    const targets = read.rows.slice(0, 40)
    for (let i = 0; i < targets.length; i++) {
      const row = targets[i]
      const b = row.box
      const h = Math.max(6, (b.y1 - b.y0) / sc1)
      const zoom = Math.min(8, Math.max(2, 52 / h))
      const c2 = zoomCanvas(img, b.x0 / sc1 - h * 0.4, b.y0 / sc1 - h * 0.35, b.x1 / sc1 + h * 0.4, b.y1 / sc1 + h * 0.35, zoom, 24)
      try { await eng.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.,' }) } catch (e) { /* ignore */ }
      const r2 = await eng.recognize(c2)
      const toks = String((r2 && r2.data && r2.data.text) || '').trim().split(/\s+/).filter(Boolean)
      const vals = toks.map(function (tk) { const p = priceOf(tk); return p && !p.dotLost ? p.v : null })
      if (vals.length === row.raw.length && vals.every(function (v, k) { return v !== null && v === row.raw[k] })) row.verified = true
      else if (vals.length && vals.every(function (v) { return v !== null })) { row.raw = vals; row.prices = null; row.assumed = false }
      else row.drop = true
      if (onProgress) onProgress((i + 1) / targets.length)
    }
    const kept = targets.filter(function (r) { return !r.drop })
    kept.forEach(function (r) { delete r.box })
    return {
      rows: kept, titleDate: read.titleDate, text: text, langs: kor ? (langs || 'kor+eng') : 'eng',
      looksLikeRoute: parseRouteText(text).kms.length > 0 && !kept.length,
    }
  } finally {
    await closeWorker(eng)
    await closeWorker(kor || (await korPromise))
  }
}

/* 지도 캡처 자리에 유가 화면이 올라왔는지 (글만 보고 가볍게 판단) */
export function looksLikeFuelText(text) {
  const t = String(text || '')
  const n = (t.match(/(?:^|[^\d.])\d{1,2},?\d{3}\.\d{2}(?!\d)/g) || []).length
  return /휘발유|경유|등유|오피넷|원\/리터/.test(t) ? n >= 1 : n >= 3
}
