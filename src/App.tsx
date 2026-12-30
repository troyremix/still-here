import { useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { cleanInterruptedImports, library, failure, type Collection } from './model'
import { catalog, PhotosContext, type PhotosActions, type Tab } from './photos'
import { readDraft } from './imaging'
import { storeShot } from './studioSave'
import { Busy, Sheet } from './ui'
import { Studio } from './Studio'
import { Gallery } from './Gallery'
import { Viewer } from './Viewer'
import { Comparison } from './Comparison'
import { Storage } from './Storage'

async function loadLibrary(): Promise<{ items: Collection[]; error?: string }> {
  try {
    return { items: await library() }
  } catch (e) {
    return { items: [], error: failure(e) }
  }
}

type Screen =
  | { kind: 'camera' }
  | { kind: 'grid'; tab: Tab; anchor?: string }
  | { kind: 'photo'; id: string; place: boolean }
  | { kind: 'book'; id: string }
  | { kind: 'compare'; a: string; b: string }
function read(): Screen {
  const [key, id, other] = location.hash.slice(1).split('/')
  if (key === 'book' && id) return { kind: 'book', id }
  if ((key === 'photo' || key === 'place') && id) return { kind: 'photo', id, place: key === 'place' }
  if (key === 'compare' && id && other) return { kind: 'compare', a: id, b: other }
  if (key === 'archive' || key === 'places' || key === 'photos')
    return { kind: 'grid', tab: key, anchor: history.state?.anchor }
  if (key === 'books') return { kind: 'grid', tab: 'photos' }
  return { kind: 'camera' }
}
function address(page: Screen) {
  switch (page.kind) {
    case 'camera':
      return location.pathname + location.search
    case 'grid':
      return '#' + page.tab
    case 'photo':
      return (page.place ? '#place/' : '#photo/') + page.id
    case 'book':
      return '#book/' + page.id
    case 'compare':
      return '#compare/' + page.a + '/' + page.b
  }
}

export default function App() {
  const result = useLiveQuery(loadLibrary)
  const data = useMemo(() => catalog(result?.items ?? []), [result])
  const [screen, setScreen] = useState<Screen>(read)
  const returning = useRef<Screen | undefined>(undefined)
  const selection = useRef<string | undefined>(undefined)
  const [storage, setStorage] = useState<string>()
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const target = useRef<Collection | undefined>(undefined)
  const toastTimer = useRef(0)
  const toast = (value: string) => {
    setMessage(value)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setMessage(''), 2100)
  }

  useEffect(() => {
    void cleanInterruptedImports().catch(() => {})
    const url = new URL(location.href)
    if (url.searchParams.has('classic') || url.hash === '#welcome') {
      url.searchParams.delete('classic')
      if (url.hash === '#welcome') url.hash = ''
      history.replaceState(history.state, '', url)
    }
    const pop = () => {
      setStorage(undefined)
      // Deep links can start on any photo or grid, with no camera beneath.
      const next = returning.current
      returning.current = undefined
      if (next) {
        history.replaceState(
          { depth: history.state?.depth ?? 0, anchor: next.kind === 'grid' ? next.anchor : undefined },
          '',
          address(next),
        )
      }
      setScreen(next ?? read())
      setMessage('')
    }
    window.addEventListener('popstate', pop)
    return () => {
      clearTimeout(toastTimer.current)
      window.removeEventListener('popstate', pop)
    }
  }, [])

  // Gallery history contains only IDs. Swiping and switching filters never
  // add hundreds of entries to the browser's back stack.
  function go(next: Screen, replace = false) {
    const depth = history.state?.depth ?? 0
    const state = {
      fromGrid: replace ? history.state?.fromGrid : screen.kind === 'grid',
      depth: depth + Number(!replace),
      anchor: next.kind === 'grid' ? next.anchor : undefined,
    }
    if (replace) history.replaceState(state, '', address(next))
    else history.pushState(state, '', address(next))
    setStorage(undefined)
    setMessage('')
    setScreen(next)
  }
  const app: PhotosActions = {
    ...data,
    camera: (photo) => {
      if (photo) selection.current = photo.frame.id
      if (history.state?.depth) {
        returning.current = { kind: 'camera' }
        history.go(-history.state.depth)
      } else go({ kind: 'camera' }, true)
    },
    grid: (tab = 'photos', anchor) => {
      const next: Screen = { kind: 'grid', tab, anchor }
      if (history.state?.fromGrid && screen.kind === 'photo') {
        returning.current = next
        history.back()
      } else go(next, screen.kind !== 'camera')
    },
    view: (photo, place = false, replace = false) => {
      if (screen.kind === 'grid' && !replace)
        history.replaceState({ ...history.state, anchor: photo.frame.id }, '')
      go({ kind: 'photo', id: photo.frame.id, place }, replace)
    },
    compare: (a, b) => go({ kind: 'compare', a: a.frame.id, b: b.frame.id }),
    back: () => {
      if (history.state?.depth) history.back()
      else if (screen.kind === 'compare') go({ kind: 'photo', id: screen.b, place: false }, true)
      else go({ kind: 'camera' }, true)
    },
    storage: (group) => setStorage(group?.book.id ?? 'settings'),
    add: (group) => {
      target.current = group
      file.current?.click()
    },
    toast,
  }
  async function addPhoto(input: File) {
    if (busy) return
    setBusy(true)
    const group = target.current
    try {
      const draft = await readDraft(input)
      const frame = await storeShot(draft, draft.width > draft.height ? 4 / 3 : 3 / 4, group?.book)
      go({ kind: 'photo', id: frame.id, place: !!group }, screen.kind === 'photo')
      if (!data.items.length) void navigator.storage?.persist?.().catch(() => {})
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  function render() {
    if (!result) return <Busy label="正在打开…" />
    if (screen.kind === 'camera') {
      const previous = selection.current ? data.byId.get(selection.current) : undefined
      const ref = previous && !previous.group.book.archived ? previous.frame : undefined
      return (
        <Studio
          items={data.items}
          initialBookId={ref?.bookId}
          initialFrameId={ref?.id}
          storageError={result.error}
          blocked={!!storage || busy}
          remember={(id) => {
            selection.current = id
          }}
        />
      )
    }
    if (screen.kind === 'grid') return <Gallery key={screen.tab} tab={screen.tab} anchor={screen.anchor} />
    if (screen.kind === 'compare') {
      const a = data.byId.get(screen.a),
        b = data.byId.get(screen.b)
      if (a && b && a !== b) return <Comparison first={a} second={b} />
    }
    if (screen.kind === 'book' || screen.kind === 'photo') {
      const photo = screen.kind === 'book' ? data.sequences.get(screen.id)?.at(-1) : data.byId.get(screen.id)
      if (photo) return <Viewer photo={photo} place={screen.kind === 'book' || screen.place} />
    }
    return <Gallery tab="photos" />
  }

  return (
    <PhotosContext.Provider value={app}>
      {render()}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,image/gif"
        ref={file}
        hidden
        aria-label="选择导入照片"
        onChange={(e) => {
          const chosen = e.target.files?.[0]
          e.target.value = ''
          if (chosen) void addPhoto(chosen)
        }}
      />
      {storage && (
        <Storage
          initial={data.items.find((c) => c.book.id === storage)}
          close={() => setStorage(undefined)}
        />
      )}
      {busy && (
        <Sheet title="正在导入" locked close={() => {}}>
          <Busy label="读取照片…" />
        </Sheet>
      )}
      {error && (
        <Sheet title="导入失败" close={() => setError('')}>
          <p role="alert">{error}</p>
        </Sheet>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </PhotosContext.Provider>
  )
}
