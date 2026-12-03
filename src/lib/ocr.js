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

/* 두 글의 편집 거리 (짧은 글 전용) */
function editDist(a, b) {
  const m = a.length
  const n = b.length
  let prev = []
  for (let j = 0; j <= n; j++) prev[j] = j
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1))
    }
    prev = cur
  }
  return prev[n]
}

/* text 안에서 key 와 (tol 글자까지 틀려도) 맞는 첫 위치. 없으면 -1 */
function findNear(text, key, tol) {
  const exact = text.indexOf(key)
  if (tol <= 0) return exact
  const L = key.length
  /* 정확히 맞는 곳이 뒤에 있어도, 그보다 앞에 비슷하게 맞는 곳이 있으면 앞의 것을 쓴다 (출발 · 도착 칸이 화면 맨 위에 있으므로) */
  const end = exact >= 0 ? exact : text.length
  for (let i = 0; i + L - tol <= text.length && i < end; i++) {
    for (let len = L - tol; len <= L + tol; len++) {
      if (len < 2 || i + len > text.length) continue
      if (editDist(text.substr(i, len), key) <= tol) return i
    }
  }
  return exact
}

/* 캡처에 적힌 출발 · 도착 이름의 순서로 상행(출발→도착) / 하행(도착→출발)을 알아낸다. 못 알아내면 null
   인식이 글자 한두 개를 틀려도(스포츠 → 스포즈) 찾을 수 있게 비슷한 글자열을 찾는다. */
export function detectDirection(text, origin, dest) {
  const norm = function (v) { return String(v || '').replace(/특별자치시|특별자치도|특별시|광역시/g, '').replace(/[^0-9A-Za-z가-힣]/g, '') }
  const t = norm(text)
  const key = function (v) { const n = norm(v); return n.length >= 3 ? n.slice(0, Math.min(8, n.length)) : '' }
  const ko = key(origin)
  const kd = key(dest)
  if (!ko || !kd || ko === kd) return null
  /* 두 이름이 서로 비슷하면(부산교육청 / 부산교육연수원) 틀린 글자를 허용하지 않는다 */
  const alike = editDist(ko, kd) <= 3
  const tolOf = function (k) { return alike ? 0 : Math.floor(k.length / 4) }
  const io = findNear(t, ko, tolOf(ko))
  const id = findNear(t, kd, tolOf(kd))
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

/* 밝기 보정표. 옅은 회색 작은 글씨(지도 화면의 "69.4km")는 보정 세기에 따라 읽히기도 하고 놓치기도 해서 여러 가지를 쓴다. */
const LUTS = {}
function lutOf(mode) {
  if (LUTS[mode]) return LUTS[mode]
  const lut = new Uint8ClampedArray(256)
  for (let v = 0; v < 256; v++) {
    let o
    if (mode === 'strong') o = (v * 0.8 - 128) * 2.2 + 128
    else if (mode === 'strong2') o = (v * 0.72 - 128) * 3 + 128
    else if (mode === 'gamma') o = 255 * Math.pow(v / 255, 2.2)
    else o = (v - 127.5) * 1.35 + 127.5
    lut[v] = o
  }
  LUTS[mode] = lut
  return lut
}

/* 원본 이미지의 (x0,y0)-(x1,y1) 구역을 잘라 scale 배로 키운 캔버스. 흑백 · 대비 보정(mode) + 흰 테두리 */
function zoomCanvas(img, x0, y0, x1, y1, scale, border, mode) {
  const sx = Math.max(0, Math.floor(x0))
  const sy = Math.max(0, Math.floor(y0))
  const sw = Math.max(1, Math.min(img.width, Math.ceil(x1)) - sx)
  const sh = Math.max(1, Math.min(img.height, Math.ceil(y1)) - sy)
  const b = border || 0
  const c = document.createElement('canvas')
  const dw = Math.round(sw * scale)
  const dh = Math.round(sh * scale)
  c.width = dw + b * 2
  c.height = dh + b * 2
  const g = c.getContext('2d', { willReadFrequently: true })
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, c.width, c.height)
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, sx, sy, sw, sh, b, b, dw, dh)
  try {
    const lut = lutOf(mode || 'mild')
    const im = g.getImageData(b, b, dw, dh)
    const d = im.data
    for (let i = 0; i < d.length; i += 4) {
      const v = lut[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]
      d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255
    }
    g.putImageData(im, b, b)
  } catch (e) { /* 보정 없이 진행 */ }
  return c
}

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

