import { Check, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react'

import { cn } from '@/lib/utils'

function isInsideNoSwipeZone(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest('[data-no-page-swipe], [role="dialog"], [data-slot="dialog-content"], input, textarea, select, [contenteditable="true"]')) {
    return true
  }

  let node: Element | null = target
  while (node && node !== document.body) {
    const style = window.getComputedStyle(node)
    const overflowX = style.overflowX
    if ((overflowX === 'auto' || overflowX === 'scroll') && node.scrollWidth > node.clientWidth + 6) {
      return true
    }
    node = node.parentElement
  }
  return false
}

/**
 * Mobile Swipe-to-Dismiss handle for bottom sheet dialogs.
 * Attach to the top handle/header area of a bottom sheet so dragging downward cleanly dismisses it.
 */
export function BottomSheetDragHandle({
  onDismiss,
  className,
}: {
  onDismiss: () => void
  className?: string
}) {
  const startY = useRef<number | null>(null)
  const [dragY, setDragY] = useState(0)

  const onTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (event.touches.length !== 1) return
    startY.current = event.touches[0].clientY
    setDragY(0)
  }

  const onTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    if (startY.current === null || event.touches.length !== 1) return
    const dy = event.touches[0].clientY - startY.current
    if (dy > 0) setDragY(Math.min(dy, 120))
  }

  const onTouchEnd = () => {
    if (dragY > 56) {
      setDragY(0)
      startY.current = null
      onDismiss()
      return
    }
    setDragY(0)
    startY.current = null
  }

  return (
    <div
      data-no-page-swipe="true"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      className={cn(
        'flex w-full cursor-grab touch-pan-y flex-col items-center justify-center py-2.5 active:cursor-grabbing lg:hidden',
        className,
      )}
      aria-hidden="true"
    >
      <span
        className="h-1.5 w-11 rounded-full bg-slate-400/55 transition-transform dark:bg-white/28"
        style={dragY > 0 ? { transform: `translateY(${Math.round(dragY * 0.25)}px) scaleX(1.15)` } : undefined}
      />
    </div>
  )
}

/**
 * Mobile Pull-to-Refresh wrapper around the main page content.
 * Triggers `onRefresh` smoothly when user pulls down from the very top of the scroll viewport.
 */
export function PullToRefreshContainer({
  onRefresh,
  disabled = false,
  children,
  className,
}: {
  onRefresh: () => Promise<void>
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  const startY = useRef<number | null>(null)
  const startX = useRef<number | null>(null)
  const tracking = useRef(false)
  const [pullPx, setPullPx] = useState(0)
  const [state, setState] = useState<'idle' | 'pulling' | 'ready' | 'refreshing' | 'done'>('idle')
  const threshold = 64

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (disabled || state === 'refreshing' || event.touches.length !== 1) return
    if (window.innerWidth >= 1024) return
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0
    if (scrollTop > 2) return
    if (event.target instanceof Element && event.target.closest('[role="dialog"], [data-slot="dialog-content"]')) return
    startY.current = event.touches[0].clientY
    startX.current = event.touches[0].clientX
    tracking.current = true
  }

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    if (!tracking.current || startY.current === null || startX.current === null || event.touches.length !== 1) return
    const dy = event.touches[0].clientY - startY.current
    const dx = Math.abs(event.touches[0].clientX - startX.current)
    if (dx > 28 && dy < 24) {
      tracking.current = false
      setPullPx(0)
      setState('idle')
      return
    }
    if (dy <= 0) {
      setPullPx(0)
      setState('idle')
      return
    }
    const damped = Math.min(92, Math.round(dy * 0.45))
    setPullPx(damped)
    setState(damped >= threshold ? 'ready' : 'pulling')
  }

  const handleTouchEnd = () => {
    if (!tracking.current) return
    tracking.current = false
    startY.current = null
    startX.current = null

    if (pullPx >= threshold) {
      setState('refreshing')
      setPullPx(52)
      void Promise.resolve(onRefresh())
        .catch(() => undefined)
        .finally(() => {
          setState('done')
          setPullPx(44)
          window.setTimeout(() => {
            setState('idle')
            setPullPx(0)
          }, 850)
        })
      return
    }

    setState('idle')
    setPullPx(0)
  }

  return (
    <div
      className={cn('relative', className)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      <div
        aria-live="polite"
        className="pointer-events-none flex items-center justify-center overflow-hidden transition-all duration-200 lg:hidden"
        style={{ height: pullPx > 4 ? `${pullPx}px` : '0px', opacity: pullPx > 12 ? 1 : 0 }}
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--mobile-text)] shadow-sm">
          {state === 'done' ? (
            <>
              <Check className="size-3.5 text-emerald-500" />
              <span>Data diperbarui</span>
            </>
          ) : (
            <>
              <RefreshCw
                className={cn(
                  'size-3.5 text-[var(--mobile-primary)] transition-transform',
                  state === 'refreshing' && 'animate-spin',
                  state === 'ready' && 'rotate-180',
                )}
              />
              <span>
                {state === 'refreshing'
                  ? 'Menyegarkan data...'
                  : state === 'ready'
                    ? 'Lepas untuk muat ulang'
                    : 'Tarik untuk muat ulang'}
              </span>
            </>
          )}
        </div>
      </div>
      {children}
    </div>
  )
}

