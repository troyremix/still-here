import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type RefObject,
} from 'react'
import {
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  CircleHelp,
  Compass,
  ImagePlus,
  LoaderCircle,
  Settings2,
  X,
} from 'lucide-react'
import { type Book, type Frame, type Look, type Collection, type Point, dateText, clockText } from './model'
import { preview } from './imaging'

export type Popup = 'help' | 'settings' | 'ideas' | 'start' | 'restore'
export interface Actions {
  home: () => void
  shelf: (archived?: boolean) => void
  album: (book: Book, selected?: string, pair?: boolean) => void
  popup: (name: Popup) => void
  shoot: (book?: Book, topic?: string) => void
  importPhoto: (book?: Book, topic?: string, referenceId?: string) => void
  edit: (book: Book, frame: Frame) => void
  manage: (book: Book) => void
  backup: (book: Book) => void
  toast: (message: string) => void
}
export const AppContext = createContext<Actions>(null!)
export const useApp = () => useContext(AppContext)

export function IconButton({
  label,
  children,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={'icon-btn ' + className} aria-label={label} title={label} {...props}>
      {children}
    </button>
  )
}
export function Brand() {
  const { home } = useApp()
  return (
    <button type="button" className="brand" onClick={home} title="照旧首页">
      <svg
        width="42"
        height="42"
        viewBox="0 0 44 44"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
        aria-hidden
      >
        <rect x="4" y="6" width="30" height="29" rx="4" transform="rotate(-10 19 20)" />
        <rect x="11" y="11" width="30" height="29" rx="4" fill="var(--paper)" />
        <path d="M11 30Q18 21 27 28T41 27" />
        <circle cx="31" cy="20" r="3.5" fill="#bb7248" stroke="none" />
      </svg>
      <span className="brand-title">照旧</span>
      <span className="brand-en">STILL HERE</span>
    </button>
  )
}
export function Header({ shelf = false }: { shelf?: boolean }) {
  const app = useApp()
  return (
    <header className="site-header">
      <Brand />
      <nav>
        <button onClick={() => app.popup('ideas')} title="摄影灵感" aria-label="摄影灵感">
          <Compass />
          <span>摄影灵感</span>
        </button>
        <button
          onClick={() => (shelf ? app.home() : app.shelf())}
          title={shelf ? '回到首页' : '我的摄影书'}
          aria-label={shelf ? '回到首页' : '我的摄影书'}
        >
          {shelf ? <Camera /> : <BookOpen />}
          <span>{shelf ? '首页' : '我的摄影书'}</span>
        </button>
        <i className="nav-rule" />
        <IconButton label="设置" onClick={() => app.popup('settings')}>
          <Settings2 />
        </IconButton>
      </nav>
    </header>
  )
}

export function StartActions({ book, topic }: { book?: Book; topic?: string }) {
  const app = useApp()
  return (
    <div className="actions start-actions">
      <button className="btn primary" onClick={() => app.shoot(book, topic)}>
        <Camera />
        {book ? '再拍一张' : '开始拍摄'}
      </button>
      <button className="btn secondary" onClick={() => app.importPhoto(book, topic)}>
        <ImagePlus />
        从相册导入
      </button>
    </div>
  )
}
export function PageTitle({
  title,
  back,
  option,
  backLabel = '返回',
}: {
  title: string
  back: () => void
  option?: ReactNode
  backLabel?: string
}) {
  return (
    <header className="page-title">
      <IconButton label={backLabel} onClick={back}>
        <ChevronRight style={{ transform: 'rotate(180deg)' }} />
      </IconButton>
      <h1>{title}</h1>
      {option || <span />}
    </header>
  )
}
export function useLatest<T>(value: T): RefObject<T> {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  })
  return ref
}
export function Sheet({
  children,
  title,
  close,
  wide = false,
  locked = false,
  className = '',
}: {
  children: ReactNode
  title: string
  close: () => void
  wide?: boolean
  locked?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal()
    node.scrollTop = 0
    return () => node.close()
  }, [])
  return (
    <dialog
      className={'sheet ' + (wide ? 'wide ' : '') + className}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !locked) close()
      }}
    >
      <div className="sheet-body">
        <div className="sheet-top">
          <h2>{title}</h2>
          <IconButton label="关闭" disabled={locked} onClick={close}>
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Row({
  icon,
  label,
  detail,
  children,
  onClick,
  danger = false,
  pressed,
  disabled = false,
}: {
  icon: ReactNode
  label: string
  detail?: string
  children?: ReactNode
  onClick: () => void
  danger?: boolean
  pressed?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      disabled={disabled}
      className={'row ' + (danger ? 'danger' : '')}
    >
      {icon}
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
      {children || <ChevronRight size={17} />}
    </button>
  )
}

