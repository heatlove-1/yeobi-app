/* ------------------------------------------------------------
   state defaults · calculation · local storage
   ------------------------------------------------------------ */

const KEY = 'yeobi.v3.state'
const KEY_ROUTES = 'yeobi.v3.routes'
const KEY_PEOPLE = 'yeobi.v3.people'
const KEY_PREFS = 'yeobi.v3.prefs'

export const DEFAULTS = {
  basic: { org: '', dept: '', rank: '', name: '', grade: '제2호', applyDate: today() },
  trip: {
    title: '', startAt: '', endAt: '', origin: '', dest: '',
    purpose: '', detail: '', transport: '자가용', roundTrip: true, area: '관외',
  },
  companions: [],
  car: {
    useApi: false, apiProvider: 'kakao', apiKey: '',
    distance: 0, fuelPrice: 1700, efficiency: 12, unitRate: 350,
    mode: 'efficiency', toll: 0, parking: 0, legs: [],
  },
  fare: { publicFare: 0, fareNote: '' },
  allow: {
    dailyRate: 20000, dailyDays: 1,
    mealRate: 25000, mealDays: 0,
    lodgeRate: 70000, lodgeNights: 0,
    etc: 0, etcNote: '',
    deductCard: 0, deductPrepaid: 0,
  },
  receipts: [],
  report: { refs: '', main: '', result: '', followup: '', attachNote: '' },
}

export function today() {
  const d = new Date()
  const z = (n) => String(n).padStart(2, '0')
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate())
}

export function num(v) {
  const n = Number(String(v === null || v === undefined ? 0 : v).replace(/[^0-9.-]/g, ''))
  return isFinite(n) ? n : 0
}

export function won(v) {
  return num(v).toLocaleString('ko-KR')
}

export function round10(v) {
  return Math.round(num(v) / 10) * 10
}

/* ---------- calculation ---------- */

export function compute(s) {
  const car = s.car || {}
  const allow = s.allow || {}
  const fare = s.fare || {}

  const dist = num(car.distance) * (s.trip && s.trip.roundTrip ? 2 : 1)

  let fuel = 0
  if (car.mode === 'unit') {
    fuel = dist * num(car.unitRate)
  } else {
    const eff = num(car.efficiency)
    fuel = eff > 0 ? (dist / eff) * num(car.fuelPrice) : 0
  }
  fuel = round10(fuel)

  const toll = num(car.toll)
  const parking = num(car.parking)
  const carTotal = fuel + toll + parking

  const publicFare = num(fare.publicFare)
  const isCar = (s.trip && s.trip.transport) === '자가용' || (s.trip && s.trip.transport) === '공용차량'
  const transport = isCar ? carTotal : publicFare

  const daily = num(allow.dailyRate) * num(allow.dailyDays)
  const meal = num(allow.mealRate) * num(allow.mealDays)
  const lodge = num(allow.lodgeRate) * num(allow.lodgeNights)
  const etc = num(allow.etc)

  const gross = transport + daily + meal + lodge + etc
  const deduct = num(allow.deductCard) + num(allow.deductPrepaid)
  const total = gross - deduct

  return {
    dist, fuel, toll, parking, carTotal, publicFare, transport,
    daily, meal, lodge, etc, gross, deduct, total, isCar,
  }
}

/* ---------- local storage ---------- */

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw)
  } catch (e) {
    return fallback
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch (e) {
    return false
  }
}

export function loadState() {
  const saved = read(KEY, null)
  if (!saved) return JSON.parse(JSON.stringify(DEFAULTS))
  const base = JSON.parse(JSON.stringify(DEFAULTS))
  Object.keys(base).forEach(function (k) {
    if (saved[k] === undefined) return
    if (Array.isArray(base[k])) base[k] = saved[k]
    else if (typeof base[k] === 'object') base[k] = Object.assign({}, base[k], saved[k])
    else base[k] = saved[k]
  })
  return base
}

export function saveState(s) {
  const copy = JSON.parse(JSON.stringify(s))
  // receipts hold base64 data: keep them, but guard quota
  const ok = write(KEY, copy)
  if (!ok) {
    copy.receipts = (copy.receipts || []).map(function (r) {
      return { name: r.name, size: r.size, type: r.type, data: '' }
    })
    write(KEY, copy)
    return 'partial'
  }
  return 'ok'
}

