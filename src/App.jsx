import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
  DEFAULTS, loadState, saveState, clearState, compute, won, num, today,
  loadRoutes, saveRoute, lookupRoute, deleteRoute, routeKey,
  loadPeople, savePerson, deletePerson, loadPrefs, savePrefs,
  fetchDistanceKakao, fileSize,
} from './lib/calc.js'
import { downloadOne, downloadBundle, openPrintView, download } from './lib/docs.js'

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

const STEPS = [
  { id: 'basic', label: '기본정보', hint: '출장자 · 동행자' },
  { id: 'trip', label: '출장정보', hint: '일정 · 목적지' },
  { id: 'car', label: '교통 · 차량', hint: '거리 · 유류비' },
  { id: 'allow', label: '여비 항목', hint: '일비 · 식비 · 숙박' },
  { id: 'receipt', label: '증빙 첨부', hint: '영수증 파일' },
  { id: 'report', label: '출장보고서', hint: '참고자료 기반' },
  { id: 'out', label: '문서 생성', hint: 'HWPX 다운로드' },
]

const RANKS = ['장학관', '장학사', '교육연구관', '교육연구사', '사무관', '주사', '주사보', '교사', '기타']
const TRANSPORTS = ['자가용', '공용차량', '철도', '버스', '항공', '선박', '택시', '기타']

/* ============================================================
   App
   ============================================================ */

