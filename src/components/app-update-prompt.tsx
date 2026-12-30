import { Capacitor } from '@capacitor/core'
import { Download, RefreshCw, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { BottomSheetDragHandle } from '@/components/shared/mobile-gestures'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { useToast } from '@/hooks/use-toast'
import { ABAppUpdate } from '@/lib/android-app-update'
import {
  checkAvailableAppUpdate,
  UPDATE_AVAILABLE_EVENT,
  UPDATE_CHECK_INTERVAL_MS,
  UPDATE_CHECK_KEY,
  UPDATE_DISMISSED_KEY,
  UPDATE_SESSION_DISMISSED_KEY,
  type AvailableUpdate,
} from '@/lib/app-update-service'

type UpdateWindow = Window & {
  __abOpenUpdatePrompt?: () => void
}

function readSessionDismissed() {
  try {
    return sessionStorage.getItem(UPDATE_SESSION_DISMISSED_KEY)
  } catch {
    return null
  }
}

function writeSessionDismissed(version: string) {
  try {
    sessionStorage.setItem(UPDATE_SESSION_DISMISSED_KEY, version)
  } catch {
    // Ignore storage errors
  }
}

export function AppUpdatePrompt() {
  const { showToast } = useToast()
  const [update, setUpdate] = useState<AvailableUpdate | null>(null)
  const [open, setOpen] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [progress, setProgress] = useState(0)
  const waitingForInstallPermission = useRef(false)

  useEffect(() => {
    document.documentElement.dataset.updatePromptOpen = open ? '1' : '0'
    return () => {
      document.documentElement.dataset.updatePromptOpen = '0'
    }
  }, [open])

  useEffect(() => {
    const win = window as UpdateWindow
    win.__abOpenUpdatePrompt = () => {
      if (update) setOpen(true)
    }
    return () => {
      delete win.__abOpenUpdatePrompt
    }
  }, [update])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    // Clear any legacy permanent localStorage dismissal so startup auto-modal always works reliably
    try {
      localStorage.removeItem(UPDATE_DISMISSED_KEY)
    } catch {
      // Ignore storage errors
    }

    let cancelled = false
    let checkInProgress = false
    const check = async (forceStartupCheck = false) => {
      if (checkInProgress) return
      if (!forceStartupCheck) {
        const lastCheck = Number(localStorage.getItem(UPDATE_CHECK_KEY) ?? 0)
        if (Number.isFinite(lastCheck) && Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return
      }

      checkInProgress = true
      try {
        const current = await ABAppUpdate.getAppInfo()
        const { update: available } = await checkAvailableAppUpdate(current.versionName)
        localStorage.setItem(UPDATE_CHECK_KEY, String(Date.now()))
        if (cancelled) return

        window.dispatchEvent(new CustomEvent(UPDATE_AVAILABLE_EVENT, { detail: available }))

        if (available) {
          setUpdate(available)
          if (readSessionDismissed() !== available.version) {
            setOpen(true)
          }
        } else {
          setUpdate(null)
        }
      } catch {
        // Update checks are best-effort and must never block inventory startup.
      } finally {
        checkInProgress = false
      }
    }

    // Always run an immediate check on fresh APK open / login (bypassing 30-min cooldown)
    void check(true)

    const checkTimer = window.setInterval(() => { void check(false) }, UPDATE_CHECK_INTERVAL_MS)
    const checkOnResume = () => {
      if (!document.hidden) void check(false)
    }
    document.addEventListener('visibilitychange', checkOnResume)
    window.addEventListener('focus', checkOnResume)
    return () => {
      cancelled = true
      window.clearInterval(checkTimer)
      document.removeEventListener('visibilitychange', checkOnResume)
      window.removeEventListener('focus', checkOnResume)
    }
  }, [])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let disposed = false
    let remove: (() => Promise<void>) | undefined

    void ABAppUpdate.addListener('updateProgress', value => {
      if (!disposed) setProgress(Math.max(0, Math.min(100, value.percent)))
    }).then(handle => {
      remove = () => handle.remove()
      if (disposed) void handle.remove()
    })

    return () => {
      disposed = true
      if (remove) void remove()
    }
  }, [])

  const downloadUpdate = useCallback(async () => {
    if (!update || installing) return
    setInstalling(true)
    setProgress(0)
    try {
      await ABAppUpdate.downloadAndInstall({ url: update.apkUrl })
      setProgress(100)
      setInstalling(false)
      showToast('APK update siap. Lanjutkan instalasi pada dialog Android.', 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Update gagal diunduh'
      showToast(message, 'error')
      setInstalling(false)
    }
  }, [installing, showToast, update])

  const startUpdate = useCallback(async () => {
    if (!update || installing) return
    try {
      const permission = await ABAppUpdate.canInstallPackages()
      if (!permission.granted) {
        waitingForInstallPermission.current = true
        await ABAppUpdate.requestInstallPermission()
        showToast('Aktifkan “Izinkan dari sumber ini”, lalu kembali ke aplikasi.', 'success')
        return
      }
      await downloadUpdate()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Update tidak dapat dimulai'
      showToast(message, 'error')
    }
  }, [downloadUpdate, installing, showToast, update])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return

    const resumePendingInstall = () => {
      if (document.hidden || !waitingForInstallPermission.current || installing) return
      void ABAppUpdate.canInstallPackages().then(permission => {
        if (!permission.granted) return
        waitingForInstallPermission.current = false
        void downloadUpdate()
      })
    }

    document.addEventListener('visibilitychange', resumePendingInstall)
    window.addEventListener('focus', resumePendingInstall)
    return () => {
      document.removeEventListener('visibilitychange', resumePendingInstall)
      window.removeEventListener('focus', resumePendingInstall)
    }
  }, [downloadUpdate, installing])

  if (!update) return null
  const handleDialogChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) writeSessionDismissed(update.version)
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-md max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
        <BottomSheetDragHandle onDismiss={() => handleDialogChange(false)} />
        <DialogHeader>
          <div className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-blue-500/18 text-blue-500 dark:text-blue-300" aria-hidden="true">
            <Sparkles className="size-6" />
          </div>
          <DialogTitle className="flex items-center gap-2 text-white">
            <Download className="size-5 text-emerald-400" />
            Update aplikasi tersedia
          </DialogTitle>
          <DialogDescription className="text-white/60">
            {update.title} · versi {update.version}. Update dapat dipasang langsung tanpa menghapus aplikasi atau data.
          </DialogDescription>
        </DialogHeader>

        <section className="max-h-52 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.055] p-3.5" aria-label="Catatan pembaruan">
          <p className="text-sm font-bold text-white">Yang Baru</p>
          <ul className="mt-2 space-y-2">
            {update.notes.map((note, index) => (
              <li key={`${index}-${note}`} className="flex gap-2 text-sm leading-6 text-white/75">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-blue-500 dark:bg-blue-400" aria-hidden="true" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </section>

        {installing ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-white/55">
              <span>Mengunduh update</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <Progress value={progress} />
          </div>
        ) : null}

        <DialogFooter className="gap-2 sm:grid sm:grid-cols-2">
          <Button type="button" variant="outline" disabled={installing} onClick={() => handleDialogChange(false)}>
            Nanti
          </Button>
          <Button type="button" disabled={installing} onClick={() => void startUpdate()} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
            {installing ? <RefreshCw className="size-4 animate-spin" /> : <Download className="size-4" />}
            {installing ? 'Mengunduh' : 'Update sekarang'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
