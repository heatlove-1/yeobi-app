import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
  DEFAULTS, loadState, saveState, clearState, compute, fuelLegs, won, num, today,
  loadRoutes, saveRoute, lookupRoute, deleteRoute,
  loadPeople, savePerson, loadPrefs, savePrefs,
  isSharedMode, setSharedMode, wipeAllData,
  fetchDistanceKakao, fileSize,
  TRANSPORTS, transportMeta, transportKind,
  RATIOS, ratioOptions, dateOnly, planFormula, whyPresets,
} from './lib/calc.js'
import { downloadOne, downloadBundle, openPrintView, download, prepareImages } from './lib/docs.js'
import {
  PLACE_NAMES, estimateDistance,
  loadRates, saveRates, resetRates, carPreset, lodgeAreaOf, lodgeAreaName, autoDays, mealByDays, MEAL_TIMES_DEFAULT,
  fuelAsOf, fuelRateNote, syncRatesFromLog, PRICE_REF, RATE_DEFAULTS,
  CAR_TYPES, FUEL_TYPES, LODGE_AREAS,
  kakaoSearchUrl, naverSearchUrl, OPINET_URL, OPINET_AVG_URL, compressImage,
  fuelUnits, kakaoRouteUrl, EV_PRICE_URL, H2_PRICE_URL, HIPASS_URL, EX_URL,
} from './lib/auto.js'
import { neisReport } from './lib/neis.js'
import { checkState, checkSummary } from './lib/check.js'
import { summarizeForReport, readTextFromFile, SUM_LEVELS, toGaejosik } from './lib/summarize.js'
import {
  loadFuelLog, saveFuelLog, putFuel, putFuels, delFuelDate, fuelOn, nearestFuel, fuelRows, LOG_FUELS,
} from './lib/fuelLog.js'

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

/* 목록에서 고르거나 직접 적는 입력칸.
   브라우저 기본 제안 목록(datalist)은 이미 적힌 글자와 맞는 항목만 보여 줘서, 값이 들어 있으면 다른 항목을 고를 수 없다.
   여기서는 화살표를 누르거나 칸을 누르면 항상 전체 목록을 보여 준다. */
