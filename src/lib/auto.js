/* ------------------------------------------------------------
   auto.js  ·  자동 입력 엔진
   - 지역 좌표표 기반 거리 추정 (외부 전송 없음)
   - 유가 / 연비 / 정액 여비 기준단가 자동 적용
   - 출장 일시로 일비 · 식비 · 숙박일 자동 산출
   ------------------------------------------------------------ */

const KEY_RATES = 'yeobi.v4.rates'

export const PLACES = [
  { k: ['서울'], y: 37.5665, x: 126.9780 },
  { k: ['부산'], y: 35.1796, x: 129.0756 },
  { k: ['대구'], y: 35.8714, x: 128.6014 },
  { k: ['인천'], y: 37.4563, x: 126.7052 },
  { k: ['광주'], y: 35.1595, x: 126.8526 },
  { k: ['대전'], y: 36.3504, x: 127.3845 },
  { k: ['울산'], y: 35.5384, x: 129.3114 },
  { k: ['세종'], y: 36.4800, x: 127.2890 },
  { k: ['제주'], y: 33.4996, x: 126.5312 },

  { k: ['영도'], y: 35.0911, x: 129.0680 },
  { k: ['부산진'], y: 35.1628, x: 129.0531 },
  { k: ['동래'], y: 35.2049, x: 129.0836 },
  { k: ['해운대'], y: 35.1631, x: 129.1636 },
  { k: ['사하'], y: 35.1047, x: 128.9747 },
  { k: ['금정'], y: 35.2428, x: 129.0922 },
  { k: ['연제'], y: 35.1764, x: 129.0796 },
  { k: ['수영'], y: 35.1455, x: 129.1133 },
  { k: ['사상'], y: 35.1527, x: 128.9910 },
  { k: ['기장'], y: 35.2444, x: 129.2222 },
  { k: ['강서'], y: 35.2122, x: 128.9800 },

  { k: ['울주'], y: 35.5222, x: 129.2422 },

  { k: ['김해'], y: 35.2285, x: 128.8894 },
  { k: ['양산'], y: 35.3350, x: 129.0372 },
  { k: ['창원', '마산', '진해'], y: 35.2280, x: 128.6811 },
  { k: ['진주'], y: 35.1800, x: 128.1076 },
  { k: ['통영'], y: 34.8544, x: 128.4331 },
  { k: ['사천'], y: 35.0036, x: 128.0640 },
  { k: ['거제'], y: 34.8806, x: 128.6211 },
  { k: ['밀양'], y: 35.5038, x: 128.7465 },
  { k: ['함안'], y: 35.2724, x: 128.4063 },
  { k: ['창녕'], y: 35.5444, x: 128.4922 },
  { k: ['고성'], y: 34.9730, x: 128.3222 },
  { k: ['남해'], y: 34.8376, x: 127.8926 },
  { k: ['하동'], y: 35.0672, x: 127.7512 },
  { k: ['산청'], y: 35.4156, x: 127.8735 },
  { k: ['함양'], y: 35.5205, x: 127.7251 },
  { k: ['거창'], y: 35.6866, x: 127.9095 },
  { k: ['합천'], y: 35.5666, x: 128.1658 },
  { k: ['의령'], y: 35.3222, x: 128.2617 },

  { k: ['경주'], y: 35.8562, x: 129.2247 },
  { k: ['포항'], y: 36.0190, x: 129.3435 },
  { k: ['구미'], y: 36.1195, x: 128.3446 },
  { k: ['안동'], y: 36.5684, x: 128.7294 },
  { k: ['김천'], y: 36.1398, x: 128.1136 },
  { k: ['영천'], y: 35.9733, x: 128.9386 },
  { k: ['경산'], y: 35.8250, x: 128.7415 },
  { k: ['칠곡'], y: 35.9955, x: 128.4017 },
  { k: ['울진'], y: 36.9930, x: 129.4005 },
  { k: ['영덕'], y: 36.4150, x: 129.3656 },
  { k: ['상주'], y: 36.4150, x: 128.1591 },
  { k: ['문경'], y: 36.5866, x: 128.1868 },
  { k: ['의성'], y: 36.3526, x: 128.6972 },
  { k: ['청도'], y: 35.6472, x: 128.7340 },
  { k: ['고령'], y: 35.7266, x: 128.2628 },
  { k: ['성주'], y: 35.9193, x: 128.2830 },

  { k: ['수원'], y: 37.2636, x: 127.0286 },
  { k: ['고양'], y: 37.6584, x: 126.8320 },
  { k: ['용인'], y: 37.2411, x: 127.1776 },
  { k: ['성남', '분당'], y: 37.4200, x: 127.1267 },
  { k: ['안양'], y: 37.3943, x: 126.9568 },
  { k: ['부천'], y: 37.5035, x: 126.7660 },
  { k: ['평택'], y: 36.9921, x: 127.1129 },
  { k: ['의정부'], y: 37.7380, x: 127.0337 },
  { k: ['파주'], y: 37.7599, x: 126.7800 },
  { k: ['남양주'], y: 37.6360, x: 127.2165 },
  { k: ['안산'], y: 37.3219, x: 126.8309 },
  { k: ['시흥'], y: 37.3800, x: 126.8029 },
  { k: ['김포'], y: 37.6153, x: 126.7156 },
  { k: ['광명'], y: 37.4786, x: 126.8646 },
  { k: ['이천'], y: 37.2721, x: 127.4350 },

  { k: ['천안'], y: 36.8151, x: 127.1139 },
  { k: ['아산'], y: 36.7898, x: 127.0019 },
  { k: ['공주'], y: 36.4465, x: 127.1190 },
  { k: ['논산'], y: 36.1872, x: 127.0987 },
  { k: ['서산'], y: 36.7848, x: 126.4503 },
  { k: ['청주'], y: 36.6424, x: 127.4890 },
  { k: ['충주'], y: 36.9910, x: 127.9260 },
  { k: ['제천'], y: 37.1326, x: 128.1910 },

  { k: ['원주'], y: 37.3422, x: 127.9202 },
  { k: ['춘천'], y: 37.8813, x: 127.7300 },
  { k: ['강릉'], y: 37.7519, x: 128.8761 },
  { k: ['속초'], y: 38.2070, x: 128.5918 },
  { k: ['동해'], y: 37.5247, x: 129.1143 },
  { k: ['삼척'], y: 37.4499, x: 129.1655 },
  { k: ['태백'], y: 37.1640, x: 128.9856 },
  { k: ['평창'], y: 37.3705, x: 128.3903 },

  { k: ['전주'], y: 35.8242, x: 127.1480 },
  { k: ['군산'], y: 35.9676, x: 126.7368 },
  { k: ['익산'], y: 35.9483, x: 126.9577 },
  { k: ['남원'], y: 35.4164, x: 127.3905 },
  { k: ['목포'], y: 34.8118, x: 126.3922 },
  { k: ['여수'], y: 34.7604, x: 127.6622 },
  { k: ['순천'], y: 34.9506, x: 127.4875 },
  { k: ['광양'], y: 34.9407, x: 127.6959 },
  { k: ['나주'], y: 35.0160, x: 126.7108 },

  { k: ['부산역'], y: 35.1150, x: 129.0403 },
  { k: ['김해공항'], y: 35.1795, x: 128.9382 },
  { k: ['서울역'], y: 37.5547, x: 126.9707 },
  { k: ['동대구역'], y: 35.8797, x: 128.6285 },
  { k: ['울산역'], y: 35.5513, x: 129.1375 },
  { k: ['인천공항'], y: 37.4602, x: 126.4407 },
  { k: ['김포공항'], y: 37.5583, x: 126.7906 },
]