function num0(v) { const n = Number(v); return isFinite(n) ? n : 0 }

function overlap(a, b) {
  const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
  const iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  return ix > 0 && iy > 0 && iy > 0.4 * Math.min(a.y1 - a.y0, b.y1 - b.y0)
}

/* ---------- 지도 캡처에서 거리 읽기 ----------
   1단계 : 화면을 읽어 "69.4km" 처럼 보이는 글자의 위치를 찾는다. (작은 글씨라 숫자가 틀릴 수 있음)
           - 전체 화면 캡처면 길찾기 결과가 있는 왼쪽 부분부터 크게 확대해 읽고, 못 찾으면 화면 전체를 읽는다.
           - 영문 엔진과 한글 엔진이 찾은 위치를 합친다. (엔진마다 놓치는 글자가 다름)
   2단계 : 그 자리만 크게 확대해 영문 엔진으로 두 번(좁게 · 넓게) 다시 읽고, 두 번이 같을 때만 "확인됨"으로 본다.
   고르기 : 구간 거리(11.9km 이동) · 지도 축척(2km) 같은 값은 빼고, 출발지–목적지 추정 거리와 너무 다르면 자동 입력하지 않는다. */

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)) }

/* 읽은 글자들을 화면(원본 이미지) 좌표로 */
function wordsOf(page, sc, offX, offY) {
  return ((page && page.words) || []).filter(function (w) { return w && w.bbox && String(w.text || '').trim() }).map(function (w) {
    const b = w.bbox
    return { t: String(w.text).trim(), x0: b.x0 / sc + offX, y0: b.y0 / sc + offY, x1: b.x1 / sc + offX, y1: b.y1 / sc + offY, h: Math.max(1, (b.y1 - b.y0) / sc) }
  })
}

function medianH(ws) {
  const hs = ws.filter(function (w) { return w.t.length >= 2 }).map(function (w) { return w.h }).sort(function (a, b) { return a - b })
  return hs.length ? hs[Math.floor(hs.length / 2)] : 12
}

function sameLine(a, b) {
  const ac = (a.y0 + a.y1) / 2
  const bc = (b.y0 + b.y1) / 2
  return (ac > b.y0 && ac < b.y1) || (bc > a.y0 && bc < a.y1)
}

/* 거리가 적혀 있을 만한 자리를 고른다.
   km   : "69.4km" 처럼 km 가 함께 읽힌 글자 (왼쪽에 떨어져 읽힌 숫자는 붙임)
   num  : 숫자만 읽힌 글자 — 뒤의 km 를 놓쳤을 수 있어 오른쪽을 넓혀 다시 읽는다
   lead : 큰 글씨(소요 시간 "1시간 26분") 바로 오른쪽 — 지도 길찾기의 총 거리는 여기에 작게 적힌다
   lead=true 는 "왼쪽에 더 큰 글씨가 있는 자리", moving=true 는 뒤에 "이동"이 붙은 구간 안내 */
