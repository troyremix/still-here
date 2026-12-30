import { useEffect, useRef, useState } from 'react'
import type { Facing } from './model'

export type CameraChoice = { facing: Facing; deviceId?: string }
export type CameraStatus = 'loading' | 'ready' | 'denied' | 'absent' | 'waiting' | 'error'
interface StreamState {
  status: CameraStatus
  size?: string
  actual?: CameraChoice
  alternatives?: { id: string; label: string }[]
  fallback?: boolean
  recovering?: boolean
}

const cameraKey = (id: string) => 'still-here.camera.' + id
// Lens IDs are origin- and device-specific. Never put them into a book,
// ZIP, or shared image. A rotated ID is recoverable through facingMode.
export function recallCamera(book?: string): CameraChoice | undefined {
  try {
    if (!book) return
    const saved = JSON.parse(localStorage.getItem(cameraKey(book)) || 'null')
    if (saved && ['user', 'environment'].includes(saved.facing) && typeof saved.deviceId === 'string')
      return { facing: saved.facing, deviceId: saved.deviceId }
  } catch {
    /* Private browsing can disallow local settings. */
  }
}
export function rememberCamera(book: string, camera?: CameraChoice) {
  try {
    if (camera?.deviceId)
      localStorage.setItem(
        cameraKey(book),
        JSON.stringify({ facing: camera.facing, deviceId: camera.deviceId }),
      )
    else localStorage.removeItem(cameraKey(book))
  } catch {
    /* Camera selection is optional. */
  }
}

const nameOf = (err: unknown) => (err as Error)?.name
const noCamera = (err: unknown) =>
  ['NotFoundError', 'OverconstrainedError', 'ConstraintNotSatisfiedError', 'DevicesNotFoundError'].includes(
    nameOf(err),
  )
const denied = (err: unknown) =>
  ['NotAllowedError', 'SecurityError', 'PermissionDeniedError'].includes(nameOf(err))
async function open(choice: CameraChoice, current: () => boolean) {
  const request = (constraints: MediaTrackConstraints) =>
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: constraints,
    })
  const quality = { width: { ideal: 2560 }, height: { ideal: 1920 }, aspectRatio: { ideal: 4 / 3 } }
  const direction = { facingMode: { ideal: choice.facing } }
  if (choice.deviceId) {
    try {
      return await request({ ...quality, deviceId: { exact: choice.deviceId } })
    } catch (err) {
      if (!current() || !(noCamera(err) || nameOf(err) === 'NotReadableError')) throw err
    }
  }
  try {
    return await request({ ...quality, ...direction })
  } catch (err) {
    if (!current() || !noCamera(err)) throw err
    return request(direction)
  }
}

// A live track may keep advancing the playback clock even after the last
// image has frozen. On iOS, sample actual frame delivery, not just time.
const recentFrames = new WeakMap<HTMLVideoElement, number>()
const staleAfter = 1600
export function sampleStamp(video: HTMLVideoElement) {
  return recentFrames.get(video) ?? video.currentTime
}
export function canShoot(video: HTMLVideoElement) {
  const last = recentFrames.get(video)
  return playable(video) && (last === undefined || performance.now() - last < staleAfter)
}
function playable(video: HTMLVideoElement) {
  const stream = video.srcObject as MediaStream | null
  const track = stream?.getVideoTracks()[0]
  return !!(
    track &&
    track.readyState === 'live' &&
    track.enabled &&
    !track.muted &&
    !document.hidden &&
    !video.paused &&
    video.readyState >= 2 &&
    video.videoWidth &&
    video.videoHeight
  )
}