export const PLACE_NAMES = PLACES.map(function (pl) { return pl.k[0] })

/* 도로 우회 계수 : 직선거리 → 실제 주행거리 근사 (거리대별) */
export function detourFactor(straightKm) {
  if (straightKm < 30) return 1.4
  if (straightKm < 150) return 1.28
  return 1.22
}

function normalize(v) {
  return String(v || '')
    .replace(/특별자치시|특별자치도|특별시|광역시/g, '')
    .replace(/\s|[()[\]{}·,.\-_/]/g, '')
}

export function matchPlace(v) {
  const t = normalize(v)
  if (!t) return null
  let best = null
  let bestLen = 0
  PLACES.forEach(function (pl) {
    pl.k.forEach(function (key) {
      if (t.indexOf(key) >= 0 && key.length > bestLen) {
        best = pl
        bestLen = key.length
      }
    })
  })
  if (!best) return null
  return { name: best.k[0], y: best.y, x: best.x, matched: bestLen }
}

function haversine(a, b) {
  const R = 6371
  const rad = Math.PI / 180
  const dy = (b.y - a.y) * rad
  const dx = (b.x - a.x) * rad
  const h = Math.sin(dy / 2) * Math.sin(dy / 2) +
    Math.cos(a.y * rad) * Math.cos(b.y * rad) * Math.sin(dx / 2) * Math.sin(dx / 2)
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function estimateDistance(origin, dest) {
  const a = matchPlace(origin)
  const b = matchPlace(dest)
  if (!a || !b) return null
  if (a.name === b.name) return { km: 0, from: a.name, to: b.name, sameArea: true }
  const straight = haversine(a, b)
  const km = Math.round(straight * detourFactor(straight) * 10) / 10
  return { km: km, from: a.name, to: b.name, straight: Math.round(straight * 10) / 10 }
}

/* ---------- 기준단가표 ---------- */

export const RATE_DEFAULTS = {
  /* 기본 유가는 모두 참고값이다 (날짜가 붙은 확인값이 아니다). 확인일은 유종마다 fuel[..].asOf 에 자동으로 적힌다. */
  baseDate: '',
  fuel: {
    '경유': { v: 1817.68, src: 'ref' },
    '휘발유': { v: 1650, src: 'ref' },
    'LPG': { v: 1050, src: 'ref' },
    /* 전기·수소는 충전 단가를 직접 입력 (전기 원/kWh · 수소 원/kg) */
    '전기': { v: 0, src: 'ref' },
    '수소': { v: 0, src: 'ref' },
  },
  car: {
    '승용차(경유)': { fuel: '경유', eff: 12.52, src: 'verified' },
    '승용차(휘발유)': { fuel: '휘발유', eff: 11.5, src: 'ref' },
    'SUV(경유)': { fuel: '경유', eff: 10.5, src: 'ref' },
    'SUV(휘발유)': { fuel: '휘발유', eff: 9.8, src: 'ref' },
    '승합차(경유)': { fuel: '경유', eff: 8.5, src: 'ref' },
    'LPG 승용차': { fuel: 'LPG', eff: 9.0, src: 'ref' },
    '전기차': { fuel: '전기', eff: 5.0, src: 'ref' },
    '수소차': { fuel: '수소', eff: 95, src: 'ref' },
  },
  unitRate: 350,
  daily: 25000,
  meal: 25000,
  lodge: { '서울특별시': 100000, '광역시': 80000, '그 외 지역': 70000 },
}

export const CAR_TYPES = Object.keys(RATE_DEFAULTS.car)
export const FUEL_TYPES = Object.keys(RATE_DEFAULTS.fuel)
export const LODGE_AREAS = Object.keys(RATE_DEFAULTS.lodge)

function ratesStore() {
  try { return localStorage.getItem('yeobi.v1.shared') === '1' ? sessionStorage : localStorage } catch (e) { return localStorage }
}

function readRates() {
  try {
    const raw = ratesStore().getItem(KEY_RATES)
    if (!raw) return null
    return JSON.parse(raw)
  } catch (e) { return null }
}

export function loadRates() {
  const saved = readRates()
  const base = JSON.parse(JSON.stringify(RATE_DEFAULTS))
  if (!saved) return base
  if (saved.fuel) {
    Object.keys(base.fuel).forEach(function (k) {
      const f = saved.fuel[k]
      if (!f || f.v === undefined) return
      const next = Object.assign({}, f)
      /* 예전 기본값(2026-03-20 산출내역 예시)은 확인값이 아니라 참고값으로 본다 → 화면에 3월 20일이 남지 않는다 */
      if (next.src === 'verified') { next.src = 'ref'; delete next.asOf }
      /* v7.4 까지는 확인일이 표 전체에 하나였다 → 직접 고친 값에만, 그 날짜를 따로 적어 둔 경우에 물려준다 */
      else if (next.src === 'user' && !isDay(next.asOf) && isDay(saved.baseDate) && saved.baseDate !== OLD_BASE_DATE) next.asOf = saved.baseDate
      if (next.asOf === OLD_BASE_DATE || !isDay(next.asOf)) delete next.asOf
      base.fuel[k] = next
    })
  }
  if (saved.car) {
    Object.keys(base.car).forEach(function (k) {
      if (saved.car[k] && saved.car[k].eff !== undefined) {
        base.car[k] = Object.assign({}, base.car[k], saved.car[k])
      }
    })
  }
  if (saved.unitRate !== undefined) base.unitRate = saved.unitRate
  if (saved.daily !== undefined) base.daily = saved.daily
  if (saved.meal !== undefined) base.meal = saved.meal
  if (saved.lodge) {
    /* 예전 이름('광역시 · 특례시')으로 저장된 단가는 '광역시'로 옮긴다 */
    const lodge = Object.assign({}, saved.lodge)
    if (lodge[OLD_METRO] !== undefined) { if (lodge['광역시'] === undefined) lodge['광역시'] = lodge[OLD_METRO]; delete lodge[OLD_METRO] }
    base.lodge = Object.assign({}, base.lodge, lodge)
  }
  return base
}

export function saveRates(r) {
  try { ratesStore().setItem(KEY_RATES, JSON.stringify(r)); return true } catch (e) { return false }
}

export function resetRates() {
  try { ratesStore().removeItem(KEY_RATES) } catch (e) {}
  return JSON.parse(JSON.stringify(RATE_DEFAULTS))
}

export function carPreset(rates, carType) {
  const c = rates.car[carType]
  if (!c) return null
  const f = rates.fuel[c.fuel]
  return {
    carType: carType,
    fuelType: c.fuel,
    fuelPrice: f ? f.v : 0,
    efficiency: c.eff,
    baseDate: fuelAsOf(rates, c.fuel),
  }
}

/* ---------- 기본 유가의 확인일 (유종마다 따로, 자동으로 바뀐다) ----------
   - 표에서 값을 고치면 그날(오늘)
   - 날짜별 유가(오피넷 캡처 · 직접 입력)에 더 최근 값이 생기면 그 날짜와 값
   - 한 번도 확인하지 않은 참고값은 확인일이 없다 */
function isDay(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) }
/* v7.4 까지 기본 유가에 붙어 있던 날짜 */
const OLD_BASE_DATE = '2026-03-20'
/* 확인한 날짜가 없는 값(참고값)이라는 표시 — 유가 칸의 priceAsOf 에 날짜 대신 들어간다 */
export const PRICE_REF = 'ref'