export default function App() {
  const [s, setS] = useState(loadState)
  const [step, setStep] = useState(0)
  const [theme, setTheme] = useState(() => loadPrefs().theme || 'light')
  const [routes, setRoutes] = useState(loadRoutes)
  const [people, setPeople] = useState(loadPeople)
  const [toasts, setToasts] = useState([])
  const [busy, setBusy] = useState('')
  const fileRef = useRef(null)
  const jsonRef = useRef(null)

  const c = useMemo(() => compute(s), [s])

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); savePrefs({ theme }) }, [theme])
  useEffect(() => { const t = setTimeout(() => saveState(s), 350); return () => clearTimeout(t) }, [s])

  const toast = useCallback((msg, kind) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => t.concat([{ id, msg, kind: kind || 'ok' }]))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3600)
  }, [])

  const up = useCallback((group, patch) => {
    setS((prev) => Object.assign({}, prev, { [group]: Object.assign({}, prev[group], patch) }))
  }, [])

  const set = useCallback((group, key) => (v) => up(group, { [key]: v }), [up])

  /* ---------- distance ---------- */

  const tryLookup = useCallback((origin, dest) => {
    const km = lookupRoute(origin, dest)
    if (km !== null && km > 0) {
      up('car', { distance: km })
      toast('저장된 거리 ' + km + 'km 를 불러왔습니다.')
    }
  }, [up, toast])

  async function apiDistance() {
    if (!s.car.apiKey) { toast('API 키를 입력하세요.', 'err'); return }
    if (!s.trip.origin || !s.trip.dest) { toast('출발지와 목적지를 입력하세요.', 'err'); return }
    setBusy('api')
    try {
      const r = await fetchDistanceKakao(s.car.apiKey, s.trip.origin, s.trip.dest)
      up('car', { distance: r.km, toll: r.toll || num(s.car.toll) })
      setRoutes(saveRoute(s.trip.origin, s.trip.dest, r.km) ? loadRoutes() : routes)
      toast('경로 조회 완료 · ' + r.km + 'km, 약 ' + r.minutes + '분')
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
    toast('경로 거리를 이 컴퓨터에 저장했습니다.')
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
      const fr = new FileReader()
      fr.onload = () => {
        setS((p) => Object.assign({}, p, {
          receipts: p.receipts.concat([{ name: f.name, size: f.size, type: f.type, data: fr.result }]),
        }))
        done++
        if (done === 1) toast('증빙자료를 추가했습니다. (이 컴퓨터에만 저장)')
      }
      fr.readAsDataURL(f)
    })
  }
  function delReceipt(i) {
    setS((p) => Object.assign({}, p, { receipts: p.receipts.filter((_, k) => k !== i) }))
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
        const n = await downloadBundle(s)
        toast('문서 ' + n + '종과 증빙자료를 ZIP으로 저장했습니다.')
      } else if (kind === 'print') {
        openPrintView(s)
      } else {
        const name = await downloadOne(kind, s)
        toast(name + ' 저장 완료')
      }
    } catch (e) {
      toast('생성 실패: ' + e.message, 'err')
    }
    setBusy('')
  }

  /* ---------- step completion ---------- */

  const done = {
    basic: !!(s.basic.name && s.basic.dept),
    trip: !!(s.trip.startAt && s.trip.dest),
    car: c.isCar ? num(s.car.distance) > 0 : num(s.fare.publicFare) > 0,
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
          <span className="brand__name">출장 여비정산 · 문서생성기</span>
          <span className="brand__ver">v3.0</span>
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
                  <span className="step__hint">{st.hint}</span>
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
                  <Field label="소속 기관" span={6} required>
                    <Text value={s.basic.org} onChange={set('basic', 'org')} placeholder="예) 부산광역시교육청" />
                  </Field>
                  <Field label="부서 · 팀" span={6} required>
                    <Text value={s.basic.dept} onChange={set('basic', 'dept')} placeholder="예) 체육건강과" />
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
                  <Field label="여비 구분" span={6} hint="기관 여비 규정상 등급">
                    <Select value={s.basic.grade} onChange={set('basic', 'grade')} options={['제1호', '제2호', '제3호', '해당없음']} />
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
                <Field label="출발지" span={5} required>
                  <Text value={s.trip.origin} onChange={set('trip', 'origin')}
                    placeholder="예) 부산광역시교육청" list="routeFrom" />
                </Field>
                <Field label="목적지" span={5} required hint="저장된 경로면 거리가 자동 입력됩니다.">
                  <input className="input" value={s.trip.dest} list="routeTo"
                    placeholder="예) 울산교육연수원"
                    onChange={(e) => up('trip', { dest: e.target.value })}
                    onBlur={(e) => tryLookup(s.trip.origin, e.target.value)} />
                </Field>
                <Field label="구분" span={2}>
                  <Select value={s.trip.area} onChange={set('trip', 'area')} options={['관외', '관내']} />
                </Field>
                <datalist id="routeFrom">
                  {Object.keys(routes).map((k) => <option key={k} value={k.split(' \u2192 ')[0]} />)}
                </datalist>
                <datalist id="routeTo">
                  {Object.keys(routes).map((k) => <option key={k} value={k.split(' \u2192 ')[1]} />)}
                </datalist>
                <Field label="교통수단" span={4}>
                  <Select value={s.trip.transport} onChange={set('trip', 'transport')} options={TRANSPORTS} />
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
              <Card title="거리 산정 방식" sub={s.car.useApi ? '지도 API 사용' : '외부 전송 없음'}>
                <div className="stack">
                  <div className="inline">
                    <Seg
                      value={s.car.useApi ? 'api' : 'local'}
                      onChange={(v) => up('car', { useApi: v === 'api' })}
                      options={[{ v: 'local', t: '로컬 거리표 · 직접 입력' }, { v: 'api', t: '지도 API 자동 조회' }]}
                    />
                    {s.car.useApi
                      ? <span className="badge badge--warn">외부 전송 발생</span>
                      : <span className="badge badge--ok">완전 로컬</span>}
                  </div>

                  {s.car.useApi ? (
                    <>
                      <Note kind="warn">
                        <strong>지도 API를 사용하면 출발지·목적지 문자열이 외부 지도 서비스로 전송됩니다.</strong>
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
                  ) : (
                    <Note kind="accent">
                      처음 가는 경로는 거리를 직접 입력하고 <strong>경로 거리 저장</strong>을 누르세요.
                      다음부터 같은 출발지·목적지를 입력하면 거리가 자동으로 채워집니다.
                    </Note>
                  )}

                  <div className="grid">
                    <Field label="편도 거리" span={4} required>
                      <Decimal value={s.car.distance} onChange={(v) => up('car', { distance: v })} unit="km" />
                    </Field>
                    <Field label="총 운행거리" span={4} hint={s.trip.roundTrip ? '왕복 적용' : '편도'}>
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={c.dist} />
                        <span className="inputgroup__unit">km</span>
                      </div>
                    </Field>
                    <div className="field c4">
                      <label className="label">경로 저장</label>
                      <button className="btn" onClick={keepRoute}>이 경로 거리 저장</button>
                    </div>
                  </div>
                </div>
              </Card>

              <Card title="유류비 산정" sub={s.car.mode === 'unit' ? 'km당 단가' : '연비 기준'}>
                <div className="stack">
                  <Seg
                    value={s.car.mode}
                    onChange={(v) => up('car', { mode: v })}
                    options={[{ v: 'efficiency', t: '연비 × 유가' }, { v: 'unit', t: 'km당 단가' }]}
                  />
                  <div className="grid">
                    {s.car.mode === 'unit' ? (
                      <Field label="km당 단가" span={4}>
                        <Money value={num(s.car.unitRate)} onChange={(v) => up('car', { unitRate: v })} unit="원/km" />
                      </Field>
                    ) : (
                      <>
                        <Field label="유가" span={4}>
                          <Money value={num(s.car.fuelPrice)} onChange={(v) => up('car', { fuelPrice: v })} unit="원/L" />
                        </Field>
                        <Field label="연비" span={4}>
                          <Decimal value={s.car.efficiency} onChange={(v) => up('car', { efficiency: v })} unit="km/L" />
                        </Field>
                      </>
                    )}
                    <Field label="산정 유류비" span={4}>
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={won(c.fuel)} />
                        <span className="inputgroup__unit">원</span>
                      </div>
                    </Field>
                    <Field label="통행료" span={4}>
                      <Money value={num(s.car.toll)} onChange={(v) => up('car', { toll: v })} />
                    </Field>
                    <Field label="주차료" span={4}>
                      <Money value={num(s.car.parking)} onChange={(v) => up('car', { parking: v })} />
                    </Field>
                    <Field label="운임 합계" span={4}>
                      <div className="inputgroup">
                        <input className="input input--num" readOnly value={won(c.carTotal)} />
                        <span className="inputgroup__unit">원</span>
                      </div>
                    </Field>
                  </div>
                  {!c.isCar ? (
                    <Note>
                      현재 교통수단이 <strong>{s.trip.transport}</strong> 이므로 정산에는 아래 대중교통 운임이 반영됩니다.
                      차량 항목은 운임비 산출내역 문서 작성용으로만 쓰입니다.
                    </Note>
                  ) : null}
                </div>
              </Card>

              {!c.isCar ? (
                <Card title="대중교통 운임" sub="철도 · 버스 · 항공 등">
                  <div className="grid">
                    <Field label="운임 합계" span={4}>
                      <Money value={num(s.fare.publicFare)} onChange={(v) => up('fare', { publicFare: v })} />
                    </Field>
                    <Field label="산출 메모" span={8} hint="정산서 운임 산출내역에 기재됩니다.">
                      <Text value={s.fare.fareNote} onChange={set('fare', 'fareNote')}
                        placeholder="예) KTX 부산↔서울 왕복 2매, 59,800원 × 2" />
                    </Field>
                  </div>
                </Card>
              ) : null}

              {Object.keys(routes).length ? (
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
            <Card title="여비 항목" sub="일비 · 식비 · 숙박비 · 공제">
              <div className="grid">
                <div className="c12"><div className="subhead">정액 여비</div></div>
                <Field label="일비 단가" span={4}><Money value={num(s.allow.dailyRate)} onChange={(v) => up('allow', { dailyRate: v })} /></Field>
                <Field label="일수" span={4}><Decimal value={s.allow.dailyDays} onChange={(v) => up('allow', { dailyDays: v })} unit="일" /></Field>
                <Field label="일비 합계" span={4}>
                  <div className="inputgroup"><input className="input input--num" readOnly value={won(c.daily)} /><span className="inputgroup__unit">원</span></div>
                </Field>

                <Field label="식비 단가" span={4}><Money value={num(s.allow.mealRate)} onChange={(v) => up('allow', { mealRate: v })} /></Field>
                <Field label="일수" span={4}><Decimal value={s.allow.mealDays} onChange={(v) => up('allow', { mealDays: v })} unit="일" /></Field>
                <Field label="식비 합계" span={4}>
                  <div className="inputgroup"><input className="input input--num" readOnly value={won(c.meal)} /><span className="inputgroup__unit">원</span></div>
                </Field>

                <Field label="숙박비 단가" span={4}><Money value={num(s.allow.lodgeRate)} onChange={(v) => up('allow', { lodgeRate: v })} /></Field>
                <Field label="숙박일" span={4}><Decimal value={s.allow.lodgeNights} onChange={(v) => up('allow', { lodgeNights: v })} unit="박" /></Field>
                <Field label="숙박비 합계" span={4}>
                  <div className="inputgroup"><input className="input input--num" readOnly value={won(c.lodge)} /><span className="inputgroup__unit">원</span></div>
                </Field>

                <div className="c12"><div className="subhead">기타 및 공제</div></div>
                <Field label="기타 비용" span={4}><Money value={num(s.allow.etc)} onChange={(v) => up('allow', { etc: v })} /></Field>
                <Field label="기타 비용 내역" span={8}>
                  <Text value={s.allow.etcNote} onChange={set('allow', 'etcNote')} placeholder="예) 자료 복사비, 현장 입장료" />
                </Field>
                <Field label="법인(업무)카드 사용액" span={6} hint="카드로 이미 결제한 금액은 지급액에서 공제됩니다.">
                  <Money value={num(s.allow.deductCard)} onChange={(v) => up('allow', { deductCard: v })} />
                </Field>
                <Field label="선지급액" span={6} hint="가지급 · 선지급받은 금액">
                  <Money value={num(s.allow.deductPrepaid)} onChange={(v) => up('allow', { deductPrepaid: v })} />
                </Field>
              </div>
            </Card>
          ) : null}

          {step === 4 ? (
            <Card title="증빙 자료" sub={(s.receipts || []).length + '개 첨부'}>
              <div className="stack">
                <Note kind="accent">
                  첨부한 파일은 <strong>서버로 전송되지 않습니다.</strong>
                  이 브라우저에만 보관되고, 문서 생성 시 ZIP의 <strong>증빙자료</strong> 폴더에 함께 담깁니다.
                  이미지 파일은 인쇄용 미리보기(PDF)에도 자동 삽입됩니다.
                </Note>
                <div
                  className="drop"
                  onClick={() => fileRef.current.click()}
                  onDragOver={(e) => { e.preventDefault() }}
                  onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files) }}
                >
                  <span className="drop__t">영수증 파일을 끌어다 놓거나 클릭해서 선택</span>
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
                          <span className="thumb__size">{fileSize(r.size)}</span>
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
              <Card title="참고자료" sub="보고서 작성 기반">
                <div className="stack">
                  <Note>
                    참고자료(공문, 계획서, 회의자료)의 핵심 내용을 붙여넣으면 아래 항목 작성에 활용하고,
                    출장보고서 <strong>5. 참고자료 요약</strong> 항목으로 그대로 들어갑니다.
                    파일 자체는 <strong>증빙 첨부</strong> 단계에서 함께 담을 수 있습니다.
                  </Note>
                  <div className="grid">
                    <Field label="참고자료 요약 · 발췌" span={12}>
                      <Area value={s.report.refs} onChange={set('report', 'refs')} rows={5}
                        placeholder={'예)\n- 2026 생존수영 운영 기본계획(체육건강과-1234)\n- 점검 대상: 관내 15개교, 위탁 수영장 4개소\n- 중점 확인사항: 안전요원 배치, 구조장비, 비상대응 절차'} />
                    </Field>
                  </div>
                  <div className="inline">
                    <button className="btn btn--sm" onClick={() => {
                      const names = (s.companions || []).map((x) => x.name).filter(Boolean)
                      const head = [
                        (s.trip.purpose ? '본 출장은 ' + s.trip.purpose + '을(를) 목적으로 실시하였다.' : ''),
                        (s.trip.dest ? '출장 장소는 ' + s.trip.dest + '이며, ' : '') +
                          (names.length ? '동행자는 ' + names.join(', ') + '이다.' : '단독 출장으로 진행하였다.'),
                      ].filter(Boolean).join(' ')
                      const main = (s.report.refs ? '참고자료에 제시된 사항을 중심으로 다음 내용을 확인·협의하였다.\n' + s.report.refs : '')
                      up('report', {
                        main: s.report.main || (head + (main ? '\n\n' + main : '')),
                        result: s.report.result || '점검 결과 전반적으로 계획에 따라 운영되고 있음을 확인하였다. 주요 보완 필요사항은 아래와 같다.\n- \n- ',
                        followup: s.report.followup || '1. 확인된 보완사항에 대한 조치 요청\n2. 관련 부서 공유 및 후속 점검 일정 수립',
                      })
                      toast('참고자료와 출장정보로 보고서 초안을 채웠습니다. 내용을 확인·수정하세요.')
                    }}>초안 자동 채우기</button>
                    <span className="help">외부 전송 없이 입력값만으로 문장 틀을 구성합니다.</span>
                  </div>
                </div>
              </Card>

              <Card title="보고서 본문">
                <div className="grid">
                  <Field label="2. 주요 추진 내용" span={12} required>
                    <Area value={s.report.main} onChange={set('report', 'main')} rows={6} />
                  </Field>
                  <Field label="3. 결과 및 시사점" span={12}>
                    <Area value={s.report.result} onChange={set('report', 'result')} rows={5} />
                  </Field>
                  <Field label="4. 향후 조치사항" span={12}>
                    <Area value={s.report.followup} onChange={set('report', 'followup')} rows={4} />
                  </Field>
                  <Field label="첨부 메모" span={12} hint="첨부파일 목록 뒤에 덧붙일 설명">
                    <Text value={s.report.attachNote} onChange={set('report', 'attachNote')} placeholder="예) 현장 사진 3매 별첨" />
                  </Field>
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
                      <div className="doc__desc">기본정보 · 여비 내역 · 증빙 목록 · 정산 지급액 {won(c.total)}원</div>
                    </div>
                    <button className="btn btn--sm" onClick={() => out('settlement')} disabled={busy === 'settlement'}>다운로드</button>
                  </div>
                  <div className="doc">
                    <span className="doc__ico">HWPX</span>
                    <div className="doc__body">
                      <div className="doc__name">관외출장 운임비 산출내역</div>
                      <div className="doc__desc">
                        {c.isCar
                          ? '총 ' + c.dist + 'km · 유류비 ' + won(c.fuel) + '원 · 합계 ' + won(c.carTotal) + '원'
                          : '교통수단이 차량일 때 정산에 반영됩니다. 문서는 그대로 생성 가능합니다.'}
                      </div>
                    </div>
                    <button className="btn btn--sm" onClick={() => out('fare')} disabled={busy === 'fare'}>다운로드</button>
                  </div>
                  <div className="doc">
                    <span className="doc__ico">HWPX</span>
                    <div className="doc__body">
                      <div className="doc__name">출장보고서</div>
                      <div className="doc__desc">동행자 {s.companions.length}명 · 참고자료 {s.report.refs ? '반영' : '없음'}</div>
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
                    ZIP에는 <strong>여비 정산 신청서</strong>, <strong>출장보고서</strong>
                    {c.isCar ? <>, <strong>관외출장 운임비 산출내역</strong></> : null},
                    <strong> 증빙자료 폴더</strong>, 재입력용 <strong>정산데이터.json</strong>이 들어갑니다.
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
            <div className="total__label">정산 지급액</div>
            <div className="total__value">
              {won(c.total)}<span className="total__won">원</span>
            </div>
            <div className="total__note">
              소계 {won(c.gross)}원 − 공제 {won(c.deduct)}원
            </div>
          </div>

          <Card title="내역 요약">
            <div className="kv">
              <Row k={c.isCar ? '운임 (차량)' : '운임 (' + s.trip.transport + ')'} v={c.transport} />
              {c.isCar ? <Row k="· 유류비" v={c.fuel} sub /> : null}
              {c.isCar && c.toll ? <Row k="· 통행료" v={c.toll} sub /> : null}
              {c.isCar && c.parking ? <Row k="· 주차료" v={c.parking} sub /> : null}
              <Row k="일비" v={c.daily} />
              <Row k="식비" v={c.meal} />
              <Row k="숙박비" v={c.lodge} />
              <Row k="기타" v={c.etc} />
              <div className="kv__row kv__row--sum">
                <span className="kv__k">소계</span>
                <span className="kv__v">{won(c.gross)}</span>
              </div>
              {c.deduct ? (
                <div className="kv__row kv__row--minus">
                  <span className="kv__k">공제</span>
                  <span className="kv__v">-{won(c.deduct)}</span>
                </div>
              ) : null}
            </div>
          </Card>

          <Card title="구성 비중">
            <div className="bars">
              <Bar label="운임" v={c.transport} total={c.gross} i={1} />
              <Bar label="일비" v={c.daily} total={c.gross} i={2} />
              <Bar label="식비" v={c.meal} total={c.gross} i={3} />
              <Bar label="숙박 · 기타" v={c.lodge + c.etc} total={c.gross} i={4} />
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
              <div className="kv__row"><span className="kv__k">거리 산정</span><span className="kv__v">{s.car.useApi ? 'API' : '로컬'}</span></div>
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
