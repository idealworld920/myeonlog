import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react'
import companiesSeed from './data/companies.json'
import interviewsSeed from './data/interviews.json'
import studentsSeed from './data/students.json'
import projectsSeed from './data/projects.json'
import { FB_ENABLED, auth, db, storage } from './firebase'

const KEY = 'myeonlog.v1'
const Ctx = createContext(null)

function load() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null } catch { return null }
}
function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* ignore */ }
}

const defaults = () => ({
  user: null,
  theme: 'light',
  fontSize: 'normal',
  alerts: { newPosting: true, dueSoon: true, weekly: false },
  students: studentsSeed,
  interviews: interviewsSeed,
  projects: projectsSeed,
  questions: [],
  memos: {},
  ready: !FB_ENABLED,
  synced: !FB_ENABLED,
  loadError: '',
})

const ORG = 'OO직업전문학교'
export const TEST_EMAIL = 'test@myeonlog.app'
const TEST_PW = 'Myeonlog!2026'
export const isTestUser = (u) => u?.email === TEST_EMAIL
const nameFromEmail = (email = '') => (email === TEST_EMAIL ? '테스트 담당자' : email.split('@')[0] === 'hojun' ? '이호준' : email.split('@')[0])
const ERR = {
  'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요',
  'auth/wrong-password': '비밀번호가 맞지 않아요',
  'auth/user-not-found': '가입되지 않은 이메일이에요',
  'auth/email-already-in-use': '이미 가입된 이메일이에요',
  'auth/invalid-email': '이메일 형식을 확인해 주세요',
  'auth/weak-password': '비밀번호가 너무 짧아요',
  'auth/too-many-requests': '잠시 후 다시 시도해 주세요',
  'auth/network-request-failed': '인터넷 연결을 확인해 주세요',
  'auth/unauthorized-domain': '이 주소는 Firebase 승인 도메인에 없어요 (관리자 설정 필요)',
  'permission-denied': '권한이 없어요 — 다시 로그인해 주세요',
  'unavailable': '서버에 연결할 수 없어요 — 인터넷을 확인해 주세요',
  'storage/unauthorized': '파일 저장소 권한이 없어요 (Storage 규칙 확인)',
  'storage/unknown': '파일 저장소가 아직 켜져 있지 않아요 (Firebase Storage 활성화 필요)',
  'storage/retry-limit-exceeded': '네트워크가 불안정해서 업로드를 멈췄어요 — 다시 시도해 주세요',
  'storage/canceled': '업로드를 취소했어요',
  'storage/quota-exceeded': '저장 용량이 가득 찼어요',
}
export const errMsg = (e) => ERR[e?.code] || `오류: ${e?.code || e?.message || e}`
export const fmtSize = (b = 0) => b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' KB' : b + ' B'
export const today = () => new Date().toISOString().slice(0, 10).replaceAll('-', '.')

