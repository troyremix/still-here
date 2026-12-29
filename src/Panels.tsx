import { useEffect, useRef, useState } from 'react'
import {
  ArchiveRestore,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  CircleHelp,
  Download,
  FileArchive,
  ImagePlus,
  LockKeyhole,
  Share,
  Smartphone,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react'
import { version } from '../package.json'
import { type Collection, db, failure } from './model'
import { download, shareSupported } from './exports'
import { Busy, ErrorLine, IconButton, Row, Sheet, StartActions, useApp, type Popup } from './ui'

const ideas = [
  ['光走过的地方', '早晨和傍晚，拍同一个房间。'],
  ['窗外的四季', '每个月，看看窗外那棵树。'],
  ['我们的餐桌', '留住每天不同的晚餐。'],
  ['慢慢长大', '每周记录一次新长出的叶子。'],
  ['离开以前', '搬家前后，再看一次熟悉的角落。'],
  ['每年此刻', '在同一个纪念日回到这里。'],
]

function Ideas() {
  const [topic, setTopic] = useState<number>()
  if (topic !== undefined)
    return (
      <>
        <div
          className="topic-img"
          style={{ backgroundPosition: (topic % 3) * 50 + '% ' + Math.floor(topic / 3) * 100 + '%' }}
        />
        <div className="topic-detail">
          <h3>{ideas[topic][0]}</h3>
          <p>{ideas[topic][1]}</p>
        </div>
        <StartActions topic={ideas[topic][0]} />
        <button className="text-btn center" onClick={() => setTopic(undefined)}>
          看看其他灵感
        </button>
      </>
    )
  return (
    <>
      <div className="ideas">
        {ideas.map(([title, desc], i) => (
          <button key={title} onClick={() => setTopic(i)}>
            <div
              className="topic-img"
              style={{ backgroundPosition: (i % 3) * 50 + '% ' + Math.floor(i / 3) * 100 + '%' }}
            />
            <h3>{title}</h3>
            <p>{desc}</p>
          </button>
        ))}
      </div>
      <p className="attribution">AI 生成样片 · 选择一个题目开始记录</p>
    </>
  )
}
export function getSound() {
  try {
    return localStorage.getItem('shutter-sound') === '1'
  } catch {
    return false
  }
}
function Settings() {
  const app = useApp()
  const [sound, setSound] = useState(getSound)
  const [installed, setInstalled] = useState(false)
  const [capacity, setCapacity] = useState(0)
  const [offline, setOffline] = useState(false)
  useEffect(() => {
    setInstalled(
      !!(navigator as Navigator & { standalone?: boolean }).standalone ||
        matchMedia('(display-mode:standalone)').matches,
    )
    navigator.storage
      ?.estimate?.()
      .then((s) => setCapacity(Math.ceil((s.usage || 0) / 1024 / 1024)))
      .catch(() => {})
    navigator.serviceWorker?.ready.then(() => setOffline(true)).catch(() => {})
  }, [])
  return (
    <>
      <div className="rows">
        <Row
          icon={<Volume2 />}
          label="快门声"
          pressed={sound}
          onClick={() => {
            try {
              localStorage.setItem('shutter-sound', sound ? '0' : '1')
              setSound(!sound)
            } catch {
              app.toast('当前浏览器不允许保存偏好')
            }
          }}
        >
          <i className={'toggle ' + (sound ? 'checked' : '')} aria-hidden />
        </Row>
        <Row icon={<CircleHelp />} label="使用说明" onClick={() => app.popup('help')} />
        <Row
          icon={<BookOpen />}
          label="我的摄影书"
          detail={'本机存储' + (capacity ? ' · 约 ' + capacity + ' MB' : '')}
          onClick={() => app.shelf()}
        />
        <Row icon={<ArchiveRestore />} label="从备份恢复" onClick={() => app.popup('restore')} />
      </div>
      <section className="settings-copy">
        <h3>
          <LockKeyhole />
          照片只保存在此浏览器
        </h3>
        <p>
          照片不会上传。清除网站数据、更换手机或系统回收空间，都可能让记录丢失。请在摄影书右上角的管理菜单中定期导出备份。
        </p>
        <h3>
          <Smartphone />
          {installed ? '主屏幕应用' : '添加到主屏幕'}
        </h3>
        {!installed && <p>在 iPhone 的 Safari 中点「分享」→「添加到主屏幕」，选择作为网页 App 打开。</p>}
        <p>Safari 和独立应用的照片分开保存。换入口前先把备份存入「文件」，然后在新入口恢复。</p>
        <h3>
          <WifiOff />
          {offline ? '离线资源已就绪' : '离线使用'}
        </h3>
        <p>
          {offline
            ? '可以在本设备上离线拍摄、回看和导出。'
            : '首次访问需要联网。浏览器完成缓存后即可离线使用。'}
        </p>
      </section>
      <div className="attribution">照旧 · STILL HERE &nbsp; v{version}</div>
    </>
  )
}

function Help() {
  return (
    <div className="help-text">
      <h3>01　选一幅想再见到的画面</h3>
      <p>拍下第一张，或从相册选择已有照片。确认拍摄时间和横竖画幅。第一张保存的照片会作为固定的构图基准。</p>
      <h3>02　记住机位</h3>
      <p>
        在「机位」里选两处相隔较远的转角。按住放大，滑动校准，松手落点。可以拖动已有标记，轻点移除。记录脚下的位置和手机高度。
      </p>
      <h3>03　让残影重合</h3>
      <p>
        点「再拍一张」。先用同一镜头找回站位，按住画面查看参考照，上下滑动调残影浓度。光线差别大时试试「轮廓」。
      </p>
      <p>
        选「局部」，让白色圆心靠近十字。标记变绿后再看看前景和远处。找不到相似特征时，照着方框手动拍即可。
      </p>
      <h3>04　留一点微调的余地</h3>
      <p>
        拍完可在「对齐微调」里试用「按参考点对齐」。先看效果，随时撤销。也可以直接拖动、双指缩放或旋转。原片会保留。
      </p>
      <h3>05　翻过这些日子</h3>
      <p>拖动时间色带切换日期，按住照片回到第一天。两张照片就能做成对照页。整本影调随时能改回原色。</p>
      <h3>06　带走整本摄影书</h3>
      <p>分享作品只会导出图片。请在摄影书右上角的管理菜单里另存 ZIP 备份，里面还有原图和机位等私人信息。</p>
    </div>
  )
}

export function FileActions({
  file,
  label = '下载图片',
  onDone,
}: {
  file: File
  label?: string
  onDone?: () => void
}) {
  const [error, setError] = useState('')
  const canShare = shareSupported(file)
  return (
    <>
      <div className="actions file-actions">
        {canShare && (
          <button
            className="btn primary"
            onClick={async () => {
              setError('')
              try {
                await navigator.share({ files: [file] })
                onDone?.()
              } catch (e) {
                if ((e as Error).name !== 'AbortError') setError('系统分享未完成，请改用下载。')
              }
            }}
          >
            <Share />
            系统分享
          </button>
        )}
        <button
          className={'btn ' + (canShare ? 'secondary' : 'primary')}
          onClick={() => {
            try {
              download(file)
              onDone?.()
            } catch {
              setError('下载未完成，请检查浏览器权限。')
            }
          }}
        >
          <Download />
          {label}
        </button>
      </div>
      <ErrorLine error={error} />
    </>
  )
}

export function BackupPanel({ collection, close }: { collection: Collection; close: () => void }) {
  const [status, setStatus] = useState('准备备份…')
  const [error, setError] = useState('')
  const [ready, setReady] = useState<File>()
  const [sent, setSent] = useState(false)
  const source = useRef(collection)
  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    import('./backup')
      .then(({ makeArchive }) => {
        if (!alive) return
        return makeArchive(
          source.current,
          (n, total) => {
            if (alive) setStatus('打包原片 ' + n + ' / ' + total)
          },
          controller.signal,
        )
      })
      .then((file) => {
        if (alive) setReady(file)
      })
      .catch((e) => {
        if (alive) setError(failure(e))
      })
    return () => {
      alive = false
      controller.abort()
    }
  }, [])
  return (
    <Sheet title="备份这本摄影书" close={close}>
      <div className="storage-panel">
        <FileArchive size={46} strokeWidth={1.2} />
        <h3>{collection.book.title}</h3>
        <p>{collection.frames.length} 张照片 · 含原片、机位与笔记</p>
        {ready && <small>ZIP · {(ready.size / 1024 / 1024).toFixed(1)} MB</small>}
      </div>
      {!ready && !error && <Busy label={status} />}
      <ErrorLine error={error} />
      {ready && (
        <FileActions
          file={ready}
          label="下载备份"
          onDone={() => {
            setSent(true)
            void db.books
              .where('id')
              .equals(collection.book.id)
              .and((b) => b.updated === source.current.book.updated)
              .modify({ exportedAt: Date.now(), unexported: 0 })
              .catch(() => setError('无法记录导出时间，请检查本机空间。'))
          }}
        />
      )}
      <p className="hint">
        {sent
          ? '请到「文件」确认备份已保存，再清除数据或更换设备。'
          : '请存入「文件」或 iCloud 云盘。备份包含原片中的拍摄信息，请妥善保管。'}
      </p>
    </Sheet>
  )
}