function candidatesOf(ws) {
  const med = medianH(ws)
  const out = []
  const leftBig = function (box, h) {
    return ws.some(function (L) {
      const gap = box.x0 - L.x1
      return sameLine(L, box) && gap > -0.3 * h && gap < 7 * h && L.h >= 1.3 * h && L.h >= 1.2 * med
    })
  }
  const after = function (box) {
    return ws.filter(function (o) { return sameLine(o, box) && o.x0 >= box.x1 - 2 && o.x0 - box.x1 < 4 * (box.y1 - box.y0) })
      .sort(function (a, b) { return a.x0 - b.x0 }).slice(0, 3).map(function (o) { return o.t }).join('')
  }
  const leftNumber = function (w) {
    let best = null
    ws.forEach(function (o) {
      if (o === w || !/^[\d.,]+$/.test(o.t)) return
      const gap = w.x0 - o.x1
      if (sameLine(o, w) && gap > -0.25 * w.h && gap < 0.3 * w.h && (!best || o.x1 > best.x1)) best = o
    })
    return best
  }
  ws.forEach(function (w) {
    const hasKm = /k\s*[mrn]|㎞/i.test(w.t)
    const hasDigit = /\d/.test(w.t)
    const bareKm = /^k\s*m\.?$/i.test(w.t) || w.t === '㎞'
    if (hasKm && (hasDigit || bareKm)) {
      let box = { x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1 }
      let cur = w
      let joined = hasDigit
      for (let k = 0; k < 3; k++) {
        const ln = leftNumber(cur)
        if (!ln) break
        box = { x0: Math.min(box.x0, ln.x0), y0: Math.min(box.y0, ln.y0), x1: Math.max(box.x1, ln.x1), y1: Math.max(box.y1, ln.y1) }
        cur = ln
        joined = true
      }
      if (!joined) return
      const h = box.y1 - box.y0
      out.push({ kind: 'km', box: box, lead: leftBig(box, h), moving: /이동/.test(w.t) || /이동/.test(after(box)) })
      return
    }
    /* 숫자만 읽힌 글자 : 쉼표가 있는 금액(68,800)과 한 자리 숫자는 뺀다 */
    if (/^[\dOo]{1,4}(\.[\dOo]{1,2})?$/.test(w.t) && (w.t.match(/\d/g) || []).length >= 2 && w.h <= 1.25 * med) {
      const box = { x0: w.x0, y0: w.y0, x1: w.x1 + 3.5 * w.h, y1: w.y1 }
      out.push({ kind: 'num', box: box, lead: leftBig(w, w.h), moving: /이동/.test(after(w)) })
    }
  })
  /* 큰 글씨 오른쪽 자리 : 같은 줄에 이어진 큰 글씨 묶음 가운데 숫자가 든 것(소요 시간)만 본다 */
  const bigs = ws.filter(function (L) { return L.h >= 1.35 * med && L.h >= 9 }).sort(function (a, b) { return a.x0 - b.x0 })
  const used = []
  bigs.forEach(function (L) {
    if (used.indexOf(L) >= 0) return
    const run = [L]
    let last = L
    bigs.forEach(function (o) {
      if (o === L || used.indexOf(o) >= 0 || run.indexOf(o) >= 0) return
      if (sameLine(o, last) && o.x0 >= last.x1 - 2 && o.x0 - last.x1 < 1.5 * last.h && o.h >= 0.6 * last.h) { run.push(o); last = o }
    })
    run.forEach(function (o) { used.push(o) })
    if (!run.some(function (o) { return /\d/.test(o.t) })) return
    const y0 = Math.min.apply(null, run.map(function (o) { return o.y0 }))
    const y1 = Math.max.apply(null, run.map(function (o) { return o.y1 }))
    const hh = y1 - y0
    const box = { x0: last.x1 + 0.1 * hh, y0: y0 + 0.15 * hh, x1: last.x1 + 9 * med, y1: y1 + 0.1 * hh }
    if (out.some(function (c) { return c.kind === 'km' && overlap(c.box, box) })) return
    out.push({ kind: 'lead', box: box, lead: true, moving: false })
  })
  return out
}