/* 유가 칸에 '이 값은 언제 값인지' 적어 둘 것 : 확인일(날짜) 또는 참고값 표시 */
export function fuelAsOf(rates, type) {
  const f = rates && rates.fuel ? rates.fuel[type] : null
  return f && isDay(f.asOf) ? f.asOf : PRICE_REF
}

/* 화면에 보여 줄 한 줄 : '2026-12-03 직접 수정' */
export function fuelRateNote(rates, type) {
  const f = rates && rates.fuel ? rates.fuel[type] : null
  if (!f) return ''
  if (!(Number(f.v) > 0)) return '직접 입력'
  const d = isDay(f.asOf) ? f.asOf + ' ' : ''
  if (f.src === 'log') return d + '날짜별 유가에서 자동'
  if (f.src === 'user') return d + '직접 수정'
  if (f.src === 'verified') return d + '첨부 산출내역 값'
  return '참고값 · 확인한 적 없음'
}

function newestOf(log, type) {
  let best = null
  Object.keys(log || {}).forEach(function (d) {
    if (!isDay(d)) return
    const e = log[d]
    const v = e && e.p ? Number(e.p[type]) : 0
    if (v > 0 && (!best || d > best.date)) best = { date: d, v: v }
  })
  return best
}

/* 날짜별 유가에 기본 유가보다 최근 값이 있으면 기본 유가를 그 값 · 그 날짜로 바꾼다.
   바뀐 것이 없으면 받은 객체를 그대로 돌려준다. */
