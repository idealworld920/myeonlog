import { useMemo, useState } from 'react'
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore, fmtSize, today } from '../store'
import { TopBar } from '../Layout'
import { DropZone } from '../Upload'
import { Search, Doc, Building, Download, Chevron, Plus } from '../icons'

const TAGS = ['인성', '기술', '프로젝트', '근무조건', '공통']
const fileIcon = (name = '') => /\.(png|jpe?g|gif|webp)$/i.test(name) ? '🖼' : /\.(pptx?)$/i.test(name) ? '📊' : /\.(xlsx?|csv)$/i.test(name) ? '📑' : '📄'

/** 예상 질문지 목록 */
export function Questions() {
  const { state, companies } = useStore()
  const [q, setQ] = useState(''); const [tag, setTag] = useState('all')
  const cById = Object.fromEntries(companies.map((c) => [c.id, c]))
  const list = useMemo(() => state.questions.filter((x) => {
    if (tag !== 'all' && !(x.tags || []).includes(tag)) return false
    if (q) { const hay = [x.title, cById[x.companyId]?.name, x.text, ...(x.files || []).map((f) => f.name)].join(' '); if (!hay.includes(q)) return false }
    return true
  }), [state.questions, q, tag, cById])
  return (
    <div className="page">
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <div><div className="h-eyebrow">면접 준비</div><h1 className="h1">예상 질문지</h1></div>
        <Link to="/questions/new" className="btn sm" style={{ height: 40, gap: 6 }}><Plus width="16" height="16" />올리기</Link>
      </div>
      <label className="search"><Search /><input placeholder="제목 · 회사명 · 내용 검색" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="chips">{[['all', '전체'], ...TAGS.map((t) => [t, t])].map(([k, l]) => <button key={k} className={'chip' + (tag === k ? ' on' : '')} onClick={() => setTag(k)}>{l}</button>)}</div>
      <div className="sec"><span className="t">질문지</span><span className="r">{list.length}개 · 최신순</span></div>
      <div className="list" style={{ background: 'var(--yellow)' }}>
        {list.map((x) => <SheetRow key={x.id} x={x} company={cById[x.companyId]} />)}
        {list.length === 0 && <div className="empty">{state.questions.length === 0 ? '아직 올라온 질문지가 없어요 — 오른쪽 위 “올리기”로 첫 질문지를 올려보세요' : '조건에 맞는 질문지가 없어요'}</div>}
      </div>
      <div className="note">회사별 예상 질문, 공통 인성 질문, 기술 면접 체크리스트 등을 파일(PDF·한글·워드·이미지)로 올리거나 직접 적어둘 수 있어요. 회사 상세 화면에서도 그 회사 질문지가 보여요.</div>
    </div>
  )
}

export function SheetRow({ x, company }) {
  const n = (x.files || []).length
  return (
    <Link to={`/questions/${x.id}`} className="row">
      <div className="tile" style={{ background: 'var(--card-bg)' }}>{company ? <Building fill="#FEF9C3" /> : <Doc fill="#FEF9C3" />}</div>
      <div className="body">
        <div className="ttl" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.title}</div>
        <div className="sub">{company ? company.name + ' · ' : ''}{n ? `파일 ${n}개` : '텍스트'}{x.count ? ` · 질문 ${x.count}개` : ''} · {x.date} · {x.byName}</div>
      </div>
      <div className="chips" style={{ gap: 4, flexWrap: 'nowrap' }}>{(x.tags || []).slice(0, 2).map((t) => <span key={t} className="badge b-white" style={{ fontSize: 'calc(11px * var(--fs))' }}>{t}</span>)}</div>
      <Chevron className="chev" />
    </Link>
  )
}