export function useCamera(initial: CameraChoice) {
  const video = useRef<HTMLVideoElement>(null)
  const [choice, choose] = useState(initial)
  const [state, set] = useState<StreamState>({ status: 'loading' })
  const [retry, rerun] = useState(0)
  useEffect(() => {
    const target = video.current!
    let seq = 0,
      stream: MediaStream | undefined,
      opening = false,
      blocked = false,
      awake = true
    let timeout = 0,
      frame = 0,
      probe = 0,
      resize = 0
    function stop() {
      seq++
      opening = false
      clearTimeout(timeout)
      clearTimeout(resize)
      clearTimeout(probe)
      recentFrames.delete(target)
      if (frame) target.cancelVideoFrameCallback?.(frame)
      frame = 0
      target.onpause = null
      target.onresize = null
      target.onplaying = null
      stream?.getTracks().forEach((track) => {
        track.onended = null
        track.onmute = null
        track.onunmute = null
        track.stop()
      })
      stream = undefined
      target.srcObject = null
    }
    function interrupt() {
      stop()
      set({ status: 'waiting' })
    }
    async function start() {
      if (opening || stream || blocked || !awake) return
      if (document.hidden) {
        set({ status: 'waiting' })
        return
      }
      if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
        set({ status: 'absent' })
        return
      }
      const id = ++seq
      const current = () => seq === id && awake && !document.hidden
      opening = true
      set({ status: 'loading' })
      try {
        const camera = await open(choice, current)
        if (!current()) {
          camera.getTracks().forEach((track) => track.stop())
          return
        }
        opening = false
        stream = camera
        const track = camera.getVideoTracks()[0]
        if (!track || track.readyState === 'ended') {
          interrupt()
          return
        }
        const settings = track.getSettings?.() || {}
        const facing: Facing =
          settings.facingMode === 'environment' || settings.facingMode === 'user'
            ? settings.facingMode
            : choice.facing
        const actual = { facing, deviceId: settings.deviceId }
        const fallback = !!(choice.deviceId && choice.deviceId !== settings.deviceId)
        let ready = false
        let primed = false
        let recoveries = 0
        let size = ''
        const dimensions = () => target.videoWidth + ' × ' + target.videoHeight
        function guard(delay: number) {
          clearTimeout(timeout)
          timeout = window.setTimeout(() => {
            if (current()) interrupt()
          }, delay)
        }
        function suspend() {
          if (!current()) return
          clearTimeout(probe)
          if (typeof target.requestVideoFrameCallback === 'function') recentFrames.set(target, -Infinity)
          if (frame) target.cancelVideoFrameCallback?.(frame)
          frame = 0
          ready = false
          primed = false
          set({ status: 'loading', recovering: true, actual, fallback })
          guard(4500)
        }
        // A live stream can temporarily have no dimensions during rotation.
        // A second resize or playing event isn't guaranteed. Keep the original
        // guard deadline and wait for an actual frame before enabling capture.
        function available() {
          if (!current()) return false
          if (playable(target)) return true
          if (track.readyState === 'live' && !track.muted && !target.paused) {
            if (ready) suspend()
            clearTimeout(probe)
            probe = window.setTimeout(waitFrame, 120)
          }
          return false
        }
        function mark() {
          frame = 0
          clearTimeout(probe)
          if (!available()) return
          // A stalled stream can show one frame and keep its clock running.
          // Confirm a second presentation before allowing a shot.
          if (!primed && typeof target.requestVideoFrameCallback === 'function') {
            primed = true
            waitFrame()
            return
          }
          clearTimeout(timeout)
          if (typeof target.requestVideoFrameCallback === 'function') {
            recentFrames.set(target, performance.now())
            probe = window.setTimeout(waitFrame, 110)
            timeout = window.setTimeout(() => {
              if (!current()) return
              suspend()
              waitFrame()
            }, staleAfter)
          }
          if (ready) return
          ready = true
          size = dimensions()
          set({ status: 'ready', actual, size, fallback })
          // Only enumerate after permission. Safari may expose a single
          // camera or leave device labels empty. In both cases flip works.
          if (settings.deviceId && navigator.mediaDevices.enumerateDevices) {
            void navigator.mediaDevices
              .enumerateDevices()
              .then((devices) => {
                if (!current() || !ready) return
                const alternatives = devices
                  .filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== 'default')
                  .map((d, i) => ({ id: d.deviceId, label: d.label || '镜头 ' + (i + 1) }))
                if (alternatives.length > 1) set((prev) => ({ ...prev, alternatives }))
              })
              .catch(() => {})
          }
        }
        function waitFrame() {
          if (frame || !available()) return
          if (!target.requestVideoFrameCallback) return mark()
          const request = target.requestVideoFrameCallback(() => {
            if (current() && frame === request) mark()
          })
          frame = request
          // Even a reattached stream may stall on its first presentation.
          // Allow two reattachments without acquiring a second track or
          // extending the deadline. A permanent freeze goes to manual retry.
          if (!ready && recoveries < 2) {
            clearTimeout(probe)
            probe = window.setTimeout(() => {
              if (!current() || frame !== request || track.muted || track.readyState !== 'live') return
              recoveries++
              primed = false
              frame = 0
              target.cancelVideoFrameCallback?.(request)
              set({ status: 'loading', recovering: true, actual, fallback })
              try {
                target.srcObject = null
                target.srcObject = camera
                resume()
              } catch {
                interrupt()
              }
            }, 1050)
          }
        }
        const resume = () => {
          if (!current() || track.muted) return
          void target
            .play()
            .then(waitFrame)
            .catch(() => {
              if (current() && target.paused) interrupt()
            })
        }
        track.onended = () => {
          if (current()) interrupt()
        }
        track.onmute = suspend
        track.onunmute = resume
        target.onplaying = waitFrame
        target.onpause = () => {
          if (current() && target.paused && ready) {
            suspend()
            resume()
          }
        }
        target.onresize = () => {
          if (!current() || !ready || (playable(target) && size === dimensions())) return
          suspend()
          clearTimeout(resize)
          resize = window.setTimeout(waitFrame, 90)
        }
        guard(8500)
        target.muted = true
        target.playsInline = true
        target.srcObject = camera
        resume()
      } catch (err) {
        if (!current()) return
        stop()
        blocked = denied(err)
        set({ status: blocked ? 'denied' : noCamera(err) ? 'absent' : 'error' })
      }
    }
    const hide = () => {
      if (!blocked) interrupt()
    }
    const visibility = () => (document.hidden ? hide() : void start())
    const resume = (e: PageTransitionEvent) => {
      if (e.persisted) void start()
    }
    const init = window.setTimeout(start, 0)
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', resume)
    return () => {
      awake = false
      clearTimeout(init)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', resume)
      stop()
    }
  }, [choice, retry])
  const actual = state.actual ?? choice
  function select(next: CameraChoice) {
    set({ status: 'loading' })
    choose(next)
  }
  return {
    video,
    ...state,
    actual,
    front: actual.facing === 'user',
    reset: () => {
      set({ status: 'loading' })
      rerun((n) => n + 1)
    },
    chooseCamera: select,
    flip: () => select({ facing: actual.facing === 'user' ? 'environment' : 'user' }),
    select: (deviceId: string) => select({ facing: actual.facing, deviceId }),
  }
}
