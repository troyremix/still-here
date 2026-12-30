import { useEffect, useRef, useState } from 'react'
import { ArchiveRestore, Check, ChevronRight, Download, FileArchive, Share, Volume2 } from 'lucide-react'
import { version } from '../package.json'
import { type Collection, dateText, db, failure } from './model'
import { Busy, ErrorLine, Picture, Sheet, useObjectURL } from './ui'
import { getSound } from './cameraFeedback'
import { download, shareSupported, single, diptych } from './exports'
import { label, placeName, usePhotos, type Photo } from './photos'
import { Segments } from './Gallery'

function FileActions({ file, backup, done }: { file: File; backup?: boolean; done?: () => void }) {
  const [error, setError] = useState('')
  return (
    <>
      <div className="file-actions">
        {shareSupported(file) && (
          <button
            className="porcelain"
            onClick={async () => {
              try {
                setError('')
                await navigator.share({ files: [file] })
                done?.()
              } catch (e) {
                if ((e as Error).name !== 'AbortError') setError('系统分享未完成，请尝试下载。')
              }
            }}
          >
            <Share />
            系统分享
          </button>
        )}
        <button
          className="porcelain"
          onClick={() => {
            try {
              setError('')
              download(file)
              done?.()
            } catch {
              setError('请检查浏览器下载权限。')
            }
          }}
        >
          <Download />
          {backup ? '下载备份' : '下载图片'}
        </button>
      </div>
      <ErrorLine error={error} />
    </>
  )
}

export function ExportSheet({ photo, other, close }: { photo: Photo; other?: Photo; close: () => void }) {
  const [mode, setMode] = useState<'original' | 'render'>('render')
  const [dates, showDates] = useState(true)
  const [caption, write] = useState('')
  const [error, report] = useState('')
  const [ready, setReady] = useState<File>()
  const url = useObjectURL(ready)
  useEffect(() => {
    let current = true
    setReady(undefined)
    report('')
    const timer = setTimeout(
      () => {
        const task = other
          ? diptych([photo, other], caption.trim(), dates)
          : single(photo.group.book, photo.frame, mode === 'original')
        task
          .then((file) => {
            if (current) setReady(file)
          })
          .catch((err) => {
            if (current) report(failure(err))
          })
      },
      other ? 180 : 0,
    )
    return () => {
      clearTimeout(timer)
      current = false
    }
  }, [photo, other, mode, dates, caption])
  return (
    <Sheet title={other ? '导出对比图' : '导出照片'} className="send-sheet" close={close}>
      <div className="export-preview">
        {error ? (
          <ErrorLine error={error} />
        ) : ready && url ? (
          <img src={url} alt="导出预览" />
        ) : (
          <Busy label="正在准备图片…" />
        )}
      </div>
      {other ? (
        <>
          <label className="edit-field">
            <input
              aria-label="对比图题字"
              placeholder="写一句话（可选）"
              value={caption}
              maxLength={36}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <button className="action" aria-pressed={dates} onClick={() => showDates(!dates)}>
            显示日期与间隔{dates && <Check />}
          </button>
        </>
      ) : (
        <>
          <Segments
            name="导出版本"
            items={[
              ['render', '成片'],
              ['original', '原片'],
            ]}
            value={mode}
            choose={setMode}
          />
          <p>
            {mode === 'original'
              ? '原片保留完整画面及拍摄信息，可能包含位置。'
              : '按当前构图导出 JPEG，不含残影。'}
          </p>
        </>
      )}
      {ready && <FileActions file={ready} />}
    </Sheet>
  )
}

function Backup({ group }: { group: Collection }) {
  const [status, setStatus] = useState('准备备份…')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [ready, setReady] = useState<File>()
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    import('./backup')
      .then(({ makeArchive }) =>
        makeArchive(
          group,
          (n, total) => {
            if (!signal.aborted) setStatus('打包原片 ' + n + ' / ' + total)
          },
          signal,
        ),
      )
      .then((f) => {
        if (!signal.aborted) setReady(f)
      })
      .catch((e) => {
        if (!signal.aborted) setError(failure(e))
      })
    return () => controller.abort()
  }, [group])
  return (
    <>
      <div className="backup-summary">
        <Picture frame={group.frames.at(-1)!} look={group.book.look} small />
        <div>
          {placeName(group) || dateText(group.frames[0].at)}
          <small>
            {group.frames.length} 张 · 含原片、时间和笔记
            {ready ? ' · ' + (ready.size / 1048576).toFixed(1) + ' MB' : ''}
          </small>
        </div>
      </div>
      {!ready && !error && <Busy label={status} />}
      {ready && (
        <FileActions
          file={ready}
          backup
          done={() => {
            setSent(true)
            void db.books
              .where('id')
              .equals(group.book.id)
              .and((b) => b.updated === group.book.updated)
              .modify({ exportedAt: Date.now(), unexported: 0 })
              .catch(() => setError('无法记录导出时间。'))
          }}
        />
      )}
      <ErrorLine error={error} />
      <p>{sent ? '请在「文件」中确认备份已保存。' : '备份可能含拍摄位置。请把 ZIP 存到安全的位置。'}</p>
    </>
  )
}

