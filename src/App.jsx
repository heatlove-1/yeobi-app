import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
  DEFAULTS, loadState, saveState, clearState, compute, won, num, today,
  loadRoutes, saveRoute, lookupRoute, deleteRoute,
  loadPeople, savePerson, loadPrefs, savePrefs,
  fetchDistanceKakao, fileSize,
  TRANSPORTS, transportMeta, transportKind,
  RATIOS, dateOnly,
} from './lib/calc.js'
import { downloadOne, downloadBundle, openPrintView, download, prepareImages } from './lib/docs.js'
import {
  PLACE_NAMES, estimateDistance,
  loadRates, saveRates, resetRates, carPreset, lodgeAreaOf, autoDays,
  CAR_TYPES, FUEL_TYPES, LODGE_AREAS,
  kakaoSearchUrl, naverSearchUrl, OPINET_URL, compressImage,
} from './lib/auto.js'
import { neisReport } from './lib/neis.js'

/* ============================================================
   small primitives
   ============================================================ */

function Field({ label, span, hint, required, children }) {
  return (
    <div className={'field c' + (span || 6)}>
      <label className="label">
        {label}
        {required ? <span className="req">*</span> : null}
      </label>
      {children}
      {hint ? <span className="help">{hint}</span> : null}
    </div>
  )
}

function Text({ value, onChange, placeholder, type, readOnly, list }) {
  return (
    <input
      className="input"
      type={type || 'text'}
      value={value === undefined || value === null ? '' : value}
      placeholder={placeholder}
      readOnly={readOnly}
      list={list}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function Money({ value, onChange, unit, placeholder }) {
  return (
    <div className="inputgroup">
      <input
        className="input input--num"
        inputMode="numeric"
        value={value === 0 ? '0' : value === '' ? '' : Number(value).toLocaleString('ko-KR')}
        placeholder={placeholder || '0'}
        onChange={(e) => onChange(num(e.target.value))}
      />
      <span className="inputgroup__unit">{unit || '원'}</span>
    </div>
  )
}

function Decimal({ value, onChange, unit }) {
  return (
    <div className="inputgroup">
      <input
        className="input input--num"
        inputMode="decimal"
        value={value === undefined || value === null ? '' : value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ''))}
      />
      <span className="inputgroup__unit">{unit}</span>
    </div>
  )
}

function Select({ value, onChange, options }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  )
}

function Area({ value, onChange, placeholder, rows }) {
  return (
    <textarea
      className="textarea"
      rows={rows || 4}
      value={value || ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function Seg({ value, onChange, options }) {
  return (
    <div className="seg" role="group">
      {options.map((o) => (
        <button
          key={o.v}
          type="button"
          className="seg__btn"
          aria-pressed={value === o.v}
          onClick={() => onChange(o.v)}
        >
          {o.t}
        </button>
      ))}
    </div>
  )
}

function Switch({ checked, onChange, text }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch__track" />
      <span className="switch__text">{text}</span>
    </label>
  )
}

function Card({ title, sub, right, foot, children }) {
  return (
    <section className="card">
      {title ? (
        <header className="card__head">
          <span className="card__title">{title}</span>
          {sub ? <span className="card__sub">{sub}</span> : null}
          <span className="sep" />
          {right}
        </header>
      ) : null}
      <div className="card__body">{children}</div>
      {foot ? <footer className="card__foot">{foot}</footer> : null}
    </section>
  )
}

async function copyText(text) {
  const v = String(text || '')
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(v); return true }
  } catch (e) { /* fallback */ }
  try {
    const ta = document.createElement('textarea')
    ta.value = v
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch (e) { return false }
}

function CopyRow({ label, text, onCopy }) {
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', margin: '6px 0' }}>
      <div style={{ width: 96, flex: 'none', fontWeight: 600, fontSize: 13, paddingTop: 7 }}>{label}</div>
      <div style={{ flex: 1, minWidth: 0, border: '1px solid rgba(128,128,128,.35)', borderRadius: 8, padding: '7px 10px', whiteSpace: 'pre-wrap', wordBreak: 'break-all', minHeight: 20 }}>
        {text ? text : <span className="help">(비어 있음)</span>}
      </div>
      <button type="button" className="btn btn--sm" disabled={!text} onClick={() => onCopy(text, label)}>복사</button>
    </div>
  )
}

function Note({ kind, children }) {
  const icon = kind === 'warn' ? '!' : kind === 'accent' ? 'i' : 'i'
  return (
    <div className={'note' + (kind ? ' note--' + kind : '')}>
      <span className="note__icon">{icon}</span>
      <div>{children}</div>
    </div>
  )
}

/* ============================================================
   steps meta
   ============================================================ */

function Items({ items, onAdd, onSet, onDel, label, ph }) {
  return (
    <div className="items">
      {(items || []).map((it, i) => (
        <div className="items__row" key={i}>
          <input
            className="input"
            value={it.label || ''}
            placeholder={ph}
            onChange={(e) => onSet(i, 'label', e.target.value)}
          />
          <div className="inputgroup">
            <input
              className="input input--num"
              inputMode="numeric"
              value={it.amount === 0 || it.amount ? String(it.amount) : ''}
              onChange={(e) => onSet(i, 'amount', e.target.value.replace(/[^0-9]/g, ''))}
            />
            <span className="inputgroup__unit">원</span>
          </div>
          <button type="button" className="row__del" onClick={() => onDel(i)}>×</button>
        </div>
      ))}
      <button type="button" className="btn btn--sm btn--ghost" onClick={onAdd}>+ {label} 추가</button>
    </div>
  )
}


function AllowRow({ name, unit, days, rate, ratio, claim, card, onDays, onRate, onRatio, onCard }) {
  return (
    <div className="row allowrow">
      <span className="allowrow__name">{name}</span>
      <div className="inputgroup">
        <input className="input input--num" inputMode="decimal"
          value={days === undefined || days === null ? '' : days}
          onChange={(e) => onDays(e.target.value.replace(/[^0-9.]/g, ''))} />
        <span className="inputgroup__unit">{unit}</span>
      </div>
      <div className="inputgroup">
        <input className="input input--num" inputMode="numeric"
          value={rate === 0 ? '0' : rate === '' ? '' : Number(rate || 0).toLocaleString('ko-KR')}
          onChange={(e) => onRate(num(e.target.value))} />
        <span className="inputgroup__unit">원</span>
      </div>
      <select className="select" value={ratio || '1/1'} onChange={(e) => onRatio(e.target.value)}>
        {RATIOS.map((r) => <option key={r.v} value={r.v}>{r.t}</option>)}
      </select>
      <div className="inputgroup">
        <input className="input input--num" readOnly value={won(claim)} />
        <span className="inputgroup__unit">원</span>
      </div>
      <button type="button"
        className={'chk' + (card ? ' chk--on' : '')}
        title="법인카드 일괄결제 — 청구액 0원 처리"
        onClick={() => onCard(!card)}>{card ? '카드' : '개인'}</button>
    </div>
  )
}

function Fares({ items, meta, onAdd, onSet, onDel, onAuto }) {
  const rows = items || []
  return (
    <div className="stack">
      <div className="rowhead legshead">
        <span />
        <span>일자</span>
        <span>교통편</span>
        <span>출발지</span>
        <span>도착지</span>
        <span>등급</span>
        <span>금액</span>
        <span>카드</span>
        <span />
      </div>
      <div className="rows">
        {rows.map((it, i) => (
          <div className="row legrow" key={i}>
            <span className="row__n">{i + 1}</span>
            <input className="input" type="date" value={it.date || ''}
              onChange={(e) => onSet(i, 'date', e.target.value)} />
            <input className="input" placeholder={meta.modePh || '예) 철도(KTX)'} value={it.mode || ''}
              onChange={(e) => onSet(i, 'mode', e.target.value)} />
            <input className="input" placeholder="출발" value={it.from || ''}
              onChange={(e) => onSet(i, 'from', e.target.value)} />
            <input className="input" placeholder="도착" value={it.to || ''}
              onChange={(e) => onSet(i, 'to', e.target.value)} />
            <input className="input" placeholder="일반" value={it.grade || ''}
              onChange={(e) => onSet(i, 'grade', e.target.value)} />
            <div className="inputgroup">
              <input className="input input--num" inputMode="numeric"
                value={it.amount === 0 || it.amount ? Number(num(it.amount)).toLocaleString('ko-KR') : ''}
                onChange={(e) => onSet(i, 'amount', num(e.target.value))} />
              <span className="inputgroup__unit">원</span>
            </div>
            <button type="button" className={'chk' + (it.card ? ' chk--on' : '')}
              title="법인카드 결제 — 청구액에서 제외"
              onClick={() => onSet(i, 'card', !it.card)}>{it.card ? '카드' : '개인'}</button>
            <button type="button" className="row__del" onClick={() => onDel(i)}>×</button>
          </div>
        ))}
      </div>
      <div className="inline">
        <button type="button" className="btn btn--sm btn--ghost" onClick={onAdd}>+ 운임 내역 추가</button>
        <button type="button" className="btn btn--sm" onClick={onAuto}>출발지 → 목적지 자동 채우기</button>
      </div>
      <Note>
        신청서의 <strong>운임 ⒟</strong> 표에 이 내역이 그대로 들어갑니다.
        {' '}왕복이면 자동 채우기를 누르면 가는 편 · 오는 편 두 줄이 만들어집니다.
        {' '}<strong>카드</strong>로 바꾼 줄은 금액이 기재되되 청구액에서는 제외됩니다.
      </Note>
    </div>
  )
}

function distLabel(src) {
  if (src === 'saved') return '저장된 확정 거리'
  if (src === 'api') return '지도 API 조회'
  if (src === 'estimate') return '좌표표 자동 추정'
  return '직접 입력'
}

const STEPS = [
  { id: 'basic', label: '기본정보', hint: '출장자 · 동행자' },
  { id: 'trip', label: '출장정보', hint: '일정 · 목적지' },
  { id: 'car', label: '교통 · 운임', hint: '수단별 입력' },
  { id: 'allow', label: '여비 항목', hint: '일비 · 식비 · 숙박' },
  { id: 'receipt', label: '증빙 첨부', hint: '영수증 파일' },
  { id: 'report', label: '출장보고서', hint: '나이스 복사·붙여넣기용' },
  { id: 'out', label: '문서 생성', hint: 'HWPX 다운로드' },
]

const RANKS = ['장학관', '장학사', '교육연구관', '교육연구사', '사무관', '주사', '주사보', '교사', '기타']

/* ============================================================
   App
   ============================================================ */

