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
  const reToll = /통\s*행\s*료\s*[:：]?\s*(\d{1,3}(?:,\d{3})+|\d{3,6})\s*원?/g
  while ((m = reToll.exec(t)) !== null) {
    const v = Number(m[1].replace(/,/g, ''))
    if (v >= 100 && v <= 200000 && tolls.indexOf(v) < 0) tolls.push(v)
  }
  return { kms: kms.slice(0, 6), tolls: tolls.slice(0, 4), raw: t }
}

/* 이미지(data URL) → 글자. 진행률(0~1)을 onProgress 로 알린다. */
export async function recognizeImage(dataUrl, onProgress, langs) {
  const T = await import('tesseract.js')
  const create = T.createWorker || (T.default && T.default.createWorker)
  if (!create) throw new Error('OCR 엔진을 불러오지 못했습니다.')
  /* 한글 데이터(kor)가 안 받아지면 영문만으로 다시 시도한다 */
  if (langs && langs !== 'eng') {
    try { return await recognizeWith(create, dataUrl, onProgress, langs) } catch (e) { /* eng 로 재시도 */ }
  }
  return await recognizeWith(create, dataUrl, onProgress, 'eng')
}

async function recognizeWith(create, dataUrl, onProgress, langs) {
  const worker = await create(langs, 1, {
    logger: function (m) {
      if (m && m.status === 'recognizing text' && onProgress) onProgress(m.progress || 0)
    },
  })
  try {
    const r = await worker.recognize(dataUrl)
    return (r && r.data && r.data.text) || ''
  } finally {
    try { await worker.terminate() } catch (e) { /* ignore */ }
  }
}