export function syncRatesFromLog(rates, log) {
  if (!rates || !rates.fuel) return rates
  let fuel = null
  Object.keys(rates.fuel).forEach(function (t) {
    const cur = rates.fuel[t] || {}
    const top = newestOf(log, t)
    let next = null
    if (top) {
      const newer = !isDay(cur.asOf) || top.date > cur.asOf
      const mirror = cur.src === 'log' && (top.date !== cur.asOf || top.v !== Number(cur.v))
      if (newer || mirror) next = { v: top.v, src: 'log', asOf: top.date }
    } else if (cur.src === 'log') {
      /* 날짜별 유가를 모두 지웠으면 처음 값으로 */
      next = Object.assign({}, RATE_DEFAULTS.fuel[t] || { v: 0, src: 'ref' })
    }
    if (next && !(Number(next.v) === Number(cur.v) && next.src === cur.src && next.asOf === cur.asOf)) {
      fuel = fuel || Object.assign({}, rates.fuel)
      fuel[t] = next
    }
  })
  return fuel ? Object.assign({}, rates, { fuel: fuel }) : rates
}

/* 숙박비 상한 지역 (공무원 여비 규정 별표 2 : 서울특별시 · 광역시 · 그 밖의 지역)
   광역시는 부산 · 대구 · 인천 · 광주 · 대전 · 울산 여섯 곳뿐이다. 세종특별자치시 · 제주 · 수원 등 특례시는 그 밖의 지역. */