function readKm(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim()
  let m = null
  const re = /(\d{1,4}(?:\.\d{1,2})?) ?[kK][mM]/g
  let x
  while ((x = re.exec(raw)) !== null) m = x                /* km 바로 앞의 숫자 (여럿이면 마지막) */
  if (!m) return null
  const v = Number(m[1])
  return v >= 0.1 && v <= 2000 ? v : null
}

/* 한 자리를 배율을 달리해 두 번 확대해 읽는다. 두 번이 같아야 확인된 값. → { v, sure } 또는 null */
async function refineSpot(eng, img, cand) {
  const sp = cand.box
  const h = Math.max(6, sp.y1 - sp.y0)
  const zoom = clamp(160 / h, 2, 12)
  const tight = cand.kind === 'km'
  const once = async function (z, padX, padY) {
    const c2 = zoomCanvas(img, sp.x0 - h * padX, sp.y0 - h * padY, sp.x1 + h * padX, sp.y1 + h * padY, z, 30)
    try { await eng.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.kmKM' }) } catch (e) { /* ignore */ }
    const r2 = await eng.recognize(c2)
    return readKm(r2 && r2.data && r2.data.text)
  }
  const a = await once(zoom, tight ? 0.8 : 0.3, 0.4)
  if (a === null && !tight) return null                   /* km 가 없으면 여기서 끝 (숫자만 있던 자리) */
  const b = await once(Math.max(2, zoom * 0.72), tight ? 0.6 : 0.2, 0.3)
  if (a !== null && a === b) return { v: a, sure: true }
  if (a === null && b === null) return null
  /* 두 번이 다르면 한 번 더 읽어 둘이 같은 값으로 정한다 */
  const c = await once(Math.min(12, zoom * 1.3), tight ? 0.7 : 0.25, 0.35)
  if (c !== null && (c === a || c === b)) return { v: c, sure: true }
  if (a === null || b === null) return { v: a === null ? b : a, sure: false }
  return { v: a, sure: false, alt: b }
}

/* 큰 글씨(소요 시간) 오른쪽 구역만 크게 키워 다시 읽고, 그 안의 km 글자 위치를 돌려준다.
   화면 전체를 읽을 때는 큰 글씨 옆의 작은 회색 글씨를 자주 놓치기 때문. */
async function spotsNear(eng, img, box) {
  const h = Math.max(8, box.y1 - box.y0)
  const sc = clamp(110 / h, 2, 8)
  const x0 = Math.max(0, box.x0 - h * 0.2)
  const y0 = Math.max(0, box.y0 - h * 0.25)
  const out = []
  const modes = ['mild', 'strong']
  for (let i = 0; i < modes.length && !out.length; i++) {
    const c = zoomCanvas(img, x0, y0, box.x1 + h * 0.2, box.y1 + h * 0.25, sc, 20, modes[i])
    const page = await readPage(eng, c, 11)
    const ws = wordsOf(page, sc, x0 - 20 / sc, y0 - 20 / sc)
    candidatesOf(ws).forEach(function (cd) { if (cd.kind === 'km') out.push(cd.box) })
  }
  return out
}

/* 확인된 거리 값들(위에서 아래 순) 가운데 편도 총 거리를 고른다.
   expected : 출발지–목적지 추정 거리(km). 모르면 0. → { best, why } why = ok | none | far | tiny */
export function pickDistance(kms, expected) {
  const list = (kms || []).filter(function (v) { return v > 0 })
  if (!list.length) return { best: null, why: 'none' }
  const E = Number(expected) || 0
  let pool = list
  if (E > 0) {
    pool = list.filter(function (v) { return v >= E * 0.4 && v <= E * 2.5 })
    if (!pool.length) return { best: null, why: 'far' }
  }
  const max = Math.max.apply(null, pool)
  const big = pool.filter(function (v) { return v >= 0.5 * max })   /* 구간 거리 · 축척처럼 작은 값은 뺀다 */
  const best = big[0]
  if (!(E > 0) && best < 1) return { best: null, why: 'tiny' }
  return { best: best, why: 'ok' }
}

export async function recognizeRoute(dataUrl, onProgress, langs, opts) {
  const expected = Number(opts && opts.expected) || 0
  const korPromise = openKor(langs, onProgress)
  const eng = await openEng(onProgress)
  let kor = null
  try {
    const img = await loadImage(dataUrl)
    kor = await korPromise
    const W = img.width
    const H = img.height
    const wide = W > 1000
    const regions = []
    if (wide) {
      /* 전체 화면 캡처 : 길찾기 결과는 보통 왼쪽 패널에, 총 거리는 그 위쪽에 있다 */
      const sw = Math.round(Math.min(W, Math.max(520, W * 0.32)))
      const sc = clamp(1500 / sw, 1.5, 2.5)
      regions.push({ x0: 0, y0: 0, x1: sw, y1: Math.round(H * 0.62), sc: sc })
      regions.push({ x0: 0, y0: Math.round(H * 0.55), x1: sw, y1: H, sc: sc })
      regions.push({ x0: sw - 40, y0: 0, x1: W, y1: H, sc: clamp(Math.sqrt(5e6 / ((W - sw) * H)), 1.25, 2), light: true })
    } else {
      regions.push({ x0: 0, y0: 0, x1: W, y1: H, sc: W < 450 ? Math.max(2, Math.min(4, 780 / W)) : 2 })
    }

    const found = []          /* { v, sure, y, lead, moving } */
    const done = []           /* 이미 확대해 읽은 자리 */
    let text = ''
    let textEng = ''
    let korRead = false
    let pick = { best: null, why: 'none' }
    let reads = 0
    const usable = function () { return found.filter(function (f) { return f.sure && !f.moving }).sort(function (a, b) { return a.y - b.y }) }
    const settle = function () {
      const sure = usable()
      const leads = sure.filter(function (f) { return f.lead })
      if (leads.length) {
        /* 소요 시간(큰 글씨) 옆에 적힌 값 = 총 거리 */
        const v = leads[0].v
        if (expected > 0 && (v < expected * 0.4 || v > expected * 2.5)) { pick = { best: null, why: 'far' }; return false }
        pick = { best: v, why: 'ok' }
        return true
      }
      pick = pickDistance(sure.map(function (f) { return f.v }), expected)
      /* 큰 글씨 옆이 아닌 값은 구간 거리일 수 있다 : 추정 거리와 맞고, "이동" 구간을 걸러 낼 수 있을 때(한글 엔진)만 믿는다 */
      return pick.best !== null && expected > 0 && korRead
    }
    const record = function (c, r) {
      let same = found.filter(function (f) { return f.v === r.v && Math.abs(f.y - c.box.y0) < 3 * (c.box.y1 - c.box.y0) })[0]
      if (same) { same.sure = same.sure || r.sure; same.lead = same.lead || c.lead; same.moving = same.moving || c.moving }
      else { same = { v: r.v, sure: r.sure, y: c.box.y0, lead: c.lead, moving: c.moving }; found.push(same) }
      if (r.alt !== undefined) found.push({ v: r.alt, sure: false, y: c.box.y0, lead: false, moving: c.moving })
      return same
    }
    const take = async function (ws) {
      const cands = candidatesOf(ws).filter(function (c) {
        /* 지도 오른쪽 아래 구석의 축척 표시(2km 등)는 뺀다 */
        if (wide && c.box.y0 > H * 0.88 && c.box.x0 > W * 0.72) return false
        return true
      })
      const rank = { km: 0, lead: 1, num: 2 }
      cands.sort(function (a, b) { return (rank[a.kind] - rank[b.kind]) || (a.box.y0 - b.box.y0) })
      let n = 0
      for (let i = 0; i < cands.length && n < 28 && reads < 70; i++) {
        const c = cands[i]
        const old = done.filter(function (o) { return overlap(o.box, c.box) })[0]
        if (old && !(c.kind === 'km' && old.kind !== 'km' && !(old.hit && old.hit.sure))) {
          /* 같은 자리를 다시 만나면 표시만 보탠다 (km 글자를 새로 찾은 경우는 다시 읽는다) */
          if (old.hit) { old.hit.lead = old.hit.lead || c.lead; old.hit.moving = old.hit.moving || c.moving }
          continue
        }
        n += 1
        reads += 1
        const rec = { box: c.box, kind: c.kind, hit: null }
        done.push(rec)
        if (c.kind === 'lead') {
          const near = await spotsNear(eng, img, c.box)
          for (let k = 0; k < Math.min(near.length, 2); k++) {
            reads += 1
            const cc = { kind: 'km', box: near[k], lead: true, moving: false }
            const rr = await refineSpot(eng, img, cc)
            if (rr) rec.hit = record(cc, rr)
          }
          continue
        }
        const r = await refineSpot(eng, img, c)
        if (r) rec.hit = record(c, r)
      }
    }

    let ok = false
    const tollSpots = []
    for (let ri = 0; ri < regions.length && !ok; ri++) {
      const rg = regions[ri]
      const canvasOf = function (mode) { return zoomCanvas(img, rg.x0, rg.y0, rg.x1, rg.y1, rg.sc, 0, mode) }
      /* ① 영문 엔진 · 보통 보정 (숫자 · km 위치) */
      const c1 = canvasOf('mild')
      const p1 = await readPage(eng, c1, 11)
      textEng += (textEng ? '\n' : '') + p1.text
      const ws1 = wordsOf(p1, rg.sc, rg.x0, rg.y0)
      if (ri === 0 && !(opts && opts.noFuelCheck)) {
        /* 오피넷 유가 화면을 붙여넣은 경우 : 숫자가 가득한 표를 거리로 읽느라 시간을 쓰지 않고 바로 알린다 */
        let fuelText = looksLikeFuelText(p1.text) ? p1.text : ''
        if (!fuelText && wide && !candidatesOf(ws1).some(function (c) { return c.kind === 'km' })) {
          /* 전체 화면 캡처인데 왼쪽에 "○○km" 가 없다 → 화면 전체를 한 번 훑어 유가 표가 있는지 본다 */
          const qs = clamp(Math.sqrt(3.2e6 / (W * H)), 1, 2)
          const pq = await readPage(eng, zoomCanvas(img, 0, 0, W, H, qs, 0, 'mild'), 11)
          if (looksLikeFuelText(pq.text)) fuelText = pq.text
        }
        if (fuelText) return { kms: [], refined: false, why: 'fuel', fuelLike: true, tolls: [], text: fuelText, langs: kor ? langs : 'eng' }
      }
      await take(ws1)
      /* ② 한글 엔진 : 지명 · "이동" 구간 · 통행료를 읽고, 영문 엔진이 놓친 자리를 보탠다 */
      if (kor && !rg.light) {
        const pk = await readPage(kor, c1, 11)
        korRead = true
        text += (text ? '\n' : '') + pk.text
        const wk = wordsOf(pk, rg.sc, rg.x0, rg.y0)
        wk.forEach(function (w) { if (/통\s*행|행\s*료/.test(w.t) && tollSpots.length < 3) tollSpots.push(w) })
        await take(wk)
      }
      ok = settle()
      if (ok || rg.light || ri > 0) continue
      /* ③ 못 찾았으면 보정을 바꿔 가며 더 읽는다 (옅은 회색 작은 글씨 대비) */
      const more = ['strong', 'gamma', 'strong2']
      for (let mi = 0; mi < more.length && !ok; mi++) {
        const pm = await readPage(eng, canvasOf(more[mi]), 11)
        await take(wordsOf(pm, rg.sc, rg.x0, rg.y0))
        ok = settle()
      }
    }
    if (!text) text = textEng
    const parsed = parseRouteText(text)
    /* 통행료는 금액이라 한 번 읽은 값을 그대로 쓰지 않는다.
       작은 회색 글씨라 "약 3,400원" 의 '약' 을 숫자로 읽어 "43,400" · "33,400" 이 되는 일이 있다.
       → '통행료' 줄만 확대해 한 줄로 두 번(배율을 달리해) 다시 읽고, 처음 읽은 값까지 세 번이 모두 같을 때만 알려 준다.
         하나라도 다르면 알려 주지 않는다(틀린 금액을 권하는 것보다 권하지 않는 편이 낫다). */
    if (parsed.tolls.length) {
      const checked = []
      if (kor) {
        for (let ti = 0; ti < tollSpots.length; ti++) {
          const sp = tollSpots[ti]
          const h = Math.max(8, sp.y1 - sp.y0)
          const box = [sp.x0 - 0.5 * h, sp.y0 - 0.45 * h, Math.min(W, sp.x1 + 13 * h), sp.y1 + 0.45 * h]
          const sc0 = clamp(30 / h, 1.6, 4)
          const readToll = async function (sc) {
            const pg = await readPage(kor, zoomCanvas(img, box[0], box[1], box[2], box[3], sc, 14, 'mild'), 7)
            const t = parseRouteText(pg.text).tolls
            return t.length ? t[0] : 0
          }
          const a = await readToll(sc0)
          const b = a ? await readToll(sc0 * 1.5) : 0
          if (a && a === b && parsed.tolls.indexOf(a) >= 0 && checked.indexOf(a) < 0) checked.push(a)
        }
      }
      parsed.tolls = checked
    }
    /* 거리에 비해 터무니없이 큰 금액은 잘못 읽은 것으로 본다 (통행료는 km당 200원을 넘기 어렵다) */
    const tollsFor = function (km) {
      return parsed.tolls.filter(function (v) { return v <= Math.max(5000, num0(km) * 200) })
    }
    const usedLangs = kor ? langs : 'eng'
    if (!ok && !(opts && opts.noFuelCheck) && looksLikeFuelText(text + '\n' + textEng)) {
      return { kms: [], refined: false, why: 'fuel', fuelLike: true, tolls: [], text: text + '\n' + textEng, langs: usedLangs }
    }
    const clean = found.filter(function (f) { return !f.moving })
    const values = []
    clean.forEach(function (f) { if (values.indexOf(f.v) < 0) values.push(f.v) })
    if (ok) {
      const rest = values.filter(function (v) { return v !== pick.best })
      return { kms: [pick.best].concat(rest).slice(0, 6), refined: true, why: 'ok', tolls: tollsFor(pick.best), text: text, langs: usedLangs }
    }
    if (values.length) {
      /* 값은 읽었지만 자동 입력할 만큼 확실하지 않음 : 큰 값부터 후보로 */
      const anySure = clean.some(function (f) { return f.sure })
      const why = !anySure ? 'unsure' : (pick.best !== null ? 'nocheck' : pick.why)
      return { kms: values.slice().sort(function (a, b) { return b - a }).slice(0, 6), refined: false, why: why, tolls: [], text: text, langs: usedLangs }
    }
    const pe2 = parseRouteText(textEng)
    const loose = pe2.kms.concat(parsed.kms.filter(function (v) { return pe2.kms.indexOf(v) < 0 })).slice(0, 6)
    return { kms: loose, refined: false, why: loose.length ? 'unsure' : 'none', tolls: [], text: text, langs: usedLangs }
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

/* 행 앞머리 글에서 날짜를 읽는다. 글자 순서가 조금 흐트러져도 숫자 3묶음 + 년월일이면 날짜로 본다. */
function leadDate(lead) {
  const ds = parseDates(lead)
  if (ds.length) return ds[0].date
  const lm = String(lead || '').match(/^[\s년월일~.()\-\/]*(20\d{2})[\s년월일.\-\/]+(\d{1,2})[\s년월일.\-\/]+(\d{1,2})[\s년월일.()\-\/]*$/)
  if (lm && /년/.test(lead) && /월/.test(lead) && /일/.test(lead) && okDate(Number(lm[1]), Number(lm[2]), Number(lm[3]))) {
    return lm[1] + '-' + pad2(Number(lm[2])) + '-' + pad2(Number(lm[3]))
  }
  return ''
}

function addDays(date, n) {
  const m = String(date).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n))
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate())
}

