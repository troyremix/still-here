import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { X } from 'lucide-react'
import {
  type Collection,
  type Draft,
  type Book,
  type Frame,
  type Facing,
  type OverlayPrefs,
  failure,
  library,
  cleanInterruptedImports,
} from './model'
import { readDraft, asset } from './imaging'
import { AppContext, type Actions, type Popup, Busy, ErrorLine, IconButton, useLatest } from './ui'
import { Studio } from './Studio'
import { Welcome } from './Welcome'
import { Library, Manage } from './Library'
import { Editor } from './Editor'
import { CameraView } from './Camera'
import { Album } from './Album'
import { Panel, BackupPanel } from './Panels'

const classic = new URLSearchParams(location.search).get('classic') === '1'
type Base =
  | { page: 'home'; bookId?: string; selected?: string }
  | { page: 'welcome' | 'books' | 'archive' }
  | { page: 'album'; bookId: string; selected?: string; pair?: boolean; notice?: boolean }
type Target = {
  bookId?: string
  topic?: string
  initialRatio?: number
  initialFacing?: Facing
  initialDevice?: string
  initialOverlay?: OverlayPrefs
  referenceId?: string
}
type Flow = Target & ({ page: 'camera' } | { page: 'editor'; draft: Draft; editing?: Frame })
type Dialog = Popup | { name: 'manage' | 'backup'; id: string }
function route(): Base {
  const hash = location.hash.slice(1)
  if (hash === 'books' || hash === 'archive' || hash === 'welcome') return { page: hash }
  if (hash.startsWith('book/')) return { page: 'album', bookId: hash.slice(5) }
  return { page: 'home' }
}
function path(base: Base) {
  return base.page === 'album'
    ? '#book/' + base.bookId
    : base.page === 'home'
      ? location.pathname + location.search
      : '#' + base.page
}

async function loadLibrary(): Promise<{ data: Collection[]; error?: string }> {
  try {
    return { data: await library() }
  } catch (e) {
    return { data: [], error: failure(e) }
  }
}

