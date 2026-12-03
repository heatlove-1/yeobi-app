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
export async function recognizeRoute(dataUrl, onProgress, langs) {
  const T = await import('tesseract.js')
  const create = T.createWorker || (T.default && T.default.createWorker)
  if (!create) throw new Error('OCR 엔진을 불러오지 못했습니다.')
  let worker = null
  let usedLangs = langs || 'eng'
  const progress = function (m) {
    if (m && m.status === 'recognizing text' && onProgress) onProgress(m.progress || 0)
  }
  if (usedLangs !== 'eng') {
    try { worker = await create(usedLangs, 1, { logger: progress }) } catch (e) { worker = null }
  }
  if (!worker) { usedLangs = 'eng'; worker = await create('eng', 1, { logger: progress }) }

  try {
    const img = await loadImage(dataUrl)
    /* 1단계 */
    const sc1 = img.width < 1000 ? 2 : 1
    const c1 = zoomCanvas(img, 0, 0, img.width, img.height, sc1, 0)
    try { await worker.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' }) } catch (e) { /* ignore */ }
    const r1 = await worker.recognize(c1)
    const d1 = (r1 && r1.data) || {}
    const text = d1.text || ''
    const words = Array.isArray(d1.words) ? d1.words : []
    const parsed = parseRouteText(text)

    /* km 처럼 보이는 글자 + 위치 (위쪽부터). 바로 뒤에 "이동"이 오는 구간 안내(11.9km 이동)는 뺀다 */
    const spots = []
    words.forEach(function (w, i) {
      const tx = String((w && w.text) || '')
      const bb = w && w.bbox
      if (!bb || !/\d/.test(tx) || !/k\s*[mrn]|㎞/i.test(tx)) return
      const nxt = String((words[i + 1] && words[i + 1].text) || '')
      if (/이동/.test(nxt) || /이동/.test(tx)) return
      spots.push({ x0: bb.x0 / sc1, y0: bb.y0 / sc1, x1: bb.x1 / sc1, y1: bb.y1 / sc1 })
    })
    spots.sort(function (a, b) { return a.y0 - b.y0 })

    /* 2단계 */
    const refined = []
    for (let i = 0; i < Math.min(spots.length, 4); i++) {
      const sp = spots[i]
      const h = Math.max(6, sp.y1 - sp.y0)
      const zoom = Math.min(12, Math.max(2, 160 / h))
      const c2 = zoomCanvas(img, sp.x0 - h * 0.8, sp.y0 - h * 0.4, sp.x1 + h * 0.8, sp.y1 + h * 0.4, zoom, 30)
      try { await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789.kmKM' }) } catch (e) { /* ignore */ }
      const r2 = await worker.recognize(c2)
      const m = String((r2 && r2.data && r2.data.text) || '').replace(/\s+/g, '').match(/(\d{1,4}(?:\.\d{1,2})?)[kK][mM]/)
      if (m) {
        const v = Number(m[1])
        if (v >= 0.1 && v <= 2000 && refined.indexOf(v) < 0) refined.push(v)
      }
    }
    if (refined.length) return { kms: refined, refined: true, tolls: parsed.tolls, text: text, langs: usedLangs }
    return { kms: parsed.kms, refined: false, tolls: parsed.tolls, text: text, langs: usedLangs }
  } finally {
    try { await worker.terminate() } catch (e) { /* ignore */ }
  }
}
