import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type RefObject,
} from 'react'
import { LoaderCircle, X } from 'lucide-react'
import type { Frame, Look } from './model'
import { preview } from './imaging'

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
      className={'sheet studio-sheet ' + (wide ? 'wide ' : '') + className}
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
  onDecoded,
}: {
  frame: Frame
  look?: Look
  className?: string
  alt?: string
  style?: CSSProperties
  hold?: boolean
  small?: boolean
  onDecoded?: (loaded: boolean) => void
}) {
  const notify = useLatest(onDecoded)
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
        notify.current?.(true)
      })
      .catch(() => {
        if (!cancelled) {
          ref.current?.replaceChildren()
          setError(true)
          notify.current?.(false)
        }
      })
    return () => {
      cancelled = true
      if (url && stable.current !== url) URL.revokeObjectURL(url)
    }
  }, [frame, look, alt, seen, small, notify])
  useEffect(
    () => () => {
      if (stable.current) URL.revokeObjectURL(stable.current)
    },
    [],
  )
  return <div ref={ref} className={'picture ' + className + (error ? ' missing' : '')} style={style} />
}
