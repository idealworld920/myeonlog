import { useRef, useState } from 'react'
import { useStore, fmtSize, errMsg } from './store'

/** 파일 선택 → 재개형 업로드 → onDone({url,name,size,type,path}) . 대용량(영상)도 진행률 보여주며 올림 */
export function UploadButton({ path, accept, maxMB = 1024, label = '+ 업로드', className = 'btn sm', style, onDone, multiple = false }) {
  const { uploadFile, notify, fbEnabled } = useStore()
  const inp = useRef(null)
  const [job, setJob] = useState(null) // {name, pct, done, total}
  const pick = async (files) => {
    for (const file of files) {
      if (file.size > maxMB * 1e6) { notify(`${file.name}: ${maxMB}MB까지 올릴 수 있어요 (현재 ${fmtSize(file.size)})`); continue }
      setJob({ name: file.name, pct: 0, done: 0, total: file.size })
      const started = Date.now()
      try {
        const r = await uploadFile(path, file, (pct, done, total) => setJob({ name: file.name, pct, done, total, rate: done / Math.max(1, (Date.now() - started) / 1000) }))
        onDone?.({ ...r, date: new Date().toISOString().slice(0, 10).replaceAll('-', '.') })
        notify(fbEnabled ? '업로드 완료' : '업로드 완료 (로컬 모드: 이 브라우저에만 보관)')
      } catch (e) { notify('업로드 실패: ' + errMsg(e)) }
    }
    setJob(null); if (inp.current) inp.current.value = ''
  }
  return (
    <>
      <button type="button" className={className} style={style} disabled={!!job} onClick={() => inp.current?.click()}>{job ? `${job.pct}%` : label}</button>
      <input ref={inp} type="file" accept={accept} multiple={multiple} style={{ display: 'none' }} onChange={(e) => pick([...e.target.files])} />
      {job && <UploadToast job={job} />}
    </>
  )
}

export function UploadToast({ job }) {
  return (
    <div className="toast" style={{ bottom: 96, maxWidth: 'min(92vw, 420px)', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 'calc(13px * var(--fs))' }}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{job.name}</span><b>{job.pct}%</b></div>
      <div className="progress" style={{ background: 'rgba(255,255,255,.25)' }}><i style={{ width: job.pct + '%', background: '#fff' }} /></div>
      <div style={{ fontSize: 'calc(11px * var(--fs))', opacity: .85 }}>{fmtSize(job.done)} / {fmtSize(job.total)}{job.rate ? ` · ${fmtSize(job.rate)}/s` : ''} · 창을 닫지 마세요</div>
    </div>
  )
}

/** 드래그&드롭 영역 (PC) + 클릭 선택 */
export function DropZone({ path, accept, maxMB = 1024, onDone, hint }) {
  const { uploadFile, notify, fbEnabled } = useStore()
  const inp = useRef(null)
  const [over, setOver] = useState(false)
  const [job, setJob] = useState(null)
  const run = async (files) => {
    for (const file of files) {
      if (file.size > maxMB * 1e6) { notify(`${file.name}: ${maxMB}MB까지 올릴 수 있어요`); continue }
      setJob({ name: file.name, pct: 0, done: 0, total: file.size })
      const started = Date.now()
      try {
        const r = await uploadFile(path, file, (pct, done, total) => setJob({ name: file.name, pct, done, total, rate: done / Math.max(1, (Date.now() - started) / 1000) }))
        onDone?.({ ...r, date: new Date().toISOString().slice(0, 10).replaceAll('-', '.') })
        notify(fbEnabled ? '업로드 완료' : '업로드 완료 (로컬 모드)')
      } catch (e) { notify('업로드 실패: ' + errMsg(e)) }
    }
    setJob(null); if (inp.current) inp.current.value = ''
  }
  return (
    <>
      <div className={'dropzone' + (over ? ' over' : '')} onClick={() => inp.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); run([...e.dataTransfer.files]) }}>
        {job ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><div>{job.name} · {job.pct}%</div><div className="progress"><i style={{ width: job.pct + '%' }} /></div><div style={{ fontSize: 'calc(11px * var(--fs))' }}>{fmtSize(job.done)} / {fmtSize(job.total)}</div></div>
          : <><div style={{ fontWeight: 600, color: 'var(--ink)' }}>파일을 끌어다 놓거나 눌러서 선택</div><div style={{ marginTop: 4 }}>{hint || `최대 ${maxMB >= 1000 ? (maxMB / 1000) + 'GB' : maxMB + 'MB'}`}</div></>}
      </div>
      <input ref={inp} type="file" accept={accept} multiple style={{ display: 'none' }} onChange={(e) => run([...e.target.files])} />
    </>
  )
}