/** 새 질문지 올리기: 제목 + 회사(선택) + 태그 + 파일 여러 개 또는 텍스트 */
export function QuestionNew() {
  const { state, companies, addSheet, notify } = useStore(); const nav = useNavigate()
  const [sp] = useSearchParams()
  const [title, setTitle] = useState('')
  const [companyQ, setCompanyQ] = useState(() => companies.find((c) => c.id === sp.get('company'))?.name || '')
  const [companyId, setCompanyId] = useState(sp.get('company') || '')
  const [tags, setTags] = useState(['공통'])
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const sugg = companyQ && !companyId ? companies.filter((c) => c.name.includes(companyQ) || c.key.includes(companyQ)).slice(0, 5) : []
  const can = title.trim() && (text.trim() || files.length)
  const id = useMemo(() => 'qs' + Date.now(), [])
  const submit = (e) => {
    e.preventDefault(); if (!can) return
    const lines = text.split('\n').map((l) => l.trim()).filter((l) => /^(\d+[.)]|[-•·Q])/.test(l) || l.endsWith('?')).length
    addSheet({ id, title: title.trim(), companyId: companyId || null, tags, text: text.trim(), files, count: lines || null, date: today(), at: new Date().toISOString(), byName: state.user?.name || '', byEmail: state.user?.email || '' })
    notify('질문지 올렸어요'); nav(`/questions/${id}`)
  }
  return (
    <div className="page">
      <TopBar title="예상 질문지 올리기" back="/questions" />
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="field"><label>제목</label><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: ㈜뉴로코어 백엔드 면접 예상 질문 (2기)" autoFocus /></div>
        <div className="field" style={{ position: 'relative' }}>
          <label>회사 (선택)</label>
          <input value={companyQ} onChange={(e) => { setCompanyQ(e.target.value); setCompanyId('') }} placeholder="회사명 입력 → 목록에서 선택. 공통 질문지면 비워두세요" className={companyId ? 'ok' : ''} />
          {sugg.length > 0 && <div className="card" style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 5, padding: 4, marginTop: 4 }}>
            {sugg.map((c) => <button type="button" key={c.id} className="row" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', minHeight: 44 }} onClick={() => { setCompanyId(c.id); setCompanyQ(c.name) }}><div className="body"><div className="ttl">{c.name}</div><div className="sub">{c.location} · {c.industry}</div></div></button>)}
          </div>}
        </div>
        <div className="field"><label>분류</label><div className="chips">{TAGS.map((t) => <button type="button" key={t} className={'chip' + (tags.includes(t) ? ' on' : '')} onClick={() => setTags((v) => v.includes(t) ? v.filter((x) => x !== t) : [...v, t])}>{t}</button>)}</div></div>
        <div className="field">
          <label>파일 ({files.length}개)</label>
          <DropZone path={`questions/${id}`} accept=".pdf,.hwp,.hwpx,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.png,.jpg,.jpeg,.zip" maxMB={200} onDone={(r) => setFiles((v) => [...v, r])} hint="PDF · 한글 · 워드 · PPT · 엑셀 · 이미지 · ZIP, 파일당 200MB, 여러 개 가능" />
          {files.length > 0 && <div className="list" style={{ background: 'var(--yellow)' }}>{files.map((f, i) => <div key={i} className="row" style={{ minHeight: 46 }}><span>{fileIcon(f.name)}</span><div className="body"><div className="ttl" style={{ fontSize: 'calc(14px * var(--fs))', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</div><div className="sub">{fmtSize(f.size)}</div></div><button type="button" className="btn sm tint" style={{ height: 30, color: 'var(--red-ink)', borderColor: '#FECACA' }} onClick={() => setFiles((v) => v.filter((_, j) => j !== i))}>빼기</button></div>)}</div>}
        </div>
        <div className="field"><label>직접 적기 (선택)</label><textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder={'한 줄에 하나씩 적으면 질문 수가 자동으로 세어져요\n1. 자기소개 1분\n2. 프로젝트에서 맡은 역할과 어려웠던 점\n3. REST와 GraphQL 차이'} /></div>
        <button className="btn" type="submit" disabled={!can} style={{ height: 54, opacity: can ? 1 : 0.5 }}>질문지 올리기</button>
      </form>
    </div>
  )
}

/** 질문지 상세: 파일 열기/내려받기, 텍스트, 수정·삭제 */
export function QuestionDetail() {
  const { id } = useParams(); const nav = useNavigate()
  const { state, companies, setSheet, removeSheet, notify } = useStore()
  const x = state.questions.find((q) => q.id === id)
  const [edit, setEdit] = useState(false); const [text, setText] = useState(x?.text || '')
  if (!x) return <div className="page"><TopBar title="질문지" back="/questions" /><div className="empty">질문지를 찾을 수 없어요</div></div>
  const c = companies.find((k) => k.id === x.companyId)
  const mine = !x.byEmail || x.byEmail === state.user?.email
  return (
    <div className="page">
      <TopBar title="예상 질문지" back="/questions" right={mine && <button className="btn sm tint" style={{ color: 'var(--red-ink)', borderColor: '#FECACA' }} onClick={() => { if (confirm('이 질문지를 삭제할까요?')) { removeSheet(x.id); nav('/questions') } }}>삭제</button>} />
      <div>
        <div className="chips" style={{ gap: 6, marginBottom: 6 }}>{(x.tags || []).map((t) => <span key={t} className="badge b-amber" style={{ fontSize: 'calc(11px * var(--fs))', fontWeight: 600 }}>{t}</span>)}</div>
        <h2 className="h2">{x.title}</h2>
        <div style={{ fontSize: 'calc(13px * var(--fs))', color: 'var(--mute)', marginTop: 4 }}>{x.date} · {x.byName} 올림{x.count ? ` · 질문 ${x.count}개` : ''}</div>
      </div>
      {c && <Link to={`/company/${c.id}`} className="row card" style={{ background: 'var(--mint)', border: 0 }}>
        <div className="tile" style={{ background: 'var(--card-bg)' }}><Building fill="#DCFCE7" /></div>
        <div className="body"><div className="ttl">{c.name}</div><div className="sub">{c.hiring ? `채용중 · 공고 ${c.postingCount}건` : '현재 공고 없음'} · {c.location}</div></div>
        <Chevron className="chev" />
      </Link>}
      {(x.files || []).length > 0 && <>
        <div className="sec"><span className="t">파일</span><span className="r">{x.files.length}개</span></div>
        <div className="list" style={{ background: 'var(--yellow)' }}>
          {x.files.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" className="row"><span style={{ fontSize: 20 }}>{fileIcon(f.name)}</span><div className="body"><div className="ttl" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</div><div className="sub">{fmtSize(f.size)}{f.local ? ' · 이 브라우저에만 보관' : ''}</div></div><Download width="18" height="18" color="var(--yellow-ink)" /></a>)}
        </div>
      </>}
      <div className="sec"><span className="t">질문 내용</span>{mine && <button className="btn sm" style={{ background: 'transparent', color: 'var(--sky-dark)', padding: 0, height: 'auto' }} onClick={() => { if (edit) { setSheet(x.id, { text }); notify('저장됨') } setEdit((v) => !v) }}>{edit ? '저장' : '수정'}</button>}</div>
      {edit ? <div className="field"><textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} /></div>
        : <div className="card" style={{ padding: 16 }}>{x.text ? <div className="sheet-text">{x.text}</div> : <div className="empty" style={{ padding: 0 }}>적어둔 내용이 없어요 — 파일을 열어보세요</div>}</div>}
      <div className="sticky-actions">
        <button className="btn ghost" style={{ flex: 1 }} onClick={() => nav('/questions')}>목록으로</button>
        {c && <button className="btn" style={{ flex: 1 }} onClick={() => nav(`/company/${c.id}`)}>회사로</button>}
      </div>
    </div>
  )
}

/** 회사 상세에 끼워 넣는 섹션 */
export function CompanySheets({ companyId }) {
  const { state } = useStore()
  const list = state.questions.filter((x) => x.companyId === companyId)
  return (
    <>
      <div className="sec"><span className="t">예상 질문지</span><Link to={`/questions/new?company=${companyId}`} className="btn sm tint" style={{ color: 'var(--yellow-ink)', borderColor: 'var(--yellow-line)' }}>+ 올리기</Link></div>
      <div className="list" style={{ background: 'var(--yellow)' }}>
        {list.map((x) => <SheetRow key={x.id} x={x} />)}
        {list.length === 0 && <div className="empty">이 회사 예상 질문지가 아직 없어요</div>}
      </div>
    </>
  )
}