export const OLD_METRO = '광역시 · 특례시'
export const METRO_CITIES = ['부산', '대구', '인천', '광주', '대전', '울산']
export function lodgeAreaName(v) { return v === OLD_METRO ? '광역시' : v }
export function lodgeAreaOf(dest) {
  const raw = String(dest || '')
  const t = normalize(dest)
  if (t.indexOf('서울') >= 0) return '서울특별시'
  for (let i = 0; i < METRO_CITIES.length; i++) {
    if (t.indexOf(METRO_CITIES[i]) < 0) continue
    /* 경기도 광주시는 광역시가 아니다 */
    if (METRO_CITIES[i] === '광주' && /경기/.test(raw) && !/광주광역시/.test(raw)) continue
    return '광역시'
  }
  return '그 외 지역'
}

export function autoDays(startAt, endAt) {
  const a = String(startAt || '').slice(0, 10)
  const b = String(endAt || '').slice(0, 10) || a
  if (a.length !== 10) return null
  const d1 = new Date(a + 'T00:00:00')
  const d2 = new Date(b + 'T00:00:00')
  if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null
  const diff = Math.round((d2 - d1) / 86400000)
  const days = Math.max(1, diff + 1)
  return { days: days, nights: Math.max(0, days - 1), sameDay: days === 1 }
}


/* ============================================================
   출장 시각 → 날짜별 식사시간대 포함 여부 → 식비 감액 비율 · 사유
   자체 여비 지침을 엄격히 적용하는 기관용. 아침 · 점심 · 저녁 식사시간대가 출장 시간에 들어가면 식비를 지급한다.
   ============================================================ */

export const MEAL_TIMES_DEFAULT = [
  { name: '아침', from: '07:00', to: '08:00' },
  { name: '점심', from: '12:00', to: '13:00' },
  { name: '저녁', from: '17:00', to: '18:00' },
]

function toMin(t, fallback) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})$/)
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback
}

/* 날짜별 결과 : [{ n: 지급 끼니 수, ratio: '2/3', missing: ['저녁'], why: '출장시간상 저녁 제외' }]
   mode : 'contain' = 식사시간대 전체가 출장 시간 안에 있어야 포함 / 'overlap' = 조금이라도 겹치면 포함
   시각이 비어 있으면 시작일은 00:00, 종료일은 24:00 으로 본다. */
