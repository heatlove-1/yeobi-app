/* ------------------------------------------------------------
   fuelLog.js · 날짜별 유가 저장소
   - 오피넷 캡처에서 읽은 값, 직접 입력한 값을 "날짜 + 유종" 으로 이 컴퓨터에 쌓아 둔다.
   - 유가 기준일(출장 시작일)을 정하면 그날 값이 있으면 자동으로 불러온다.
   - 모양 : { '2026-12-10': { p: { 경유: 1843.96, 휘발유: 1858.8 }, src: { 경유: 'ocr' }, region: '' } }
   ------------------------------------------------------------ */

const KEY_FUELLOG = 'yeobi.v1.fuelLog'
const KEY_SHARED = 'yeobi.v1.shared'

/* 화면에 보여 주는 유종 (오피넷 표의 이름 → 앱의 유종) */
export const LOG_FUELS = ['휘발유', '경유', 'LPG']

function store() {
  try { return localStorage.getItem(KEY_SHARED) === '1' ? sessionStorage : localStorage } catch (e) { return localStorage }
}

function isDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) }

export function loadFuelLog() {
  try {
    const raw = store().getItem(KEY_FUELLOG)
    const v = raw ? JSON.parse(raw) : {}
    const out = {}
    Object.keys(v || {}).forEach(function (d) {
      if (isDate(d) && v[d] && v[d].p) out[d] = { p: v[d].p, src: v[d].src || {}, region: v[d].region || '' }
    })
    return out
  } catch (e) { return {} }
}

export function saveFuelLog(log) {
  try { store().setItem(KEY_FUELLOG, JSON.stringify(log || {})); return true } catch (e) { return false }
}

/* 한 날짜 · 한 유종의 값을 넣는다. v 가 0 이하이면 그 유종을 지운다. (원본을 바꾸지 않고 새 객체를 돌려준다) */
export function putFuel(log, date, type, v, src, region) {
  if (!isDate(date) || !type) return log
  const next = Object.assign({}, log)
  const cur = next[date] || { p: {}, src: {}, region: '' }
  const p = Object.assign({}, cur.p)
  const s = Object.assign({}, cur.src)
  const n = Number(v)
  if (n > 0) { p[type] = Math.round(n * 100) / 100; s[type] = src || 'user' } else { delete p[type]; delete s[type] }
  if (!Object.keys(p).length) { delete next[date]; return next }
  next[date] = { p: p, src: s, region: region !== undefined ? region : cur.region }
  return next
}

/* 여러 유종을 한 번에 */
export function putFuels(log, date, prices, src, region) {
  let next = log
  Object.keys(prices || {}).forEach(function (t) {
    if (Number(prices[t]) > 0) next = putFuel(next, date, t, prices[t], src, region)
  })
  return next
}

export function delFuelDate(log, date) {
  const next = Object.assign({}, log)
  delete next[date]
  return next
}

export function fuelOn(log, date, type) {
  const e = log && log[String(date || '').slice(0, 10)]
  return e && e.p && Number(e.p[type]) > 0 ? Number(e.p[type]) : 0
}

function dayNo(d) {
  const m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) : null
}

/* 그 날짜 값이 없을 때 가장 가까운 날짜의 값 (같은 거리면 앞선 날짜) */
export function nearestFuel(log, date, type) {
  const base = dayNo(String(date || '').slice(0, 10))
  if (base === null) return null
  let best = null
  Object.keys(log || {}).forEach(function (d) {
    const v = fuelOn(log, d, type)
    const n = dayNo(d)
    if (!(v > 0) || n === null || n === base) return
    const gap = Math.abs(n - base)
    if (!best || gap < best.gap || (gap === best.gap && n < base)) best = { date: d, v: v, gap: gap }
  })
  return best
}

/* 최신 날짜부터 */
export function fuelRows(log) {
  return Object.keys(log || {}).sort().reverse().map(function (d) {
    return { date: d, p: log[d].p || {}, src: log[d].src || {}, region: log[d].region || '' }
  })
}

/* 기준단가표에 확인값(검증값 · 직접 저장값)이 있으면 그 기준일의 유가로 한 번 넣어 둔다. 참고값은 넣지 않는다. */
export function seedFromRates(log, rates) {
  if (!rates || !rates.fuel) return log
  let next = log
  Object.keys(rates.fuel).forEach(function (t) {
    const f = rates.fuel[t]
    if (!f || !(Number(f.v) > 0)) return
    if (f.src !== 'verified' && f.src !== 'user') return
    /* 유종마다 확인일이 따로 있다 (예전 저장값은 표 전체의 기준일) */
    const d = isDate(f.asOf) ? f.asOf : rates.baseDate
    if (!isDate(d) || fuelOn(next, d, t) > 0) return
    next = putFuel(next, d, t, f.v, 'base')
  })
  return next
}