function Combo({ value, onChange, options, placeholder, small }) {
  const [pos, setPos] = useState(null)        /* 열렸을 때 목록의 화면 위치 (카드에 잘리지 않게 화면 기준으로 띄운다) */
  const box = useRef(null)
  const v = value === undefined || value === null ? '' : value
  const open = pos !== null
  const show = () => {
    const el = box.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const below = window.innerHeight - r.bottom - 12
    const h = Math.min(300, Math.max(140, below))
    setPos(below >= 140
      ? { left: r.left, top: r.bottom + 4, width: r.width, maxHeight: h }
      : { left: r.left, bottom: window.innerHeight - r.top + 4, width: r.width, maxHeight: Math.min(300, r.top - 12) })
  }
  const hide = () => setPos(null)
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => { if (e && e.target && e.target.closest && e.target.closest('.combo__list')) return; setPos(null) }
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [open])
  return (
    <div className={'combo' + (small ? ' combo--sm' : '')} ref={box}>
      <input
        className="input"
        value={v}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onFocus={show}
        onClick={show}
        onBlur={hide}
        onKeyDown={(e) => { if (e.key === 'Escape' || e.key === 'Enter') hide() }}
      />
      <button type="button" className="combo__btn" tabIndex={-1} aria-label="목록 열기"
        onMouseDown={(e) => { e.preventDefault(); const inp = e.currentTarget.previousSibling; if (open) hide(); else { if (inp && inp.focus) inp.focus(); show() } }}>▾</button>
      {open ? (
        <ul className="combo__list" role="listbox" style={pos}>
          {options.map((o) => (
            <li key={o} role="option" aria-selected={o === v} className={o === v ? 'is-on' : ''}
              onMouseDown={(e) => { e.preventDefault(); onChange(o); hide() }}>{o}</li>
          ))}
          <li className="combo__hint" aria-hidden="true">목록에 없으면 칸에 직접 입력</li>
        </ul>
      ) : null}
    </div>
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

/* 1,843.96 처럼 소수 둘째 자리까지 보여 준다 */
function price2(v) {
  const n = Number(v)
  return isFinite(n) ? n.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''
}

/* 유가처럼 소수점이 있는 단가 입력칸. 입력 중에는 친 글자 그대로, 벗어나면 1,843.96 형태로 보여 준다. */
function Price({ value, onChange, unit }) {
  const [txt, setTxt] = useState(null)
  const n = num(value)
  const shown = txt !== null ? txt : (n ? n.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : '')
  return (
    <div className="inputgroup">
      <input
        className="input input--num"
        inputMode="decimal"
        value={shown}
        placeholder="0"
        onFocus={() => setTxt(n ? String(n) : '')}
        onBlur={() => setTxt(null)}
        onChange={(e) => {
          const v = e.target.value.replace(/[^0-9.]/g, '').replace(/^(\d*\.\d{0,2}).*$/, '$1')
          setTxt(v)
          onChange(num(v))
        }}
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

/* ============================================================
   서명 입력 : 마우스 · 손가락 · 펜으로 바로 서명하거나, 서명 · 도장 그림을 불러온다.
   결과는 바탕이 투명한 PNG(잉크가 있는 부분만 잘라 냄)로 넘긴다.
   ============================================================ */
function inkToPng(src, sw, sh, box, scale) {
  const pad = 6
  const x0 = Math.max(0, Math.floor(box.x0 - pad))
  const y0 = Math.max(0, Math.floor(box.y0 - pad))
  const x1 = Math.min(sw, Math.ceil(box.x1 + pad))
  const y1 = Math.min(sh, Math.ceil(box.y1 + pad))
  const w = Math.max(4, x1 - x0)
  const h = Math.max(4, y1 - y0)
  const out = document.createElement('canvas')
  out.width = Math.round(w * scale)
  out.height = Math.round(h * scale)
  out.getContext('2d').drawImage(src, x0, y0, w, h, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

function SignPad({ value, onChange, onError }) {
  const ref = useRef(null)
  const fileRef = useRef(null)
  const strokes = useRef([])
  const cur = useRef(null)
  const [count, setCount] = useState(0)
  const [editing, setEditing] = useState(!value)

  function ctxOf() {
    const cv = ref.current
    if (!cv) return null
    const dpr = Math.min(3, window.devicePixelRatio || 1)
    const rect = cv.getBoundingClientRect()
    if (cv.width !== Math.round(rect.width * dpr) || cv.height !== Math.round(rect.height * dpr)) {
      cv.width = Math.round(rect.width * dpr)
      cv.height = Math.round(rect.height * dpr)
    }
    const g = cv.getContext('2d')
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = '#111111'
    g.fillStyle = '#111111'
    g.lineWidth = 2.4
    return { g: g, rect: rect, dpr: dpr, cv: cv }
  }
  function drawStroke(g, pts) {
    if (!pts.length) return
    if (pts.length === 1) { g.beginPath(); g.arc(pts[0].x, pts[0].y, 1.3, 0, Math.PI * 2); g.fill(); return }
    g.beginPath()
    g.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length - 1; i++) {
      g.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2)
    }
    g.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y)
    g.stroke()
  }
  function redraw() {
    const c = ctxOf()
    if (!c) return
    c.g.clearRect(0, 0, c.rect.width, c.rect.height)
    strokes.current.forEach((st) => drawStroke(c.g, st))
  }
  function commit() {
    const c = ctxOf()
    if (!c) return
    if (!strokes.current.length) { onChange(''); return }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    strokes.current.forEach((st) => st.forEach((p) => {
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y)
    }))
    const d = c.dpr
    onChange(inkToPng(c.cv, c.cv.width, c.cv.height, { x0: (x0 - 2) * d, y0: (y0 - 2) * d, x1: (x1 + 2) * d, y1: (y1 + 2) * d }, Math.min(1, 720 / Math.max(1, (x1 - x0) * d))))
  }
  function pos(e) {
    const r = ref.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function down(e) {
    e.preventDefault()
    try { ref.current.setPointerCapture(e.pointerId) } catch (err) { /* ignore */ }
    cur.current = [pos(e)]
    const c = ctxOf()
    if (c) drawStroke(c.g, cur.current)
  }
  function move(e) {
    if (!cur.current) return
    e.preventDefault()
    cur.current.push(pos(e))
    const c = ctxOf()
    if (!c) return
    const p = cur.current
    const n = p.length
    c.g.beginPath()
    c.g.moveTo(p[n - 2].x, p[n - 2].y)
    c.g.lineTo(p[n - 1].x, p[n - 1].y)
    c.g.stroke()
  }
  function up(e) {
    if (!cur.current) return
    if (e) e.preventDefault()
    strokes.current.push(cur.current)
    cur.current = null
    redraw()
    setCount(strokes.current.length)
    commit()
  }
  function clearPad() {
    strokes.current = []
    cur.current = null
    setCount(0)
    redraw()
    onChange('')
  }
  function undo() {
    strokes.current.pop()
    setCount(strokes.current.length)
    redraw()
    commit()
  }
  /* 서명 · 도장 그림 불러오기 : 흰 바탕을 투명하게 바꾼다 */
  function loadImage(file) {
    if (!file) return
    const fr = new FileReader()
    fr.onerror = () => onError && onError('그림을 읽지 못했습니다.')
    fr.onload = () => {
      const img = new Image()
      img.onerror = () => onError && onError('그림 파일이 아닙니다. PNG · JPG 로 올려 주세요.')
      img.onload = () => {
        const k = Math.min(1, 900 / img.width, 500 / img.height)
        const cv = document.createElement('canvas')
        cv.width = Math.max(1, Math.round(img.width * k))
        cv.height = Math.max(1, Math.round(img.height * k))
        const g = cv.getContext('2d')
        g.drawImage(img, 0, 0, cv.width, cv.height)
        const im = g.getImageData(0, 0, cv.width, cv.height)
        const a = im.data
        let x0 = cv.width, y0 = cv.height, x1 = 0, y1 = 0
        for (let i = 0; i < a.length; i += 4) {
          const lum = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2]
          const sat = Math.max(a[i], a[i + 1], a[i + 2]) - Math.min(a[i], a[i + 1], a[i + 2])
          /* 밝고 색이 없는 부분(종이)은 투명하게, 어둡거나 색이 있는 부분(잉크 · 인주)은 남긴다 */
          let alpha = lum > 215 && sat < 40 ? 0 : (lum < 120 || sat > 70 ? 255 : Math.round((215 - lum) / 95 * 255))
          alpha = Math.round(alpha * a[i + 3] / 255)
          a[i + 3] = alpha
          if (alpha > 40) {
            const px = (i / 4) % cv.width
            const py = Math.floor(i / 4 / cv.width)
            if (px < x0) x0 = px
            if (px > x1) x1 = px
            if (py < y0) y0 = py
            if (py > y1) y1 = py
          }
        }
        if (x1 <= x0 || y1 <= y0) { if (onError) onError('그림에서 서명을 찾지 못했습니다. 흰 종이에 진하게 쓴 서명을 올려 주세요.'); return }
        g.putImageData(im, 0, 0)
        strokes.current = []
        setCount(0)
        onChange(inkToPng(cv, cv.width, cv.height, { x0: x0, y0: y0, x1: x1, y1: y1 }, Math.min(1, 720 / Math.max(1, x1 - x0))))
        setEditing(false)
      }
      img.src = fr.result
    }
    fr.readAsDataURL(file)
  }

  return (
    <div className="signpad">
      {value && !editing ? (
        <div className="signpad__saved">
          <img src={value} alt="저장된 서명" />
          <div className="chips">
            <button type="button" className="btn btn--sm" onClick={() => { strokes.current = []; setCount(0); setEditing(true); onChange('') }}>다시 서명</button>
            <button type="button" className="btn btn--sm" onClick={() => fileRef.current && fileRef.current.click()}>그림으로 바꾸기</button>
            <button type="button" className="btn btn--sm btn--danger" onClick={() => { strokes.current = []; setCount(0); setEditing(true); onChange('') }}>서명 지우기</button>
          </div>
        </div>
      ) : (
        <>
          <canvas ref={ref} className="signpad__canvas"
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (cur.current && e.pointerType === 'mouse' && e.buttons === 0) up(e) }} />
          <div className="signpad__bar">
            <span className="help">{count ? '서명이 저장되었습니다. 이어서 더 그릴 수 있습니다.' : '위 칸에 마우스 · 손가락 · 펜으로 서명하세요.'}</span>
            <span className="chips">
              <button type="button" className="btn btn--sm" disabled={!count} onClick={undo}>한 획 취소</button>
              <button type="button" className="btn btn--sm" disabled={!count} onClick={clearPad}>모두 지우기</button>
              <button type="button" className="btn btn--sm" onClick={() => fileRef.current && fileRef.current.click()}>서명 · 도장 그림 불러오기</button>
              {count ? <button type="button" className="btn btn--sm btn--primary" onClick={() => setEditing(false)}>서명 완료</button> : null}
            </span>
          </div>
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="sr-only"
        onChange={(e) => { loadImage(e.target.files && e.target.files[0]); e.target.value = '' }} />
    </div>
  )
}

/* 거리 캡처 방법 안내 */
function CaptureHelp() {
  return (
    <div className="caphelp">
      <svg viewBox="0 0 560 190" role="img" aria-label="길찾기 결과 화면에서 총 거리가 적힌 줄을 캡처하는 그림" className="caphelp__fig">
        <rect x="1" y="1" width="558" height="188" rx="8" fill="var(--bg)" stroke="var(--line)" />
        <rect x="12" y="12" width="196" height="166" rx="6" fill="#fff" stroke="var(--line)" />
        <rect x="24" y="24" width="172" height="16" rx="3" fill="var(--bg)" stroke="var(--line)" />
        <rect x="24" y="44" width="172" height="16" rx="3" fill="var(--bg)" stroke="var(--line)" />
        <text x="30" y="36" fontSize="9" fill="var(--muted)">출발지</text>
        <text x="30" y="56" fontSize="9" fill="var(--muted)">도착지</text>
        <text x="24" y="92" fontSize="16" fontWeight="700" fill="var(--ink)">1시간 26분</text>
        <text x="112" y="92" fontSize="11" fill="var(--muted)">69.4km</text>
        <rect x="106" y="78" width="50" height="20" rx="5" fill="none" stroke="#d92d20" strokeWidth="2" />
        <text x="24" y="110" fontSize="8.5" fill="var(--muted)">통행료 약 0원 · 택시비 … · 주유비 …</text>
        <line x1="24" y1="122" x2="196" y2="122" stroke="var(--line)" />
        <text x="24" y="138" fontSize="9" fill="var(--muted)">① 출발지</text>
        <text x="24" y="154" fontSize="9" fill="var(--muted)">② ○○교차로 11.9km 이동</text>
        <text x="24" y="170" fontSize="9" fill="var(--muted)">③ ○○IC 우회전</text>
        <rect x="6" y="6" width="208" height="178" rx="8" fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="5 4" />
        <rect x="222" y="12" width="326" height="166" rx="6" fill="#eef2ea" stroke="var(--line)" />
        <path d="M240 150 C300 90 360 130 420 60 S520 50 540 30" fill="none" stroke="#fff" strokeWidth="5" />
        <path d="M240 150 C300 90 360 130 420 60 S520 50 540 30" fill="none" stroke="var(--accent)" strokeWidth="2" />
        <text x="470" y="150" fontSize="11" fill="var(--muted)" textAnchor="middle">지도</text>
        <text x="262" y="34" fontSize="10" fill="#d92d20" fontWeight="700">← 빨간 칸의 총 거리가 보여야 읽습니다</text>
        <text x="262" y="50" fontSize="10" fill="var(--accent)">← 파란 점선(왼쪽 결과)만 잡아도 충분합니다</text>
      </svg>
      <ol className="caphelp__list">
        <li><b>카카오맵 · 상행</b> 버튼을 누르면 출발 · 도착이 입력된 자동차 길찾기 결과가 열립니다.</li>
        <li>왼쪽 결과에 <b>"1시간 26분 69.4km"</b>처럼 소요 시간과 <b>총 거리</b>가 한 줄에 보이는지 확인합니다. 접혀 있으면 추천 경로를 눌러 펼칩니다.</li>
        <li><b>Win + Shift + S</b>(맥은 Shift + ⌘ + 4)로 그 줄이 들어가게 캡처합니다. 왼쪽 결과 부분만 잡아도 되고 전체 화면도 됩니다.</li>
        <li>이 화면으로 돌아와 <b>Ctrl + V</b>. 왕복이면 하행 버튼으로 연 화면도 같은 방법으로 한 번 더 붙여넣습니다.</li>
      </ol>
      <div className="help">
        <b>잘 안 읽힐 때</b> — 거리 숫자는 작은 회색 글씨라, 브라우저를 축소해 두었거나 화면을 휴대폰으로 찍은 사진이면 읽지 못합니다.
        카카오맵 창에서 <b>Ctrl + +</b> 로 125~150% 확대한 뒤 다시 캡처해 보세요.
        처음 한 번은 인식 데이터를 내려받느라 10~30초 걸리고, 인터넷이 막힌 곳에서는 자동 인식이 되지 않습니다.
        읽은 값이 이상하면 자동으로 넣지 않고 후보로만 보여 주니, 맞는 값을 누르거나 아래 <b>직접 입력 · 경유지 · 고급</b>에서 거리를 적으면 됩니다.
      </div>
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

function Card({ title, sub, right, foot, children, area }) {
  return (
    <section className="card" data-paste-area={area || undefined}>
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

/* 입력 화면과 따로 여는 관리 창 (기준단가표 등). 바깥을 누르거나 Esc · 닫기로 닫는다. */
function Modal({ title, sub, right, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [onClose])
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label={title}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal__panel">
        <header className="modal__head">
          <span className="card__title">{title}</span>
          {sub ? <span className="card__sub">{sub}</span> : null}
          <span className="sep" />
          {right}
          <button type="button" className="btn btn--sm" onClick={onClose}>닫기</button>
        </header>
        <div className="modal__body">{children}</div>
      </div>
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


/* 감액 사유 입력 : 예시를 고르거나 직접 쓴다. 비워 두면 기본 문구(예: '1식 제공')가 비고에 적힌다. */
function WhyInput({ kind, ratio, value, onChange }) {
  const id = 'why-' + kind + '-' + String(ratio).replace('/', '_')
  const presets = whyPresets(kind, ratio)
  return (
    <>
      <input className="input why__input" list={id} value={value || ''}
        placeholder="필요할 때만 입력 (비워 두면 비고에 비율만 적힘)"
        onChange={(e) => onChange(e.target.value)} />
      <datalist id={id}>
        {presets.map((p) => <option key={p} value={p} />)}
      </datalist>
    </>
  )
}

/* 정액 여비 한 줄.
   plan(식비 · 일비)이 있으면 2일 이상일 때 감액을 '매일 같게(반복)' 또는 '일별로 다르게' 고를 수 있다. */
function AllowRow({ kind, name, unit, days, rate, ratio, why, claim, card, onDays, onRate, onRatio, onCard, plan, dayNames, onByDay, onEach, onWhy, onEachWhy }) {
  const can = !!(plan && plan.can && onByDay)
  const byDay = can && plan.byDay
  return (
    <>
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
        {byDay ? (
          <div className="alloweachsum" title="아래에서 날마다 고릅니다">
            일별 지정 · {plan.groups.map((g) => (g.ratio === '1/1' ? '전액' : g.ratio) + ' ' + g.n + unit).join(' · ')}
          </div>
        ) : (
          <select className="select" value={ratio || '1/1'} onChange={(e) => onRatio(e.target.value)}>
            {ratioOptions(kind, ratio).map((r) => <option key={r.v} value={r.v}>{r.t}</option>)}
          </select>
        )}
        <div className="inputgroup">
          <input className="input input--num" readOnly value={won(claim)} />
          <span className="inputgroup__unit">원</span>
        </div>
        <button type="button"
          className={'chk' + (card ? ' chk--on' : '')}
          title="법인카드 일괄결제 — 청구액 0원 처리"
          onClick={() => onCard(!card)}>{card ? '카드' : '개인'}</button>
      </div>
      {!byDay && kind !== 'lodge' && (ratio || '1/1') !== '1/1' && onWhy ? (
        <div className="whyrow">
          <span className="whyrow__q">비고 사유</span>
          <WhyInput kind={kind} ratio={ratio} value={why} onChange={onWhy} />
        </div>
      ) : null}
      {can ? (
        <div className={'alloweach' + (byDay ? ' alloweach--on' : '')}>
          <div className="alloweach__mode">
            <span className="alloweach__q">{name.replace(/\s|[⒜⒝⒞]/g, '')} 감액</span>
            <div className="seg" role="group" aria-label={name + ' 감액 방식'}>
              <button type="button" className="seg__btn" aria-pressed={!byDay} onClick={() => onByDay(false)}>매일 같게 (반복)</button>
              <button type="button" className="seg__btn" aria-pressed={byDay} onClick={() => onByDay(true)}>일별로 다르게</button>
            </div>
          </div>
          {byDay ? (
            <div className="alloweach__days">
              {plan.each.map((r, i) => (
                <label className="alloweach__day" key={i}>
                  <span className="alloweach__n">{(i + 1) + '일차'}{dayNames && dayNames[i] ? <em>{dayNames[i]}</em> : null}</span>
                  <select className="select" value={r} onChange={(e) => onEach(i, e.target.value)}>
                    {ratioOptions(kind, r).map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}
                  </select>
                  {r !== '1/1' && onEachWhy ? (
                    <WhyInput kind={kind} ratio={r} value={(plan.eachWhy && plan.eachWhy[i]) || ''} onChange={(v) => onEachWhy(i, v)} />
                  ) : null}
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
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

/* 영수증 첨부 칸 : 마우스를 올리고 Ctrl+V · 끌어다 놓기 · 파일 선택. receipts 중 tag 가 맞는 것만 보여 준다 */
function CaptureZone({ zone, title, sub, receipts, onFiles, onDel }) {
  const ref = useRef(null)
  return (
    <>
      <div className="drop" data-paste={zone} tabIndex={0}
        onClick={() => ref.current && ref.current.click()}
        onDragOver={(e) => { e.preventDefault() }}
        onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files) }}>
        <span className="drop__t">{title}</span>
        <span className="drop__s">{sub}</span>
      </div>
      <input ref={ref} type="file" multiple accept="image/*,.pdf" className="sr-only"
        onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
      {(receipts || []).some((r) => r.tag === zone) ? (
        <div className="thumbs">
          {receipts.map((r, i) => r.tag === zone ? (
            <div className="thumb" key={i}>
              <div className="thumb__img">
                {String(r.type || '').indexOf('image') === 0
                  ? <img src={r.data} alt={r.name} />
                  : <span className="thumb__file">PDF</span>}
              </div>
              <div className="thumb__meta">
                <span className="thumb__name" title={r.name}>{r.name}</span>
                <span className="thumb__size">{fileSize(r.size)}</span>
              </div>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => onDel(i)}>삭제</button>
            </div>
          ) : null)}
        </div>
      ) : null}
    </>
  )
}

function distLabel(src) {
  if (src === 'saved') return '저장된 확정 거리'
  if (src === 'api') return '지도 API 조회'
  if (src === 'ocr') return '캡처 자동 인식'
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

const RANKS = ['장학관', '장학사', '교육연구관', '교육연구사', '사무관', '주무관', '교장', '교감', '교사']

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
  const fuelRef2 = useRef(null)
  const jsonRef = useRef(null)
  /* 날짜별 유가 (오피넷 캡처 · 직접 입력값이 날짜별로 쌓인다) */
  const [fuelLog, setFuelLog] = useState(loadFuelLog)
  const updFuelLog = useCallback((fn) => {
    setFuelLog((pv) => { const next = fn(pv); saveFuelLog(next); return next })
  }, [])
  const [fuelOcr, setFuelOcr] = useState(null)

  const c = useMemo(() => compute(s), [s])
  const checks = useMemo(() => checkState(s, c), [s, c])
  const chk = useMemo(() => checkSummary(checks), [checks])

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

  /* 출발 일시를 고르면 도착 일시가 비었거나 더 앞서 있을 때 같은 날 18:00 으로 맞춘다 */
  const setStartAt = useCallback((v) => {
    setS((pv) => {
      const trip = Object.assign({}, pv.trip, { startAt: v })
      if (String(v).length >= 16) {
        const d = String(v).slice(0, 10)
        if (!pv.trip.endAt || String(pv.trip.endAt) < String(v)) {
          const eve = d + 'T18:00'
          trip.endAt = eve < v ? v : eve
        }
      }
      return Object.assign({}, pv, { trip: trip })
    })
  }, [])

  /* ---------- 거리 자동 입력 ----------
     우선순위 : 저장된 확정 거리 → 지역 좌표표 추정 → 직접 입력 */

  /* 불러온 입력의 출발지 · 목적지는 이미 처리된 것으로 보아, 새로고침할 때 직접 고친 거리가 덮어써지지 않게 한다 */
  const lastPair = useRef(String(s.trip.origin || '').trim() + '\u2192' + String(s.trip.dest || '').trim())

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
    if (String(s.car.via1 || '').trim() || String(s.car.via2 || '').trim()) return
    const key = a + '\u2192' + b
    if (lastPair.current === key) return
    /* 글자를 치는 동안에는 기다렸다가, 입력이 멈추면 한 번만 산출 */
    const t = setTimeout(() => {
      lastPair.current = key
      resolveDistance(a, b, false)
    }, 800)
    return () => clearTimeout(t)
  }, [s.trip.origin, s.trip.dest, s.car.via1, s.car.via2, resolveDistance])

  /* ---------- 지도 캡처 → 거리 자동 인식 (OCR) ----------
     캡처를 올리면 "47.1km" 같은 값을 읽어 상행 거리에 바로 넣는다.
     둘째 캡처(왕복)는 하행으로, 경유지가 있으면 비어 있는 구간에 넣는다. 아래 버튼으로 옮길 수 있다. */
  const [ocr, setOcr] = useState(null)
  const [distHelp, setDistHelp] = useState(false)
  /* 식비 · 일비 감액 : 매일 같게(반복) ↔ 일별로 다르게 */
  function setByDay(kind, on) {
    setS((prev) => {
      const al = Object.assign({}, prev.allow)
      al[kind + 'ByDay'] = !!on
      if (on) {
        /* 처음 켤 때는 지금 고른 감액을 모든 날에 채워 두고, 다른 날만 바꾸면 되게 한다 */
        const days = Math.max(0, Math.floor(num(al[kind + 'Days'])))
        const old = Array.isArray(al[kind + 'Each']) ? al[kind + 'Each'] : []
        const base = String(al[kind + 'Ratio'] || '1/1')
        const next = []
        for (let i = 0; i < days; i++) next.push(old[i] || base)
        al[kind + 'Each'] = next
        const oldWhy = Array.isArray(al[kind + 'EachWhy']) ? al[kind + 'EachWhy'] : []
        const baseWhy = String(al[kind + 'Why'] || '')
        const nextWhy = []
        for (let i = 0; i < days; i++) nextWhy.push(oldWhy[i] !== undefined ? oldWhy[i] : (old[i] ? '' : baseWhy))
        al[kind + 'EachWhy'] = nextWhy
      }
      return Object.assign({}, prev, { allow: al })
    })
  }
  function setEach(kind, i, v) {
    setS((prev) => {
      const al = Object.assign({}, prev.allow)
      const days = Math.max(0, Math.floor(num(al[kind + 'Days'])))
      const old = Array.isArray(al[kind + 'Each']) ? al[kind + 'Each'] : []
      const base = String(al[kind + 'Ratio'] || '1/1')
      const next = []
      for (let k = 0; k < Math.max(days, i + 1); k++) next.push(k === i ? v : (old[k] || base))
      al[kind + 'Each'] = next
      /* 비율을 바꾸면 그 날의 사유는 지운다 (이전 비율의 사유가 남아 틀린 문구가 나가지 않게) */
      const ow = Array.isArray(al[kind + 'EachWhy']) ? al[kind + 'EachWhy'] : []
      const nw = []
      for (let k = 0; k < Math.max(days, i + 1); k++) nw.push(k === i ? '' : (ow[k] || ''))
      al[kind + 'EachWhy'] = nw
      return Object.assign({}, prev, { allow: al })
    })
  }
  function setEachWhy(kind, i, v) {
    setS((prev) => {
      const al = Object.assign({}, prev.allow)
      const days = Math.max(0, Math.floor(num(al[kind + 'Days'])))
      const ow = Array.isArray(al[kind + 'EachWhy']) ? al[kind + 'EachWhy'] : []
      const nw = []
      for (let k = 0; k < Math.max(days, i + 1); k++) nw.push(k === i ? v : (ow[k] || ''))
      al[kind + 'EachWhy'] = nw
      return Object.assign({}, prev, { allow: al })
    })
  }
  function setMealTime(i, key, v) {
    setS((prev) => {
      const al = Object.assign({}, prev.allow)
      const base = Array.isArray(al.mealTimes) && al.mealTimes.length ? al.mealTimes : MEAL_TIMES_DEFAULT
      al.mealTimes = base.map((t, k) => (k === i ? Object.assign({}, t, { [key]: v }) : t))
      return Object.assign({}, prev, { allow: al })
    })
  }
  const mealPreview = useMemo(
    () => mealByDays(s.trip.startAt, s.trip.endAt, s.allow.mealTimes, s.allow.mealMode),
    [s.trip.startAt, s.trip.endAt, s.allow.mealTimes, s.allow.mealMode])
  /* 1일차 = 출장 시작일 … 날짜와 요일을 함께 보여 준다 */
  const dayNames = useMemo(() => {
    const d0 = dateOnly(s.trip.startAt)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d0)) return []
    const out = []
    for (let i = 0; i < 60; i++) {
      const d = new Date(Number(d0.slice(0, 4)), Number(d0.slice(5, 7)) - 1, Number(d0.slice(8, 10)) + i)
      out.push((d.getMonth() + 1) + '/' + d.getDate() + '(' + '일월화수목금토'.charAt(d.getDay()) + ')')
    }
    return out
  }, [s.trip.startAt])

  /* 기준단가표는 입력 화면에서 빼서 따로 여는 창으로 관리한다 */
  const [ratesOpen, setRatesOpen] = useState(false)
  const closeRates = useCallback(() => setRatesOpen(false), [])

  /* 캡처 한 장의 거리를 넣는다. 모든 판단은 "지금" 상태로 한다.
     (여러 장을 연달아 올리면 앞 장의 결과가 반영되기 전의 상태로 판단해 값을 덮어쓰는 일이 없도록)
     dir : 'up' 상행 · 'back' 하행 · null 이면 올린 순서(첫 장 상행, 둘째 장 하행) · 경유지가 있으면 빈 구간 */
  function applyCapture(name, km, dir) {
    setS((pv) => {
      const car = Object.assign({}, pv.car)
      const list = pv.receipts || []
      const cur = list.filter((x) => x && x.name === name)[0] || {}
      const others = list.filter((x) => x && x.tag === 'distance' && x.name !== name && x.st === 'ok')
      const viaList = [pv.car.via1, pv.car.via2].filter((v) => String(v || '').trim())
      let t = dir
      if (viaList.length) t = 'leg'
      else if (!pv.trip.roundTrip) t = 'up'
      else if (!t) t = others.some((x) => x.dir === 'up') && !others.some((x) => x.dir === 'back') ? 'back' : 'up'
      if (t === 'leg') {
        const legs = (car.legKm || ['', '', '']).slice()
        const idx = legs.slice(0, viaList.length + 1).findIndex((v) => !(num(v) > 0))
        legs[idx < 0 ? 0 : idx] = km
        car.legKm = legs
        car.distSource = 'ocr'
      } else if (t === 'back') {
        car.distBack = km
        /* 상행을 확인해 준 것(상행 캡처 · 직접 입력 · 저장된 경로)이 없으면 상행도 같은 거리로 채워 둔다 */
        const upConfirmed = others.some((x) => x.dir === 'up') || ['manual', 'saved', 'api'].indexOf(car.distSource) >= 0
        if (!upConfirmed) { car.distance = km; car.distSource = 'ocr'; car.upFromBack = true }
      } else {
        car.distance = km
        car.distSource = 'ocr'
        car.upFromBack = false
        /* 이 캡처가 하행에 들어가 있었고 다른 하행 캡처가 없으면 하행은 "상행과 같음"으로 되돌린다 */
        if (cur.dir === 'back' && !others.some((x) => x.dir === 'back')) car.distBack = ''
      }
      const receipts = list.map((x) => (x && x.name === name ? Object.assign({}, x, { km: km, dir: t, st: 'ok', cands: undefined, why: undefined }) : x))
      return Object.assign({}, pv, { car: car, receipts: receipts })
    })
  }

  /* 캡처에 인식 결과(후보 · 실패)를 적어 둔다 */
  function markCapture(name, patch) {
    setS((p) => Object.assign({}, p, {
      receipts: (p.receipts || []).map((x) => (x && x.name === name ? Object.assign({}, x, patch) : x)),
    }))
  }

  /* 캡처의 쓰임(거리 ↔ 유가)을 바꿔 단다 */
  function retagCapture(name, tag) {
    markCapture(name, { tag: tag, st: undefined, km: undefined, dir: undefined, cands: undefined })
  }

  /* 인식은 한 번에 한 장씩 (여러 장을 붙여넣으면 차례로) */
  const ocrQueue = useRef(Promise.resolve())
  const [ocrBusy, setOcrBusy] = useState({})        /* { 캡처 이름: 진행률(0~1) · -1 은 차례 대기 } */
  function queueOcr(name, job) {
    setOcrBusy((b) => Object.assign({}, b, { [name]: -1 }))
    const run = () => job().catch(() => {}).then(() => setOcrBusy((b) => { const n = Object.assign({}, b); delete n[name]; return n }))
    ocrQueue.current = ocrQueue.current.then(run, run)
  }

  async function runOcr(dataUrl, name, rerouted) {
    setOcrBusy((b) => Object.assign({}, b, { [name]: 0 }))
    try {
      const mod = await import('./lib/ocr.js')
      /* 출발지–목적지 추정 거리 : 읽은 값이 터무니없으면(지도 축척 · 구간 거리 등) 자동 입력하지 않으려고 쓴다. 경유지가 있으면 구간 거리라 쓰지 않는다. */
      const hasVia = [s.car.via1, s.car.via2].some((v) => String(v || '').trim())
      const est = hasVia ? null : estimateDistance(s.trip.origin, s.trip.dest)
      const expected = est && est.km > 0 ? est.km : 0
      const r = await mod.recognizeRoute(dataUrl, (p) => setOcrBusy((b) => (b[name] === undefined ? b : Object.assign({}, b, { [name]: p }))), s.opt && s.opt.ocrKorean === false ? 'eng' : 'kor+eng', { expected: expected, noFuelCheck: !!rerouted })
      if (!rerouted && (r.fuelLike || (!r.kms.length && mod.looksLikeFuelText(r.text)))) {
        /* 지도 자리에 오피넷 화면을 붙여넣은 경우 : 유가 캡처로 옮겨 읽는다 */
        retagCapture(name, 'fuel')
        toast('오피넷 유가 화면으로 보여 유가 캡처로 옮겼습니다.')
        await runFuelOcr(dataUrl, name, true)
        return
      }
      if (r.tolls && r.tolls.length) setOcr({ tolls: r.tolls })
      if (!r.kms.length) {
        markCapture(name, { st: 'fail', km: undefined, dir: undefined, cands: undefined, why: '거리(km)를 찾지 못했습니다. "○시간 ○분 · 69.4km" 줄이 보이게 다시 캡처하거나 직접 입력하세요.' })
        setDistHelp(true)
        toast('거리를 읽지 못했습니다. 캡처 방법을 확인하거나 직접 입력하세요.', 'err')
        return
      }
      const dir = hasVia ? null : mod.detectDirection(r.text, s.trip.origin, s.trip.dest)
      if (r.refined) {
        /* 캡처 속 출발 · 도착 순서로 상행/하행을 구분해 넣는다. 지도 캡처의 값이 추정값보다 항상 먼저다. */
        applyCapture(name, r.kms[0], dir)
        toast('캡처에서 ' + r.kms[0] + 'km 를 읽어 ' + (dir === 'back' && s.trip.roundTrip ? '하행' : dir === 'up' ? '상행' : '거리') + '에 넣었습니다.')
      } else {
        /* 총 거리라고 확신할 수 없는 값은 자동 입력하지 않는다. 구간 거리로 보이는 작은 값은 후보에서도 뺀다. */
        const max = Math.max.apply(null, r.kms)
        const cands = r.kms.filter((v) => v >= max * 0.4).slice(0, 3)
        const why = r.why === 'far' && expected
          ? '읽은 값이 출발지–목적지 추정 거리(약 ' + Math.round(expected) + 'km)와 크게 달라 자동으로 넣지 않았습니다.'
          : '총 거리인지 확실하지 않아 자동으로 넣지 않았습니다.'
        markCapture(name, { st: 'cand', km: undefined, dir: dir || undefined, cands: cands, why: why })
        setDistHelp(true)
        toast('거리를 확실히 읽지 못했습니다. 캡처 아래의 후보에서 맞는 값을 누르세요.', 'err')
      }
    } catch (e) {
      markCapture(name, { st: 'fail', why: '자동 인식을 쓸 수 없습니다(인터넷 연결 또는 인식 엔진 로드 실패). 거리를 직접 입력하세요.' })
      toast('자동 인식에 실패했습니다. 거리를 직접 입력하세요.', 'err')
    }
  }

  /* ---------- 오피넷 캡처 → 날짜별 유가 자동 저장 ----------
     날짜 · 유종 · 값을 뚜렷하게 읽고 확대 재확인까지 통과한 행만 자동 저장한다.
     저장된 날짜가 유가 기준일과 같으면 아래 효과(effect)가 유가 칸에 바로 넣는다. */
  function saveFuelEntries(list, src) {
    updFuelLog((log) => {
      let next = log
      list.forEach((e) => { next = putFuels(next, e.date, e.prices, src || 'ocr', e.region || '') })
      return next
    })
  }

  async function runFuelOcr(dataUrl, name, rerouted) {
    setFuelOcr({ busy: true, progress: 0, name: name })
    try {
      const mod = await import('./lib/ocr.js')
      const r = await mod.recognizeFuel(dataUrl, (p) => setFuelOcr((o) => (o && o.busy ? Object.assign({}, o, { progress: p }) : o)), 'kor+eng')
      if (!r.rows.length) {
        if (r.looksLikeRoute && !rerouted && showDistance) {
          setFuelOcr(null)
          retagCapture(name, 'distance')
          toast('지도 길찾기 화면으로 보여 거리 캡처로 옮겼습니다.')
          await runOcr(dataUrl, name, true)
          return
        }
        setFuelOcr({ busy: false, name: name, saved: [], cands: [], error: '캡처에서 유가를 찾지 못했습니다. 오피넷 평균판매가격 표(날짜 · 유종 · 가격)가 보이게 다시 캡처하거나 유가를 직접 입력하세요.' })
        toast('유가를 읽지 못했습니다.', 'err')
        return
      }
      const plan = mod.planFuel(r, { region: (s.opt && s.opt.fuelRegion) || '' })
      if (plan.save.length) saveFuelEntries(plan.save, 'ocr')
      setFuelOcr({ busy: false, name: name, saved: plan.save, cands: plan.cands, regions: plan.regions, korean: r.langs !== 'eng' })
      const base = s.car.baseDate
      const hit = plan.save.filter((e) => e.date === base && Number(e.prices[s.car.fuelType]) > 0)[0]
      if (hit) toast('오피넷 캡처에서 ' + base + ' ' + s.car.fuelType + ' ' + price2(hit.prices[s.car.fuelType]) + '원을 읽어 유가에 넣었습니다.')
      else if (plan.save.length) toast('유가 ' + plan.save.length + '일치를 날짜별 유가에 저장했습니다.' + (base ? ' 기준일(' + base + ') 값은 캡처에 없습니다.' : ''))
      else if (plan.regions) toast('지역별 표입니다. 쓸 지역을 한 번 골라 주세요.')
      else toast('유가 값을 읽었지만 날짜를 확신하지 못했습니다. 오른쪽에서 눌러 저장하세요.', 'err')
    } catch (e) {
      setFuelOcr({ busy: false, name: name, saved: [], cands: [], error: '자동 인식을 쓸 수 없습니다(인터넷 연결 또는 인식 엔진 로드 실패). 유가를 직접 입력하세요.' })
      toast('유가 자동 인식에 실패했습니다. 직접 입력하세요.', 'err')
    }
  }

  /* 유가 칸을 직접 고치면 그 값을 기준일의 유가로 기억한다 (다음에 같은 날짜면 자동 입력) */
  function setFuelPrice(v) {
    const d = s.car.baseDate || today()
    up('car', { fuelPrice: v, priceAsOf: d })
    if (s.car.fuelType) updFuelLog((log) => putFuel(log, d, s.car.fuelType, num(v), 'user'))
  }

  /* 기준일 · 유종에 맞는 저장값이 있으면 유가 칸에 자동으로 넣는다 */
  const logPrice = fuelOn(fuelLog, s.car.baseDate, s.car.fuelType)
  useEffect(() => {
    if (!(logPrice > 0) || s.car.mode === 'unit') return
    if (num(s.car.fuelPrice) !== logPrice || s.car.priceAsOf !== s.car.baseDate) {
      up('car', { fuelPrice: logPrice, priceAsOf: s.car.baseDate })
    }
  }, [logPrice, s.car.baseDate, s.car.fuelPrice, s.car.priceAsOf, s.car.mode, up])

  /* 기준단가표의 참고값(확인한 적 없는 값)이 그대로 들어가 있는지 */
  const refFuel = rates.fuel[s.car.fuelType]
  /* 접어 둔 기준단가표에 지금 값이 무엇인지 한눈에 보이게 */
  const ratesSummary = (() => {
    const out = []
    const ft = s.car.fuelType
    if (refFuel && num(refFuel.v) > 0) {
      out.push(ft + ' ' + price2(refFuel.v) + fuelUnits(ft).price + (refFuel.asOf ? ' · ' + refFuel.asOf.slice(5).replace('-', '/') + ' 값' : ' · 참고값'))
    }
    const carRate = rates.car[s.car.carType]
    if (carRate && num(carRate.eff) > 0) out.push(s.car.carType + ' 연비 ' + carRate.eff + fuelUnits(carRate.fuel).eff)
    out.push('km당 ' + won(rates.unitRate) + '원')
    out.push('일비 ' + won(rates.daily) + '원')
    const n = Object.keys(routes).length
    if (n) out.push('저장된 경로 ' + n + '건')
    return out
  })()
  const refPrice = !(logPrice > 0) && !!refFuel && refFuel.src === 'ref' && num(refFuel.v) > 0 && num(s.car.fuelPrice) === num(refFuel.v)

  const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''))
  useEffect(() => {
    if (logPrice > 0 || s.car.mode === 'unit') return
    const asOf = s.car.priceAsOf
    /* 예전 저장분 : 기본 유가에 붙어 있던 날짜(2026-03-20)는 확인일이 아니다 → 참고값 표시로 바꾼다 */
    if ((refPrice && asOf !== PRICE_REF) || (asOf === '2026-03-20' && s.car.baseDate !== '2026-03-20')) { up('car', { priceAsOf: PRICE_REF }); return }
    /* 유가 칸에 참고 기본값이 그대로 있고, 기준단가표에는 날짜가 확인된 더 나은 값이 생겼으면 그 값으로 바꾼다 */
    const base = RATE_DEFAULTS.fuel[s.car.fuelType]
    if (asOf === PRICE_REF && refFuel && isDay(refFuel.asOf) && num(refFuel.v) > 0
      && (!(num(s.car.fuelPrice) > 0) || (base && num(s.car.fuelPrice) === num(base.v)))) {
      up('car', { fuelPrice: num(refFuel.v), priceAsOf: refFuel.asOf })
    }
  }, [logPrice, refPrice, refFuel, s.car.priceAsOf, s.car.baseDate, s.car.fuelPrice, s.car.fuelType, s.car.mode, up])

  const backLogPrice = s.trip.roundTrip && dateOnly(s.trip.endAt) && dateOnly(s.trip.endAt) !== dateOnly(s.trip.startAt)
    ? fuelOn(fuelLog, dateOnly(s.trip.endAt), s.car.fuelType) : 0
  const fuelList = fuelRows(fuelLog)
  const fuelCols = LOG_FUELS.concat(['전기', '수소']).filter((t) => t === s.car.fuelType || fuelList.some((r) => Number(r.p[t]) > 0))
  const fuelNear = logPrice > 0 ? null : nearestFuel(fuelLog, s.car.baseDate, s.car.fuelType)
  const md = (d) => String(d || '').slice(5).replace('-', '/')

  /* 표의 날짜를 누르면 그 날짜를 유가 기준일로 삼는다 (그날 값이 유가에 들어감) */
  function pickFuelDate(d) {
    up('car', { baseDate: d, baseDateManual: d !== dateOnly(s.trip.startAt) })
    toast('유가 기준일을 ' + d + ' 로 바꿨습니다.' + (fuelOn(fuelLog, d, s.car.fuelType) > 0 ? ' 그날 ' + s.car.fuelType + ' 값이 자동으로 들어갑니다.' : ''))
  }

  /* 후보(날짜나 열을 확신하지 못한 값)를 눌러 저장 */
  function saveCand(i, date) {
    const cd = fuelOcr && fuelOcr.cands && fuelOcr.cands[i]
    if (!cd || !cd.prices || !date) return
    saveFuelEntries([{ date: date, prices: cd.prices, region: cd.label || '' }], 'ocr')
    setFuelOcr((o) => Object.assign({}, o, { cands: o.cands.filter((_, k) => k !== i), saved: (o.saved || []).concat([{ date: date, prices: cd.prices }]) }))
    toast(date + ' 유가로 저장했습니다.')
  }
  function saveRawPrice(v) {
    const d = s.car.baseDate || dateOnly(s.trip.startAt) || today()
    if (!s.car.fuelType) return
    updFuelLog((log) => putFuel(log, d, s.car.fuelType, v, 'ocr'))
    toast(d + ' ' + s.car.fuelType + ' ' + price2(v) + '원으로 저장했습니다.')
  }
  function pickRegion(row) {
    const reg = fuelOcr && fuelOcr.regions
    if (!reg) return
    const d = reg.date || s.car.baseDate
    if (!d) { toast('출장 시작일(유가 기준일)을 먼저 입력하세요.', 'err'); return }
    setOpt('fuelRegion', row.label)
    saveFuelEntries([{ date: d, prices: row.prices, region: row.label }], 'ocr')
    setFuelOcr((o) => Object.assign({}, o, { regions: null, saved: (o.saved || []).concat([{ date: d, prices: row.prices, region: row.label }]) }))
    toast(row.label + ' 기준 ' + d + ' 유가를 저장했습니다. 다음부터는 ' + row.label + ' 행을 자동으로 씁니다.')
  }

  /* ---------- 경유지 · 상행/하행 ----------
     상행 = 출발 → 경유1 → 경유2 → 도착 (구간별 거리를 더함), 하행 = 도착 → 출발 (비우면 상행과 같음) */
  const vias = [s.car.via1, s.car.via2].map((v) => String(v || '').trim()).filter(Boolean)
  const viaPts = [String(s.trip.origin || '').trim()].concat(vias, [String(s.trip.dest || '').trim()])
  const legKmKey = viaPts.join('|') + '#' + (s.car.legKm || []).slice(0, viaPts.length - 1).join(',')
  useEffect(() => {
    if (!vias.length) return
    const sum = (s.car.legKm || []).slice(0, viaPts.length - 1).reduce((a, v) => a + num(v), 0)
    const rounded = Math.round(sum * 10) / 10
    if (rounded > 0 && rounded !== num(s.car.distance)) up('car', { distance: rounded, distSource: 'manual' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legKmKey])

  function setLegKm(i, v) {
    setS((pv) => {
      const list = (pv.car.legKm || ['', '', '']).slice()
      list[i] = v
      return Object.assign({}, pv, { car: Object.assign({}, pv.car, { legKm: list }) })
    })
  }
  /* 구간 거리를 저장값 → 좌표표 추정 순으로 채운다 (이미 입력한 칸은 건드리지 않음) */
  function autoLegs() {
    const list = (s.car.legKm || ['', '', '']).slice()
    let filled = 0
    for (let i = 0; i < viaPts.length - 1; i++) {
      if (num(list[i]) > 0 || !viaPts[i] || !viaPts[i + 1]) continue
      const saved = lookupRoute(viaPts[i], viaPts[i + 1])
      if (saved) { list[i] = saved; filled++; continue }
      const est = estimateDistance(viaPts[i], viaPts[i + 1])
      if (est && est.km > 0) { list[i] = est.km; filled++ }
    }
    up('car', { legKm: list })
    toast(filled ? filled + '개 구간 거리를 채웠습니다. 추정값은 지도로 확인하세요.' : '자동으로 채울 구간이 없습니다. 지도에서 확인해 입력하세요.', filled ? 'ok' : 'err')
  }
  function autoBack() {
    const a = String(s.trip.dest || '').trim()
    const b = String(s.trip.origin || '').trim()
    const saved = lookupRoute(a, b)
    const est = saved ? null : estimateDistance(a, b)
    const km = saved || (est && est.km)
    if (!km) { toast('하행 거리를 자동으로 찾지 못했습니다. 직접 입력하세요.', 'err'); return }
    up('car', { distBack: km })
    toast('하행 ' + km + 'km 를 채웠습니다.' + (saved ? '' : ' (추정값)'))
  }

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
      fuelPrice: pre.fuelPrice, efficiency: pre.efficiency, priceAsOf: pre.baseDate,
    })
    toast(carType + ' 기준단가 적용 · ' + pre.fuelType + ' ' + (pre.fuelPrice > 0 ? pre.fuelPrice + fuelUnits(pre.fuelType).price : '단가 직접 입력') + ', 연비 ' + pre.efficiency + fuelUnits(pre.fuelType).eff)
  }

  function patchRates(patch) {
    const next = Object.assign({}, rates, patch)
    setRates(next)
    saveRates(next)
  }

  function setFuelRate(type, v) {
    const fuel = Object.assign({}, rates.fuel)
    /* 고친 날이 곧 확인일 — 따로 날짜를 적을 필요가 없다 */
    fuel[type] = { v: num(v), src: 'user', asOf: today() }
    patchRates({ fuel: fuel })
  }

  function setEffRate(type, v) {
    const car = Object.assign({}, rates.car)
    car[type] = Object.assign({}, car[type], { eff: num(v), src: 'user' })
    patchRates({ car: car })
  }

  function restoreRates() {
    const base = resetRates()
    const next = syncRatesFromLog(base, fuelLog)
    setRates(next)
    if (next !== base) saveRates(next)
    toast(next !== base ? '기준단가를 초기값으로 되돌렸습니다. 유가는 날짜별 유가의 최근 값을 따릅니다.' : '기준단가를 초기값으로 되돌렸습니다.')
  }

  /* 기본 유가는 날짜별 유가(오피넷 캡처 · 직접 입력)의 가장 최근 값을 자동으로 따라간다 → 확인일을 손으로 고칠 일이 없다 */
  useEffect(() => {
    const next = syncRatesFromLog(rates, fuelLog)
    if (next !== rates) { setRates(next); saveRates(next) }
  }, [rates, fuelLog])

  /* 차종 기본단가는 최초 1회 자동 적용 (단가 확인일 priceAsOf 기록) */
  useEffect(() => {
    if (s.car.priceAsOf) return
    if (num(s.car.fuelPrice) > 0 && s.car.baseDate) { up('car', { priceAsOf: s.car.baseDate }); return }
    const pre = carPreset(rates, s.car.carType)
    if (pre) {
      up('car', {
        fuelType: pre.fuelType, fuelPrice: pre.fuelPrice,
        efficiency: pre.efficiency, priceAsOf: pre.baseDate,
      })
    }
  }, [s.car.priceAsOf, s.car.baseDate, s.car.fuelPrice, s.car.carType, rates, up])

  /* 유가 기준일은 출장 시작일을 자동으로 따라간다 (직접 고치면 고정) */
  useEffect(() => {
    if (s.car.baseDateManual) return
    const d = dateOnly(s.trip.startAt) || ''
    if (d && d !== s.car.baseDate) up('car', { baseDate: d })
  }, [s.trip.startAt, s.car.baseDateManual, s.car.baseDate, up])

  /* 출장 일시 → 일비 · 식비 일수 · 숙박일 자동 */
  useEffect(() => {
    if (!s.allow.autoDays) return
    const d = autoDays(s.trip.startAt, s.trip.endAt)
    if (!d) return
    up('allow', { dailyDays: d.days, mealDays: d.days, lodgeNights: d.nights })
  }, [s.trip.startAt, s.trip.endAt, s.allow.autoDays, up])

  /* 출장 시각 + 식사시간대 → 날짜별 식비 감액 · 사유 자동 (식사시간대 설정을 켠 경우).
     시각 · 식사시간대 · 일수가 바뀔 때만 다시 정한다 (그 뒤 날짜별로 손으로 고친 값은 그대로 둔다). */
  const mealTimesKey = JSON.stringify(s.allow.mealTimes || [])
  useEffect(() => {
    if (!s.allow.mealAuto) return
    const d = autoDays(s.trip.startAt, s.trip.endAt)
    if (!d || num(s.allow.mealDays) !== d.days) return
    const r = mealByDays(s.trip.startAt, s.trip.endAt, s.allow.mealTimes, s.allow.mealMode)
    if (!r) return
    if (d.days === 1) {
      up('allow', { mealByDay: false, mealRatio: r[0].ratio, mealWhy: r[0].why })
    } else {
      up('allow', {
        mealByDay: true,
        mealEach: r.map((x) => x.ratio),
        mealEachWhy: r.map((x) => x.why),
        mealRatio: '1/1', mealWhy: '',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.trip.startAt, s.trip.endAt, s.allow.mealAuto, s.allow.mealMode, mealTimesKey, s.allow.mealDays, up])

  /* 당일 출장이면 식비는 1식(1/3)이 통례 — 비율 자동 제안 (식사시간대 자동을 끈 경우) */
  useEffect(() => {
    if (!s.allow.autoDays || s.allow.mealAuto) return
    const d = autoDays(s.trip.startAt, s.trip.endAt)
    if (!d) return
    if (d.sameDay && s.allow.mealRatio === '1/1') up('allow', { mealRatio: '1/3' })
    if (!d.sameDay && s.allow.mealRatio === '1/3') up('allow', { mealRatio: '1/1' })
  }, [s.trip.startAt, s.trip.endAt, s.allow.autoDays, s.allow.mealAuto, s.allow.mealRatio, up])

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
      const isDoc = (kind === 'toll' || kind === 'ticket')
      /* 통행료 · 승차권 영수증은 PDF 도 받는다 (본문에는 못 넣고 ZIP 증빙자료 폴더에 담김) */
      if (isDoc && f.type === 'application/pdf') {
        if (f.size > 6 * 1024 * 1024) { toast(f.name + ' : 6MB 초과 파일은 제외했습니다.', 'err'); continue }
        const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f) })
        setS((p) => Object.assign({}, p, {
          receipts: (p.receipts || []).concat([{ name: (kind === 'toll' ? '통행료영수증_' : '승차권_') + f.name, size: f.size, type: f.type, data: data, tag: kind }]),
        }))
        toast((kind === 'toll' ? '통행료' : '승차권') + ' 영수증(PDF)을 추가했습니다. 파일로 별첨됩니다.')
        continue
      }
      if (String(f.type).indexOf('image') !== 0) { toast(isDoc ? '이미지 또는 PDF 파일만 첨부할 수 있습니다.' : '이미지 파일만 첨부할 수 있습니다.', 'err'); continue }
      try {
        const r = await compressImage(f, 1600, 0.82)
        const clean = (v, d) => String(v || d).replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 20) || d
        const head = kind === 'fuel' ? '유가확인_' + (s.car.baseDate || today())
          : kind === 'toll' ? '통행료영수증_' + (s.trip.startAt ? dateOnly(s.trip.startAt) : today())
          : kind === 'ticket' ? '승차권영수증_' + (s.trip.startAt ? dateOnly(s.trip.startAt) : today())
          : '거리확인_' + clean(s.trip.origin, '출발') + '→' + clean(s.trip.dest, '도착')
        const label = head + '_' + Date.now().toString().slice(-5) + (i ? '_' + (i + 1) : '') + '.jpg'
        setS((p) => Object.assign({}, p, {
          receipts: (p.receipts || []).concat([{ name: label, size: r.size, type: 'image/jpeg', data: r.data, tag: kind }]),
        }))
        if (kind === 'distance' || kind === 'fuel') {
          /* 올리자마자 '읽는 중' 으로 보이게 한다 (원본을 읽는 동안 빈 카드로 보이지 않도록) */
          setOcrBusy((b) => Object.assign({}, b, { [label]: -1 }))
          /* 작은 숫자를 읽어야 하므로 줄이기 전 원본으로 인식한다 (너무 크면 줄인 그림으로) */
          let src = r.data
          if (f.size <= 12 * 1024 * 1024) {
            try { src = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(f) }) } catch (e) { src = r.data }
          }
          queueOcr(label, () => (kind === 'distance' ? runOcr(src, label) : runFuelOcr(src, label)))
        }
        toast(isDoc
          ? (kind === 'toll' ? '통행료' : '승차권') + ' 영수증을 추가했습니다. 문서 끝 증빙자료에 그림으로 들어갑니다.'
          : kind === 'fuel' ? '유가 캡처를 추가했습니다. 날짜와 유가를 읽는 중입니다…'
          : '거리 확인 캡처를 추가했습니다. 운임비 산출내역 양식의 해당 칸에 들어갑니다.')
      } catch (e) { toast(f.name + ' : 이미지를 읽지 못했습니다.', 'err') }
    }
  }

  /* 클립보드 이미지 붙여넣기(Ctrl+V) : 교통 · 운임 단계 → 거리 캡처, 증빙 단계 → 영수증.
     텍스트 붙여넣기는 건드리지 않는다. */
  const pasteRef = useRef(null)
  pasteRef.current = (files, zone) => {
    if (step === 2 && (zone === 'toll' || zone === 'ticket')) { addCapture(zone, files); return true }
    if (showCarCards && zone === 'fuel') { addCapture('fuel', files); return true }
    /* 영역을 지정하지 않은 붙여넣기 : 대중교통만 쓰면 승차권, 차량이면 거리 캡처 */
    if (step === 2 && !showCarCards && showFareCard) { addCapture('ticket', files); return true }
    if (step === 2 && showDistance) { addCapture('distance', files); return true }
    if (step === 4) {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')
      const named = files.map((f, i) => new File([f], '붙여넣기_' + stamp + '_' + (i + 1) + '.png', { type: f.type || 'image/png' }))
      addFiles(named)
      return true
    }
    return false
  }
  const hoverZone = useRef('')
  const armedZone = useRef('')
  useEffect(() => {
    /* 어느 칸에 붙여넣을지 : ① 마우스가 올라가 있는 칸 ② 방금 누른 칸(파일 선택 창을 닫아 초점이 사라져도 기억) ③ 초점이 있는 칸.
       어느 것도 아니면 단계별 기본 칸으로 가고, 그 뒤에는 내용(지도인지 오피넷인지)을 읽어 알맞은 칸으로 옮긴다. */
    const zoneOf = (el) => {
      const z = el && el.closest ? el.closest('[data-paste],[data-paste-area]') : null
      return z ? (z.getAttribute('data-paste') || z.getAttribute('data-paste-area') || '') : ''
    }
    function onOver(e) { hoverZone.current = zoneOf(e.target) }
    function onDown(e) { armedZone.current = zoneOf(e.target) }
    function onLeave() { hoverZone.current = '' }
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
      const zone = hoverZone.current || armedZone.current || zoneOf(document.activeElement)
      if (pasteRef.current && pasteRef.current(files, zone)) { e.preventDefault(); armedZone.current = '' }
    }
    document.addEventListener('pointerover', onOver, true)
    document.addEventListener('pointerdown', onDown, true)
    document.documentElement.addEventListener('mouseleave', onLeave)
    window.addEventListener('paste', onPaste)
    return () => {
      document.removeEventListener('pointerover', onOver, true)
      document.removeEventListener('pointerdown', onDown, true)
      document.documentElement.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('paste', onPaste)
    }
  }, [])

  /* ---------- 출장보고서 자동 요약 ----------
     관련 내용(refs)을 붙여넣으면 핵심만 골라 '주요 내용'에 개조식으로 넣는다. (외부 전송 없음)
     주요 내용을 직접 고치면(mainAuto=false) 자동 덮어쓰기를 멈춘다. */
  const [sumInfo, setSumInfo] = useState(null)
  const sumKey = useRef(null)
  const sumFileRef = useRef(null)

  function runSummary(text, force) {
    const rp = s.report
    const r = summarizeForReport(text, { level: rp.sumLevel, gaejosik: rp.gaejosik !== false, mark: rp.sumMark === 'circle' ? 'circle' : 'num' })
    if (!r.main) return null
    setS((pv) => {
      const report = Object.assign({}, pv.report, { refs: text, main: r.main, mainAuto: true })
      if (force || !String(pv.report.result || '').trim() || pv.report.sideAuto) {
        if (r.result || force) report.result = r.result
        if (r.followup || force) report.followup = r.followup
        report.sideAuto = true
      }
      if (!String(pv.report.attendees || '').trim() && r.meta.who) report.attendees = r.meta.who
      const trip = Object.assign({}, pv.trip)
      if (!String(trip.purpose || '').trim() && r.meta.purpose) trip.purpose = toGaejosik(r.meta.purpose)
      if (!String(trip.title || '').trim() && r.meta.title) trip.title = r.meta.title
      return Object.assign({}, pv, { report: report, trip: trip })
    })
    setSumInfo({ stats: r.stats, meta: r.meta })
    return r
  }

  function applySummary(force) {
    const text = String(s.report.refs || '')
    if (!text.trim()) { toast('관련 내용을 먼저 붙여넣거나 파일을 불러오세요.', 'err'); return }
    const r = runSummary(text, force)
    if (!r) { toast('요약할 문장을 찾지 못했습니다. 내용을 조금 더 붙여넣어 보세요.', 'err'); return }
    toast('핵심 ' + r.stats.picked + '건(전체 ' + r.stats.candidates + '문장 중)을 주요 내용에 넣었습니다. 읽어 보고 다듬으세요.')
  }

  async function loadSumFile(file) {
    if (!file) return
    try {
      const text = await readTextFromFile(file)
      if (!String(text).trim()) { toast('파일에서 글자를 찾지 못했습니다.', 'err'); return }
      const cur = String(s.report.refs || '').trim()
      const merged = cur ? cur + '\n\n' + text : text
      setS((pv) => Object.assign({}, pv, { report: Object.assign({}, pv.report, { refs: merged }) }))
      toast(file.name + ' 내용을 불러왔습니다.')
    } catch (e) { toast(e.message || '파일을 읽지 못했습니다.', 'err') }
  }

  useEffect(() => {
    const rp = s.report
    if (!rp.autoSum) return
    const refs = String(rp.refs || '')
    if (!refs.trim()) return
    /* 직접 쓴(또는 고친) 주요 내용은 지키고, 자동으로 넣은 내용일 때만 다시 요약 */
    if (String(rp.main || '').trim() && !rp.mainAuto) return
    const key = refs + '|' + rp.sumLevel + '|' + (rp.gaejosik !== false) + '|' + (rp.sumMark || 'num')
    if (sumKey.current === key) return
    if (sumKey.current === null && String(rp.main || '').trim()) { sumKey.current = key; return }
    const t = setTimeout(() => { sumKey.current = key; runSummary(refs, false) }, 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.report.refs, s.report.autoSum, s.report.sumLevel, s.report.gaejosik, s.report.sumMark, s.report.mainAuto, s.report.main])

  async function doCopy(text, what) {
    const ok = await copyText(text)
    toast(ok ? (what || '내용') + ' 복사 완료 — 나이스에 붙여넣기(Ctrl+V) 하세요.' : '복사하지 못했습니다. 직접 선택해서 복사하세요.', ok ? 'ok' : 'err')
  }

  /* 현재 입력한 유가를 기준단가표에 기준일과 함께 저장 */
  function keepFuelRate() {
    const t = s.car.fuelType
    if (!t || !num(s.car.fuelPrice)) { toast('유종과 유가를 먼저 입력하세요.', 'err'); return }
    const fuel = Object.assign({}, rates.fuel)
    fuel[t] = { v: num(s.car.fuelPrice), src: 'user', asOf: s.car.baseDate || today() }
    patchRates({ fuel: fuel })
    up('car', { priceAsOf: s.car.baseDate || today() })
    toast(t + ' ' + won(s.car.fuelPrice) + fuelUnits(t).price + ' 을 기준단가표에 저장했습니다.')
  }

  function setOpt(key, v) {
    setS((p) => Object.assign({}, p, { opt: Object.assign({}, p.opt || {}, { [key]: v }) }))
  }

  /* ---------- backup ---------- */

  function backup() {
    const blob = new Blob([JSON.stringify({ state: s, routes: loadRoutes(), people: loadPeople(), fuelLog: fuelLog }, null, 2)],
      { type: 'application/json' })
    download(blob, 'yeobi_backup_' + today() + '.json')
    toast('백업 파일을 저장했습니다.')
  }
  function restore(file) {
    const fr = new FileReader()
    fr.onload = () => {
      try {
        const j = JSON.parse(fr.result)
        /* 백업 저장 파일({state,…})과 ZIP 안의 정산데이터.json(상태 그대로) 둘 다 받는다 */
        const st = j.state || (j.basic && j.trip ? j : null)
        if (!st) throw new Error('not backup')
        const base = loadState()
        const merged = Object.assign({}, base, st)
        ;['basic', 'trip', 'car', 'fare', 'allow', 'report', 'opt'].forEach((k) => {
          if (st[k] && typeof st[k] === 'object') merged[k] = Object.assign({}, JSON.parse(JSON.stringify(DEFAULTS))[k], st[k])
        })
        /* 묶음 파일의 정산데이터에는 서명이 실려 있지 않다 : 지금 서명을 그대로 둔다 */
        if (merged.basic && !merged.basic.sign && s.basic.sign) merged.basic = Object.assign({}, merged.basic, { sign: s.basic.sign })
        if (merged.allow) merged.allow = Object.assign({}, merged.allow, { lodgeArea: lodgeAreaName(merged.allow.lodgeArea) })
        const lost = (merged.receipts || []).filter((r) => !r || !r.data).length
        merged.receipts = (merged.receipts || []).filter((r) => r && r.data)
        setS(merged)
        if (lost) toast('증빙 파일 ' + lost + '건은 정산데이터.json 에 내용이 없어 복원되지 않았습니다. 다시 첨부하세요.', 'err')
        if (j.routes) { localStorage.setItem('yeobi.v3.routes', JSON.stringify(j.routes)); setRoutes(j.routes) }
        if (j.people) { localStorage.setItem('yeobi.v3.people', JSON.stringify(j.people)); setPeople(j.people) }
        if (j.fuelLog && typeof j.fuelLog === 'object') {
          /* 날짜별 유가는 지금 것에 합친다 (같은 날짜 · 유종은 백업 값으로) */
          updFuelLog((log) => {
            let next = log
            Object.keys(j.fuelLog).forEach((d) => {
              const e = j.fuelLog[d]
              if (e && e.p) Object.keys(e.p).forEach((ty) => { next = putFuel(next, d, ty, e.p[ty], (e.src && e.src[ty]) || 'user', e.region || '') })
            })
            return next
          })
        }
        if (!lost) toast('백업을 복원했습니다.')
      } catch (e) { toast('복원 실패: 올바른 백업 파일이 아닙니다.', 'err') }
    }
    fr.readAsText(file)
  }
  const [shared] = useState(() => isSharedMode())

  /* 공용 PC 모드 : 입력 내용을 탭을 닫을 때 지운다. 켤 때 기존 저장분을 지운다. */
  function toggleShared() {
    if (!shared) {
      if (!window.confirm('공용 PC 모드를 켭니다.\n\n· 입력 내용은 이 탭(창)을 닫으면 사라집니다.\n· 지금 이 브라우저에 저장된 입력 · 경로 · 인물 · 단가는 삭제됩니다.\n\n계속할까요?')) return
      wipeAllData()
      setSharedMode(true)
    } else {
      if (!window.confirm('공용 PC 모드를 끕니다.\n이후 입력 내용이 이 브라우저에 계속 저장됩니다.\n\n계속할까요?')) return
      wipeAllData()
      setSharedMode(false)
    }
    window.location.reload()
  }

  /* 이 브라우저에 남은 모든 입력 삭제 (다른 사람이 쓴 PC 를 넘겨받거나 반납할 때) */
  function wipeEverything() {
    if (!window.confirm('이 브라우저에 저장된 모든 입력 내용(정산 내용 · 영수증 · 경로 · 인물 · 단가)을 삭제합니다.\n되돌릴 수 없습니다. 계속할까요?')) return
    wipeAllData()
    window.location.reload()
  }

  /* 새 출장 : 내 정보(소속 · 성명 · 직급)와 자주 쓰는 설정(출발지 · 차종 · 교통수단)은 남기고 이번 출장 내용만 비운다 */
  function newTrip() {
    if (!window.confirm('이번 출장 내용(일정 · 운임 · 증빙 · 보고서)을 비우고 새로 시작합니다.\n소속 · 성명 · 직급, 출발지, 차종 · 유가 설정은 그대로 둡니다.\n\n계속할까요?')) return
    const fresh = JSON.parse(JSON.stringify(DEFAULTS))
    fresh.basic = Object.assign({}, s.basic, { applyDate: today() })
    ;['origin', 'transport', 'area', 'roundTrip'].forEach((k) => { fresh.trip[k] = s.trip[k] })
    ;['useApi', 'apiProvider', 'apiKey', 'carType', 'fuelType', 'fuelPrice', 'efficiency', 'priceAsOf', 'mode', 'unitRate', 'driver']
      .forEach((k) => { fresh.car[k] = s.car[k] })
    fresh.opt = Object.assign({}, s.opt)
    ;['autoSum', 'sumLevel', 'gaejosik', 'sumMark'].forEach((k) => { if (s.report[k] !== undefined) fresh.report[k] = s.report[k] })
    lastPair.current = ''
    setS(fresh)
    setStep(1)
    toast('새 출장을 시작합니다. 출장 정보부터 입력하세요.')
  }

  function resetAll() {
    if (!window.confirm('입력한 정산 내용을 모두 지웁니다. (소속 · 성명 등 기본정보도 지워집니다)\n계속할까요?\n(저장된 경로 거리와 인물 목록은 유지됩니다)')) return
    clearState()
    lastPair.current = ''
    setS(JSON.parse(JSON.stringify(DEFAULTS)))
    setStep(0)
    toast('초기화했습니다.')
  }

  /* ---------- output ---------- */

  async function out(kind) {
    if (chk.err > 0 && kind !== 'print') {
      const lines = checks.filter((x) => x.level === 'err').slice(0, 6).map((x) => '· ' + x.msg).join('\n')
      if (!window.confirm('빠진 항목이 ' + chk.err + '건 있습니다.\n\n' + lines + '\n\n그래도 문서를 만들까요? ("취소"를 누르면 점검 화면으로 이동합니다)')) {
        setStep(6)
        return
      }
    }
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
        toast(r.filename + ' 저장 완료' + (r.imageCount ? ' · 이미지 ' + r.imageCount + '장 삽입' : '') + (r.signed ? ' · 서명 포함' : ''))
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
          <span className="brand__ver">v7.5.4</span>
        </div>
        <span className="topbar__sep" />
        <span className="topbar__meta">
          <span className="dot" />
          로컬 저장 전용
        </span>
        <button className="btn btn--sm" onClick={() => setRatesOpen(true)}>기준단가표</button>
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
            <button className="btn btn--sm btn--block btn--ghost" onClick={toggleShared}>
              공용 PC 모드 : {shared ? '켜짐 (탭 닫으면 삭제)' : '꺼짐'}
            </button>
            <button className="btn btn--sm btn--block btn--ghost" onClick={wipeEverything}>이 브라우저의 입력 모두 삭제</button>
            <button className="btn btn--sm btn--block" onClick={newTrip}>새 출장 시작 (내 정보 유지)</button>
            <button className="btn btn--sm btn--block btn--danger" onClick={resetAll}>전체 입력 초기화</button>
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
                    <Text value={s.basic.org} onChange={set('basic', 'org')} placeholder="예) ○○과" />
                  </Field>
                  <Field label="팀 명" span={6} hint="별지 제3호서식의 '팀 명' 칸">
                    <Text value={s.basic.dept} onChange={set('basic', 'dept')} placeholder="예) ○○팀" />
                  </Field>
                  <Field label="직급 · 직위" span={4}>
                    <Combo value={s.basic.rank} onChange={set('basic', 'rank')} options={RANKS} placeholder="직급" />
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
                          <Combo small value={cp.rank} onChange={(v) => setCompanion(i, 'rank', v)} options={RANKS} placeholder="직급" />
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
                <Field label="출장명" span={12} hint="내려받는 파일 이름과 보관용 인쇄본 제목에 들어갑니다.">
                  <Text value={s.trip.title} onChange={set('trip', 'title')} placeholder="예) 2026 생존수영 안전관리 점검" />
                </Field>
                <Field label="출발 일시" span={6} required>
                  <Text type="datetime-local" value={s.trip.startAt} onChange={setStartAt} />
                </Field>
                <Field label="도착 일시" span={6} hint="출발 일시를 고르면 같은 날 18:00 으로 채워집니다. 다르면 고치세요.">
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
                    <div className="field c8">
                      <label className="label">이용 수단</label>
                      <div className="inline" style={{ minHeight: 38, alignItems: 'center', gap: 8 }}>
                        <b>{s.trip.transport}</b>
                        <span className="help">{s.trip.roundTrip ? '왕복' : '편도'} · 출장정보에서 정한 값입니다.</span>
                        <button type="button" className="btn btn--sm btn--ghost" onClick={() => setStep(1)}>변경</button>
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
                title={showCarCards ? '거리 · 자동 입력' : '거리 (참고용)'}
                sub={num(s.car.distance) > 0 ? distLabel(s.car.distSource) : '지도 캡처를 올리면 자동 입력'}
                right={<span className={'badge ' + (s.car.useApi ? 'badge--warn' : 'badge--ok')}>
                  {s.car.useApi ? '외부 전송 발생' : '완전 로컬'}
                </span>}
              >
                <div className="stack">
                  <div className="routebar">
                    <span className="routebar__pt">{s.trip.origin || '출발지 미입력'}</span>
                    <span className="routebar__arr">{s.trip.roundTrip ? '⇄' : '→'}</span>
                    <span className="routebar__pt">{s.trip.dest || '목적지 미입력'}</span>
                    <button type="button" className="btn btn--sm btn--ghost" onClick={() => setStep(1)}>출장정보에서 수정</button>
                  </div>
                  {!s.trip.origin || !s.trip.dest ? (
                    <Note kind="warn">출발지 · 목적지는 <strong>출장정보 단계에서 한 번만</strong> 입력합니다. 여기서는 다시 입력하지 않습니다.</Note>
                  ) : null}

                  <div className="distresult">
                    <div><span>상행 (출발→도착)</span><b>{num(s.car.distance)}km</b>
                      <em>{s.car.distSource === 'ocr' ? (s.car.upFromBack ? '하행 캡처 값으로 채움' : '지도 캡처') : distLabel(s.car.distSource)}</em></div>
                    {s.trip.roundTrip ? (
                      <div><span>하행 (도착→출발)</span><b>{num(s.car.distBack) > 0 ? num(s.car.distBack) : num(s.car.distance)}km</b>
                        <em>{num(s.car.distBack) > 0
                          ? ((s.receipts || []).some((r) => r.tag === 'distance' && r.st === 'ok' && r.dir === 'back') ? '지도 캡처' : '직접 입력')
                          : '상행과 같음'}</em></div>
                    ) : null}
                    <div><span>총 운행거리</span><b>{c.dist}km</b><em>{s.trip.roundTrip ? '상행 + 하행' : '편도'}</em></div>
                  </div>
                  {s.car.distSource === 'estimate' ? (
                    <Note kind="warn">지금 거리는 지역명으로 계산한 <strong>추정값</strong>입니다. 아래 ①②로 지도 캡처를 올리면 캡처의 거리로 바뀝니다.</Note>
                  ) : s.car.distSource === 'ocr' && s.car.upFromBack && s.trip.roundTrip ? (
                    <Note>하행(도착→출발) 화면만 올라와 상행도 같은 거리로 채웠습니다. <strong>상행 화면</strong>도 올리면 상행은 그 캡처의 거리로 바뀝니다.</Note>
                  ) : s.car.distSource === 'ocr' && s.trip.roundTrip && !(num(s.car.distBack) > 0) ? (
                    <Note>상행 캡처의 거리를 하행에도 같게 썼습니다. <strong>하행 화면</strong>도 올리면 하행은 그 캡처의 거리로 바뀝니다.</Note>
                  ) : null}

                  <div className="subhead">① 지도에서 자동차 길찾기 열기 (출발 · 도착이 자동 입력됩니다)</div>
                  <div className="actions">
                    <a className="btn btn--primary btn--sm" target="_blank" rel="noreferrer"
                      href={kakaoRouteUrl(s.trip.origin, s.trip.dest)}>카카오맵 · 상행 (출발→도착)</a>
                    {s.trip.roundTrip ? (
                      <a className="btn btn--primary btn--sm" target="_blank" rel="noreferrer"
                        href={kakaoRouteUrl(s.trip.dest, s.trip.origin)}>카카오맵 · 하행 (도착→출발)</a>
                    ) : null}
                  </div>

                  <div className="subhead" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span>② 결과 화면을 캡처해 올리기 → 거리 자동 입력</span>
                    <button type="button" className="btn btn--sm" aria-expanded={distHelp} onClick={() => setDistHelp((v) => !v)}>
                      {distHelp ? '캡처 방법 닫기' : '캡처 방법 보기'}
                    </button>
                  </div>
                  {distHelp ? <CaptureHelp /> : null}
                  <div className="drop" data-paste="distance" tabIndex={0}
                    onClick={() => distRef.current && distRef.current.click()}
                    onDragOver={(e) => { e.preventDefault() }}
                    onDrop={(e) => { e.preventDefault(); addCapture('distance', e.dataTransfer.files) }}>
                    <span className="drop__t">거리 캡처 · Ctrl+V 로 붙여넣기 · 끌어다 놓기 · 클릭해 선택</span>
                    <span className="drop__s">"○시간 ○분 · ○○km" 줄이 보이게 캡처 · 전체 화면도 됩니다 · 산출내역의 '거리' 칸에 첨부 · 이 단계에서는 화면 어디서든 Ctrl+V (오피넷 화면이면 알아서 유가로 보냅니다)</span>
                  </div>
                  <input ref={distRef} type="file" multiple accept="image/*" className="sr-only"
                    onChange={(e) => { addCapture('distance', e.target.files); e.target.value = '' }} />
                  {ocr && ocr.tolls && ocr.tolls.length ? (
                    <Note>
                      <strong>지도에 표시된 통행료</strong> {ocr.tolls.map((v) => won(v) + '원').join(' · ')} (예상 요금 · 실제 영수증과 다를 수 있음)
                      <div className="actions" style={{ marginTop: 6 }}>
                        {ocr.tolls.map((v) => (
                          <button key={v} type="button" className="btn btn--sm" onClick={() => {
                            setS((pv) => Object.assign({}, pv, { car: Object.assign({}, pv.car, {
                              tollItems: (pv.car.tollItems || []).concat([{ label: '지도 예상 통행료 (영수증으로 교체)', amount: String(v) }]),
                            }) }))
                            toast('통행료 ' + won(v) + '원을 통행료 내역에 넣었습니다. 영수증 금액으로 바꾸세요.')
                          }}>{won(v)}원 통행료 내역에 넣기</button>
                        ))}
                      </div>
                    </Note>
                  ) : null}
                  {(s.receipts || []).some((r) => r.tag === 'distance') ? (
                    <div className="caps">
                      {s.receipts.map((r, i) => r.tag === 'distance' ? (
                        <div className="cap" key={i}>
                          <div className="cap__img"><img src={r.data} alt={r.name} /></div>
                          <div className="cap__body">
                            {ocrBusy[r.name] !== undefined ? (
                              <div className="capres capres--busy">
                                {ocrBusy[r.name] < 0 ? '앞 캡처를 읽는 중 · 차례를 기다립니다' : '거리를 읽는 중… ' + Math.round((ocrBusy[r.name] || 0) * 100) + '%'}
                                <span className="help">처음 한 번은 인식 데이터를 내려받느라 시간이 걸립니다. 이미지는 외부로 전송되지 않습니다.</span>
                              </div>
                            ) : r.st === 'ok' ? (
                              <div className="capres capres--ok">
                                <b>{r.dir === 'back' ? '하행' : r.dir === 'leg' ? '구간' : '상행'} {r.km}km</b>
                                <span>이 캡처에서 읽어 넣었습니다{r.dir === 'back' && s.car.upFromBack ? ' · 상행도 같은 값으로 채움' : ''}</span>
                              </div>
                            ) : r.st === 'cand' ? (
                              <div className="capres capres--warn">
                                <b>확인 필요</b>
                                <span>{r.why} 캡처와 비교해 맞는 값을 누르세요.</span>
                                {(r.cands || []).map((k) => (
                                  <span key={k} className="chips">
                                    <b>{k}km</b>
                                    <button type="button" className="btn btn--sm" onClick={() => applyCapture(r.name, k, 'up')}>상행에 넣기</button>
                                    {s.trip.roundTrip ? <button type="button" className="btn btn--sm" onClick={() => applyCapture(r.name, k, 'back')}>하행에 넣기</button> : null}
                                  </span>
                                ))}
                              </div>
                            ) : r.st === 'fail' ? (
                              <div className="capres capres--warn">
                                <b>읽지 못함</b>
                                <span>{r.why}</span>
                                <button type="button" className="linkbtn" onClick={() => setDistHelp(true)}>캡처 방법 보기</button>
                              </div>
                            ) : (
                              <div className="capres"><span>거리 확인용 캡처</span></div>
                            )}
                            <div className="cap__foot">
                              <span className="thumb__size" title={r.name}>{fileSize(r.size)}</span>
                              <span className="chips" style={{ marginTop: 0 }}>
                                {r.st === 'ok' && s.trip.roundTrip && r.dir !== 'leg' && ocrBusy[r.name] === undefined ? (
                                  <button type="button" className="btn btn--sm" onClick={() => applyCapture(r.name, r.km, r.dir === 'back' ? 'up' : 'back')}>
                                    {r.dir === 'back' ? '상행 화면이면 누르기' : '하행 화면이면 누르기'}
                                  </button>
                                ) : null}
                                <button type="button" className="btn btn--sm btn--ghost" onClick={() => delReceipt(i)}>삭제</button>
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : null)}
                    </div>
                  ) : null}

                  <details className="adv">
                    <summary>거리 직접 수정 · 경유지 · 지도 API (필요할 때만 열기)</summary>
                    <div className="stack" style={{ marginTop: 12 }}>
                      <div className="grid">
                        <Field label="편도(상행) 거리" span={4}
                          hint={s.car.distSource === 'estimate' ? '추정값 · 확인 후 수정' : null}>
                          <Decimal value={s.car.distance}
                            onChange={(v) => up('car', { distance: v, distSource: 'manual' })} unit="km" />
                        </Field>
                        {s.trip.roundTrip ? (
                          <Field label="하행 거리" span={4} hint="비우면 상행과 같은 거리">
                            <Decimal value={s.car.distBack} onChange={(v) => up('car', { distBack: v })} unit="km" />
                          </Field>
                        ) : null}
                        <div className="field c4">
                          <label className="label">보조 기능</label>
                          <div className="inline">
                            <button type="button" className="btn btn--sm"
                              onClick={() => resolveDistance(s.trip.origin, s.trip.dest, false)}>지역명으로 추정</button>
                            {s.trip.roundTrip ? <button type="button" className="btn btn--sm" onClick={autoBack}>하행 자동</button> : null}
                            <button type="button" className="btn btn--sm" onClick={keepRoute}>이 거리 저장</button>
                          </div>
                        </div>
                      </div>
                      <div className="subhead">경유지 · 상행 / 하행 거리</div>
                  <div className="grid">
                    <Field label="경유지 1 (선택)" span={6} hint="경유가 없으면 비워 두세요.">
                      <Text value={s.car.via1} onChange={set('car', 'via1')} list="placeBook" placeholder="예) 김천" />
                    </Field>
                    <Field label="경유지 2 (선택)" span={6}>
                      <Text value={s.car.via2} onChange={set('car', 'via2')} list="placeBook" placeholder="예) 대전" />
                    </Field>
                  </div>
                  {vias.length ? (
                    <div className="stack">
                      <div className="rowhead" style={{ gridTemplateColumns: '1fr 140px 150px' }}>
                        <span>상행 구간 (출발 → 경유 → 도착)</span><span>거리</span><span>지도</span>
                      </div>
                      <div className="rows">
                        {viaPts.slice(0, -1).map((pt, i) => (
                          <div className="row" key={i} style={{ gridTemplateColumns: '1fr 140px 150px' }}>
                            <span style={{ fontSize: 13 }}>{(pt || '(비어 있음)') + ' → ' + (viaPts[i + 1] || '(비어 있음)')}</span>
                            <div className="inputgroup">
                              <input className="input input--num" inputMode="decimal"
                                value={(s.car.legKm || [])[i] === undefined ? '' : (s.car.legKm || [])[i]}
                                onChange={(e) => setLegKm(i, e.target.value.replace(/[^0-9.]/g, ''))} />
                              <span className="inputgroup__unit">km</span>
                            </div>
                            <a className="btn btn--sm" target="_blank" rel="noreferrer"
                              href={kakaoRouteUrl(pt, viaPts[i + 1])}>카카오맵 길찾기</a>
                          </div>
                        ))}
                      </div>
                      <div className="inline">
                        <button type="button" className="btn btn--sm" onClick={autoLegs}>구간 거리 자동 채우기</button>
                        <span className="help">구간 합계가 위 <strong>편도(상행) 거리</strong>로 자동 입력됩니다 · 현재 {num(s.car.distance)}km</span>
                      </div>
                    </div>
                  ) : null}
                  {s.trip.roundTrip ? (
                    <div className="grid">
                      <Field label="하행 거리 (도착 → 출발)" span={4}
                        hint="비우면 상행과 같은 거리로 계산합니다. 돌아오는 길이 다르면 입력하세요.">
                        <Decimal value={s.car.distBack} onChange={(v) => up('car', { distBack: v })} unit="km" />
                      </Field>
                      <div className="field c4">
                        <label className="label">하행 자동 · 지도</label>
                        <div className="inline">
                          <button type="button" className="btn btn--sm" onClick={autoBack}>하행 자동</button>
                          <a className="btn btn--sm" target="_blank" rel="noreferrer"
                            href={kakaoRouteUrl(s.trip.dest, s.trip.origin)}>카카오맵 길찾기</a>
                        </div>
                      </div>
                    </div>
                  ) : null}
                  <Note>
                    <strong>경유 시 입력 유의</strong> — 상행은 <strong>출발 → 경유1 · 2 → 도착</strong>, 하행은 <strong>도착 → 출발</strong>로 거리를 확인합니다.
                    {' '}상행과 하행 거리가 다르면 운임비 산출내역에 <strong>상행 · 하행 두 줄</strong>로 나뉘어 계산됩니다.
                    {' '}경유지는 신청서 운임 비고에도 적힙니다.
                  </Note>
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
                  </details>
                </div>
              </Card>
              ) : null}
              {showCarCards ? (
              <>
              <Card
                title="차량 · 단가 자동 적용"
                sub={s.car.mode === 'unit' ? 'km당 단가' : '유가 ÷ 연비'}
                right={<span className="badge">기준일 {s.car.baseDate || dateOnly(s.trip.startAt) || '출장일 입력 전'}</span>}
              >
                <div className="stack">
                  <div className="grid">
                    <Field label="차종" span={5} hint="선택하면 유종 · 유가 · 연비가 자동 입력됩니다.">
                      <Select value={s.car.carType} onChange={applyCar} options={CAR_TYPES} />
                    </Field>
                    <Field label="유종" span={3}>
                      <Select value={s.car.fuelType}
                        onChange={(v) => up('car', { fuelType: v, fuelPrice: rates.fuel[v] ? rates.fuel[v].v : num(s.car.fuelPrice), priceAsOf: fuelAsOf(rates, v) })}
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
                        <Field label={fuelUnits(s.car.fuelType).name} span={4}
                          hint={logPrice > 0 ? s.car.baseDate + ' 저장값 자동 입력'
                            : (s.car.fuelType === '전기' || s.car.fuelType === '수소') ? '전기 · 수소는 충전 단가를 직접 입력'
                            : (refPrice || (s.car.priceAsOf && !isDay(s.car.priceAsOf))) ? '확인한 적 없는 참고값 · 기준일 유가를 넣으세요'
                            : (s.car.priceAsOf && s.car.priceAsOf !== s.car.baseDate ? s.car.priceAsOf + ' 확인값 · 기준일 유가 아님' : '기준단가표 · ' + (s.car.fuelType || ''))}>
                          <Price value={num(s.car.fuelPrice)} onChange={setFuelPrice} unit={fuelUnits(s.car.fuelType).price} />
                        </Field>
                        <Field label="연비" span={4} hint="차종 기본 연비">
                          <Decimal value={s.car.efficiency} onChange={(v) => up('car', { efficiency: v })} unit={fuelUnits(s.car.fuelType).eff} />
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
                        <Field label="유가 기준일" span={4} hint={s.car.baseDateManual ? '직접 지정한 날짜 (출장 시작일 아님)' : '출장 시작일 자동 · 바꾸면 고정'}>
                          <div className="inputgroup">
                            <Text type="date" value={s.car.baseDate || ''} onChange={(v) => up('car', { baseDate: v, baseDateManual: true })} />
                            {s.car.baseDateManual ? <button className="btn btn--sm" onClick={() => up('car', { baseDate: dateOnly(s.trip.startAt) || '', baseDateManual: false })}>출장일로</button> : null}
                          </div>
                        </Field>
                        <div className="field c4">
                          <label className="label">{fuelUnits(s.car.fuelType).name} 확인</label>
                          {s.car.fuelType === '전기' ? (
                            <a className="btn" target="_blank" rel="noreferrer" href={EV_PRICE_URL}>전기차 충전요금 확인 (EV)</a>
                          ) : s.car.fuelType === '수소' ? (
                            <a className="btn" target="_blank" rel="noreferrer" href={H2_PRICE_URL}>수소 충전가격 확인 (하이넷)</a>
                          ) : (
                            <a className="btn" target="_blank" rel="noreferrer" href={OPINET_AVG_URL}>오피넷에서 확인</a>
                          )}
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
                            <Decimal value={s.car.fuelPrice2} onChange={(v) => up('car', { fuelPrice2: v })} unit={fuelUnits(s.car.fuelType).price} />
                          </Field>
                          {backLogPrice > 0 && num(s.car.fuelPrice2) !== backLogPrice ? (
                            <div className="field c4">
                              <label className="label">오는 날({dateOnly(s.trip.endAt).slice(5).replace('-', '/')}) 저장값</label>
                              <button type="button" className="btn" onClick={() => up('car', { fuelPrice2: String(backLogPrice) })}>{price2(backLogPrice)} 넣기</button>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                      <Note>
                        오피넷 <strong>평균판매가격</strong> 화면을 캡처해 붙여넣으면 <strong>날짜와 유가를 읽어 자동 입력</strong>하고, 캡처는 산출내역의 '유가' 칸에 들어갑니다.
                        한 번 읽은 날짜는 <strong>날짜별 유가</strong>에 쌓여, 다음부터는 기준일만 맞으면 캡처 없이 자동 입력됩니다.
                      </Note>
                      <div className="drop" data-paste="fuel" tabIndex={0}
                        onClick={() => fuelRef.current && fuelRef.current.click()}
                        onDragOver={(e) => { e.preventDefault() }}
                        onDrop={(e) => { e.preventDefault(); addCapture('fuel', e.dataTransfer.files) }}>
                        <span className="drop__t">오피넷 캡처 · 마우스를 올리고 Ctrl+V · 끌어다 놓기 · 클릭해 선택</span>
                        <span className="drop__s">날짜 · 유가 자동 입력 + 운임비 산출내역의 '유가' 칸에 첨부</span>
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
                    {fuelLegs(s).map((g, i) => (
                      (i ? ' + ' : '') + (s.car.mode === 'unit'
                        ? g.A + 'km × ' + g.B + ' × ' + won(s.car.unitRate) + '원/km'
                        : g.A + 'km × ' + g.B + ' × ' + won(g.price) + '원 ÷ ' + num(s.car.efficiency))
                    )).join('') + ' = ' + won(c.fuel) + '원'}
                  </div>
                </div>
              </Card>

              <Card title="통행료 · 주차료" sub="영수증 금액을 직접 입력">
                <div className="stack">
                  <Note>
                    통행료와 주차료는 실제 영수증 금액에 따라 달라지므로 <strong>자동 입력하지 않습니다.</strong>
                    {' '}건별로 적으면 산출내역 문서에 세부 표로 들어갑니다.
                  </Note>
                  <div className="actions">
                    <a className="btn btn--sm" target="_blank" rel="noreferrer" href={HIPASS_URL}>하이패스 사용내역 조회</a>
                    <a className="btn btn--sm btn--ghost" target="_blank" rel="noreferrer" href={EX_URL}>고속도로 통행요금 조회 (한국도로공사)</a>
                  </div>
                  <CaptureZone zone="toll" receipts={s.receipts} onFiles={(f) => addCapture('toll', f)} onDel={delReceipt}
                    title="통행료 · 주차료 영수증 · 마우스를 올리고 Ctrl+V · 끌어다 놓기 · 클릭해 선택"
                    sub="이미지(캡처)와 PDF 모두 가능 · 문서 끝 증빙자료에 그림으로 들어갑니다" />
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
                    <CaptureZone zone="ticket" receipts={s.receipts} onFiles={(f) => addCapture('ticket', f)} onDel={delReceipt}
                      title="승차권 · 영수증 · 마우스를 올리고 Ctrl+V · 끌어다 놓기 · 클릭해 선택"
                      sub="KTX · 버스 · 항공 승차권 캡처 또는 PDF · 이 단계에서 영역 밖에서 Ctrl+V 하면 승차권으로 들어갑니다" />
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
                <section className="card card--folded" role="button" tabIndex={0} aria-label="기준단가표 열기"
                  onClick={() => setRatesOpen(true)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRatesOpen(true) } }}>
                  <header className="card__head">
                    <span className="folded__mark" aria-hidden="true">▸</span>
                    <span className="card__title">기준단가표</span>
                    <span className="badge badge--accent">접어 둠 · 입력 항목 아님</span>
                    <span className="sep" />
                    <span className="btn btn--sm btn--primary">열어서 보기 · 고치기</span>
                  </header>
                  <div className="folded__sum">
                    {ratesSummary.map((t, i) => <span className="folded__chip" key={i}>{t}</span>)}
                  </div>
                </section>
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
                    <Switch checked={!!s.allow.mealAuto} onChange={(v) => up('allow', { mealAuto: v })}
                      text="출장 시각과 식사시간대로 식비 감액 자동 적용 (자체 여비 지침 적용 기관용)" />
                  </div>
                  {s.allow.mealAuto ? (
                    <div className="mealtimes">
                      <div className="mealtimes__head">
                        <b>식사시간대</b>
                        <span className="help">출장 시간에 아래 시간대가 들어가면 그 끼니의 식비를 지급합니다. 기관 지침에 맞게 고치세요.</span>
                      </div>
                      <div className="mealtimes__rows">
                        {(s.allow.mealTimes && s.allow.mealTimes.length ? s.allow.mealTimes : MEAL_TIMES_DEFAULT).map((t, i) => (
                          <div className="mealtimes__row" key={i}>
                            <span className="mealtimes__name">{t.name}</span>
                            <input className="input" type="time" value={t.from || ''}
                              onChange={(e) => setMealTime(i, 'from', e.target.value)} />
                            <span>~</span>
                            <input className="input" type="time" value={t.to || ''}
                              onChange={(e) => setMealTime(i, 'to', e.target.value)} />
                          </div>
                        ))}
                      </div>
                      <div className="mealtimes__opt">
                        <div className="seg" role="group" aria-label="식사시간대 포함 기준">
                          <button type="button" className="seg__btn" aria-pressed={s.allow.mealMode !== 'overlap'}
                            onClick={() => up('allow', { mealMode: 'contain' })}>시간대 전체가 출장 시간 안에 있을 때</button>
                          <button type="button" className="seg__btn" aria-pressed={s.allow.mealMode === 'overlap'}
                            onClick={() => up('allow', { mealMode: 'overlap' })}>조금이라도 겹치면</button>
                        </div>
                        <button type="button" className="btn btn--sm btn--ghost"
                          onClick={() => up('allow', { mealTimes: MEAL_TIMES_DEFAULT.map((x) => Object.assign({}, x)) })}>기본값으로</button>
                      </div>
                      {mealPreview ? (
                        <div className="help" style={{ marginTop: 6 }}>
                          {mealPreview.map((r, i) => (
                            <div key={i}>{(i + 1) + '일차' + (dayNames[i] ? ' ' + dayNames[i] : '')} : {r.ratio === '1/1' ? '아침·점심·저녁 모두 포함 → 전액' : ((r.missing.length ? r.missing.join('·') + ' 제외' : '') + ' → ' + r.ratio)}</div>
                          ))}
                          <div>날짜별 값은 아래 식비에서 고칠 수 있습니다. (출장 시각이나 식사시간대를 바꾸면 다시 자동으로 정해집니다.)</div>
                        </div>
                      ) : <div className="help">출장정보 단계에서 출발·종료 일시(시각 포함)를 입력하면 날짜별로 계산합니다.</div>}
                    </div>
                  ) : null}
                  <Note kind="accent">
                    {autoDays(s.trip.startAt, s.trip.endAt)
                      ? '출장 ' + autoDays(s.trip.startAt, s.trip.endAt).days + '일 · ' +
                        autoDays(s.trip.startAt, s.trip.endAt).nights + '박 으로 계산했습니다. 숙박 상한 지역은 ' +
                        s.allow.lodgeArea + ' (' + won(rates.lodge[s.allow.lodgeArea]) + '원) 으로 판정했습니다.'
                      : '출장정보 단계에서 출발 일시를 입력하면 일수가 자동 계산됩니다.'}
                    {' '}식사 제공 등으로 빼야 할 날이 있으면 아래에서 일수나 감액 비율을 고치면 됩니다.
                    <div className="help" style={{ marginTop: 6 }}>
                      숙박비 상한 : 서울특별시 {won(rates.lodge['서울특별시'])}원 · 광역시 {won(rates.lodge['광역시'])}원 · 그 외 지역 {won(rates.lodge['그 외 지역'])}원.
                      {' '}<b>광역시는 부산 · 대구 · 인천 · 광주 · 대전 · 울산 여섯 곳</b>만 해당합니다. 세종특별자치시 · 제주 · 수원 · 창원 같은 특례시와 그 밖의 시 · 군은 '그 외 지역'입니다.
                    </div>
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
                      kind="lodge" name="숙박비 ⒜" unit="박"
                      days={s.allow.lodgeNights} rate={s.allow.lodgeRate}
                      ratio={s.allow.lodgeRatio} claim={c.lodge} card={s.allow.lodgeCard}
                      onDays={(v) => up('allow', { lodgeNights: v, autoDays: false })}
                      onRate={(v) => up('allow', { lodgeRate: v, autoRate: false })}
                      onRatio={(v) => up('allow', { lodgeRatio: v })}
                      onCard={(v) => up('allow', { lodgeCard: v })}
                    />
                    <AllowRow
                      kind="meal" name="식 비 ⒝" unit="일"
                      days={s.allow.mealDays} rate={s.allow.mealRate}
                      ratio={s.allow.mealRatio} why={s.allow.mealWhy} claim={c.meal} card={s.allow.mealCard}
                      plan={c.mealPlan} dayNames={dayNames}
                      onByDay={(on) => setByDay('meal', on)} onEach={(i, v) => setEach('meal', i, v)}
                      onWhy={(v) => up('allow', { mealWhy: v })} onEachWhy={(i, v) => setEachWhy('meal', i, v)}
                      onDays={(v) => up('allow', { mealDays: v, autoDays: false })}
                      onRate={(v) => up('allow', { mealRate: v, autoRate: false })}
                      onRatio={(v) => up('allow', { mealRatio: v, mealWhy: '' })}
                      onCard={(v) => up('allow', { mealCard: v })}
                    />
                    <AllowRow
                      kind="daily" name="일 비 ⒞" unit="일"
                      days={s.allow.dailyDays} rate={s.allow.dailyRate}
                      ratio={s.allow.dailyRatio} why={s.allow.dailyWhy} claim={c.daily} card={s.allow.dailyCard}
                      plan={c.dailyPlan} dayNames={dayNames}
                      onByDay={(on) => setByDay('daily', on)} onEach={(i, v) => setEach('daily', i, v)}
                      onWhy={(v) => up('allow', { dailyWhy: v })} onEachWhy={(i, v) => setEachWhy('daily', i, v)}
                      onDays={(v) => up('allow', { dailyDays: v, autoDays: false })}
                      onRate={(v) => up('allow', { dailyRate: v, autoRate: false })}
                      onRatio={(v) => up('allow', { dailyRatio: v, dailyWhy: '' })}
                      onCard={(v) => up('allow', { dailyCard: v })}
                    />
                  </div>

                  <div className="formula">
                    {'숙박비 ' + (c.lodgeActual > 0
                      ? '실비 ' + won(c.lodgeActual) + '원 (상한 ' + won(c.lodgeCap) + '원 이내)'
                      : won(s.allow.lodgeRate) + '원 × ' + num(s.allow.lodgeNights) + '박') +
                      (s.allow.lodgeRatio !== '1/1' ? ' × ' + s.allow.lodgeRatio : '') + ' = ' + won(c.lodgeRaw) + '원'}
                    <br />
                    {'식비 ' + planFormula(s.allow.mealRate, s.allow.mealDays, '일', c.mealPlan) + ' = ' + won(c.mealRaw) + '원'}
                    <br />
                    {'일비 ' + planFormula(s.allow.dailyRate, s.allow.dailyDays, '일', c.dailyPlan) + ' = ' + won(c.dailyRaw) + '원'}
                  </div>

                  <div className="divider" />
                  <div className="grid">
                    <Field label="숙박 지역" span={4} hint="목적지로 자동 판정 · 광역시는 부산 · 대구 · 인천 · 광주 · 대전 · 울산 6곳만">
                      <Select value={s.allow.lodgeArea}
                        onChange={(v) => up('allow', { lodgeArea: v, lodgeRate: rates.lodge[v], autoRate: false })}
                        options={LODGE_AREAS} />
                    </Field>
                    <Field label="숙박 실비 (영수증 합계)" span={4}
                      hint={c.lodgeOver
                        ? '상한액(' + won(c.lodgeCap) + '원)을 넘어 상한액까지만 청구됩니다.'
                        : num(s.allow.lodgeActual) > 0
                          ? '상한액 이내 실비 ' + won(c.lodgeRaw) + '원으로 정산합니다.'
                          : '비우면 상한액 그대로 청구합니다. 실제 요금이 적으면 입력하세요.'}>
                      <Money value={s.allow.lodgeActual === '' ? '' : num(s.allow.lodgeActual)}
                        onChange={(v) => up('allow', { lodgeActual: v > 0 ? v : '' })} />
                    </Field>
                    <Field label="숙박비 비고" span={4} hint="신청서 비고 칸에 그대로 들어갑니다.">
                      <Text value={s.allow.lodgeNote} onChange={set('allow', 'lodgeNote')} placeholder="예) ○○○ 일괄 결제" />
                    </Field>
                    <Field label="식비 비고" span={6}>
                      <Text value={s.allow.mealNote} onChange={set('allow', 'mealNote')} placeholder="예) 조식·석식 제공" />
                    </Field>
                    <Field label="일비 비고" span={6}>
                      <Text value={s.allow.dailyNote} onChange={set('allow', 'dailyNote')} placeholder="예) 공용차량 이용 1/2 적용" />
                    </Field>
                  </div>

                  <Note>
                    <strong>감액</strong> 칸은 「공무원여비규정」에 따른 감액 적용입니다.
                    {' '}항목마다 해당하는 감액만 목록에 나옵니다. 식사를 제공받으면 <strong>식비</strong>를 2/3 · 1/3 으로,
                    {' '}공용차량을 이용하거나 차량을 임차하면 <strong>일비</strong>를 1/2 로 고릅니다. 일비는 식사 제공과 관계없습니다.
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
              <Card
                title="관련 내용 → 자동 요약"
                sub="공문 · 계획서 · 회의자료 · 연수 안내문"
                right={<Switch checked={s.report.autoSum !== false} onChange={(v) => up('report', { autoSum: v })}
                  text="붙여넣으면 자동 요약" />}
              >
                <div className="stack">
                  <Note kind="accent">
                    출장과 관련된 <strong>공문 · 안내문 · 회의자료의 내용</strong>을 아래에 붙여넣으면, 핵심만 골라
                    <strong> 개조식(1) 2) 3) 또는 ○)</strong>으로 정리해 위 <strong>주요 내용</strong>에 넣습니다.
                    {' '}목적 · 참석자 · 장소가 적혀 있으면 비어 있는 칸에 함께 채웁니다.
                    {' '}내 컴퓨터 안에서만 계산하며 외부로 전송하지 않습니다.
                  </Note>
                  <Area value={s.report.refs} onChange={set('report', 'refs')} rows={9}
                    placeholder={'여기에 공문 · 계획서 · 회의 자료의 글을 붙여넣으세요.\n\n예)\n목적: 2027년도 이스쿨 사업 운영 계획 공유 및 협조 사항 협의\n참석 대상: 각 시도 이스쿨 사업 담당자\n1. 사업 운영 계획\n 가. 운영 학교를 20개교 확대하여 운영할 예정입니다.\n2. 협의 안건\n ○ 시도별 운영 학교 선정 기준 및 일정 조정'} />
                  <div className="inline" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" className="btn btn--sm" onClick={() => sumFileRef.current && sumFileRef.current.click()}>
                      파일에서 불러오기 (.hwpx · .docx · .txt)
                    </button>
                    <input ref={sumFileRef} type="file" accept=".txt,.md,.hwpx,.docx" className="sr-only"
                      onChange={(e) => { loadSumFile(e.target.files[0]); e.target.value = '' }} />
                    <Seg
                      value={s.report.sumLevel || 'normal'}
                      onChange={(v) => up('report', { sumLevel: v })}
                      options={Object.keys(SUM_LEVELS).map((k) => ({ v: k, t: SUM_LEVELS[k].label + ' (' + SUM_LEVELS[k].items + '건)' }))}
                    />
                    <Seg
                      value={s.report.sumMark === 'circle' ? 'circle' : 'num'}
                      onChange={(v) => up('report', { sumMark: v })}
                      options={[{ v: 'num', t: '1) 2) 3)' }, { v: 'circle', t: '○' }]}
                    />
                    <Switch checked={s.report.gaejosik !== false} onChange={(v) => up('report', { gaejosik: v })}
                      text="~함 · ~임 체로 다듬기" />
                  </div>
                  <div className="inline" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => applySummary(true)}>
                      {String(s.report.main || '').trim() && !s.report.mainAuto ? '요약으로 다시 채우기 (주요 내용 덮어쓰기)' : '요약해서 주요 내용에 넣기'}
                    </button>
                    {sumInfo ? (
                      <span className="help">전체 {sumInfo.stats.candidates}문장 중 핵심 {sumInfo.stats.picked}건을 골랐습니다.</span>
                    ) : null}
                  </div>
                  {String(s.report.main || '').trim() && !s.report.mainAuto && String(s.report.refs || '').trim() ? (
                    <Note>
                      주요 내용을 직접 고쳐서 <strong>자동 요약이 멈춘 상태</strong>입니다. 관련 내용을 바꿔도 직접 쓴 글은 지워지지 않습니다.
                      다시 요약으로 채우려면 위 버튼을 누르세요.
                    </Note>
                  ) : null}
                  {sumInfo && (sumInfo.meta.place || sumInfo.meta.when) ? (
                    <div className="kv">
                      {sumInfo.meta.when ? (
                        <div className="kv__row"><span className="kv__k">자료의 일시</span><span className="kv__v">{sumInfo.meta.when}</span></div>
                      ) : null}
                      {sumInfo.meta.place ? (
                        <div className="kv__row">
                          <span className="kv__k">자료의 장소</span>
                          <span className="kv__v">
                            {sumInfo.meta.place}{' '}
                            {sumInfo.meta.place !== s.trip.dest ? (
                              <button type="button" className="btn btn--sm btn--ghost"
                                onClick={() => { up('trip', { dest: sumInfo.meta.place }); toast('목적지에 적용했습니다.') }}>목적지로 적용</button>
                            ) : null}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </Card>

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
                      <Field label="라. 주요 내용" span={12} required hint="여러 줄이나 '1)' · '-' 로 시작하는 내용은 '라. 주요 내용' 아래 줄부터 한 칸 들여 줄을 맞춰 들어갑니다">
                        <Area value={s.report.main} onChange={(v) => up('report', { main: v, mainAuto: false })} rows={7}
                          placeholder="예) 2027년 이스쿨 사업 운영 협의(운영 계획, 변경 사항 등) — 아래 '관련 내용'을 붙여넣으면 자동으로 채워집니다." />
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
                      보고일 {n.reportDate || '-'} · 출장자 {n.travelers.map((x) => '직 ' + (x.rank || '-') + ' 성명 ' + (x.name || '-')).join(' / ')}
                      (나이스 출력 시 자동 표시 · 보고일은 기본 정보의 작성일 · 동행자는 기본정보에서 추가)
                    </div>
                  </Card>
                )
              })()}

              <Card title="결과 · 향후 조치 (선택)" sub="보관용 인쇄본(PDF)에 들어갑니다 · 나이스 붙여넣기 내용에는 포함되지 않음">
                <div className="grid">
                  <Field label="결과 및 시사점" span={12}>
                    <Area value={s.report.result} onChange={(v) => up('report', { result: v, sideAuto: false })} rows={3}
                      placeholder="자동 요약에서 결과성 문장이 있으면 여기에 채워집니다." />
                  </Field>
                  <Field label="향후 조치사항" span={12}>
                    <Area value={s.report.followup} onChange={(v) => up('report', { followup: v, sideAuto: false })} rows={3}
                      placeholder="후속 일정 · 제출 기한 등" />
                  </Field>
                </div>
              </Card>
            </>
          ) : null}

          {step === 6 ? (
            <>
              <CheckCard checks={checks} chk={chk} onGo={setStep} />
              <Card title="서명" sub="신청서의 신청인 (인) 자리에 들어갑니다"
                right={s.basic.sign ? <span className="badge badge--ok">서명 있음</span> : <span className="badge">서명 없음</span>}>
                <SignPad value={s.basic.sign || ''} onChange={(v) => up('basic', { sign: v })} onError={(m) => toast(m, 'err')} />
                <div className="help" style={{ marginTop: 8 }}>
                  한 번 서명하면 이 컴퓨터에 저장되어 다음 출장에도 그대로 들어갑니다(새 출장 시작 시 유지).
                  한글에서 서명 그림을 끌어 위치를 고칠 수 있습니다. 여럿이 쓰는 PC라면 끝난 뒤 <b>서명 지우기</b>를 누르세요.
                </div>
              </Card>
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

          {chk.err + chk.warn > 0 ? (
            <button type="button" className={'checkchip' + (chk.err ? ' checkchip--err' : '')} onClick={() => setStep(6)}>
              <b>{chk.err ? '빠진 항목 ' + chk.err + '건' : '확인 필요 ' + chk.warn + '건'}</b>
              <span>{(checks.find((x) => x.level !== 'info') || {}).msg}</span>
            </button>
          ) : (
            <div className="checkchip checkchip--ok"><b>점검 통과</b><span>필수 항목이 모두 채워졌습니다.</span></div>
          )}

          {showCarCards && s.car.mode !== 'unit' ? (
            <Card title="날짜별 유가" area="fuel"
              right={<a className="btn btn--sm" target="_blank" rel="noreferrer" href={OPINET_AVG_URL}>오피넷 열기</a>}>
              <div className="stack" style={{ gap: 8 }}>
                <div className={'fuelnow' + (logPrice > 0 ? ' fuelnow--ok' : '')}>
                  <span className="fuelnow__k">기준일 {s.car.baseDate ? md(s.car.baseDate) : '미정'} · {s.car.fuelType || '유종'}</span>
                  <span className="fuelnow__v">{logPrice > 0 ? price2(logPrice) + (((fuelLog[s.car.baseDate] || {}).src || {})[s.car.fuelType] === 'user' ? ' 직접 입력' : ' 자동 입력') : '저장된 값 없음'}</span>
                </div>
                {fuelNear && s.car.baseDate ? (
                  <div className="help">
                    가장 가까운 저장값 {md(fuelNear.date)} · {price2(fuelNear.v)} ({fuelNear.gap}일 차이){' '}
                    <button type="button" className="linkbtn" onClick={() => pickFuelDate(fuelNear.date)}>이 날짜를 기준일로</button>
                  </div>
                ) : null}
                <div className="drop drop--sm" data-paste="fuel" tabIndex={0}
                  onClick={() => fuelRef2.current && fuelRef2.current.click()}
                  onDragOver={(e) => { e.preventDefault() }}
                  onDrop={(e) => { e.preventDefault(); addCapture('fuel', e.dataTransfer.files) }}>
                  <span className="drop__t">오피넷 캡처 붙여넣기</span>
                  <span className="drop__s">이 칸에 마우스를 올리고 Ctrl+V · 끌어놓기 · 누르면 파일 선택</span>
                </div>
                <input ref={fuelRef2} type="file" multiple accept="image/*" className="sr-only"
                  onChange={(e) => { addCapture('fuel', e.target.files); e.target.value = '' }} />

                {fuelOcr ? (
                  <div className={'fuelocr' + (fuelOcr.error ? ' fuelocr--warn' : '')}>
                    {fuelOcr.busy ? (
                      <>캡처에서 유가를 읽는 중… {Math.round((fuelOcr.progress || 0) * 100)}%<br /><span className="help">처음 한 번은 인식 데이터를 내려받습니다. 이미지는 외부로 전송되지 않습니다.</span></>
                    ) : fuelOcr.error ? fuelOcr.error : (
                      <>
                        {fuelOcr.saved && fuelOcr.saved.length ? (
                          <div><strong>저장됨</strong> {fuelOcr.saved.map((e) => md(e.date) + (e.region ? '(' + e.region + ')' : '')).join(' · ')}</div>
                        ) : null}
                        {fuelOcr.regions ? (
                          <div>
                            <strong>지역별 표{fuelOcr.regions.date ? ' (' + md(fuelOcr.regions.date) + ')' : ''}</strong> — 쓸 지역을 한 번 고르면 다음부터 자동입니다.
                            <div className="chips">
                              {fuelOcr.regions.rows.map((r) => (
                                <button key={r.label} type="button" className="btn btn--sm" onClick={() => pickRegion(r)}>{r.label}</button>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {fuelOcr.cands && fuelOcr.cands.length ? (
                          <div>
                            <strong>확인이 필요한 값</strong> — {fuelOcr.korean === false ? '한글 인식 데이터를 받지 못해 날짜를 읽지 못했습니다. ' : ''}캡처와 비교해 맞는 행만 누르세요.
                            {fuelOcr.cands.slice(0, 8).map((cd, i) => (
                              <div className="fuelcand" key={i}>
                                {cd.prices ? (
                                  <>
                                    <span>{(fuelOcr.cands.length > 1 ? (i + 1) + '행 · ' : '') + (cd.label ? cd.label + ' · ' : '') + LOG_FUELS.filter((t) => cd.prices[t] > 0).map((t) => t + ' ' + price2(cd.prices[t])).join(' · ')}</span>
                                    <span className="chips">
                                      {cd.date && cd.date !== s.car.baseDate ? <button type="button" className="btn btn--sm" onClick={() => saveCand(i, cd.date)}>{md(cd.date)}로 저장</button> : null}
                                      {s.car.baseDate ? <button type="button" className="btn btn--sm" onClick={() => saveCand(i, s.car.baseDate)}>기준일({md(s.car.baseDate)})로 저장</button> : null}
                                    </span>
                                  </>
                                ) : (
                                  <span className="chips">
                                    {cd.raw.slice(0, 6).map((v, k) => (
                                      <button key={k} type="button" className="btn btn--sm" onClick={() => saveRawPrice(v)}>{price2(v)} → {s.car.fuelType}</button>
                                    ))}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}

                {fuelList.length ? (
                  <div className="fueltable">
                    <table>
                      <thead>
                        <tr><th>날짜</th>{fuelCols.map((t) => <th key={t} className={t === s.car.fuelType ? 'is-cur' : ''}>{t}</th>)}<th aria-label="삭제" /></tr>
                      </thead>
                      <tbody>
                        {fuelList.map((r) => (
                          <tr key={r.date} className={r.date === s.car.baseDate ? 'is-base' : ''}>
                            <td>
                              <button type="button" className="linkbtn" title="이 날짜를 유가 기준일로" onClick={() => pickFuelDate(r.date)}>{r.date.slice(2).replace(/-/g, '.')}</button>
                              {r.region ? <span className="fueltable__reg">{r.region}</span> : null}
                            </td>
                            {fuelCols.map((t) => <td key={t} className={'num' + (t === s.car.fuelType ? ' is-cur' : '')}>{Number(r.p[t]) > 0 ? price2(r.p[t]) : '-'}</td>)}
                            <td><button type="button" className="linkbtn linkbtn--x" title="이 날짜 삭제" onClick={() => updFuelLog((log) => delFuelDate(log, r.date))}>×</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="help">아직 저장된 유가가 없습니다. 오피넷 캡처를 붙여넣거나 유가를 직접 입력하면 날짜별로 쌓입니다.</div>
                )}
                {s.opt && s.opt.fuelRegion ? (
                  <div className="help">지역별 표는 <b>{s.opt.fuelRegion}</b> 행을 씁니다. <button type="button" className="linkbtn" onClick={() => setOpt('fuelRegion', '')}>지역 다시 고르기</button></div>
                ) : null}
              </div>
            </Card>
          ) : null}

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
      {ratesOpen ? (
        <Modal title="기준단가표" sub="자동 입력에 쓰이는 기본값 · 이 컴퓨터에만 저장 · 고치면 바로 저장됩니다" onClose={closeRates}
          right={<button className="btn btn--sm btn--ghost" onClick={restoreRates}>초기값 복원</button>}>
          <div className="grid">
            <Field label="km당 단가" span={4}>
              <Money value={num(rates.unitRate)} onChange={(v) => patchRates({ unitRate: num(v) })} unit="원/km" />
            </Field>
            <Field label="일비 단가" span={4}>
              <Money value={num(rates.daily)} onChange={(v) => patchRates({ daily: num(v) })} />
            </Field>

            <div className="c12">
              <div className="subhead">유종별 유가</div>
              <p className="ratenote">
                출장마다 쓰는 유가는 <b>날짜별 유가</b>(오피넷 캡처)에서 기준일 값으로 자동 입력됩니다. 여기 값은 그날 값이 없을 때 대신 들어가는 기본값입니다.
                값을 고치면 확인일이 <b>오늘({today()})</b>이 되고, 날짜별 유가에 더 최근 값이 생기면 그 값으로 자동으로 바뀝니다.
              </p>
            </div>
            {FUEL_TYPES.map((f) => (
              <Field key={f} label={f} span={4} hint={fuelRateNote(rates, f)}>
                <Price value={num(rates.fuel[f].v)} onChange={(v) => setFuelRate(f, v)} unit={fuelUnits(f).price} />
              </Field>
            ))}

            <div className="c12"><div className="subhead">차종별 연비</div></div>
            {CAR_TYPES.map((k) => (
              <Field key={k} label={k} span={4}
                hint={rates.car[k].src === 'user' ? '직접 수정' : '참고 기본값'}>
                <Price value={num(rates.car[k].eff)} onChange={(v) => setEffRate(k, v)} unit={fuelUnits(rates.car[k].fuel).eff} />
              </Field>
            ))}

            {Object.keys(routes).length ? (
              <div className="c12">
                <div className="subhead">저장된 경로 거리 · {Object.keys(routes).length}건</div>
                <div className="rows">
                  {Object.keys(routes).map((k) => (
                    <div className="row" key={k} style={{ gridTemplateColumns: '1fr 90px 32px' }}>
                      <span style={{ fontSize: 13 }}>{k}</span>
                      <span className="kv__v" style={{ textAlign: 'right' }}>{routes[k]} km</span>
                      <button className="row__del" title="이 경로 삭제" onClick={() => setRoutes(deleteRoute(k))}>×</button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}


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

const LV = { err: { t: '필수', c: 'err' }, warn: { t: '확인', c: 'warn' }, info: { t: '참고', c: 'info' } }

function CheckCard({ checks, chk, onGo }) {
  const NAMES = ['기본정보', '출장정보', '교통 · 운임', '여비 항목', '증빙 첨부', '출장보고서', '문서 생성']
  return (
    <Card title="제출 전 점검" sub={chk.err ? '필수 ' + chk.err + ' · 확인 ' + chk.warn + ' · 참고 ' + chk.info : '문서를 만들기 전 마지막 확인'}>
      {checks.length ? (
        <div className="checklist">
          {checks.map((x, i) => (
            <div className={'checkrow checkrow--' + LV[x.level].c} key={i}>
              <span className="checkrow__lv">{LV[x.level].t}</span>
              <span className="checkrow__msg">{x.msg}</span>
              <button type="button" className="btn btn--sm btn--ghost" onClick={() => onGo(x.step)}>{NAMES[x.step]} →</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty"><strong>점검할 항목이 없습니다</strong><span>빠진 값이나 어긋난 값이 발견되지 않았습니다.</span></div>
      )}
      <Note kind={chk.err ? 'warn' : 'accent'}>
        {chk.err
          ? '필수 항목이 비어 있으면 양식 칸이 빈 채로 나옵니다. 고친 뒤 다시 확인하세요.'
          : '필수 항목은 모두 채워졌습니다. 생성 후 한글에서 열어 모양을 한 번 확인한 뒤 제출하세요.'}
      </Note>
    </Card>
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