export function mealByDays(startAt, endAt, times, mode) {
  const ad = autoDays(startAt, endAt)
  if (!ad) return null
  const list = (Array.isArray(times) && times.length ? times : MEAL_TIMES_DEFAULT).map(function (t, i) {
    const d = MEAL_TIMES_DEFAULT[i] || {}
    return { name: t.name || d.name || ('식사' + (i + 1)), from: toMin(t.from, toMin(d.from, 0)), to: toMin(t.to, toMin(d.to, 0)) }
  })
  const st = String(startAt || '').length >= 16 ? toMin(String(startAt).slice(11, 16), 0) : 0
  const en = String(endAt || startAt || '').length >= 16 ? toMin(String(endAt || startAt).slice(11, 16), 1440) : 1440
  const out = []
  for (let i = 0; i < ad.days; i++) {
    const a = i === 0 ? st : 0
    const b = i === ad.days - 1 ? en : 1440
    const missing = []
    list.forEach(function (t) {
      const inside = mode === 'overlap' ? (a < t.to && b > t.from) : (a <= t.from && b >= t.to)
      if (!inside) missing.push(t.name)
    })
    const n = list.length - missing.length
    const ratio = n >= list.length ? '1/1' : (n <= 0 ? '0/1' : n + '/' + list.length)
    const why = ratio === '1/1' ? '' : (n <= 0 ? '출장시간 중 식사시간대 없음' : '출장시간상 ' + missing.join('·') + ' 제외')
    out.push({ n: n, ratio: ratio, missing: missing, why: why, total: list.length })
  }
  return out
}


/* ============================================================
   지도 링크 · 유가 확인 링크 · 캡처 이미지 압축 (API 키 불필요)
   ============================================================ */

export const OPINET_URL = 'https://www.opinet.co.kr/'
/* 오피넷 > 국내유가 > 주유소 > 평균판매가격 (날짜별 · 제품별 표) */
export const OPINET_AVG_URL = 'https://www.opinet.co.kr/user/dopospdrg/dopOsPdrgSelect.do'
export const EV_PRICE_URL = 'https://ev.or.kr/'
export const H2_PRICE_URL = 'https://www.hynet.co.kr/'
export const HIPASS_URL = 'https://www.hipass.co.kr/'
export const EX_URL = 'https://www.ex.co.kr/'

/* 연료별 단위 : 전기 kWh · 수소 kg · 그 외 L */
export function fuelUnits(fuelType) {
  if (fuelType === '전기') return { price: '원/kWh', eff: 'km/kWh', name: '충전단가' }
  if (fuelType === '수소') return { price: '원/kg', eff: 'km/kg', name: '수소단가' }
  return { price: '원/L', eff: 'km/L', name: '유가' }
}

/* 카카오맵 자동차 길찾기 (출발 · 도착 이름으로 연다) */
export function kakaoRouteUrl(from, to) {
  return 'https://map.kakao.com/?sName=' + encodeURIComponent(String(from || '').trim()) +
    '&eName=' + encodeURIComponent(String(to || '').trim())
}

export function kakaoSearchUrl(text) {
  return 'https://map.kakao.com/?q=' + encodeURIComponent(String(text || '').trim())
}

export function naverSearchUrl(text) {
  return 'https://map.naver.com/p/search/' + encodeURIComponent(String(text || '').trim())
}

/* 이미지 파일을 긴 변 maxEdge(px) 이하 JPEG 로 줄여 data URL 반환 (저장 용량 절약) */
export function compressImage(file, maxEdge, quality) {
  maxEdge = maxEdge || 1600
  quality = quality || 0.82
  return new Promise(function (resolve, reject) {
    const fr = new FileReader()
    fr.onerror = function () { reject(new Error('read')) }
    fr.onload = function () {
      const img = new Image()
      img.onerror = function () { reject(new Error('decode')) }
      img.onload = function () {
        const ratio = Math.min(1, maxEdge / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.round(img.width * ratio)
        c.height = Math.round(img.height * ratio)
        const g = c.getContext('2d')
        g.fillStyle = '#ffffff'
        g.fillRect(0, 0, c.width, c.height)
        g.drawImage(img, 0, 0, c.width, c.height)
        const data = c.toDataURL('image/jpeg', quality)
        resolve({ data: data, size: Math.round((data.length - 23) * 0.75) })
      }
      img.src = fr.result
    }
    fr.readAsDataURL(file)
  })
}