export default function App() {
  const [s, setS] = useState(loadState)
  const [step, setStep] = useState(0)
  const [theme, setTheme] = useState(() => loadPrefs().theme || 'light')
  const [routes, setRoutes] = useState(loadRoutes)
  const [people, setPeople] = useState(loadPeople)
  const [rates, setRates] = useState(loadRates)
  const [toasts, setToasts] = useState([])
  const [busy, setBusy] = useState('')
  const fileRef = useRef(null)
  const distRef = useRef(null)
  const fuelRef = useRef(null)
  const jsonRef = useRef(null)

  const c = useMemo(() => compute(s), [s])

  /* 증빙 중 HWPX 본문에 그림으로 넣을 수 있는 것 집계 */
  const embedOn = !(s.opt && s.opt.embedReceipts === false)
  const imgStat = useMemo(() => {
    const prep = prepareImages(s)
    const okNames = {}
    prep.bins.forEach((b) => { okNames[b.name] = 1 })
    const total = (s.receipts || []).length
    return { total: total, ok: prep.bins.length, no: prep.skipped.length, okNames: okNames }
  }, [s.receipts])

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); savePrefs({ theme }) }, [theme])
  const quotaWarned = useRef(false)
  useEffect(() => {
    const t = setTimeout(() => {
      const r = saveState(s)
      if (r === 'partial') {
        if (!quotaWarned.current) {
          quotaWarned.current = true
          toast('저장 용량을 넘어 첨부 이미지는 이 브라우저에 저장되지 않았습니다. 새로고침 전에 문서를 내려받으세요.', 'err')
        }
      } else { quotaWarned.current = false }
    }, 350)
    return () => clearTimeout(t)
  }, [s])

  const toast = useCallback((msg, kind) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => t.concat([{ id, msg, kind: kind || 'ok' }]))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600)
  }, [])

  const up = useCallback((group, patch) => {
    setS((prev) => Object.assign({}, prev, { [group]: Object.assign({}, prev[group], patch) }))
  }, [])

  const set = useCallback((group, key) => (v) => up(group, { [key]: v }), [up])

  /* ---------- 거리 자동 입력 ----------
     우선순위 : 저장된 확정 거리 → 지역 좌표표 추정 → 직접 입력 */

  const lastPair = useRef('')

  const resolveDistance = useCallback((origin, dest, silent) => {
    const a = String(origin || '').trim()
    const b = String(dest || '').trim()
    if (!a || !b) return
    const saved = lookupRoute(a, b)
    if (saved !== null && saved > 0) {
      up('car', { distance: saved, distSource: 'saved' })
      if (!silent) toast('저장된 경로 거리 ' + saved + 'km 를 적용했습니다.')
      return
    }
    const est = estimateDistance(a, b)
    if (est && est.km > 0) {
      up('car', { distance: est.km, distSource: 'estimate' })
      if (!silent) toast('거리 ' + est.km + 'km 자동 산출 · ' + est.from + ' → ' + est.to + ' 추정')
      return
    }
    up('car', { distSource: 'manual' })
    if (silent) return
    if (est && est.sameArea) toast('같은 지역입니다. 거리를 직접 입력하세요.', 'err')
    else toast('지역을 인식하지 못했습니다. 거리를 입력하고 저장하면 다음부터 자동 적용됩니다.', 'err')
  }, [up, toast])

  /* 출발지 · 목적지가 모두 채워지면 자동 산출 (같은 조합은 한 번만) */
  useEffect(() => {
    const a = String(s.trip.origin || '').trim()
    const b = String(s.trip.dest || '').trim()
    if (!a || !b) return
    const key = a + '\u2192' + b
    if (lastPair.current === key) return
    lastPair.current = key
    resolveDistance(a, b, false)
  }, [s.trip.origin, s.trip.dest, resolveDistance])

  async function apiDistance() {
    if (!s.car.apiKey) { toast('API 키를 입력하세요.', 'err'); return }
    if (!s.trip.origin || !s.trip.dest) { toast('출발지와 목적지를 입력하세요.', 'err'); return }
    setBusy('api')
    try {
      const r = await fetchDistanceKakao(s.car.apiKey, s.trip.origin, s.trip.dest)
      up('car', { distance: r.km, distSource: 'api' })
      saveRoute(s.trip.origin, s.trip.dest, r.km)
      setRoutes(loadRoutes())
      toast('경로 조회 완료 · ' + r.km + 'km, 약 ' + r.minutes + '분' +
        (r.toll ? ' / 조회된 통행료 ' + won(r.toll) + '원 (참고용)' : ''))
    } catch (e) {
      toast('조회 실패: ' + e.message + ' (브라우저 CORS 제한일 수 있습니다)', 'err')
    }
    setBusy('')
  }

  function keepRoute() {
    if (!s.trip.origin || !s.trip.dest || !num(s.car.distance)) {
      toast('출발지 · 목적지 · 거리를 먼저 입력하세요.', 'err'); return
    }
    saveRoute(s.trip.origin, s.trip.dest, num(s.car.distance))
    setRoutes(loadRoutes())
    up('car', { distSource: 'saved' })
    toast('이 경로 거리를 확정값으로 저장했습니다. 다음부터 자동 적용됩니다.')
  }

  /* ---------- 단가 자동 입력 ---------- */

  function applyCar(carType) {
    const pre = carPreset(rates, carType)
    if (!pre) { up('car', { carType: carType }); return }
    up('car', {
      carType: pre.carType, fuelType: pre.fuelType,
      fuelPrice: pre.fuelPrice, efficiency: pre.efficiency, baseDate: pre.baseDate,
    })
    toast(carType + ' 기준단가 적용 · ' + pre.fuelType + ' ' + pre.fuelPrice + '원/L, 연비 ' + pre.efficiency + 'km/L')
  }

  function patchRates(patch) {
    const next = Object.assign({}, rates, patch)
    setRates(next)
    saveRates(next)
  }

  function setFuelRate(type, v) {
    const fuel = Object.assign({}, rates.fuel)
    fuel[type] = { v: num(v), src: 'user' }
    patchRates({ fuel: fuel })
  }

  function setEffRate(type, v) {
    const car = Object.assign({}, rates.car)
    car[type] = Object.assign({}, car[type], { eff: num(v), src: 'user' })
    patchRates({ car: car })
  }

  function restoreRates() {
    setRates(resetRates())
    toast('기준단가를 초기값으로 되돌렸습니다.')
  }

  /* 차종 기본단가는 최초 1회 자동 적용 */
  useEffect(() => {
    if (s.car.baseDate) return
    const pre = carPreset(rates, s.car.carType)
    if (pre) {
      up('car', {
        fuelType: pre.fuelType, fuelPrice: pre.fuelPrice,
        efficiency: pre.efficiency, baseDate: pre.baseDate,
      })
    }
  }, [s.car.baseDate, s.car.carType, rates, up])

  /* 출장 일시 → 일비 · 식비 일수 · 숙박일 자동 */
  useEffect(() => {
    if (!s.allow.autoDays) return
    const d = autoDays(s.trip.startAt, s.trip.endAt)
    if (!d) return
    up('allow', { dailyDays: d.days, mealDays: d.days, lodgeNights: d.nights })
  }, [s.trip.startAt, s.trip.endAt, s.allow.autoDays, up])

  /* 당일 출장이면 식비는 1식(1/3)이 통례 — 비율 자동 제안 */
  useEffect(() => {
    if (!s.allow.autoDays) return
    const d = autoDays(s.trip.startAt, s.trip.endAt)
    if (!d) return
    if (d.sameDay && s.allow.mealRatio === '1/1') up('allow', { mealRatio: '1/3' })
    if (!d.sameDay && s.allow.mealRatio === '1/3') up('allow', { mealRatio: '1/1' })
  }, [s.trip.startAt, s.trip.endAt, s.allow.autoDays, s.allow.mealRatio, up])

  /* 차량을 임차 · 제공받은 경우 일비 1/2 — 공용차량 선택 시 제안 */
  useEffect(() => {
    if (s.trip.transport === '공용차량' && s.allow.dailyRatio === '1/1') {
      up('allow', { dailyRatio: '1/2', dailyNote: s.allow.dailyNote || '공용차량 이용 1/2 적용' })
    }
  }, [s.trip.transport, s.allow.dailyRatio, s.allow.dailyNote, up])

  /* 목적지 → 숙박 상한 지역 · 정액 단가 자동 */
  useEffect(() => {
    if (!s.allow.autoRate) return
    const area = lodgeAreaOf(s.trip.dest)
    up('allow', {
      lodgeArea: area,
      lodgeRate: rates.lodge[area],
      dailyRate: rates.daily,
      mealRate: rates.meal,
    })
  }, [s.trip.dest, s.allow.autoRate, rates, up])

  /* ---------- 교통수단별 입력 분기 ---------- */

  const kind = transportKind(s.trip.transport)
  const meta = transportMeta(s.trip.transport)
  const showCarCards = kind === 'car' || kind === 'mixed'
  const showDistance = showCarCards || kind === 'meter'
  const showFareCard = kind !== 'car'

  const setTransport = useCallback((v) => {
    setS((pv) => {
      const next = Object.assign({}, pv, { trip: Object.assign({}, pv.trip, { transport: v }) })
      const k = transportKind(v)
      if (k !== 'car' && !(next.fare.items || []).length) {
        const d1 = String(pv.trip.startAt || '').slice(0, 10)
        const d2 = String(pv.trip.endAt || '').slice(0, 10) || d1
        const grade = k === 'ticket' ? '일반' : ''
        const rows = [{
          date: d1, mode: v, from: pv.trip.origin || '', to: pv.trip.dest || '',
          grade: grade, amount: '', note: '', card: false,
        }]
        if (pv.trip.roundTrip) {
          rows.push({
            date: d2, mode: v, from: pv.trip.dest || '', to: pv.trip.origin || '',
            grade: grade, amount: '', note: '', card: false,
          })
        }
        next.fare = Object.assign({}, next.fare, { items: rows })
      }
      return next
    })
  }, [])

  /* ---------- 대중교통 · 기타 운임 내역 ---------- */

  function fareAdd() {
    setS((pv) => Object.assign({}, pv, {
      fare: Object.assign({}, pv.fare, {
        items: (pv.fare.items || []).concat([{
          date: dateOnly(pv.trip.startAt), mode: pv.trip.transport || '',
          from: '', to: '', grade: '', amount: '', note: '', card: false,
        }]),
      }),
    }))
  }
  function fareSet(i, field, v) {
    setS((pv) => {
      const list = (pv.fare.items || []).slice()
      list[i] = Object.assign({}, list[i], { [field]: v })
      return Object.assign({}, pv, { fare: Object.assign({}, pv.fare, { items: list }) })
    })
  }
  function fareDel(i) {
    setS((pv) => Object.assign({}, pv, {
      fare: Object.assign({}, pv.fare, {
        items: (pv.fare.items || []).filter((_, k) => k !== i),
      }),
    }))
  }
  function fareAuto() {
    const from = String(s.trip.origin || '').trim()
    const to = String(s.trip.dest || '').trim()
    if (!from || !to) { toast('출장정보에 출발지와 목적지를 먼저 입력하세요.', 'warn'); return }
    const d1 = dateOnly(s.trip.startAt)
    const d2 = dateOnly(s.trip.endAt) || d1
    const mode = s.trip.transport || ''
    const grade = kind === 'ticket' ? '일반' : ''
    const rows = [{ date: d1, mode: mode, from: from, to: to, grade: grade, amount: '', note: '', card: false }]
    if (s.trip.roundTrip) {
      rows.push({ date: d2, mode: mode, from: to, to: from, grade: grade, amount: '', note: '', card: false })
    }
    setS((pv) => Object.assign({}, pv, {
      fare: Object.assign({}, pv.fare, { items: (pv.fare.items || []).concat(rows) }),
    }))
    toast(s.trip.roundTrip ? '가는 편 · 오는 편 2줄을 추가했습니다. 금액을 입력하세요.' : '구간을 추가했습니다. 금액을 입력하세요.')
  }

  /* ---------- 통행료 · 주차료 : 영수증 건별 (자동 입력 안 함) ---------- */

  function itemAdd(key) {
    setS((pv) => {
      const list = (pv.car[key] || []).concat([{ label: '', amount: '' }])
      return Object.assign({}, pv, { car: Object.assign({}, pv.car, { [key]: list }) })
    })
  }
  function itemSet(key, i, field, v) {
    setS((pv) => {
      const list = (pv.car[key] || []).slice()
      list[i] = Object.assign({}, list[i], { [field]: v })
      return Object.assign({}, pv, { car: Object.assign({}, pv.car, { [key]: list }) })
    })
  }
  function itemDel(key, i) {
    setS((pv) => {
      const list = (pv.car[key] || []).filter((_, k) => k !== i)
      return Object.assign({}, pv, { car: Object.assign({}, pv.car, { [key]: list }) })
    })
  }

  /* ---------- companions ---------- */

  function addCompanion() {
    setS((p) => Object.assign({}, p, { companions: p.companions.concat([{ name: '', dept: '', rank: '', role: '' }]) }))
  }
  function setCompanion(i, key, v) {
    setS((p) => {
      const list = p.companions.slice()
      list[i] = Object.assign({}, list[i], { [key]: v })
      return Object.assign({}, p, { companions: list })
    })
  }
  function delCompanion(i) {
    setS((p) => Object.assign({}, p, { companions: p.companions.filter((_, k) => k !== i) }))
  }

  /* ---------- receipts ---------- */

  function addFiles(files) {
    const arr = Array.prototype.slice.call(files || [])
    if (!arr.length) return
    let done = 0
    arr.forEach((f) => {
      if (f.size > 6 * 1024 * 1024) { toast(f.name + ' : 6MB 초과 파일은 제외했습니다.', 'err'); return }
      const add = (name, size, type, data) => {
        setS((p) => Object.assign({}, p, {
          receipts: (p.receipts || []).concat([{ name: name, size: size, type: type, data: data }]),
        }))
        done++
        if (done === 1) toast('증빙자료를 추가했습니다. (이 컴퓨터에만 저장)')
      }
      const readRaw = () => {
        const fr = new FileReader()
        fr.onload = () => add(f.name, f.size, f.type, fr.result)
        fr.readAsDataURL(f)
      }
      /* 이미지는 긴 변 1600px JPEG 로 줄여 저장 (BMP · 큰 사진은 용량이 크다). 더 커지면 원본 유지 */
      const isImg = String(f.type).indexOf('image') === 0 && f.type !== 'image/gif'
      if (!isImg || (f.size < 250 * 1024 && f.type !== 'image/bmp')) { readRaw(); return }
      compressImage(f, 1600, 0.82).then((r) => {
        if (r.size < f.size) add(f.name.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg', r.size, 'image/jpeg', r.data)
        else readRaw()
      }).catch(readRaw)
    })
  }
  function delReceipt(i) {
    setS((p) => Object.assign({}, p, { receipts: p.receipts.filter((_, k) => k !== i) }))
  }
  /* 지도 · 유가 캡처 : 긴 변 1600px JPEG 로 줄여 증빙(receipts)에 태그와 함께 추가
     kind = 'distance'(거리 확인) | 'fuel'(유가 확인) — 운임비 산출내역 양식의 해당 칸에 들어간다 */
  async function addCapture(kind, files) {
    const arr = Array.prototype.slice.call(files || [])
    for (let i = 0; i < arr.length; i++) {
      const f = arr[i]
      if (String(f.type).indexOf('image') !== 0) { toast('이미지 파일만 첨부할 수 있습니다.', 'err'); continue }
      try {
        const r = await compressImage(f, 1600, 0.82)
        const clean = (v, d) => String(v || d).replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 20) || d
        const label = (kind === 'fuel' ? '유가확인_' + (s.car.baseDate || today()) : '거리확인_' + clean(s.trip.origin, '출발') + '→' + clean(s.trip.dest, '도착')) +
          '_' + Date.now().toString().slice(-5) + (i ? '_' + (i + 1) : '') + '.jpg'
        setS((p) => Object.assign({}, p, {
          receipts: (p.receipts || []).concat([{ name: label, size: r.size, type: 'image/jpeg', data: r.data, tag: kind }]),
        }))
        toast((kind === 'fuel' ? '유가' : '거리') + ' 확인 캡처를 추가했습니다. 운임비 산출내역 양식의 해당 칸에 들어갑니다.')
      } catch (e) { toast(f.name + ' : 이미지를 읽지 못했습니다.', 'err') }
    }
  }

  /* 클립보드 이미지 붙여넣기(Ctrl+V) : 교통 · 운임 단계 → 거리 캡처, 증빙 단계 → 영수증.
     텍스트 붙여넣기는 건드리지 않는다. */
  const pasteRef = useRef(null)
  pasteRef.current = (files, zone) => {
    if (step === 2 && showCarCards && zone === 'fuel') { addCapture('fuel', files); return true }
    if (step === 2 && showDistance) { addCapture('distance', files); return true }
    if (step === 4) {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
      const named = files.map((f, i) => new File([f], '붙여넣기_' + stamp + '_' + (i + 1) + '.png', { type: f.type || 'image/png' }))
      addFiles(named)
      return true
    }
    return false
  }
  useEffect(() => {
    function onPaste(e) {
      const items = (e.clipboardData && e.clipboardData.items) || []
      const files = []
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && String(items[i].type).indexOf('image') === 0) {
          const f = items[i].getAsFile()
          if (f) files.push(f)
        }
      }
      if (!files.length) return
      const ae = document.activeElement
      const zoneEl = ae && ae.closest ? ae.closest('[data-paste]') : null
      if (pasteRef.current && pasteRef.current(files, zoneEl ? zoneEl.getAttribute('data-paste') : '')) e.preventDefault()
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  async function doCopy(text, what) {
    const ok = await copyText(text)
    toast(ok ? (what || '내용') + ' 복사 완료 — 나이스에 붙여넣기(Ctrl+V) 하세요.' : '복사하지 못했습니다. 직접 선택해서 복사하세요.', ok ? 'ok' : 'err')
  }

  /* 현재 입력한 유가를 기준단가표에 기준일과 함께 저장 */
  function keepFuelRate() {
    const t = s.car.fuelType
    if (!t || !num(s.car.fuelPrice)) { toast('유종과 유가를 먼저 입력하세요.', 'err'); return }
    const fuel = Object.assign({}, rates.fuel)
    fuel[t] = { v: num(s.car.fuelPrice), src: 'user' }
    patchRates({ fuel: fuel, baseDate: s.car.baseDate || today() })
    toast(t + ' ' + won(s.car.fuelPrice) + '원/L 을 기준단가표에 저장했습니다.')
  }

  function setOpt(key, v) {
    setS((p) => Object.assign({}, p, { opt: Object.assign({}, p.opt || {}, { [key]: v }) }))
  }

  /* ---------- backup ---------- */

  function backup() {
    const blob = new Blob([JSON.stringify({ state: s, routes: loadRoutes(), people: loadPeople() }, null, 2)],
      { type: 'application/json' })
    download(blob, 'yeobi_backup_' + today() + '.json')
    toast('백업 파일을 저장했습니다.')
  }
  function restore(file) {
    const fr = new FileReader()
    fr.onload = () => {
      try {
        const j = JSON.parse(fr.result)
        if (j.state) setS(Object.assign({}, loadState(), j.state))
        if (j.routes) { localStorage.setItem('yeobi.v3.routes', JSON.stringify(j.routes)); setRoutes(j.routes) }
        if (j.people) { localStorage.setItem('yeobi.v3.people', JSON.stringify(j.people)); setPeople(j.people) }
        toast('백업을 복원했습니다.')
      } catch (e) { toast('복원 실패: 올바른 백업 파일이 아닙니다.', 'err') }
    }
    fr.readAsText(file)
  }
  function resetAll() {
    if (!window.confirm('입력한 정산 내용을 모두 지웁니다. 계속할까요?\n(저장된 경로 거리와 인물 목록은 유지됩니다)')) return
    clearState()
    setS(JSON.parse(JSON.stringify(DEFAULTS)))
    setStep(0)
    toast('초기화했습니다.')
  }

  /* ---------- output ---------- */

  async function out(kind) {
    setBusy(kind)
    try {
      if (kind === 'bundle') {
        const r = await downloadBundle(s)
        const extra = r.images
          ? ' 영수증 이미지 ' + r.images + '장을 문서 안에 넣었습니다.'
          : ''
        const warn = r.skipped ? ' (그림이 아닌 첨부 ' + r.skipped + '건은 폴더로 별첨)' : ''
        toast('문서 ' + r.docs + '종을 ZIP으로 저장했습니다.' + extra + warn)
      } else if (kind === 'print') {
        openPrintView(s)
      } else {
        const r = await downloadOne(kind, s)
        toast(r.filename + ' 저장 완료' + (r.imageCount ? ' · 이미지 ' + r.imageCount + '장 삽입' : ''))
      }
    } catch (e) {
      toast('생성 실패: ' + e.message, 'err')
    }
    setBusy('')
  }

  /* ---------- step completion ---------- */

  const placeOptions = useMemo(() => {
    const seen = {}
    Object.keys(routes).forEach((k) => {
      k.split(' \u2192 ').forEach((x) => { if (x) seen[x] = 1 })
    })
    PLACE_NAMES.forEach((x) => { seen[x] = 1 })
    return Object.keys(seen)
  }, [routes])

  const done = {
    basic: !!(s.basic.name && s.basic.dept),
    trip: !!(s.trip.startAt && s.trip.dest),
    car: c.transport > 0,
    allow: c.gross > 0,
    receipt: (s.receipts || []).length > 0,
    report: !!(s.report.main || s.report.result),
    out: false,
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark">여비</span>
          <span className="brand__name">여비정산 신청서 · 운임비 산출내역 · 출장보고서</span>
          <span className="brand__ver">v7.0</span>
        </div>
        <span className="topbar__sep" />
        <span className="topbar__meta">
          <span className="dot" />
          로컬 저장 전용
        </span>
        <button className="btn btn--ghost btn--sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? '라이트' : '다크'}
        </button>
        <button className="btn btn--sm" onClick={() => out('bundle')} disabled={busy === 'bundle'}>
          {busy === 'bundle' ? '생성 중…' : '전체 다운로드'}
        </button>
      </header>

      <div className="shell">
        {/* ---------------- rail ---------------- */}
        <nav className="rail">
          <div className="rail__title">정산 단계</div>
          <div className="steps">
            {STEPS.map((st, i) => (
              <button
                key={st.id}
                type="button"
                className={'step' + (done[st.id] ? ' step--done' : '')}
                aria-current={step === i}
                onClick={() => setStep(i)}
              >
                <span className="step__n">{done[st.id] ? '✓' : i + 1}</span>
                <span>
                  <span className="step__label">{st.label}</span>
                  <span className="step__hint">{i === 2 ? meta.step : st.hint}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="rail__foot">
            <button className="btn btn--sm btn--block" onClick={backup}>백업 저장</button>
            <button className="btn btn--sm btn--block" onClick={() => jsonRef.current.click()}>백업 복원</button>
            <button className="btn btn--sm btn--block btn--danger" onClick={resetAll}>입력 초기화</button>
            <input ref={jsonRef} type="file" accept=".json" className="sr-only"
              onChange={(e) => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = '' }} />
          </div>
        </nav>

        {/* ---------------- main ---------------- */}
        <main className="main">
          <div className="page__head">
            <div>
              <h1 className="page__title">{STEPS[step].label}</h1>
              <p className="page__desc">{STEPS[step].hint}</p>
            </div>
            <span className="sep" style={{ flex: 1 }} />
            <span className="badge">{step + 1} / {STEPS.length}</span>
          </div>

          {step === 0 ? (
            <>
              <Card title="출장자 정보" sub="정산 신청인">
                <div className="grid">
                  <Field label="소 속" span={6} required hint="과 · 부 단위">
                    <Text value={s.basic.org} onChange={set('basic', 'org')} placeholder="예) 인성체육급식과" />
                  </Field>
                  <Field label="팀 명" span={6} hint="별지 제3호서식의 '팀 명' 칸">
                    <Text value={s.basic.dept} onChange={set('basic', 'dept')} placeholder="예) 학교체육팀" />
                  </Field>
                  <Field label="직급 · 직위" span={4}>
                    <Text value={s.basic.rank} onChange={set('basic', 'rank')} placeholder="직급" list="ranks" />
                    <datalist id="ranks">{RANKS.map((r) => <option key={r} value={r} />)}</datalist>
                  </Field>
                  <Field label="성명" span={4} required>
                    <Text value={s.basic.name} onChange={set('basic', 'name')} placeholder="성명" />
                  </Field>
                  <Field label="작성일" span={4}>
                    <Text type="date" value={s.basic.applyDate} onChange={set('basic', 'applyDate')} />
                  </Field>
                  <Field label="여비 지급구분" span={6}
                    hint="「공무원여비규정」 별표 2의 여비 지급구분. 모르면 제2호(일반)로 두면 됩니다.">
                    <Select value={s.basic.grade} onChange={set('basic', 'grade')}
                      options={['제1호 (차관급 이상)', '제2호 (일반 공무원)', '해당없음']} />
                  </Field>
                </div>
              </Card>

              <Card
                title="동행자"
                sub={(s.companions.length || 0) + '명'}
                right={<button className="btn btn--sm" onClick={addCompanion}>+ 동행자 추가</button>}
              >
                {s.companions.length ? (
                  <>
                    <div className="rowhead">
                      <span />
                      <span>성명</span><span>소속 · 부서</span><span>직급</span><span>역할</span><span />
                    </div>
                    <div className="rows">
                      {s.companions.map((cp, i) => (
                        <div className="row" key={i}>
                          <span className="row__n">{i + 1}</span>
                          <input className="input" placeholder="성명" value={cp.name}
                            list="people" onChange={(e) => {
                              const v = e.target.value
                              setCompanion(i, 'name', v)
                              const hit = people.find((x) => x.name === v)
                              if (hit) { setCompanion(i, 'dept', hit.dept); setCompanion(i, 'rank', hit.rank) }
                            }} />
                          <input className="input" placeholder="소속 · 부서" value={cp.dept}
                            onChange={(e) => setCompanion(i, 'dept', e.target.value)} />
                          <input className="input" placeholder="직급" value={cp.rank}
                            onChange={(e) => setCompanion(i, 'rank', e.target.value)} />
                          <input className="input" placeholder="역할 (선택)" value={cp.role}
                            onChange={(e) => setCompanion(i, 'role', e.target.value)} />
                          <button className="row__del" title="삭제" onClick={() => delCompanion(i)}>×</button>
                        </div>
                      ))}
                    </div>
                    <datalist id="people">{people.map((pp) => <option key={pp.name} value={pp.name} />)}</datalist>
                    <div className="inline" style={{ marginTop: 12 }}>
                      <button className="btn btn--sm" onClick={() => {
                        let list = people
                        s.companions.forEach((cp) => { if (cp.name) list = savePerson(cp) })
                        setPeople(list)
                        toast('동행자를 자주 쓰는 인물로 저장했습니다.')
                      }}>자주 쓰는 인물로 저장</button>
                      <span className="help">저장된 인물: {people.length}명 · 다음부터 성명만 입력하면 소속·직급이 자동 입력됩니다.</span>
                    </div>
                  </>
                ) : (
                  <div className="empty">
                    <strong>동행자가 없습니다</strong>
                    <span>혼자 출장인 경우 비워두세요. 출장보고서에 자동 반영됩니다.</span>
                  </div>
                )}
              </Card>
            </>
          ) : null}

          {step === 1 ? (
            <Card title="출장 정보" sub="보고서 · 정산서 공통">
              <div className="grid">
                <Field label="출장명" span={12}>
                  <Text value={s.trip.title} onChange={set('trip', 'title')} placeholder="예) 2026 생존수영 안전관리 점검" />
                </Field>
                <Field label="출발 일시" span={6} required>
                  <Text type="datetime-local" value={s.trip.startAt} onChange={set('trip', 'startAt')} />
                </Field>
                <Field label="도착 일시" span={6}>
                  <Text type="datetime-local" value={s.trip.endAt} onChange={set('trip', 'endAt')} />
                </Field>
                <Field label="출발지" span={5} required hint="지역명이 들어가면 거리가 자동 산출됩니다.">
                  <Text value={s.trip.origin} onChange={set('trip', 'origin')}
                    placeholder="예) 부산광역시교육청" list="placeBook" />
                </Field>
                <Field label="목적지" span={5} required
                  hint={num(s.car.distance) > 0
                    ? '거리 자동 적용 · 편도 ' + num(s.car.distance) + 'km (' + distLabel(s.car.distSource) + ')'
                    : '출발지 · 목적지를 채우면 거리가 자동 입력됩니다.'}>
                  <Text value={s.trip.dest} onChange={set('trip', 'dest')}
                    placeholder="예) 울산교육연수원" list="placeBook" />
                </Field>
                <Field label="구분" span={2}>
                  <Select value={s.trip.area} onChange={set('trip', 'area')} options={['관외', '관내']} />
                </Field>
                <datalist id="placeBook">
                  {placeOptions.map((k) => <option key={k} value={k} />)}
                </datalist>
                <Field label="교통수단" span={4} hint="다음 단계 입력 항목이 이 선택에 따라 바뀝니다.">
                  <Select value={s.trip.transport} onChange={setTransport} options={TRANSPORTS} />
                </Field>
                <div className="field c8" style={{ justifyContent: 'end' }}>
                  <label className="label">왕복 여부</label>
                  <div style={{ height: 38, display: 'flex', alignItems: 'center' }}>
                    <Switch checked={s.trip.roundTrip} onChange={set('trip', 'roundTrip')}
                      text={s.trip.roundTrip ? '왕복 (거리 × 2 적용)' : '편도'} />
                  </div>
                </div>
                <Field label="출장 목적" span={12} required>
                  <Area value={s.trip.purpose} onChange={set('trip', 'purpose')} rows={2}
                    placeholder="예) 생존수영 교육 운영 실태 점검 및 안전관리 협의" />
                </Field>
                <Field label="출장 개요 · 내용" span={12} hint="출장보고서 1항에 그대로 들어갑니다.">
                  <Area value={s.trip.detail} onChange={set('trip', 'detail')} rows={4}
                    placeholder="방문 기관, 면담 대상, 주요 일정 등을 적습니다." />
                </Field>
              </div>
            </Card>
          ) : null}

          {step === 2 ? (
            <>
              <Card
                title="교통수단"
                sub={meta.step}
                right={<span className="badge">{s.trip.transport}</span>}
              >
                <div className="stack">
                  <div className="grid">
                    <Field label="교통수단" span={5} hint="선택에 따라 아래 입력 항목이 바뀝니다.">
                      <Select value={s.trip.transport} onChange={setTransport} options={TRANSPORTS} />
                    </Field>
                    <div className="field c3">
                      <label className="label">왕복 여부</label>
                      <div style={{ height: 38, display: 'flex', alignItems: 'center' }}>
                        <Switch checked={s.trip.roundTrip}
                          onChange={(v) => up('trip', { roundTrip: v })}
                          text={s.trip.roundTrip ? '왕복' : '편도'} />
                      </div>
                    </div>
                    <Field label="정산 반영 운임" span={4} hint="이 수단으로 산정된 금액">
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={won(c.transport)} />
                        <span className="inputgroup__unit">원</span>
                      </div>
                    </Field>
                  </div>
                  <Note kind="accent">{meta.desc}</Note>
                </div>
              </Card>

              {showDistance ? (
              <Card
                title={showCarCards ? '거리 · 자동 산출' : '거리 · 자동 산출 (참고용)'}
                sub={num(s.car.distance) > 0 ? distLabel(s.car.distSource) : '출발지 · 목적지 입력 대기'}
                right={<span className={'badge ' + (s.car.useApi ? 'badge--warn' : 'badge--ok')}>
                  {s.car.useApi ? '외부 전송 발생' : '완전 로컬'}
                </span>}
              >
                <div className="stack">
                  <div className="grid">
                    <Field label="출발지" span={4}>
                      <Text value={s.trip.origin} onChange={set('trip', 'origin')} list="placeBook"
                        placeholder="예) 부산광역시교육청" />
                    </Field>
                    <Field label="목적지" span={4}>
                      <Text value={s.trip.dest} onChange={set('trip', 'dest')} list="placeBook"
                        placeholder="예) 대전 동구 태전로" />
                    </Field>
                    <div className="field c4">
                      <label className="label">다시 산출</label>
                      <button type="button" className="btn"
                        onClick={() => resolveDistance(s.trip.origin, s.trip.dest, false)}>
                        거리 자동 산출
                      </button>
                    </div>

                    <Field label="편도 거리" span={4} required
                      hint={s.car.distSource === 'estimate' ? '추정값 · 확인 후 수정' : null}>
                      <Decimal value={s.car.distance}
                        onChange={(v) => up('car', { distance: v, distSource: 'manual' })} unit="km" />
                    </Field>
                    <Field label="총 운행거리" span={4} hint={s.trip.roundTrip ? '왕복 적용' : '편도'}>
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={c.dist} />
                        <span className="inputgroup__unit">km</span>
                      </div>
                    </Field>
                    <div className="field c4">
                      <label className="label">확정값 저장</label>
                      <button type="button" className="btn" onClick={keepRoute}>이 경로 거리 저장</button>
                    </div>
                  </div>

                  <Note kind={s.car.distSource === 'estimate' ? 'warn' : 'accent'}>
                    {s.car.distSource === 'saved'
                      ? '이전에 저장한 확정 거리를 그대로 적용했습니다.'
                      : s.car.distSource === 'estimate'
                        ? '내장 지역 좌표표로 계산한 추정 거리입니다. 실제 주행거리와 차이가 있을 수 있으니 확인 후 “이 경로 거리 저장”을 누르면, 다음부터는 저장한 값이 먼저 쓰입니다.'
                        : s.car.distSource === 'api'
                          ? '지도 API가 조회한 도로거리입니다.'
                          : '출발지 · 목적지에 지역명(시 · 군 · 구)이 들어가면 거리가 자동으로 채워집니다. 인식되지 않으면 거리를 직접 입력하고 저장해 두세요.'}
                  </Note>

                  <div className="divider" />

                  <div className="subhead">지도에서 거리 확인 → 캡처 첨부</div>
                  <div className="actions">
                    <a className="btn btn--sm" target="_blank" rel="noreferrer"
                      href={kakaoSearchUrl(s.trip.origin)}>카카오맵 · 출발지</a>
                    <a className="btn btn--sm" target="_blank" rel="noreferrer"
                      href={kakaoSearchUrl(s.trip.dest)}>카카오맵 · 목적지</a>
                    <a className="btn btn--sm btn--ghost" target="_blank" rel="noreferrer"
                      href={naverSearchUrl(s.trip.origin)}>네이버지도 · 출발지</a>
                    <a className="btn btn--sm btn--ghost" target="_blank" rel="noreferrer"
                      href={naverSearchUrl(s.trip.dest)}>네이버지도 · 목적지</a>
                  </div>
                  <Note>
                    지도에서 <strong>길찾기 → 자동차</strong>로 거리를 확인하고 화면을 캡처한 뒤,
                    위 <strong>편도 거리</strong>에 km를 입력하고 캡처를 첨부하세요.
                    캡처는 자동으로 줄여서 문서의 증빙에 그림으로 들어갑니다.
                  </Note>
                  <div className="drop" data-paste="distance" tabIndex={0}
                    onClick={() => distRef.current && distRef.current.click()}
                    onDragOver={(e) => { e.preventDefault() }}
                    onDrop={(e) => { e.preventDefault(); addCapture('distance', e.dataTransfer.files) }}>
                    <span className="drop__t">거리 캡처 · Ctrl+V 로 붙여넣기 · 끌어다 놓기 · 클릭해 선택</span>
                    <span className="drop__s">운임비 산출내역의 '거리' 칸에 들어갑니다 · 이미지는 자동으로 줄어듭니다 · 이 단계에서는 화면 어디서든 Ctrl+V 가능</span>
                  </div>
                  <input ref={distRef} type="file" multiple accept="image/*" className="sr-only"
                    onChange={(e) => { addCapture('distance', e.target.files); e.target.value = '' }} />
                  {(s.receipts || []).some((r) => r.tag === 'distance') ? (
                    <div className="thumbs">
                      {s.receipts.map((r, i) => r.tag === 'distance' ? (
                        <div className="thumb" key={i}>
                          <div className="thumb__img"><img src={r.data} alt={r.name} /></div>
                          <div className="thumb__meta">
                            <span className="thumb__name" title={r.name}>{r.name}</span>
                            <span className="thumb__size">{fileSize(r.size)}</span>
                          </div>
                          <button type="button" className="btn btn--sm btn--ghost" onClick={() => delReceipt(i)}>삭제</button>
                        </div>
                      ) : null)}
                    </div>
                  ) : null}

                  <div className="divider" />

                  <Seg
                    value={s.car.useApi ? 'api' : 'local'}
                    onChange={(v) => up('car', { useApi: v === 'api' })}
                    options={[{ v: 'local', t: '내장 계산 (API 미사용)' }, { v: 'api', t: '지도 API 사용' }]}
                  />

                  {s.car.useApi ? (
                    <>
                      <Note kind="warn">
                        <strong>지도 API를 사용하면 출발지 · 목적지 문자열이 외부 지도 서비스로 전송됩니다.</strong>
                        {' '}API 키는 이 브라우저에만 저장되며 저장소(GitHub)에 올라가지 않습니다.
                        브라우저에서 직접 호출하므로 제공사 CORS 정책에 따라 차단될 수 있습니다.
                      </Note>
                      <div className="grid">
                        <Field label="제공사" span={3}>
                          <Select value={s.car.apiProvider} onChange={set('car', 'apiProvider')} options={['kakao']} />
                        </Field>
                        <Field label="REST API 키" span={6} hint="카카오 개발자센터 > 내 애플리케이션 > REST API 키">
                          <Text value={s.car.apiKey} onChange={set('car', 'apiKey')} placeholder="KakaoAK 뒤의 키 값만" />
                        </Field>
                        <div className="field c3">
                          <label className="label">실행</label>
                          <button className="btn btn--primary" onClick={apiDistance} disabled={busy === 'api'}>
                            {busy === 'api' ? '조회 중…' : '경로 거리 조회'}
                          </button>
                        </div>
                      </div>
                    </>
                  ) : null}
                </div>
              </Card>
              ) : null}

              {showCarCards ? (
              <>
              <Card
                title="차량 · 단가 자동 적용"
                sub={s.car.mode === 'unit' ? 'km당 단가' : '유가 ÷ 연비'}
                right={<span className="badge">기준일 {s.car.baseDate || rates.baseDate}</span>}
              >
                <div className="stack">
                  <div className="grid">
                    <Field label="차종" span={5} hint="선택하면 유종 · 유가 · 연비가 자동 입력됩니다.">
                      <Select value={s.car.carType} onChange={applyCar} options={CAR_TYPES} />
                    </Field>
                    <Field label="유종" span={3}>
                      <Select value={s.car.fuelType}
                        onChange={(v) => up('car', { fuelType: v, fuelPrice: rates.fuel[v] ? rates.fuel[v].v : num(s.car.fuelPrice) })}
                        options={FUEL_TYPES} />
                    </Field>
                    <Field label="운전자" span={4} hint="산출내역에 기재됩니다.">
                      <Text value={s.car.driver} onChange={set('car', 'driver')} placeholder="예) 본인" />
                    </Field>
                  </div>

                  <Seg
                    value={s.car.mode}
                    onChange={(v) => up('car', { mode: v })}
                    options={[{ v: 'efficiency', t: '유가 ÷ 연비 (자동 단가)' }, { v: 'unit', t: 'km당 단가' }]}
                  />

                  <div className="grid">
                    {s.car.mode === 'unit' ? (
                      <Field label="km당 단가" span={4} hint="기준단가표 값">
                        <Money value={num(s.car.unitRate)} onChange={(v) => up('car', { unitRate: v })} unit="원/km" />
                      </Field>
                    ) : (
                      <>
                        <Field label="유가" span={4} hint={'기준단가표 · ' + (s.car.fuelType || '')}>
                          <Money value={num(s.car.fuelPrice)} onChange={(v) => up('car', { fuelPrice: v })} unit="원/L" />
                        </Field>
                        <Field label="연비" span={4} hint="차종 기본 연비">
                          <Decimal value={s.car.efficiency} onChange={(v) => up('car', { efficiency: v })} unit="km/L" />
                        </Field>
                      </>
                    )}
                    <Field label="산정 연료비" span={4} hint="10원 단위 절사">
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={won(c.fuel)} />
                        <span className="inputgroup__unit">원</span>
                      </div>
                    </Field>
                  </div>

                  {s.car.mode !== 'unit' ? (
                    <>
                      <div className="grid">
                        <Field label="유가 기준일" span={4} hint="유가를 확인한 날짜(문서·감사 대비)">
                          <Text type="date" value={s.car.baseDate || ''} onChange={set('car', 'baseDate')} />
                        </Field>
                        <div className="field c4">
                          <label className="label">유가 확인</label>
                          <a className="btn" target="_blank" rel="noreferrer" href={OPINET_URL}>오피넷에서 확인</a>
                        </div>
                        <div className="field c4">
                          <label className="label">기준단가표 반영</label>
                          <button type="button" className="btn" onClick={keepFuelRate}>이 유가를 저장</button>
                        </div>
                      </div>
                      {s.trip.roundTrip && dateOnly(s.trip.endAt) && dateOnly(s.trip.endAt) !== dateOnly(s.trip.startAt) ? (
                        <div className="grid">
                          <Field label="오는 날 유가 (선택)" span={4}
                            hint="가는 날과 유가가 다르면 입력 → 양식에 날짜별 2행으로 나뉩니다.">
                            <Decimal value={s.car.fuelPrice2} onChange={(v) => up('car', { fuelPrice2: v })} unit="원/L" />
                          </Field>
                        </div>
                      ) : null}
                      <Note>
                        오피넷에서 기관 규정이 정한 기준(예: 출장일 유가)의 유가를 확인해 위 <strong>유가</strong> 칸에 입력하세요.
                        <strong> 이 유가를 저장</strong>을 누르면 기준일과 함께 기준단가표에 저장되어, 다음에는 자동 입력됩니다.
                      </Note>
                      <div className="drop" data-paste="fuel" tabIndex={0}
                        onClick={() => fuelRef.current && fuelRef.current.click()}
                        onDragOver={(e) => { e.preventDefault() }}
                        onDrop={(e) => { e.preventDefault(); addCapture('fuel', e.dataTransfer.files) }}>
                        <span className="drop__t">유가 캡처 · 여기를 클릭한 뒤 Ctrl+V · 끌어다 놓기 · 클릭해 선택</span>
                        <span className="drop__s">운임비 산출내역의 '유가' 칸에 들어갑니다 (오피넷 화면)</span>
                      </div>
                      <input ref={fuelRef} type="file" multiple accept="image/*" className="sr-only"
                        onChange={(e) => { addCapture('fuel', e.target.files); e.target.value = '' }} />
                      {(s.receipts || []).some((r) => r.tag === 'fuel') ? (
                        <div className="thumbs">
                          {s.receipts.map((r, i) => r.tag === 'fuel' ? (
                            <div className="thumb" key={i}>
                              <div className="thumb__img"><img src={r.data} alt={r.name} /></div>
                              <div className="thumb__meta">
                                <span className="thumb__name" title={r.name}>{r.name}</span>
                                <span className="thumb__size">{fileSize(r.size)}</span>
                              </div>
                              <button type="button" className="btn btn--sm btn--ghost" onClick={() => delReceipt(i)}>삭제</button>
                            </div>
                          ) : null)}
                        </div>
                      ) : null}
                    </>
                  ) : null}

                  <div className="formula">
                    {s.car.mode === 'unit'
                      ? c.dist + 'km × ' + won(s.car.unitRate) + '원/km = ' + won(c.fuel) + '원'
                      : num(s.car.distance) + 'km × ' + (s.trip.roundTrip ? 2 : 1) + ' × ' +
                        won(s.car.fuelPrice) + '원 ÷ ' + num(s.car.efficiency) + ' = ' + won(c.fuel) + '원'}
                  </div>
                </div>
              </Card>

              <Card title="통행료 · 주차료" sub="영수증 금액을 직접 입력">
                <div className="stack">
                  <Note>
                    통행료와 주차료는 실제 영수증 금액에 따라 달라지므로 <strong>자동 입력하지 않습니다.</strong>
                    {' '}건별로 적으면 산출내역 문서에 세부 표로 들어갑니다.
                  </Note>
                  <div className="grid">
                    <div className="field c6">
                      <label className="label">통행료 내역</label>
                      <Items
                        items={s.car.tollItems}
                        label="통행료"
                        ph="예) 대동JC~서대구 영수증"
                        onAdd={() => itemAdd('tollItems')}
                        onSet={(i, f, v) => itemSet('tollItems', i, f, v)}
                        onDel={(i) => itemDel('tollItems', i)}
                      />
                    </div>
                    <div className="field c6">
                      <label className="label">주차료 내역</label>
                      <Items
                        items={s.car.parkItems}
                        label="주차료"
                        ph="예) 연수원 주차장 3시간"
                        onAdd={() => itemAdd('parkItems')}
                        onSet={(i, f, v) => itemSet('parkItems', i, f, v)}
                        onDel={(i) => itemDel('parkItems', i)}
                      />
                    </div>

                    {(s.car.tollItems || []).length ? (
                      <Field label="통행료 합계" span={4} hint="건별 합계">
                        <div className="inputgroup">
                          <input className="input input--num" readOnly value={won(c.toll)} />
                          <span className="inputgroup__unit">원</span>
                        </div>
                      </Field>
                    ) : (
                      <Field label="통행료 합계" span={4} hint="건별 입력 없으면 총액만">
                        <Money value={num(s.car.toll)} onChange={(v) => up('car', { toll: v })} />
                      </Field>
                    )}
                    {(s.car.parkItems || []).length ? (
                      <Field label="주차료 합계" span={4} hint="건별 합계">
                        <div className="inputgroup">
                          <input className="input input--num" readOnly value={won(c.parking)} />
                          <span className="inputgroup__unit">원</span>
                        </div>
                      </Field>
                    ) : (
                      <Field label="주차료 합계" span={4} hint="건별 입력 없으면 총액만">
                        <Money value={num(s.car.parking)} onChange={(v) => up('car', { parking: v })} />
                      </Field>
                    )}
                    <Field label="차량 운임비 합계" span={4} hint="연료비 + 통행료 + 주차료">
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={won(c.carTotal)} />
                        <span className="inputgroup__unit">원</span>
                      </div>
                    </Field>
                    <div className="field c8">
                      <label className="label">법인카드 결제</label>
                      <div style={{ height: 38, display: 'flex', alignItems: 'center' }}>
                        <Switch checked={!!s.car.card} onChange={(v) => up('car', { card: v })}
                          text={s.car.card ? '법인카드 일괄결제 — 청구액 0원' : '개인 지출 — 청구액에 포함'} />
                      </div>
                    </div>
                  </div>
                  {kind === 'mixed' ? (
                    <Note>
                      교통수단이 <strong>자가용+대중교통</strong> 이므로, 아래 대중교통 운임과 합산해 정산됩니다.
                    </Note>
                  ) : null}
                </div>
              </Card>
              </>
              ) : null}

              {showFareCard ? (
                <Card
                  title={meta.step}
                  sub={s.trip.transport + ' · 영수증 기준'}
                  right={<span className="badge badge--ok">완전 로컬</span>}
                >
                  <div className="stack">
                    <Note>
                      {s.trip.transport} 은 거리 · 유가 · 연비로 산정하지 않습니다.
                      {' '}영수증에 적힌 금액을 구간별로 입력하세요.
                    </Note>
                    <Fares
                      items={s.fare.items}
                      meta={meta}
                      onAdd={fareAdd}
                      onSet={fareSet}
                      onDel={fareDel}
                      onAuto={fareAuto}
                    />
                    <div className="divider" />
                    <div className="grid">
                      {(s.fare.items || []).length ? (
                        <>
                          <Field label="청구 운임 합계" span={4} hint="개인 지출분 합계">
                            <div className="inputgroup">
                              <input className="input input--num" readOnly value={won(c.publicFare)} />
                              <span className="inputgroup__unit">원</span>
                            </div>
                          </Field>
                          <Field label="법인카드 결제분" span={4} hint="기재되되 청구액 제외">
                            <div className="inputgroup">
                              <input className="input input--num" readOnly value={won(c.publicFareCard)} />
                              <span className="inputgroup__unit">원</span>
                            </div>
                          </Field>
                        </>
                      ) : (
                        <Field label="운임 합계" span={4} hint="내역을 적지 않으면 총액만" required>
                          <Money value={num(s.fare.publicFare)} onChange={(v) => up('fare', { publicFare: v })} />
                        </Field>
                      )}
                      <Field label="산출 근거 메모" span={(s.fare.items || []).length ? 4 : 8} hint="산출내역 문서에 들어갑니다.">
                        <Text value={s.fare.fareNote} onChange={set('fare', 'fareNote')}
                          placeholder={meta.ph || '예) KTX 부산↔서울 일반실 왕복 2매'} />
                      </Field>
                    </div>
                  </div>
                </Card>
              ) : null}

              {showCarCards ? (
              <Card
                title="기준단가표"
                sub="자동 입력에 쓰이는 값 · 이 컴퓨터에만 저장"
                right={<button className="btn btn--sm btn--ghost" onClick={restoreRates}>초기값 복원</button>}
              >
                <div className="grid">
                  <Field label="기준일" span={4} hint="유가 적용 기준일">
                    <Text type="date" value={rates.baseDate} onChange={(v) => patchRates({ baseDate: v })} />
                  </Field>
                  <Field label="km당 단가" span={4}>
                    <Money value={num(rates.unitRate)} onChange={(v) => patchRates({ unitRate: num(v) })} unit="원/km" />
                  </Field>
                  <Field label="일비 단가" span={4}>
                    <Money value={num(rates.daily)} onChange={(v) => patchRates({ daily: num(v) })} />
                  </Field>

                  <div className="c12"><div className="subhead">유종별 유가</div></div>
                  {FUEL_TYPES.map((f) => (
                    <Field key={f} label={f} span={4}
                      hint={rates.fuel[f].src === 'verified' ? '첨부 산출내역 값' : rates.fuel[f].src === 'user' ? '직접 수정' : '참고 기본값'}>
                      <Decimal value={rates.fuel[f].v} onChange={(v) => setFuelRate(f, v)} unit="원/L" />
                    </Field>
                  ))}

                  <div className="c12"><div className="subhead">차종별 연비</div></div>
                  {CAR_TYPES.map((k) => (
                    <Field key={k} label={k} span={4}
                      hint={rates.car[k].src === 'verified' ? '첨부 산출내역 값' : rates.car[k].src === 'user' ? '직접 수정' : '참고 기본값'}>
                      <Decimal value={rates.car[k].eff} onChange={(v) => setEffRate(k, v)} unit="km/L" />
                    </Field>
                  ))}
                </div>
              </Card>
              ) : null}

              {showDistance && Object.keys(routes).length ? (
                <Card title="저장된 경로 거리" sub={Object.keys(routes).length + '건 · 이 컴퓨터에만 저장'}>
                  <div className="rows">
                    {Object.keys(routes).slice(0, 12).map((k) => (
                      <div className="row" key={k} style={{ gridTemplateColumns: '1fr 90px 32px' }}>
                        <span style={{ fontSize: 13 }}>{k}</span>
                        <span className="kv__v" style={{ textAlign: 'right' }}>{routes[k]} km</span>
                        <button className="row__del" onClick={() => setRoutes(deleteRoute(k))}>×</button>
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}
            </>
          ) : null}

          {step === 3 ? (
            <>
              <Card title="자동 입력 설정" sub="출장 일시 · 목적지 기준">
                <div className="stack">
                  <div className="switches">
                    <Switch checked={s.allow.autoDays} onChange={(v) => up('allow', { autoDays: v })}
                      text="출장 일시로 일비 · 식비 일수와 숙박일 자동 산출" />
                    <Switch checked={s.allow.autoRate} onChange={(v) => up('allow', { autoRate: v })}
                      text="기준단가표로 일비 · 식비 · 숙박비 단가 자동 적용" />
                    <Switch checked={s.allow.appliedRateCol} onChange={(v) => up('allow', { appliedRateCol: v })}
                      text="신청서 '단가' 칸에 감액 적용 후 단가를 적기" />
                  </div>
                  <Note kind="accent">
                    {autoDays(s.trip.startAt, s.trip.endAt)
                      ? '출장 ' + autoDays(s.trip.startAt, s.trip.endAt).days + '일 · ' +
                        autoDays(s.trip.startAt, s.trip.endAt).nights + '박 으로 계산했습니다. 숙박 상한 지역은 ' +
                        s.allow.lodgeArea + ' (' + won(rates.lodge[s.allow.lodgeArea]) + '원) 으로 판정했습니다.'
                      : '출장정보 단계에서 출발 일시를 입력하면 일수가 자동 계산됩니다.'}
                    {' '}식사 제공 등으로 빼야 할 날이 있으면 아래에서 일수나 감액 비율을 고치면 됩니다.
                  </Note>
                </div>
              </Card>

              <Card title="정액 여비" sub="별지 제3호서식 ⒜ 숙박비 · ⒝ 식비 · ⒞ 일비">
                <div className="stack">
                  <div className="rowhead allowhead">
                    <span>구 분</span>
                    <span>지급일수</span>
                    <span>단가</span>
                    <span>감액</span>
                    <span>청구액</span>
                    <span>카드</span>
                  </div>
                  <div className="rows">
                    <AllowRow
                      name="숙박비 ⒜" unit="박"
                      days={s.allow.lodgeNights} rate={s.allow.lodgeRate}
                      ratio={s.allow.lodgeRatio} claim={c.lodge} card={s.allow.lodgeCard}
                      onDays={(v) => up('allow', { lodgeNights: v, autoDays: false })}
                      onRate={(v) => up('allow', { lodgeRate: v, autoRate: false })}
                      onRatio={(v) => up('allow', { lodgeRatio: v })}
                      onCard={(v) => up('allow', { lodgeCard: v })}
                    />
                    <AllowRow
                      name="식 비 ⒝" unit="일"
                      days={s.allow.mealDays} rate={s.allow.mealRate}
                      ratio={s.allow.mealRatio} claim={c.meal} card={s.allow.mealCard}
                      onDays={(v) => up('allow', { mealDays: v, autoDays: false })}
                      onRate={(v) => up('allow', { mealRate: v, autoRate: false })}
                      onRatio={(v) => up('allow', { mealRatio: v })}
                      onCard={(v) => up('allow', { mealCard: v })}
                    />
                    <AllowRow
                      name="일 비 ⒞" unit="일"
                      days={s.allow.dailyDays} rate={s.allow.dailyRate}
                      ratio={s.allow.dailyRatio} claim={c.daily} card={s.allow.dailyCard}
                      onDays={(v) => up('allow', { dailyDays: v, autoDays: false })}
                      onRate={(v) => up('allow', { dailyRate: v, autoRate: false })}
                      onRatio={(v) => up('allow', { dailyRatio: v })}
                      onCard={(v) => up('allow', { dailyCard: v })}
                    />
                  </div>

                  <div className="formula">
                    {'숙박비 ' + won(s.allow.lodgeRate) + '원 × ' + num(s.allow.lodgeNights) + '박' +
                      (s.allow.lodgeRatio !== '1/1' ? ' × ' + s.allow.lodgeRatio : '') + ' = ' + won(c.lodgeRaw) + '원'}
                    <br />
                    {'식비 ' + won(s.allow.mealRate) + '원 × ' + num(s.allow.mealDays) + '일' +
                      (s.allow.mealRatio !== '1/1' ? ' × ' + s.allow.mealRatio : '') + ' = ' + won(c.mealRaw) + '원'}
                    <br />
                    {'일비 ' + won(s.allow.dailyRate) + '원 × ' + num(s.allow.dailyDays) + '일' +
                      (s.allow.dailyRatio !== '1/1' ? ' × ' + s.allow.dailyRatio : '') + ' = ' + won(c.dailyRaw) + '원'}
                  </div>

                  <div className="divider" />
                  <div className="grid">
                    <Field label="숙박 지역" span={4} hint="목적지로 자동 판정 · 상한액 기준">
                      <Select value={s.allow.lodgeArea}
                        onChange={(v) => up('allow', { lodgeArea: v, lodgeRate: rates.lodge[v], autoRate: false })}
                        options={LODGE_AREAS} />
                    </Field>
                    <Field label="숙박비 비고" span={8} hint="신청서 비고 칸에 그대로 들어갑니다.">
                      <Text value={s.allow.lodgeNote} onChange={set('allow', 'lodgeNote')} placeholder="예) 박수진 일괄 결제" />
                    </Field>
                    <Field label="식비 비고" span={6}>
                      <Text value={s.allow.mealNote} onChange={set('allow', 'mealNote')} placeholder="예) 조식·석식 제공" />
                    </Field>
                    <Field label="일비 비고" span={6}>
                      <Text value={s.allow.dailyNote} onChange={set('allow', 'dailyNote')} placeholder="예) 차량 임차 1/2 적용" />
                    </Field>
                  </div>

                  <Note>
                    <strong>감액</strong> 칸은 「공무원여비규정」에 따른 감액 적용입니다.
                    {' '}식사를 1식 제공받으면 식비 <strong>2/3</strong>, 차량을 제공받거나 임차하면 일비 <strong>1/2</strong>를 고르면 됩니다.
                    {' '}<strong>카드</strong>를 켜면 그 항목은 법인카드 일괄결제로 처리되어 청구액이 0원이 되고 비고에 자동 표기됩니다.
                  </Note>
                </div>
              </Card>

              <Card title="기타 및 공제" sub="기타비용 · 법인카드 · 선지급">
                <div className="grid">
                  <Field label="기타 비용" span={4}><Money value={num(s.allow.etc)} onChange={(v) => up('allow', { etc: v })} /></Field>
                  <Field label="기타 비용 내역" span={8}>
                    <Text value={s.allow.etcNote} onChange={set('allow', 'etcNote')} placeholder="예) 자료 복사비, 현장 입장료" />
                  </Field>
                  <Field label="법인카드 청구액" span={6} hint="신청서 청구액 표의 '법인카드' 칸에 들어갑니다.">
                    <Money value={num(s.allow.cardClaim)} onChange={(v) => up('allow', { cardClaim: v })} />
                  </Field>
                  <Field label="선지급액" span={6} hint="가지급 · 선지급받은 금액은 지급액에서 차감됩니다.">
                    <Money value={num(s.allow.deductPrepaid)} onChange={(v) => up('allow', { deductPrepaid: v })} />
                  </Field>
                </div>
              </Card>

              <Card title="청구액 확인" sub="⒠ = ⒜ + ⒝ + ⒞ + ⒟">
                <div className="sumtable">
                  <div className="sumrow"><span>숙박비 ⒜</span><b>{won(c.lodge)}</b></div>
                  <div className="sumrow"><span>식비 ⒝</span><b>{won(c.meal)}</b></div>
                  <div className="sumrow"><span>일비 ⒞</span><b>{won(c.daily)}</b></div>
                  <div className="sumrow"><span>운임 ⒟</span><b>{won(c.transport)}</b></div>
                  {num(c.etc) > 0 ? <div className="sumrow"><span>기타</span><b>{won(c.etc)}</b></div> : null}
                  <div className="sumrow sumrow--total"><span>여비지급액 ⒠</span><b>{won(c.gross)}</b></div>
                  <div className="sumrow"><span>법인카드</span><b>{c.cardClaim ? won(c.cardClaim) : '-'}</b></div>
                  <div className="sumrow"><span>개인</span><b>{won(c.personal)}</b></div>
                  <div className="sumrow sumrow--total"><span>합계</span><b>{won(c.total)}</b></div>
                </div>
                {c.cardPaid > 0 ? (
                  <Note>법인카드 일괄결제로 처리한 금액 {won(c.cardPaid)}원은 청구액에서 제외했습니다.</Note>
                ) : null}
              </Card>
            </>
          ) : null}

          {step === 4 ? (
            <Card title="증빙 자료" sub={(s.receipts || []).length + '개 첨부'}>
              <div className="stack">
                <Note kind="accent">
                  첨부한 파일은 <strong>서버로 전송되지 않습니다.</strong>
                  이 브라우저에만 보관되고, 문서 생성 시 ZIP의 <strong>증빙자료</strong> 폴더에 함께 담깁니다.
                  <strong>이미지 파일은 HWPX 문서 안에 그림으로 직접 삽입</strong>되고, 인쇄용 미리보기(PDF)에도 들어갑니다.
                </Note>

                <div className="seg seg--wide">
                  <button type="button"
                    className={'seg__b' + (embedOn ? ' is-on' : '')}
                    onClick={() => setOpt('embedReceipts', true)}>문서에 그림으로 삽입</button>
                  <button type="button"
                    className={'seg__b' + (!embedOn ? ' is-on' : '')}
                    onClick={() => setOpt('embedReceipts', false)}>목록만 적고 파일로 별첨</button>
                </div>

                {imgStat.total ? (
                  <div className="kv">
                    <div className="kv__row">
                      <span className="kv__k">문서에 삽입 가능</span>
                      <span className="kv__v">{imgStat.ok}장 (PNG · JPG · GIF · BMP)</span>
                    </div>
                    <div className="kv__row">
                      <span className="kv__k">파일로만 별첨</span>
                      <span className="kv__v">{imgStat.no}건 (PDF 등)</span>
                    </div>
                  </div>
                ) : null}

                {imgStat.no ? (
                  <Note>
                    PDF 등 그림이 아닌 파일은 한글 본문에 넣을 수 없습니다.
                    문서에는 <strong>목록</strong>으로 적히고, 파일 자체는 ZIP의 증빙자료 폴더에 담깁니다.
                  </Note>
                ) : null}
                <div
                  className="drop"
                  onClick={() => fileRef.current.click()}
                  onDragOver={(e) => { e.preventDefault() }}
                  onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}
                >
                  <span className="drop__t">영수증 파일을 끌어다 놓거나 클릭해서 선택 · 캡처는 Ctrl+V</span>
                  <span className="drop__s">이미지 · PDF · 1개당 6MB 이하</span>
                </div>
                <input ref={fileRef} type="file" multiple className="sr-only"
                  accept="image/*,.pdf"
                  onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />

                {(s.receipts || []).length ? (
                  <div className="thumbs">
                    {s.receipts.map((r, i) => (
                      <div className="thumb" key={i}>
                        <div className="thumb__img">
                          {String(r.type || '').indexOf('image') === 0
                            ? <img src={r.data} alt={r.name} />
                            : <span className="thumb__file">{(r.name.split('.').pop() || 'FILE').toUpperCase()}</span>}
                        </div>
                        <div className="thumb__meta">
                          <span className="thumb__name" title={r.name}>{r.name}</span>
                          <span className="thumb__size">
                            {fileSize(r.size)}
                            <span className={'tag' + (embedOn && imgStat.okNames[r.name] ? ' tag--ok' : '')}>
                              {embedOn && imgStat.okNames[r.name] ? '문서 삽입' : '파일 별첨'}
                            </span>
                          </span>
                        </div>
                        <button className="thumb__del" onClick={() => delReceipt(i)} title="삭제">×</button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}

          {step === 5 ? (
            <>
              {(() => {
                const n = neisReport(s)
                const miss = []
                if (!n.place) miss.push('목적지(출장지)')
                if (!n.periodFrom) miss.push('출장 일시')
                if (!n.purpose) miss.push('출장 목적')
                return (
                  <Card title="나이스 출장보고서" sub="복사해서 나이스에 붙여넣기">
                    <div className="grid">
                      <Field label="다. 참석자" span={12} hint="예) 각 시도 이스쿨 사업 담당자">
                        <Text value={s.report.attendees} onChange={set('report', 'attendees')} placeholder="참석자 또는 협의 대상" />
                      </Field>
                      <Field label="라. 주요 내용" span={12} required hint="여러 줄 입력 가능 · 줄바꿈은 그대로 복사됩니다">
                        <Area value={s.report.main} onChange={set('report', 'main')} rows={5}
                          placeholder="예) 2027년 이스쿨 사업 운영 협의(운영 계획, 변경 사항 등)" />
                      </Field>
                    </div>
                    {miss.length ? (
                      <Note kind="warn">비어 있는 항목: {miss.join(', ')} — 앞 단계(출장 정보)에서 입력하면 자동으로 채워집니다.</Note>
                    ) : null}
                    <div className="divider" />
                    <CopyRow label="출장지" text={n.place} onCopy={doCopy} />
                    <CopyRow label="출장기간" text={n.periodFrom ? n.periodFrom + ' ~ ' + n.periodTo + ' (' + n.days + '일간)' : ''} onCopy={doCopy} />
                    <CopyRow label="1. 출장목적" text={n.purpose} onCopy={doCopy} />
                    <CopyRow label="2. 출장내용" text={n.content} onCopy={doCopy} />
                    <div className="help" style={{ margin: '10px 0 4px' }}>항목별로 따로 붙여넣어야 할 때</div>
                    {n.lines.map((l) => (
                      <CopyRow key={l.key} label={l.label} text={l.text} onCopy={doCopy} />
                    ))}
                    <div className="divider" />
                    <div className="help">
                      보고일 {n.reportDate || '-'} · 출장자 직 {n.rank || '-'} 성명 {n.name || '-'}
                      (나이스 출력 시 자동 표시 · 보고일은 기본 정보의 작성일)
                    </div>
                  </Card>
                )
              })()}

              <Card title="참고자료" sub="주요 내용 작성에 활용">
                <div className="stack">
                  <Note>
                    공문·계획서·회의자료의 핵심 내용을 붙여넣어 두고, 아래 버튼으로 <strong>주요 내용</strong>에 옮겨 다듬으세요.
                    파일 자체는 <strong>증빙 첨부</strong> 단계에서 함께 담을 수 있습니다.
                  </Note>
                  <div className="grid">
                    <Field label="참고자료 요약 · 발췌" span={12}>
                      <Area value={s.report.refs} onChange={set('report', 'refs')} rows={5}
                        placeholder={'예)\n- 2027년도 이스쿨 사업 운영 계획\n- 협의 안건: 운영 계획, 변경 사항'} />
                    </Field>
                  </div>
                  <div className="inline">
                    <button className="btn btn--sm" onClick={() => {
                      if (!String(s.report.refs || '').trim()) { toast('참고자료를 먼저 붙여넣으세요.', 'err'); return }
                      up('report', { main: s.report.main || s.report.refs })
                      toast('참고자료를 주요 내용에 옮겼습니다. 나이스에 붙여넣을 문장으로 다듬으세요.')
                    }}>주요 내용으로 옮기기</button>
                    <span className="help">외부 전송 없이 입력값만 사용합니다.</span>
                  </div>
                </div>
              </Card>
            </>
          ) : null}

          {step === 6 ? (
            <>
              <Card title="문서 생성" sub="HWPX · 한글 2014 이상">
                <div className="docs">
                  <div className="doc">
                    <span className="doc__ico">HWPX</span>
                    <div className="doc__body">
                      <div className="doc__name">여비 정산 신청서</div>
                      <div className="doc__desc">
                        기본정보 · 여비 내역 · 증빙 목록 · 정산 지급액 {won(c.total)}원
                        {embedOn && imgStat.ok ? ' · 영수증 이미지 ' + imgStat.ok + '장 삽입' : ''}
                      </div>
                    </div>
                    <button className="btn btn--sm" onClick={() => out('settlement')} disabled={busy === 'settlement'}>다운로드</button>
                  </div>
                  <div className="doc">
                    <span className="doc__ico">HWPX</span>
                    <div className="doc__body">
                      <div className="doc__name">관외출장 운임비 산출내역</div>
                      <div className="doc__desc">
                        {s.trip.transport + ' · ' + (c.showCar
                          ? '총 ' + c.dist + 'km · 유류비 ' + won(c.fuel) + '원'
                          : '영수증 운임 ' + won(c.publicFare) + '원') +
                          ' · 합계 ' + won(c.transport) + '원'}
                      </div>
                    </div>
                    <button className="btn btn--sm" onClick={() => out('fare')} disabled={busy === 'fare'}>다운로드</button>
                  </div>
                  <div className="doc">
                    <span className="doc__ico">HWPX</span>
                    <div className="doc__body">
                      <div className="doc__name">출장보고서</div>
                      <div className="doc__desc">
                        동행자 {s.companions.length}명 · 참고자료 {s.report.refs ? '반영' : '없음'}
                        {embedOn && imgStat.ok ? ' · 이미지 ' + imgStat.ok + '장 삽입' : ''}
                      </div>
                    </div>
                    <button className="btn btn--sm" onClick={() => out('report')} disabled={busy === 'report'}>다운로드</button>
                  </div>
                </div>
              </Card>

              <Card title="한 번에 받기" sub="문서 + 증빙자료">
                <div className="stack">
                  <div className="inline">
                    <button className="btn btn--primary btn--lg" onClick={() => out('bundle')} disabled={busy === 'bundle'}>
                      {busy === 'bundle' ? '생성 중…' : 'HWPX 전체 + 증빙 ZIP 다운로드'}
                    </button>
                    <button className="btn btn--lg" onClick={() => out('print')}>인쇄용 미리보기 (PDF)</button>
                  </div>
                  <Note>
                    ZIP에는 <strong>여비정산 신청서</strong>, <strong>출장보고서</strong>
                    , <strong>관외출장 운임비 산출내역</strong>,
                    <strong> 증빙자료 폴더</strong>, 재입력용 <strong>정산데이터.json</strong>이 들어갑니다.
                    {embedOn && imgStat.ok
                      ? ' 영수증 이미지 ' + imgStat.ok + '장은 각 HWPX 문서 끝에 그림으로 들어갑니다.'
                      : ''}
                    {imgStat.no ? ' PDF 등 ' + imgStat.no + '건은 폴더로만 별첨됩니다.' : ''}
                  </Note>
                  <Note kind="warn">
                    HWPX는 한글 2014 이상에서 열립니다. 생성된 파일은 표·본문 구조만 담은 단순 서식이므로,
                    기관 공식 양식과 글꼴·여백이 다를 수 있습니다. 내용 확인 후 한글에서 서식을 맞춰 주세요.
                  </Note>
                </div>
              </Card>
            </>
          ) : null}

          <div className="navbtns">
            <button className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>이전</button>
            <span className="sep" />
            {step < STEPS.length - 1 ? (
              <button className="btn btn--primary" onClick={() => setStep(step + 1)}>
                다음 · {STEPS[step + 1].label}
              </button>
            ) : (
              <button className="btn btn--primary" onClick={() => out('bundle')} disabled={busy === 'bundle'}>
                전체 다운로드
              </button>
            )}
          </div>
        </main>

        {/* ---------------- aside ---------------- */}
        <aside className="aside">
          <div className="total">
            <div className="total__label">청구액 합계</div>
            <div className="total__value">
              {won(c.total)}<span className="total__won">원</span>
            </div>
            <div className="total__note">
              여비지급액 ⒠ {won(c.gross)}원{c.prepaid ? ' − 선지급 ' + won(c.prepaid) + '원' : ''}
            </div>
          </div>

          <Card title="별지 제3호서식 청구액">
            <div className="kv">
              <Row k="숙박비 ⒜" v={c.lodge} />
              <Row k="식비 ⒝" v={c.meal} />
              <Row k="일비 ⒞" v={c.daily} />
              <Row k={'운임 ⒟ (' + s.trip.transport + ')'} v={c.transport} />
              {c.showCar ? <Row k="· 유류비" v={c.fuel} sub /> : null}
              {c.showCar && c.toll ? <Row k="· 통행료" v={c.toll} sub /> : null}
              {c.showCar && c.parking ? <Row k="· 주차료" v={c.parking} sub /> : null}
              {c.showCar && c.showFare ? <Row k="· 대중교통" v={c.publicFare} sub /> : null}
              {num(c.etc) > 0 ? <Row k="기타" v={c.etc} /> : null}
              <div className="kv__row kv__row--sum">
                <span className="kv__k">여비지급액 ⒠</span>
                <span className="kv__v">{won(c.gross)}</span>
              </div>
              <div className="kv__row"><span className="kv__k">법인카드</span><span className="kv__v">{c.cardClaim ? won(c.cardClaim) : '-'}</span></div>
              <div className="kv__row"><span className="kv__k">개 인</span><span className="kv__v">{won(c.personal)}</span></div>
              <div className="kv__row kv__row--sum">
                <span className="kv__k">합 계</span>
                <span className="kv__v">{won(c.total)}</span>
              </div>
              {c.cardPaid ? (
                <div className="kv__row kv__row--minus">
                  <span className="kv__k">카드 일괄결제분</span>
                  <span className="kv__v">-{won(c.cardPaid)}</span>
                </div>
              ) : null}
            </div>
          </Card>

          <Card title="구성 비중">
            <div className="bars">
              <Bar label="운임 ⒟" v={c.transport} total={c.gross} i={1} />
              <Bar label="일비 ⒞" v={c.daily} total={c.gross} i={2} />
              <Bar label="식비 ⒝" v={c.meal} total={c.gross} i={3} />
              <Bar label="숙박비 ⒜ · 기타" v={c.lodge + c.etc} total={c.gross} i={4} />
            </div>
            <div className="sr-only">
              <table>
                <caption>여비 구성</caption>
                <tbody>
                  <tr><th>운임</th><td>{c.transport}</td></tr>
                  <tr><th>일비</th><td>{c.daily}</td></tr>
                  <tr><th>식비</th><td>{c.meal}</td></tr>
                  <tr><th>숙박 및 기타</th><td>{c.lodge + c.etc}</td></tr>
                </tbody>
              </table>
            </div>
          </Card>

          <Card title="상태">
            <div className="kv">
              <div className="kv__row"><span className="kv__k">저장 위치</span><span className="kv__v">이 컴퓨터</span></div>
              <div className="kv__row"><span className="kv__k">증빙 파일</span><span className="kv__v">{(s.receipts || []).length}개</span></div>
              <div className="kv__row"><span className="kv__k">저장된 경로</span><span className="kv__v">{Object.keys(routes).length}건</span></div>
              <div className="kv__row"><span className="kv__k">거리 계산</span><span className="kv__v">{s.car.useApi ? '지도 API' : '내장 계산'}</span></div>
              <div className="kv__row"><span className="kv__k">총 운행거리</span><span className="kv__v">{c.dist} km</span></div>
              <div className="kv__row"><span className="kv__k">거리 출처</span><span className="kv__v">{distLabel(s.car.distSource)}</span></div>
            </div>
          </Card>
        </aside>
      </div>

      <div className="toasts">
        {toasts.map((t) => (
          <div className={'toast toast--' + t.kind} key={t.id}>
            <span className="toast__ico">{t.kind === 'err' ? '!' : '✓'}</span>
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function Row({ k, v, sub }) {
  return (
    <div className={'kv__row' + (num(v) === 0 ? ' kv__row--zero' : '')}>
      <span className="kv__k" style={sub ? { paddingLeft: 10, color: 'var(--muted)' } : null}>{k}</span>
      <span className="kv__v">{won(v)}</span>
    </div>
  )
}

function Bar({ label, v, total, i }) {
  const pct = total > 0 ? Math.round((num(v) / total) * 100) : 0
  return (
    <div>
      <div className="bar__top">
        <span>{label}</span>
        <span className="bar__v">{won(v)} · {pct}%</span>
      </div>
      <div className="bar__track">
        <div className={'bar__fill bar__fill--' + i} style={{ width: pct + '%' }} />
      </div>
    </div>
  )
}
