import { useCallback, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { useLatest } from './ui'

type Drag = { button: HTMLButtonElement; id: number; startY: number; armed: boolean }

function insideShutter(shutter: HTMLButtonElement | null, drag: Drag, event: PointerEvent) {
  if (!shutter || shutter.disabled || !drag.button.isConnected || drag.button.disabled) return false
  if (event.clientY - drag.startY < 12) return false
  const { left, top, width, height } = shutter.getBoundingClientRect()
  const distance = Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2)
  // Enter a little inside the ring, but allow a steady release right at its edge.
  return distance <= Math.min(width, height) / 2 - (drag.armed ? 0 : 5)
}

export function useHoldShutter({
  enabled,
  onShoot,
  referenceId,
}: {
  enabled: boolean
  onShoot: () => void
  referenceId?: string
}) {
  const shutterRef = useRef<HTMLButtonElement>(null)
  const active = useRef<Drag | string | null>(null)
  const [phase, setPhase] = useState<'idle' | 'holding' | 'armed'>('idle')
  const shoot = useLatest(onShoot)
  const needsPress = useRef(false)

  const cancel = useCallback(() => {
    const hold = active.current
    if (!hold) return
    active.current = null
    setPhase('idle')
    if (typeof hold !== 'string' && hold.button.hasPointerCapture(hold.id)) {
      hold.button.releasePointerCapture(hold.id)
    }
  }, [])

  useLayoutEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const capture = { capture: true, signal }
    const onShutter = (event: MouseEvent) =>
      event.target instanceof Node && shutterRef.current?.contains(event.target)

    // A cancelled or completed slide may still produce a click. A real shutter
    // press is always allowed immediately, without a timer or a keyboard delay.
    window.addEventListener(
      'pointerdown',
      (event) => {
        if (active.current && typeof active.current !== 'string') {
          // A second input device can have its own primary pointer.
          event.preventDefault()
          event.stopPropagation()
          needsPress.current = true
          cancel()
          return
        }
        if (active.current) cancel()
        if (!event.isPrimary) needsPress.current = true
        else if (onShutter(event) && event.button === 0) needsPress.current = false
      },
      capture,
    )
    window.addEventListener(
      'click',
      (event) => {
        if (!needsPress.current || !event.detail || !onShutter(event)) return
        event.preventDefault()
        event.stopPropagation()
      },
      capture,
    )

    // Window capture also covers WebKit streams where setPointerCapture failed.
    const update = (event: PointerEvent) => {
      const drag = active.current
      if (!drag || typeof drag === 'string' || event.pointerId !== drag.id) return
      const inside = insideShutter(shutterRef.current, drag, event)
      if (event.type === 'pointerup') {
        cancel()
        if (drag.armed && inside && !document.hidden) shoot.current()
      } else if (inside !== drag.armed) {
        drag.armed = inside
        setPhase(inside ? 'armed' : 'holding')
      }
    }
    window.addEventListener('pointermove', update, capture)
    window.addEventListener('pointerup', update, capture)
    window.addEventListener('pointercancel', cancel, capture)
    window.addEventListener(
      'lostpointercapture',
      (event) => {
        const drag = active.current
        if (drag && typeof drag !== 'string' && drag.id === event.pointerId && drag.button === event.target)
          cancel()
      },
      capture,
    )
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('pagehide', cancel, { signal })
    window.addEventListener('resize', cancel, { signal })
    window.addEventListener('orientationchange', cancel, { signal })
    document.addEventListener('visibilitychange', cancel, { signal })
    return () => {
      controller.abort()
      cancel()
    }
  }, [enabled, referenceId, cancel, shoot])

  const holdProps = {
    type: 'button',
    disabled: !enabled,
    'aria-pressed': phase !== 'idle',
    style: { touchAction: 'none' },
    onContextMenu: (event) => event.preventDefault(),
    onPointerDown: (event) => {
      if (!enabled || !event.isPrimary || event.button !== 0 || active.current) return
      event.preventDefault()
      needsPress.current = true
      const button = event.currentTarget
      active.current = { button, id: event.pointerId, startY: event.clientY, armed: false }
      setPhase('holding')
      try {
        button.setPointerCapture(event.pointerId)
      } catch {
        // The window listeners still handle release and interruption.
      }
    },
    onKeyDown: (event) => {
      if (event.key === 'Escape') cancel()
      if (event.key !== ' ' && event.key !== 'Enter') return
      event.preventDefault()
      if (!enabled || event.repeat || active.current) return
      active.current = event.key
      setPhase('holding')
    },
    onKeyUp: (event) => {
      if (active.current === event.key) cancel()
    },
    onBlur: () => {
      if (typeof active.current === 'string') cancel()
    },
    onClick: (event) => {
      event.preventDefault()
      event.stopPropagation()
    },
  } satisfies ButtonHTMLAttributes<HTMLButtonElement>

  return { phase, shutterRef, holdProps }
}