function Restore({ lock }: { lock: (locked: boolean) => void }) {
  const app = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File>()
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  async function start() {
    if (!file || progress) return
    lock(true)
    setProgress('检查备份…')
    setError('')
    try {
      const { restore } = await import('./backup')
      const book = await restore(file, (n, total) => setProgress('恢复照片 ' + n + ' / ' + total))
      app.album(book)
      app.toast('已恢复为独立的摄影书')
    } catch (e) {
      setError(failure(e))
    } finally {
      lock(false)
      setProgress('')
    }
  }
  return (
    <>
      <div className="storage-panel">
        <ArchiveRestore size={46} strokeWidth={1.2} />
        <h3>{file?.name || '带回之前的记录'}</h3>
        <p>选择「照旧」导出的 ZIP 文件。恢复会新建一本摄影书，已有照片将保留。</p>
      </div>
      <input
        type="file"
        hidden
        accept=".zip,application/zip"
        ref={input}
        onChange={(e) => {
          setFile(e.target.files?.[0])
          e.target.value = ''
          setError('')
        }}
      />
      <ErrorLine error={error} />
      {progress ? (
        <Busy label={progress} />
      ) : (
        <div className="actions">
          <button
            className={'btn ' + (file ? 'secondary' : 'primary')}
            onClick={() => input.current?.click()}
          >
            <FileArchive />
            {file ? '重新选择' : '选择备份文件'}
          </button>
          {file && (
            <button className="btn primary" onClick={start}>
              <Check />
              确认恢复
            </button>
          )}
        </div>
      )}
    </>
  )
}