/**
 * Horizontal swipe navigation across mobile bottom-navigation routes.
 * Respects dialogs, horizontal scroll-snap strips, tables, and form inputs so it never fights scrolling.
 */
export function useSwipeTabs({
  paths,
  labels,
  currentPath,
  onNavigate,
  disabled = false,
}: {
  paths: string[]
  labels: string[]
  currentPath: string
  onNavigate: (path: string) => void
  disabled?: boolean
}) {
  const start = useRef<{ x: number; y: number; time: number; blocked: boolean } | null>(null)
  const [hint, setHint] = useState<{ direction: 'prev' | 'next'; label: string } | null>(null)
  const currentIndex = paths.indexOf(currentPath)

  useEffect(() => {
    setHint(null)
  }, [currentPath])

  const onTouchStart = useCallback((event: TouchEvent<HTMLElement>) => {
    if (disabled || currentIndex < 0 || window.innerWidth >= 1024 || event.touches.length !== 1) {
      start.current = null
      return
    }
    const blocked = isInsideNoSwipeZone(event.target)
    start.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
      time: Date.now(),
      blocked,
    }
  }, [currentIndex, disabled])

  const onTouchMove = useCallback((event: TouchEvent<HTMLElement>) => {
    const origin = start.current
    if (!origin || origin.blocked || currentIndex < 0 || event.touches.length !== 1) return
    const dx = event.touches[0].clientX - origin.x
    const dy = event.touches[0].clientY - origin.y

    if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx)) {
      origin.blocked = true
      setHint(null)
      return
    }

    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && currentIndex < paths.length - 1) {
        setHint({ direction: 'next', label: labels[currentIndex + 1] ?? '' })
      } else if (dx > 0 && currentIndex > 0) {
        setHint({ direction: 'prev', label: labels[currentIndex - 1] ?? '' })
      } else {
        setHint(null)
      }
    }
  }, [currentIndex, labels, paths.length])

  const onTouchEnd = useCallback((event: TouchEvent<HTMLElement>) => {
    const origin = start.current
    start.current = null
    setHint(null)
    if (!origin || origin.blocked || currentIndex < 0 || event.changedTouches.length !== 1) return

    const dx = event.changedTouches[0].clientX - origin.x
    const dy = event.changedTouches[0].clientY - origin.y
    const elapsed = Date.now() - origin.time

    if (elapsed > 750) return
    if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.45) return

    if (dx < 0 && currentIndex < paths.length - 1) {
      onNavigate(paths[currentIndex + 1])
    } else if (dx > 0 && currentIndex > 0) {
      onNavigate(paths[currentIndex - 1])
    }
  }, [currentIndex, onNavigate, paths])

  const indicator = hint ? (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed top-1/2 z-40 -translate-y-1/2 rounded-full border border-blue-400/40 bg-blue-600/92 px-3 py-1.5 text-xs font-bold text-white shadow-lg backdrop-blur lg:hidden',
        hint.direction === 'next' ? 'right-3' : 'left-3',
      )}
    >
      <span className="inline-flex items-center gap-1">
        {hint.direction === 'prev' && <ChevronLeft className="size-3.5" />}
        {hint.label}
        {hint.direction === 'next' && <ChevronRight className="size-3.5" />}
      </span>
    </div>
  ) : null

  return {
    handlers: { onTouchStart, onTouchMove, onTouchEnd },
    indicator,
  }
}