function Restore({ lock }: { lock: (busy: boolean) => void }) {
  const app = usePhotos()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [progress, setProgress] = useState('')
  const [error, report] = useState('')
  async function start() {
    if (!file || progress) return
    lock(true)
    setProgress('正在检查文件…')
    report('')
    try {
      const { restore } = await import('./backup')
      const book = await restore(file, (n, total) => setProgress('恢复照片 ' + n + ' / ' + total))
      const frames = await db.frames.where('bookId').equals(book.id).sortBy('at')
      app.view({ group: { book, frames }, frame: frames.at(-1)! }, frames.length > 1)
      app.toast('已恢复 ' + frames.length + ' 张照片')
    } catch (e) {
      report(failure(e))
    } finally {
      lock(false)
      setProgress('')
    }
  }
  return (
    <>
      <input
        hidden
        type="file"
        accept=".zip,application/zip"
        ref={input}
        onChange={(e) => {
          setFile(e.target.files?.[0])
          e.target.value = ''
          report('')
        }}
      />
      <p>选择「照旧」导出的 ZIP 文件。恢复的照片会单独保存，已有照片保持不变。</p>
      {file && (
        <div className="chosen-file">
          <FileArchive />
          {file.name}
        </div>
      )}
      <ErrorLine error={error} />
      {progress ? (
        <Busy label={progress} />
      ) : (
        <div className="file-actions">
          <button className="porcelain" onClick={() => input.current?.click()}>
            {file ? '重新选择' : '选择备份文件'}
          </button>
          {file && (
            <button className="porcelain" onClick={start}>
              确认恢复
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Storage({ initial, close }: { initial?: Collection; close: () => void }) {
  const app = usePhotos()
  const [group, setGroup] = useState(initial)
  const [step, setStep] = useState<'settings' | 'choose' | 'backup' | 'restore'>(
    initial ? 'backup' : 'settings',
  )
  const [locked, lock] = useState(false)
  const [offline, ready] = useState(false)
  const [sound, setSound] = useState(getSound)
  const [error, report] = useState('')
  useEffect(() => {
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker.ready.then(() => ready(true)).catch(() => {})
  }, [])
  const title = {
    settings: '存储与备份',
    restore: '从备份恢复',
    choose: '选择要备份的照片',
    backup: '导出备份',
  }[step]
  const back = () => {
    if (initial || step === 'settings') close()
    else setStep(step === 'backup' ? 'choose' : 'settings')
  }
  return (
    <Sheet key={step} title={title} className="storage-sheet" locked={locked} close={back}>
      {step === 'settings' && (
        <>
          <div className="storage-stats">
            <strong>{app.all.length + app.archived.length} 张照片</strong>
            <small>{offline ? '离线资源已就绪' : '正在准备离线资源'}</small>
          </div>
          <p>照片只在本机保存。Safari 和主屏幕 App 的照片可能分开存放。清除网站数据或更换入口前请先备份。</p>
          <button className="action" onClick={() => setStep('choose')} disabled={!app.items.length}>
            <FileArchive />
            导出备份
            <ChevronRight />
          </button>
          <button className="action" onClick={() => setStep('restore')}>
            <ArchiveRestore />
            从备份恢复
            <ChevronRight />
          </button>
          <button
            className="action"
            aria-pressed={sound}
            onClick={() => {
              try {
                localStorage.setItem('shutter-sound', sound ? '0' : '1')
                setSound(!sound)
              } catch {
                report('当前浏览器无法保存设置')
              }
            }}
          >
            <Volume2 />
            快门声<span>{sound ? '开' : '关'}</span>
          </button>
          <ErrorLine error={error} />
          <div className="attribution">STILL HERE　v{version}</div>
        </>
      )}
      {step === 'choose' && (
        <>
          <p>同一机位的照片会一起备份。每次导出一个 ZIP。</p>
          {app.items.map((c) => (
            <button
              key={c.book.id}
              className="action backup-summary"
              onClick={() => {
                setGroup(c)
                setStep('backup')
              }}
            >
              <Picture frame={c.frames.at(-1)!} look={c.book.look} hold small />
              <div>
                {placeName(c) || label(c.frames[0])}
                <small>
                  {c.frames.length} 张{c.book.archived ? ' · 已归档' : ''}
                </small>
              </div>
              <ChevronRight />
            </button>
          ))}
        </>
      )}
      {step === 'restore' && <Restore lock={lock} />}
      {step === 'backup' && group && <Backup group={group} />}
    </Sheet>
  )
}