export function Panel({ name, close }: { name: Popup; close: () => void }) {
  const app = useApp()
  const [locked, lock] = useState(false)
  return (
    <Sheet
      title={
        {
          help: '如何使用照旧',
          settings: '设置',
          ideas: '摄影灵感',
          start: '新建摄影书',
          restore: '从备份恢复',
        }[name]
      }
      close={close}
      className={'panel-' + name}
      locked={locked}
      wide={name === 'ideas'}
    >
      {name === 'ideas' && <Ideas />}
      {name === 'start' && (
        <div className="rows">
          <Row icon={<Camera />} label="拍下第一张" onClick={() => app.shoot()} />
          <Row icon={<ImagePlus />} label="从相册导入" onClick={() => app.importPhoto()} />
          <Row icon={<BookOpen />} label="挑一个摄影题目" onClick={() => app.popup('ideas')} />
        </div>
      )}
      {name === 'settings' && <Settings />}
      {name === 'help' && <Help />}
      {name === 'restore' && <Restore lock={lock} />}
    </Sheet>
  )
}

export function LocalNotice({ close }: { close: () => void }) {
  const app = useApp()
  return (
    <aside className="local-notice">
      <LockKeyhole />
      <div>
        照片只保存在此浏览器，请定期备份。
        <button onClick={() => app.popup('settings')}>
          了解保存方式 <ChevronRight />
        </button>
      </div>
      <IconButton label="知道了" onClick={close}>
        <X />
      </IconButton>
    </aside>
  )
}