export function clearState() {
  try { localStorage.removeItem(KEY) } catch (e) {}
}

/* ---------- route distance book (local, no network) ---------- */

export function routeKey(a, b) {
  return String(a || '').trim() + ' \u2192 ' + String(b || '').trim()
}

export function loadRoutes() { return read(KEY_ROUTES, {}) }

export function saveRoute(a, b, km) {
  if (!String(a || '').trim() || !String(b || '').trim()) return false
  const r = loadRoutes()
  r[routeKey(a, b)] = num(km)
  r[routeKey(b, a)] = num(km)
  return write(KEY_ROUTES, r)
}

export function lookupRoute(a, b) {
  const r = loadRoutes()
  const v = r[routeKey(a, b)]
  return v === undefined ? null : v
}

export function deleteRoute(key) {
  const r = loadRoutes()
  delete r[key]
  write(KEY_ROUTES, r)
  return r
}

/* ---------- people book ---------- */

export function loadPeople() { return read(KEY_PEOPLE, []) }

export function savePerson(pp) {
  if (!pp || !String(pp.name || '').trim()) return loadPeople()
  const list = loadPeople().filter(function (x) { return x.name !== pp.name })
  list.unshift({ name: pp.name, dept: pp.dept || '', rank: pp.rank || '' })
  const cut = list.slice(0, 40)
  write(KEY_PEOPLE, cut)
  return cut
}

export function deletePerson(name) {
  const list = loadPeople().filter(function (x) { return x.name !== name })
  write(KEY_PEOPLE, list)
  return list
}

/* ---------- prefs (theme) ---------- */

export function loadPrefs() { return read(KEY_PREFS, { theme: 'light' }) }
export function savePrefs(pp) { write(KEY_PREFS, pp) }

/* ---------- distance via map API (optional) ---------- */

export async function fetchDistanceKakao(apiKey, origin, dest) {
  if (!apiKey) throw new Error('API 키가 없습니다.')
  const geo = async function (q) {
    const url = 'https://dapi.kakao.com/v2/local/search/keyword.json?query=' + encodeURIComponent(q)
    const res = await fetch(url, { headers: { Authorization: 'KakaoAK ' + apiKey } })
    if (!res.ok) throw new Error('장소 검색 실패 (' + res.status + ')')
    const j = await res.json()
    if (!j.documents || !j.documents.length) throw new Error('장소를 찾지 못했습니다: ' + q)
    return { x: j.documents[0].x, y: j.documents[0].y, name: j.documents[0].place_name }
  }
  const a = await geo(origin)
  const b = await geo(dest)
  const url = 'https://apis-navi.kakaomobility.com/v1/directions?origin=' + a.x + ',' + a.y +
    '&destination=' + b.x + ',' + b.y + '&priority=RECOMMEND'
  const res = await fetch(url, { headers: { Authorization: 'KakaoAK ' + apiKey } })
  if (!res.ok) throw new Error('경로 조회 실패 (' + res.status + ')')
  const j = await res.json()
  const r = j.routes && j.routes[0]
  if (!r || !r.summary) throw new Error('경로 결과가 없습니다.')
  return {
    km: Math.round((r.summary.distance / 1000) * 10) / 10,
    toll: r.summary.fare && r.summary.fare.toll ? r.summary.fare.toll : 0,
    minutes: Math.round(r.summary.duration / 60),
  }
}

/* ---------- misc ---------- */

export function fmtDateTime(v) {
  if (!v) return ''
  const s = String(v).replace('T', ' ')
  return s.length >= 16 ? s.slice(0, 16) : s
}

export function dateOnly(v) {
  if (!v) return ''
  return String(v).slice(0, 10)
}

export function kDate(v) {
  const s = dateOnly(v)
  if (s.length !== 10) return s
  return s.slice(0, 4) + '. ' + s.slice(5, 7) + '. ' + s.slice(8, 10) + '.'
}

export function fileSize(n) {
  const b = num(n)
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB'
  return (b / 1024 / 1024).toFixed(1) + ' MB'
}