export function StoreProvider({ children }) {
  const [state, setState] = useState(() => { const l = load() || {}; return { ...defaults(), ...l, questions: l.questions || [], ready: !FB_ENABLED, synced: !FB_ENABLED, loadError: '', ...(FB_ENABLED ? { user: null } : {}) } })
  const [toast, setToast] = useState('')
  const fbRef = useRef(null) // lazily loaded firebase modules

  useEffect(() => { save({ ...state, ready: undefined, synced: undefined, loadError: undefined }) }, [state])
  useEffect(() => {
    const t = state.theme === 'system'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : state.theme
    document.documentElement.dataset.theme = t
    document.body.classList.toggle('fs-small', state.fontSize === 'small')
    document.body.classList.toggle('fs-large', state.fontSize === 'large')
  }, [state.theme, state.fontSize])

  const notify = useCallback((msg) => { setToast(msg); setTimeout(() => setToast(''), 2600) }, [])
  const patch = useCallback((fn) => setState((s) => ({ ...s, ...fn(s) })), [])

  // ---------- Firebase: auth + realtime sync ----------
  useEffect(() => {
    if (!FB_ENABLED) return
    let unsubs = []
    let cancelled = false
    // 12초 안에 로그인 상태조차 확인되지 않으면 오류 화면 (무한 "불러오는 중" 방지)
    const watchdog = setTimeout(() => patch((s) => s.ready ? {} : ({ ready: true, loadError: 'Firebase 연결이 늦어지고 있어요. 인터넷 연결이나 광고 차단 확장 프로그램을 확인한 뒤 다시 시도해 주세요.' })), 12000)
    ;(async () => {
      let A, F
      try { [A, F] = await Promise.all([import('firebase/auth'), import('firebase/firestore')]) }
      catch (e) { patch(() => ({ ready: true, loadError: '앱 구성요소를 내려받지 못했어요. 새로고침(Ctrl+Shift+R) 해주세요. ' + (e?.message || '') })); return }
      if (cancelled) return
      fbRef.current = { A, F }
      unsubs.push(A.onAuthStateChanged(auth, async (u) => {
        clearTimeout(watchdog)
        unsubs.slice(1).forEach((f) => f()); unsubs = unsubs.slice(0, 1)
        if (!u) { patch(() => ({ user: null, ready: true, synced: false, loadError: '' })); return }
        // 로그인 확인 즉시 화면 진입. 데이터는 도착하는 대로 채움 (캐시가 있으면 바로 보임)
        patch(() => ({ user: { uid: u.uid, name: u.displayName || nameFromEmail(u.email), email: u.email, org: ORG }, ready: true, loadError: '' }))
        // 첫 실행이면 시드 데이터를 Firestore에 올림 (실패해도 앱은 계속 동작)
        try {
          const meta = await F.getDoc(F.doc(db, 'meta', 'seed'))
          if (!meta.exists()) {
            const chunks = (arr, n = 400) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n))
            for (const [col, rows] of [['students', studentsSeed], ['interviews', interviewsSeed], ['projects', projectsSeed]]) {
              for (const ch of chunks(rows)) { const b = F.writeBatch(db); ch.forEach((r) => b.set(F.doc(db, col, r.id), r)); await b.commit() }
            }
            await F.setDoc(F.doc(db, 'meta', 'seed'), { at: new Date().toISOString(), by: u.email })
          }
        } catch (e) { notify('초기 데이터 확인 실패: ' + errMsg(e)) }
        if (cancelled) return
        const listen = (col, key, order) => unsubs.push(F.onSnapshot(F.collection(db, col), (snap) => {
          const rows = snap.docs.map((d) => d.data())
          if (order) rows.sort(order)
          patch((s) => ({ [key]: rows.length || key === 'questions' ? rows : s[key], synced: true }))
        }, (e) => patch(() => ({ loadError: '', synced: false, lastSyncError: errMsg(e) }))))
        listen('students', 'students', (a, b) => a.name.localeCompare(b.name, 'ko'))
        listen('interviews', 'interviews', (a, b) => (b.when || '').localeCompare(a.when || ''))
        listen('projects', 'projects')
        listen('questions', 'questions', (a, b) => (b.at || '').localeCompare(a.at || ''))
        unsubs.push(F.onSnapshot(F.collection(db, 'memos'), (snap) => {
          const memos = {}; snap.docs.forEach((d) => { memos[d.id] = d.data().text })
          patch(() => ({ memos }))
        }, () => {}))
      }, (e) => patch(() => ({ ready: true, loadError: '로그인 상태를 확인하지 못했어요: ' + errMsg(e) }))))
    })()
    return () => { cancelled = true; clearTimeout(watchdog); unsubs.forEach((f) => f()) }
  }, [patch, notify])

  const fbSet = useCallback(async (col, id, data) => {
    if (!FB_ENABLED || !fbRef.current) return
    const { F } = fbRef.current
    try { await F.setDoc(F.doc(db, col, id), data, { merge: true }) } catch (e) { notify('저장 실패: ' + errMsg(e)) }
  }, [notify])
  const fbDel = useCallback(async (col, id) => {
    if (!FB_ENABLED || !fbRef.current) return
    const { F } = fbRef.current
    try { await F.deleteDoc(F.doc(db, col, id)) } catch (e) { notify('삭제 실패: ' + errMsg(e)) }
  }, [notify])

  /** 대용량도 끊김 없이 올리는 재개형 업로드. onProgress(0~100, bytes, total). 반환: {url,name,size,type,path} */
  const uploadFile = useCallback((path, file, onProgress) => {
    if (!FB_ENABLED) {
      return new Promise((res) => { let p = 0; const t = setInterval(() => { p = Math.min(100, p + 20); onProgress?.(p, file.size * p / 100, file.size); if (p >= 100) { clearInterval(t); res({ url: URL.createObjectURL(file), name: file.name, size: file.size, type: file.type, path, local: true }) } }, 120) })
    }
    return new Promise((res, rej) => {
      import('firebase/storage').then((S) => {
        const safe = file.name.replace(/[^\w.\-가-힣 ]+/g, '_')
        const ref = S.ref(storage, `${path}/${Date.now()}_${safe}`)
        const task = S.uploadBytesResumable(ref, file, { contentType: file.type || 'application/octet-stream', customMetadata: { by: auth.currentUser?.email || '' } })
        task.on('state_changed',
          (snap) => onProgress?.(Math.round(snap.bytesTransferred / snap.totalBytes * 100), snap.bytesTransferred, snap.totalBytes),
          (e) => rej(e),
          () => S.getDownloadURL(ref).then((url) => res({ url, name: file.name, size: file.size, type: file.type, path: ref.fullPath })).catch(rej))
      }).catch(rej)
    })
  }, [])

  const api = useMemo(() => ({
    state, patch, notify,
    fbEnabled: FB_ENABLED,
    companies: companiesSeed,
    uploadFile,
    retry: () => window.location.reload(),
    login: async (email, pw) => {
      if (!FB_ENABLED) { patch(() => ({ user: { name: nameFromEmail(email), email, org: ORG } })); return true }
      try { await fbRef.current.A.signInWithEmailAndPassword(auth, email, pw); return true } catch (e) { notify(errMsg(e)); return false }
    },
    /** 가입 없이 둘러보는 공용 테스트 계정. 계정이 아직 없으면 자동으로 만든다. */
    testLogin: async () => {
      if (!FB_ENABLED) { patch(() => ({ user: { name: '테스트 담당자', email: TEST_EMAIL, org: ORG } })); return true }
      const { A } = fbRef.current || {}
      if (!A) { notify('잠시 후 다시 눌러주세요'); return false }
      try { await A.signInWithEmailAndPassword(auth, TEST_EMAIL, TEST_PW); return true }
      catch (e) {
        if (e.code === 'auth/user-not-found' || e.code === 'auth/invalid-credential') {
          try { const cred = await A.createUserWithEmailAndPassword(auth, TEST_EMAIL, TEST_PW); await A.updateProfile(cred.user, { displayName: '테스트 담당자' }); return true }
          catch (e2) { notify(e2.code === 'auth/email-already-in-use' ? '테스트 계정 비밀번호가 바뀐 것 같아요 — 관리자에게 문의' : errMsg(e2)); return false }
        }
        notify(errMsg(e)); return false
      }
    },
    signup: async (name, email, pw) => {
      if (!FB_ENABLED) { patch(() => ({ user: { name, email, org: ORG } })); return true }
      try {
        const { A } = fbRef.current
        const cred = await A.createUserWithEmailAndPassword(auth, email, pw)
        await A.updateProfile(cred.user, { displayName: name })
        patch((s) => ({ user: { ...(s.user || {}), name } }))
        return true
      } catch (e) { notify(errMsg(e)); return false }
    },
    resetPassword: async (email) => {
      if (!FB_ENABLED) { notify('프로토타입(로컬 모드)에서는 비밀번호가 없어요'); return }
      try { await fbRef.current.A.sendPasswordResetEmail(auth, email); notify('재설정 메일을 보냈어요') } catch (e) { notify(errMsg(e)) }
    },
    changePassword: async (pw) => {
      if (!FB_ENABLED) { notify('프로토타입(로컬 모드)에서는 비밀번호가 없어요'); return false }
      try { await fbRef.current.A.updatePassword(auth.currentUser, pw); notify('비밀번호를 바꿨어요'); return true }
      catch (e) { notify(e.code === 'auth/requires-recent-login' ? '보안을 위해 다시 로그인한 뒤 바꿔 주세요' : errMsg(e)); return false }
    },
    logout: async () => { if (FB_ENABLED && fbRef.current) await fbRef.current.A.signOut(auth); patch(() => ({ user: null })) },
    deleteAccount: async () => {
      if (FB_ENABLED) { try { await fbRef.current.A.deleteUser(auth.currentUser) } catch (e) { notify(e.code === 'auth/requires-recent-login' ? '보안을 위해 다시 로그인한 뒤 탈퇴해 주세요' : errMsg(e)); return false } }
      localStorage.removeItem(KEY); setState(defaults()); return true
    },
    setStudentStatus: (id, status) => {
      patch((s) => ({ students: s.students.map((x) => x.id === id ? { ...x, status } : x) }))
      fbSet('students', id, { status })
    },
    addResume: (sid, file) => {
      let next
      patch((s) => ({ students: s.students.map((x) => { if (x.id !== sid) return x; next = [file, ...(x.resumes || [])]; return { ...x, resumes: next } }) }))
      if (next) fbSet('students', sid, { resumes: next })
    },
    setInterview: (id, data) => {
      patch((s) => ({ interviews: s.interviews.map((x) => x.id === id ? { ...x, ...data } : x) }))
      fbSet('interviews', id, data)
    },
    addQuestion: (id, q) => {
      let next
      patch((s) => ({ interviews: s.interviews.map((x) => { if (x.id !== id) return x; next = [...(x.questions || []), q]; return { ...x, questions: next } }) }))
      if (next) fbSet('interviews', id, { questions: next })
    },
    addProject: (p) => { patch((s) => ({ projects: [p, ...s.projects] })); fbSet('projects', p.id, p) },
    setProject: (pid, data) => { patch((s) => ({ projects: s.projects.map((p) => p.id === pid ? { ...p, ...data } : p) })); fbSet('projects', pid, data) },
    addAsset: (pid, kind, item) => {
      let next
      patch((s) => ({ projects: s.projects.map((p) => { if (p.id !== pid) return p; next = [item, ...(p[kind] || [])]; return { ...p, [kind]: next } }) }))
      if (next) fbSet('projects', pid, { [kind]: next })
    },
    addSheet: (q) => { patch((s) => ({ questions: [q, ...s.questions] })); fbSet('questions', q.id, q) },
    setSheet: (id, data) => { patch((s) => ({ questions: s.questions.map((x) => x.id === id ? { ...x, ...data } : x) })); fbSet('questions', id, data) },
    removeSheet: (id) => { patch((s) => ({ questions: s.questions.filter((x) => x.id !== id) })); fbDel('questions', id) },
    setMemo: (key, text) => { patch((s) => ({ memos: { ...s.memos, [key]: text } })); fbSet('memos', key, { text }) },
    reset: () => { localStorage.removeItem(KEY); setState(defaults()) },
  }), [state, patch, notify, fbSet, fbDel, uploadFile])

  return (
    <Ctx.Provider value={api}>
      {children}
      {toast && <div className="toast">{toast}</div>}
    </Ctx.Provider>
  )
}
export const useStore = () => useContext(Ctx)

export const resultBadge = (r) => ({
  '합격': 'b-green', '최종합격': 'b-green', '불합격': 'b-gray', '서류탈락': 'b-amber', '취소': 'b-gray', '대기': 'b-sky', '예정': 'b-sky',
}[r] || 'b-gray')
export const initial = (name = '') => name.trim().charAt(0) || '?'