export default function App() {
  const result = useLiveQuery(loadLibrary)
  const list = result?.data || []
  const [base, setBase] = useState<Base>(route)
  const [flow, setFlow] = useState<Flow>()
  const [dialog, setDialog] = useState<Dialog>()
  const [message, setMessage] = useState('')
  const [busy, wait] = useState(false)
  const [err, setErr] = useState('')
  const upload = useRef<HTMLInputElement>(null)
  const intent = useRef<Target>({})
  const toastTimer = useRef<number>(0)
  const [pendingBook, markPending] = useState<string>()
  const actionId = useRef(0)
  const view = useLatest({ base, flow })
  const returning = useRef(false)
  const [confirm, setConfirm] = useState(false)

  useEffect(() => {
    void cleanInterruptedImports().catch(() => {})
    const back = () => {
      if (returning.current) {
        returning.current = false
        return
      }
      if (view.current.flow?.page === 'editor') {
        // Restore the transient history entry before asking about a draft.
        history.pushState({ capture: true }, '', path(view.current.base))
        setConfirm(true)
        return
      }
      if (history.state?.capture) history.replaceState(null, '')
      actionId.current++
      setDialog(undefined)
      setFlow(undefined)
      setBase(route())
      setErr('')
      wait(false)
    }
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('popstate', back)
      clearTimeout(toastTimer.current)
    }
  }, [view])
  useEffect(() => {
    const color = document.querySelector<HTMLMetaElement>('meta[name=theme-color]')
    const studio = !classic && !flow && base.page === 'home'
    if (color) color.content = studio ? '#24040b' : flow?.page === 'camera' ? '#101310' : '#f7f5ef'
    document.documentElement.classList.toggle('is-camera', studio || flow?.page === 'camera')
    window.scrollTo(0, 0)
  }, [base, flow?.page])
  useEffect(() => {
    if (flow?.page !== 'editor') return
    const prevent = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [flow?.page])

  const find = (id?: string) => list.find((c) => c.book.id === id)
  function navigate(next: Base) {
    const hash = path(next)
    if (history.state?.capture && hash === location.hash) {
      // Saving an edit replaces the temporary editor instead of stacking
      // several copies of the same book in the browser's navigation.
      returning.current = true
      history.back()
    } else if (history.state?.capture || hash === location.hash) history.replaceState(null, '', hash)
    else history.pushState(null, '', hash)
    setConfirm(false)
    setDialog(undefined)
    setFlow(undefined)
    setBase(next)
    setErr('')
  }
  function capture(next: Flow) {
    clearTimeout(toastTimer.current)
    setMessage('')
    if (!history.state?.capture) history.pushState({ capture: true }, '')
    setBase((previous) =>
      previous.page === 'album' ? { ...previous, pair: false, notice: false } : previous,
    )
    setConfirm(false)
    setDialog(undefined)
    setFlow(next)
    setErr('')
  }
  function exit() {
    actionId.current++
    setConfirm(false)
    setFlow(undefined)
    setErr('')
    if (history.state?.capture) {
      returning.current = true
      history.back()
    }
  }
  const close = () => setDialog(undefined)
  const toast = (text: string) => {
    setMessage(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setMessage(''), 2400)
  }
  const openFile = async (file?: File, edit?: { book: Book; frame: Frame }) => {
    const action = ++actionId.current
    setErr('')
    wait(true)
    try {
      if (edit) {
        const original = (await asset(edit.frame.id)).original
        if (action === actionId.current)
          capture({
            page: 'editor',
            bookId: edit.book.id,
            editing: edit.frame,
            draft: {
              original,
              width: edit.frame.width,
              height: edit.frame.height,
              at: edit.frame.at,
            },
          })
      } else if (file) {
        const draft = await readDraft(file)
        if (action === actionId.current) capture({ page: 'editor', ...intent.current, draft })
      }
    } catch (e) {
      if (action === actionId.current) setErr(failure(e))
    } finally {
      if (action === actionId.current) wait(false)
    }
  }
  const app: Actions = {
    home: () => navigate({ page: classic ? 'welcome' : 'home' }),
    shelf: (archived = false) => navigate({ page: archived ? 'archive' : 'books' }),
    album: (book, selected, pair) => {
      const notice = !!selected && !book.baseId
      if (!find(book.id)) markPending(book.id)
      navigate({ page: 'album', bookId: book.id, selected, pair, notice })
    },
    popup: (name) => setDialog(name),
    shoot: (book, topic, selected) =>
      classic || topic
        ? capture({ page: 'camera', bookId: book?.id, topic })
        : navigate({ page: 'home', bookId: book?.id, selected }),
    importPhoto: (book, topic, referenceId) => {
      intent.current = { bookId: book?.id, topic, referenceId }
      close()
      upload.current?.click()
    },
    edit: (book, frame) => void openFile(undefined, { book, frame }),
    manage: (book) => setDialog({ name: 'manage', id: book.id }),
    backup: (book) => setDialog({ name: 'backup', id: book.id }),
    toast,
  }
  useEffect(() => {
    if (pendingBook && list.some((c) => c.book.id === pendingBook)) markPending(undefined)
  }, [list, pendingBook])
  function render() {
    if (flow) {
      const collection = find(flow.bookId)
      if (flow.page === 'camera')
        return (
          <CameraView
            collection={collection}
            topic={flow.topic}
            initialRatio={flow.initialRatio}
            initialFacing={flow.initialFacing}
            initialDevice={flow.initialDevice}
            initialOverlay={flow.initialOverlay}
            referenceId={flow.referenceId}
            close={exit}
            onCapture={(draft, initialRatio, referenceId) =>
              capture({ ...flow, page: 'editor', draft, initialRatio, referenceId })
            }
          />
        )
      return (
        <Editor
          {...flow}
          confirm={confirm}
          setConfirm={setConfirm}
          collection={collection}
          back={exit}
          retake={() =>
            capture({
              page: 'camera',
              bookId: flow.bookId,
              topic: flow.topic,
              initialRatio: flow.initialRatio,
              initialFacing: flow.draft.facing,
              initialDevice: flow.draft.deviceId,
              initialOverlay: flow.draft.overlay,
              referenceId: flow.referenceId,
            })
          }
        />
      )
    }
    if (!result) return <Busy label="正在打开…" />
    if (!classic && base.page === 'home')
      return (
        <Studio
          items={list}
          initialBookId={base.bookId}
          initialFrameId={base.selected}
          storageError={result.error}
          blocked={!!dialog || busy}
        />
      )
    if (base.page === 'album') {
      const collection = find(base.bookId)
      if (collection)
        return (
          <Album
            key={base.bookId + ':' + base.selected}
            collection={collection}
            selected={base.selected}
            makePair={base.pair}
            notice={base.notice}
          />
        )
      if (pendingBook === base.bookId && !result.error) return <Busy label="正在打开…" />
    }
    if (base.page === 'welcome' || (base.page === 'home' && !list.some((c) => !c.book.archived)))
      return <Welcome />
    return <Library items={list} archived={base.page === 'archive'} />
  }
  const collection = typeof dialog === 'object' ? find(dialog.id) : undefined
  return (
    <AppContext.Provider value={app}>
      <div>
        {result?.error && <ErrorLine error={result.error} />}
        {render()}
      </div>
      {dialog &&
        (typeof dialog === 'string' ? (
          <Panel key={dialog} name={dialog} close={close} />
        ) : (
          collection &&
          (dialog.name === 'manage' ? (
            <Manage collection={collection} close={close} />
          ) : (
            <BackupPanel collection={collection} close={close} />
          ))
        ))}
      <input
        ref={upload}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/gif"
        aria-label="选择照片"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void openFile(file)
        }}
      />
      {busy && (
        <div className="loading-cover">
          <Busy label="读取照片…" />
        </div>
      )}
      {(message || err) && (
        <div className={'toast ' + (err ? 'toast-error' : '')} role={err ? 'alert' : 'status'}>
          {err || message}
          {err && (
            <IconButton label="关闭提示" onClick={() => setErr('')}>
              <X />
            </IconButton>
          )}
        </div>
      )}
    </AppContext.Provider>
  )
}