export function Busy({ label = '正在准备…' }: { label?: string }) {
  return (
    <div role="status" className="busy">
      <LoaderCircle className="spin" />
      {label}
    </div>
  )
}
export function ErrorLine({ error }: { error: string }) {
  return error ? (
    <p role="alert" className="error-line">
      {error}
    </p>
  ) : null
}
export function useObjectURL(blob?: Blob) {
  const [url, setUrl] = useState('')
  useLayoutEffect(() => {
    if (!blob) {
      setUrl('')
      return
    }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}

export function Picture({
  frame,
  look = 'original',
  className = '',
  alt = '',
  style,
  hold = false,
  small = false,
}: {
  frame: Frame
  look?: Look
  className?: string
  alt?: string
  style?: CSSProperties
  hold?: boolean
  small?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const stable = useRef<string>('')
  const [seen, setSeen] = useState(!hold)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (!hold || !ref.current) return
    const io = new IntersectionObserver((entries) => setSeen(entries[entries.length - 1].isIntersecting), {
      rootMargin: '140px',
    })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [hold])
  useEffect(() => {
    if (!seen) {
      // Drop decoded images after they leave the nearby area. iOS keeps
      // the full decoded bitmap alive while an image is attached.
      ref.current?.replaceChildren()
      if (stable.current) URL.revokeObjectURL(stable.current)
      stable.current = ''
      return
    }
    let cancelled = false
    let url = ''
    setError(false)
    preview(frame, look, small)
      .then(async (file) => {
        if (cancelled) return
        const img = new Image()
        img.alt = alt
        img.draggable = false
        url = URL.createObjectURL(file)
        img.src = url
        await img.decode()
        if (cancelled || !ref.current) return
        ref.current.replaceChildren(img)
        if (stable.current) URL.revokeObjectURL(stable.current)
        stable.current = url
      })
      .catch(() => {
        if (!cancelled) {
          ref.current?.replaceChildren()
          setError(true)
        }
      })
    return () => {
      cancelled = true
      if (url && stable.current !== url) URL.revokeObjectURL(url)
    }
  }, [frame, look, alt, seen, small])
  useEffect(
    () => () => {
      if (stable.current) URL.revokeObjectURL(stable.current)
    },
    [],
  )
  return <div ref={ref} className={'picture ' + className + (error ? ' missing' : '')} style={style} />
}

export function Tone({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  return (
    <div className="tone segmented" aria-label="整本影调">
      <button aria-pressed={look === 'original'} onClick={() => onChange('original')}>
        <i />
        原色
      </button>
      <button aria-pressed={look === 'dusk'} onClick={() => onChange('dusk')}>
        <i />
        晚照
      </button>
    </div>
  )
}

export const ColorStrip = memo(function ColorStrip({ frames }: { frames: Frame[] }) {
  return (
    <div className={frames.length > 65 ? 'colors dense' : 'colors'} aria-hidden>
      {frames.map((f) => (
        <i key={f.id} style={{ background: f.color }} />
      ))}
    </div>
  )
})

export function Targets({ points }: { points: Point[] }) {
  return points.map((p, i) => (
    <span key={i} aria-hidden className="target" style={{ left: p.x * 100 + '%', top: p.y * 100 + '%' }}>
      <i />
    </span>
  ))
}

export function MarkPoints({
  points,
  onChange,
  children,
  ratio,
}: {
  points: Point[]
  onChange: (p: Point[]) => void
  children: ReactNode
  ratio: number
}) {
  return (
    <>
      <button
        className="mark-points"
        aria-label="在参考图上标记位置"
        style={{ aspectRatio: ratio }}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const x = e.detail ? (e.clientX - rect.left) / rect.width : points.length === 1 ? 0.75 : 0.25
          const y = e.detail ? (e.clientY - rect.top) / rect.height : 0.5
          const index = points.findIndex(
            (p) => Math.hypot((p.x - x) * rect.width, (p.y - y) * rect.height) < 20,
          )
          if (index >= 0) onChange(points.filter((_, i) => i !== index))
          else onChange([...points.slice(-1), { x, y }])
        }}
      >
        {children}
        <Targets points={points} />
      </button>
      <div className="mark-caption">
        <span>
          {points.length === 2 ? (
            <>
              <Check size={16} />
              已标记 2 处
            </>
          ) : (
            '轻点两处固定景物，例如窗角和屋檐'
          )}
        </span>
        {!!points.length && (
          <button className="text-btn" onClick={() => onChange([])}>
            重置
          </button>
        )}
      </div>
    </>
  )
}

export function PhotoPicker({
  collection,
  value,
  select,
  exclude,
  label = '选择照片',
}: {
  collection: Collection
  value: string
  select: (id: string) => void
  exclude?: string
  label?: string
}) {
  return (
    <div className="thumb-row" aria-label={label}>
      {collection.frames.map((f, i) => (
        <button
          className="pick"
          key={f.id}
          disabled={exclude === f.id}
          aria-pressed={f.id === value}
          aria-label={dateText(f.at) + ' ' + clockText(f.at) + '，' + label + ' ' + (i + 1)}
          onClick={() => select(f.id)}
        >
          <Picture frame={f} look={collection.book.look} hold small />
          <span>{f.at.slice(5, 10).replace('-', '.')}</span>
        </button>
      ))}
    </div>
  )
}

export function Footnote() {
  const app = useApp()
  return (
    <button className="footnote" onClick={() => app.popup('help')}>
      <CircleHelp />
      使用说明
    </button>
  )
}
