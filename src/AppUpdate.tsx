import { useLayoutEffect, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { version } from '../package.json'

// Another tab may activate a release while this page is still running old code.
const workers = navigator.serviceWorker
let originalController = workers?.controller
if (workers && !originalController) {
  workers.addEventListener(
    'controllerchange',
    () => {
      originalController = workers.controller
    },
    { once: true },
  )
}

function activate(worker: ServiceWorker, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let requested = false
    const check = () => {
      if (worker.state === 'redundant') return reject()
      // Workbox has finished precaching. Only a user-initiated refresh may
      // ask it to take over the open page.
      if (worker.state === 'installed' && !requested) {
        requested = true
        worker.postMessage({ type: 'SKIP_WAITING' })
      }
      if (worker.state === 'activated' && workers.controller === worker) resolve()
    }
    signal.addEventListener('abort', () => reject(), { once: true })
    worker.addEventListener('statechange', check, { signal })
    workers.addEventListener('controllerchange', check, { signal })
    check()
  })
}

const offline = '当前离线，联网后再试'
export function AppUpdate() {
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null)
  // Closing the sheet must never result in a later reload during a shot,
  // an edit, or a backup restore.
  useLayoutEffect(() => () => request.current?.abort(), [])

  async function refresh() {
    if (request.current) return
    const operation = new AbortController()
    request.current = operation
    const { signal } = operation
    const timer = window.setTimeout(() => {
      setStatus('检查超时，请重试')
      operation.abort()
    }, 25_000)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        request.current = null
        setBusy(false)
      },
      { once: true },
    )
    setBusy(true)
    setStatus('正在检查更新…')
    try {
      const scope = new URL(import.meta.env.BASE_URL, location.origin).href
      const registration = await workers?.getRegistration(scope)
      signal.throwIfAborted()
      if (!navigator.onLine && !registration?.waiting) return setStatus(offline)
      if (!registration || registration.scope !== scope) {
        // Browsers without offline support still have a normal page refresh.
        location.reload()
        return
      }
      if (!registration.installing && navigator.onLine) {
        await registration.update()
        signal.throwIfAborted()
      }
      const candidate = registration.installing ?? registration.waiting
      if (candidate) {
        setStatus('正在更新…')
        await activate(candidate, signal)
        signal.throwIfAborted()
      } else if (workers.controller === originalController) {
        return setStatus('已是最新版')
      }
      location.reload()
    } catch {
      if (!signal.aborted) setStatus(navigator.onLine ? '更新失败，请稍后重试' : offline)
    } finally {
      operation.abort()
    }
  }

  return (
    <div className="app-update">
      <div>
        <div className="attribution">
          STILL HERE　<b>v{version}</b>
        </div>
        <div className="update-status" role="status">
          {status}
        </div>
      </div>
      <button type="button" onClick={refresh} disabled={busy} aria-busy={busy} title="检查并更新到最新版">
        <RefreshCw className={busy ? 'spin' : ''} aria-hidden />
        刷新
      </button>
    </div>
  )
}