/* 날짜별 표에서 날짜를 못 읽은 행 : 읽은 행을 기준으로 하루씩 이어지는 날짜를 채운다.
   기준이 둘 이상이고 서로 맞아떨어질 때만 확실한 날짜로 보고, 하나뿐이면 짐작(눌러서 저장)으로 둔다. */
export function fillRowDates(rows) {
  const idx = []
  rows.forEach(function (r, i) { if (r.date && r.dateSure && !r.label) idx.push(i) })
  if (!idx.length || rows.some(function (r) { return r.label })) return rows
  const a = idx[0]
  const consistent = idx.every(function (i) { return rows[i].date === addDays(rows[a].date, i - a) })
  if (!consistent) return rows
  rows.forEach(function (r, i) {
    if (r.date) return
    r.date = addDays(rows[a].date, i - a)
    r.dateSure = idx.length >= 2
    r.dateGuess = true
  })
  return rows
}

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
      leadBox: firstPriceI > 0 ? { x0: ws[0].x0, x1: ws[firstPriceI - 1].x1, y0: r.y0, y1: r.y1 } : null,
    }
    const got = leadDate(lead)
    if (got) { row.date = got; row.dateSure = true }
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
    if (kor) {
      /* 날짜 칸의 가로 위치 : 날짜를 읽은 행의 것을 본으로 쓴다 (작은 글씨라 통째로 놓친 행 대비) */
      const tmpl = kept.filter(function (r) { return r.date && r.leadBox })[0]
      for (let i = 0; i < kept.length; i++) {
        const row = kept[i]
        const lb = row.leadBox || (tmpl && row.box ? { x0: tmpl.leadBox.x0, x1: tmpl.leadBox.x1, y0: row.box.y0, y1: row.box.y1 } : null)
        if (row.date || row.label || !lb) continue
        const h = Math.max(6, (lb.y1 - lb.y0) / sc1)
        const c3 = zoomCanvas(img, lb.x0 / sc1 - h * 0.5, lb.y0 / sc1 - h * 0.35, lb.x1 / sc1 + h * 0.5, lb.y1 / sc1 + h * 0.35, clamp(56 / h, 2, 8), 24)
        try { await kor.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '' }) } catch (e) { /* ignore */ }
        const r3 = await kor.recognize(c3)
        const got = leadDate(String((r3 && r3.data && r3.data.text) || '').trim())
        if (got) { row.date = got; row.dateSure = true }
      }
    }
    fillRowDates(kept)
    kept.forEach(function (r) { delete r.box; delete r.leadBox })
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
  const n = fuelPriceCount(t)
  return /휘발유|경유|등유|오피넷|원\/리터|평균판매/.test(t) ? n >= 1 : n >= 3
}

/* 유가처럼 생긴 수(900.00 ~ 2999.99, 소수 둘째 자리)가 몇 개 있는지.
   "1,858.80" 의 쉼표 · 마침표를 서로 바꿔 읽은 것("1.858,80")도 센다. 날짜(2026.12.04)는 세지 않는다. */
export function fuelPriceCount(text) {
  const re = /(^|[^\d.,])(\d)[.,]?(\d{3})[.,](\d{2})(?!\d)(?![.,]\d)/g
  const t = String(text || '')
  let n = 0
  let m
  while ((m = re.exec(t))) {
    const v = Number(m[2] + m[3] + '.' + m[4])
    if (v >= 900 && v <= 2999.99) n += 1
  }
  return n
}
