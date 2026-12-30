import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import {
  Bell,
  Check,
  ChevronDown,
  Download,
  MapPin,
  Moon,
  Mic,
  MessageCircle,
  QrCode,
  ScanLine,
  Search,
  Settings,
  Store,
  Sun,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'

import { TransactionWorkflow } from '@/components/inventory/transaction-workflow'
import { BottomSheetDragHandle, PullToRefreshContainer, useSwipeTabs } from '@/components/shared/mobile-gestures'
import { SpotlightSearch } from '@/components/shared/spotlight-search'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useBrandingPhoto } from '@/hooks/use-branding-photo'
import { useInventory } from '@/hooks/use-inventory'
import { useThemeMode } from '@/hooks/use-theme-mode'
import { useToast } from '@/hooks/use-toast'
import { UPDATE_AVAILABLE_EVENT, type AvailableUpdate } from '@/lib/app-update-service'
import { buildWhatsAppSummary, matchProduct } from '@/lib/format'
import { mobileNavigation, navigationItems, routes } from '@/lib/navigation'
import { inventoryNotificationContent, INVENTORY_NOTIFICATION_ID, prepareInventoryNotification, showInventoryNotification } from '@/lib/android-notifications'
import { cn } from '@/lib/utils'

function isActive(currentPath: string, targetPath: string) {
  if (targetPath === routes.reports && Object.values(routes).filter(p => /laporan|pendapatan/.test(p)).includes(currentPath)) return true
  if (targetPath === routes.dashboard) {
    return currentPath === routes.dashboard
  }

  return currentPath === targetPath
}

export function AppShell() {
  const location = useLocation()
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()
  const { activeStore, stores, products, history, loading, productsReady, mode, storeRole, setActiveStore, refresh } = useInventory()
  const isCashier = storeRole === 'cashier' || (mode === 'supabase' && storeRole === null)
  const { showToast } = useToast()
  const { photo: profilePhoto } = useBrandingPhoto()
  const [scanOpen, setScanOpen] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  const [spotlightOpen, setSpotlightOpen] = useState(false)
  const [storeSheetOpen, setStoreSheetOpen] = useState(false)
  const [switchingStoreId, setSwitchingStoreId] = useState('')
  const [pendingUpdate, setPendingUpdate] = useState<AvailableUpdate | null>(null)
  const [notificationReady, setNotificationReady] = useState(false)
  const [notificationIssue, setNotificationIssue] = useState('')
  const { theme, toggleTheme } = useThemeMode()
  const lastNotificationSignature = useRef('')
  const lastNotificationError = useRef('')
  const loadingRef = useRef(loading)
  const pendingNotificationVoice = useRef(false)
  const reportNotificationError = useCallback((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Notifikasi Android gagal ditampilkan. Ketuk lonceng untuk mencoba lagi.'
    setNotificationIssue(message)
    if (lastNotificationError.current !== message) {
      lastNotificationError.current = message
      showToast(message, 'error')
    }
  }, [showToast])
  const [search, setSearch] = useState('')
  const lowStockCount = useMemo(() => products.filter(product => product.stok <= 5).length, [products])
  const groupedNav = useMemo(
    () => {
      const accessible = isCashier
        ? navigationItems.filter(item => item.path === routes.dashboard || item.path === routes.qrisHistory)
        : navigationItems
      return {
        utama: accessible.filter((item) => item.group === 'utama'),
        laporan: accessible.filter((item) => item.group === 'laporan'),
      }
    },
    [isCashier],
  )
  const mobileItems = isCashier
    ? [...mobileNavigation.slice(0, 1), { label: 'QRIS', path: routes.qrisHistory, icon: QrCode }]
    : mobileNavigation
  const swipePaths = useMemo(() => mobileItems.map(item => item.path), [mobileItems])
  const swipeLabels = useMemo(() => mobileItems.map(item => item.label), [mobileItems])
  const normalizedPath = location.pathname === '/index.html' ? routes.dashboard : location.pathname
  const { handlers: swipeHandlers, indicator: swipeIndicator } = useSwipeTabs({
    paths: swipePaths,
    labels: swipeLabels,
    currentPath: normalizedPath,
    onNavigate: (target) => navigate(target),
    disabled: scanOpen || voiceOpen || spotlightOpen || storeSheetOpen,
  })

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSpotlightOpen(curr => !curr)
      }
    }
    const onUpdateAvailable = (event: Event) => {
      const detail = (event as CustomEvent<AvailableUpdate | null>).detail
      setPendingUpdate(detail ?? null)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener(UPDATE_AVAILABLE_EVENT, onUpdateAvailable)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener(UPDATE_AVAILABLE_EVENT, onUpdateAvailable)
    }
  }, [])

  const searchResults = useMemo(() => {
    if (!search.trim()) {
      return []
    }

    return products.filter((product) => matchProduct(product, search)).slice(0, 5)
  }, [products, search])

  useEffect(() => {
    loadingRef.current = loading
    if (loading || !pendingNotificationVoice.current) return
    pendingNotificationVoice.current = false
    const timer = window.setTimeout(() => setVoiceOpen(true), 0)
    return () => window.clearTimeout(timer)
  }, [loading])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let closed = false
    let removeListener: (() => Promise<void>) | undefined
    const setup = async () => {
      const listener = await LocalNotifications.addListener('localNotificationActionPerformed', action => {
        navigate(routes.dashboard)
        if (action.actionId === 'voice' && !isCashier) {
          if (loadingRef.current) pendingNotificationVoice.current = true
          else setVoiceOpen(true)
        }
      })
      removeListener = () => listener.remove()
      if (closed) { await listener.remove(); return }
      await prepareInventoryNotification()
      if (!closed) setNotificationReady(true)
    }
    void setup().catch(error => { if (!closed) reportNotificationError(error) })
    return () => {
      closed = true
      if (removeListener) void removeListener()
    }
  }, [isCashier, navigate, reportNotificationError])

  const notificationStoreName = activeStore?.name ?? 'Inventory'
  const notificationContent = useMemo(
    () => inventoryNotificationContent(notificationStoreName, products),
    [notificationStoreName, products],
  )
  const notificationDetails = notificationContent.inboxList?.join('|') ?? ''
  const notificationSignature = `${activeStore?.id ?? ''}|${notificationContent.title}|${notificationContent.body}|${notificationDetails}`
  useEffect(() => {
    if (!notificationReady) return
    if (lastNotificationSignature.current === notificationSignature) return
    const timer = window.setTimeout(() => {
      void showInventoryNotification(notificationStoreName, products)
        .then(() => {
          lastNotificationSignature.current = notificationSignature
          lastNotificationError.current = ''
          setNotificationIssue('')
        })
        .catch(reportNotificationError)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [notificationReady, notificationSignature, notificationStoreName, products, reportNotificationError])

  useEffect(() => {
    if (!notificationReady) return
    const restoreNotification = () => {
      void LocalNotifications.getDeliveredNotifications()
        .then(({ notifications }) => {
          if (notifications.some(notification => notification.id === INVENTORY_NOTIFICATION_ID)) return
          return showInventoryNotification(notificationStoreName, products).then(() => {
            lastNotificationSignature.current = notificationSignature
            lastNotificationError.current = ''
            setNotificationIssue('')
          })
        })
        .catch(reportNotificationError)
    }
    const onVisibilityChange = () => { if (!document.hidden) restoreNotification() }
    window.addEventListener('focus', restoreNotification)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('focus', restoreNotification)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [notificationReady, notificationSignature, notificationStoreName, products, reportNotificationError])

  const enableNotifications = async () => {
    if (!Capacitor.isNativePlatform()) {
      showToast('Notifikasi panel tersedia di aplikasi Android.', 'success')
      return
    }
    try {
      await prepareInventoryNotification(true)
      await showInventoryNotification(notificationStoreName, products)
      lastNotificationSignature.current = notificationSignature
      lastNotificationError.current = ''
      setNotificationIssue('')
      setNotificationReady(true)
      showToast('Notifikasi inventory aktif di panel Android.', 'success')
    } catch (error) { reportNotificationError(error) }
  }

  const handleSelectStore = async (storeId: string) => {
    if (switchingStoreId || storeId === activeStore?.id) {
      setStoreSheetOpen(false)
      return
    }
    setSwitchingStoreId(storeId)
    try {
      await setActiveStore(storeId)
      const chosen = stores.find(store => store.id === storeId)
      setStoreSheetOpen(false)
      if (chosen) showToast(`Pindah ke ${chosen.name}`, 'success')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Gagal berpindah toko', 'error')
    } finally {
      setSwitchingStoreId('')
    }
  }

  const handleShutdown = () => {
    const phone = localStorage.getItem('whatsappPhone') ?? ''
    const message = buildWhatsAppSummary(history, activeStore?.name ?? 'ABElektronik')
    const target = phone
      ? `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`
      : `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`

    window.open(target, '_blank', 'noopener,noreferrer')
    showToast('Ringkasan WhatsApp disiapkan', 'success')
  }

  const waitingForNativeStoreRole = Capacitor.isNativePlatform()
    && mode === 'supabase'
    && Boolean(activeStore)
    && storeRole === null
    && loading

  if ((loading && !productsReady) || waitingForNativeStoreRole) return <InitialAppSkeleton />

  const storeInitials = (activeStore?.name ?? 'AB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'AB'

  return (
    <div className="app-frame min-h-screen text-white">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-r border-white/10 bg-[#0d1526]/92 p-4 shadow-2xl backdrop-blur-2xl lg:flex">
        <button
          type="button"
          onClick={() => navigate(routes.dashboard)}
          className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left transition hover:border-blue-400/40 hover:bg-blue-500/10"
        >
          <div className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1d5eff] to-[#3b82f6] font-bold text-white shadow-lg shadow-blue-500/25">
            AB
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-white">ABElektronik</p>
            <p className="text-xs text-white/55">Inventory V3.1</p>
          </div>
        </button>

        <div className="mt-5 space-y-1.5">
          <p className="px-3 text-xs font-semibold uppercase tracking-wider text-white/40">Utama</p>
          {groupedNav.utama.map((item) => (
            <NavItem key={item.path} item={item} active={isActive(location.pathname, item.path)} />
          ))}
        </div>

        <div className="mt-6 space-y-1.5">
          <p className="px-3 text-xs font-semibold uppercase tracking-wider text-white/40">Laporan</p>
          {groupedNav.laporan.map((item) => (
            <NavItem key={item.path} item={item} active={isActive(location.pathname, item.path)} />
          ))}
        </div>

        <div className="mt-auto space-y-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs text-white/55">Mode data</p>
              <Badge className={cn(mode === 'supabase' ? 'bg-emerald-400/20 text-emerald-200' : 'bg-amber-400/20 text-amber-200')}>
                {mode === 'supabase' ? 'Supabase' : 'Demo'}
              </Badge>
            </div>
            <p className="mt-2 truncate text-sm font-medium text-white">{activeStore?.name ?? 'Belum ada toko'}</p>
          </div>
          <a
            href="https://alfajrin.dev"
            target="_blank"
            rel="noreferrer"
            className="block rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-white/48 transition hover:text-white"
          >
            ABElektronik V3 · Al Fajrin A A
          </a>
        </div>
      </aside>

      <header className="app-header sticky top-0 z-30 border-b border-white/10 bg-[#0d1526]/85 px-4 py-3 backdrop-blur-2xl lg:fixed lg:left-72 lg:right-0">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Profil toko"
            onClick={() => navigate(routes.profile)}
            className="rounded-2xl outline-none ring-blue-400/40 transition hover:ring-4"
          >
            <Avatar className="size-10">
              <AvatarImage src={profilePhoto || activeStore?.photo || undefined} />
              <AvatarFallback className="bg-blue-600 font-bold text-white">{storeInitials}</AvatarFallback>
            </Avatar>
          </button>

          <div className="min-w-0 flex-1 lg:hidden">
            <button
              type="button"
              aria-label="Pilih toko cabang"
              onClick={() => setStoreSheetOpen(true)}
              className="flex max-w-full items-center gap-1.5 text-left text-sm font-bold"
            >
              <span className="truncate">{activeStore?.name ?? 'ABElektronik'}</span>
              <ChevronDown className="size-4 shrink-0 text-[var(--mobile-primary)]" />
            </button>
            <p className="truncate text-xs text-white/52">
              {activeStore?.address?.split(',')[0] ?? 'Toko aktif'}
              {stores.length > 1 ? ` · ${stores.length} cabang` : ' · Toko aktif'}
            </p>
          </div>

          <div className={cn('relative hidden flex-1 lg:block', isCashier && 'lg:hidden')}>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari produk, brand, barcode (Ctrl+K Spotlight)"
              className="h-11 border-white/12 bg-white/[0.07] pl-10 pr-24 text-white placeholder:text-white/40"
            />
            <button
              type="button"
              onClick={() => setSpotlightOpen(true)}
              aria-label="Buka pencarian Spotlight"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg border border-white/15 bg-white/8 px-2 py-1 font-mono text-[11px] font-semibold text-white/70 transition hover:bg-white/15 hover:text-white"
            >
              ⌘K
            </button>
            {searchResults.length ? (
              <div className="absolute left-0 right-0 top-12 z-50 rounded-2xl border border-white/12 bg-[#131c31]/98 p-2 shadow-2xl backdrop-blur-xl">
                {searchResults.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => {
                      setSearch('')
                      navigate(`${routes.products}?q=${encodeURIComponent(product.namaBarang)}`)
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-white/8"
                  >
                    <span>
                      <span className="block text-sm font-medium text-white">{product.namaBarang}</span>
                      <span className="text-xs text-white/48">{product.brand}</span>
                    </span>
                    <span className="font-mono text-xs text-blue-300">{product.stok}</span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="hidden min-w-64 lg:block">
            <Select value={activeStore?.id ?? ''} onValueChange={(value) => void setActiveStore(value).catch(e => showToast(e.message, 'error'))}>
              <SelectTrigger className="h-11 border-white/12 bg-white/[0.07] text-white">
                <SelectValue placeholder="Pilih toko" />
              </SelectTrigger>
              <SelectContent>
                {stores.map((store) => (
                  <SelectItem key={store.id} value={store.id}>
                    {store.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                aria-label="Ganti tema"
                onClick={toggleTheme}
                className={cn(
                  'hidden border-white/12 text-white hover:bg-white/12 sm:inline-flex',
                  theme === 'light' ? 'bg-amber-300/18' : 'bg-blue-400/14',
                )}
              >
                {theme === 'dark' ? <Moon className="size-4" /> : <Sun className="size-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Theme</TooltipContent>
          </Tooltip>

          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label="Cari cepat Spotlight"
            title="Cari cepat (Spotlight)"
            onClick={() => setSpotlightOpen(true)}
            className="border-white/12 bg-white/[0.07] text-white hover:bg-white/12 lg:hidden"
          >
            <Search className="size-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label={notificationIssue ? 'Periksa notifikasi Android' : 'Aktifkan notifikasi Android'}
            title={notificationIssue || 'Aktifkan notifikasi Android'}
            onClick={() => void enableNotifications()}
            className={cn('relative border-white/12 bg-white/[0.07] text-white hover:bg-white/12', notificationIssue && 'border-rose-400/60')}
          >
            <Bell className="size-4" />
            {(notificationIssue || lowStockCount > 0) && (
              <span className={cn('absolute right-2 top-2 size-2 rounded-full', notificationIssue ? 'bg-rose-500' : 'bg-amber-400')} />
            )}
          </Button>

          <Button aria-label="Buka scanner" variant="outline" size="icon-lg" onClick={() => setScanOpen(true)} className="hidden"><ScanLine /></Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="hidden h-11 border-white/12 bg-white/[0.07] text-white hover:bg-white/12 lg:inline-flex"
              >
                <Store className="size-4" />
                Profil
                <ChevronDown className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem aria-label="Profil toko" onClick={() => navigate(routes.profile)}><Store className="size-4" />Profil toko</DropdownMenuItem>
              {!isCashier ? <DropdownMenuItem onClick={() => navigate(routes.settings)}><Settings className="size-4" />Pengaturan</DropdownMenuItem> : null}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label="Ringkasan WhatsApp"
            onClick={handleShutdown}
            className="hidden border-emerald-300/25 bg-emerald-400/12 text-emerald-100 hover:bg-emerald-400/20 lg:inline-flex"
          >
            <MessageCircle className="size-4" />
          </Button>
        </div>
      </header>

      {!isCashier ? (
        <Button
          aria-label="Buka Voice AI"
          onClick={() => setVoiceOpen(true)}
          className="v3-btn-primary fixed bottom-7 right-36 z-40 hidden h-[52px] rounded-2xl bg-gradient-to-r from-[#1d5eff] to-[#2563eb] text-white shadow-lg shadow-blue-600/30 hover:brightness-105 lg:inline-flex"
        >
          <Mic />Voice AI
        </Button>
      ) : null}

      <main
        className="app-main px-4 pb-28 pt-5 lg:ml-72 lg:px-8 lg:pb-10 lg:pt-24"
        {...swipeHandlers}
      >
        {swipeIndicator}
        {pendingUpdate && (
          <button
            type="button"
            onClick={() => (window as Window & { __abOpenUpdatePrompt?: () => void }).__abOpenUpdatePrompt?.()}
            className="mb-3 flex w-full items-center justify-between gap-2 rounded-2xl border border-blue-500/35 bg-blue-500/12 px-3.5 py-2.5 text-left text-xs font-semibold text-blue-700 transition hover:bg-blue-500/18 dark:text-blue-200"
          >
            <span className="inline-flex items-center gap-2">
              <Download className="size-4 shrink-0 text-blue-600 dark:text-blue-300" />
              <span>Update <strong>v{pendingUpdate.version}</strong> tersedia — ketuk untuk pasang tanpa uninstall</span>
            </span>
          </button>
        )}
        <PullToRefreshContainer onRefresh={refresh} disabled={scanOpen || voiceOpen || spotlightOpen || storeSheetOpen}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={location.pathname}
              initial={reduceMotion ? false : { opacity: 0, y: 6, scale: 0.996 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -4, scale: 0.998 }}
              transition={{ duration: reduceMotion ? 0 : 0.15, ease: 'easeOut' }}
            >
              {isCashier && (location.pathname === routes.dashboard || location.pathname === '/index.html') ? (
                <section className="mx-auto grid max-w-xl justify-items-center gap-4 rounded-3xl border border-blue-400/20 bg-blue-500/[0.07] p-7 text-center sm:p-10">
                  <ScanLine className="size-10 text-blue-400" />
                  <div>
                    <h1 className="text-2xl font-bold text-white">Transaksi barang keluar</h1>
                    <p className="mt-2 text-sm text-white/55">Pindai barcode barang untuk mencatat penjualan di {activeStore?.name ?? 'cabang aktif'}.</p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button type="button" onClick={() => setScanOpen(true)} className="bg-blue-600 text-white hover:bg-blue-500"><ScanLine className="size-4" />Scan barang</Button>
                    <Button type="button" variant="outline" onClick={() => navigate(routes.qrisHistory)}>Riwayat QRIS</Button>
                  </div>
                </section>
              ) : isCashier && ![routes.qrisHistory, routes.profile].includes(location.pathname) ? (
                <section role="alert" className="mx-auto max-w-xl rounded-2xl border border-amber-200/15 bg-amber-200/[0.06] p-6 text-center text-sm text-amber-50/80">
                  Akun kasir hanya dapat mencatat barang keluar melalui pemindaian barcode.{' '}
                  <Button type="button" variant="outline" className="mt-4" onClick={() => navigate(routes.dashboard)}>Kembali ke transaksi</Button>
                </section>
              ) : (
                <Outlet
                  context={{
                    openScanner: () => setScanOpen(true),
                    openVoice: () => setVoiceOpen(true),
                    openWhatsApp: handleShutdown,
                    openSpotlight: () => setSpotlightOpen(true),
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </PullToRefreshContainer>
      </main>

      <nav
        aria-label="Navigasi mobile"
        className={cn(
          'mobile-bottom-nav fixed inset-x-3 bottom-3 z-50 grid items-end rounded-t-3xl border border-white/12 bg-[#131c31]/95 px-2 pb-2 pt-3 shadow-2xl lg:hidden',
          isCashier ? 'grid-cols-[1fr_72px_1fr]' : 'grid-cols-[1fr_1fr_72px_1fr_1fr]',
        )}
      >
        {mobileItems.slice(0, isCashier ? 1 : 2).map((item) => (
          <MobileNavItem key={item.path} item={item} active={isActive(location.pathname, item.path)} />
        ))}
        {isCashier ? (
          <button
            type="button"
            aria-label="Scan barang keluar"
            title="Scan barang keluar"
            onClick={() => setScanOpen(true)}
            className="v3-preserve-color -mt-9 -translate-y-2.5 flex size-15 items-center justify-center justify-self-center rounded-2xl bg-gradient-to-br from-[#1d5eff] to-[#2563eb] text-white ring-4 ring-blue-500/20 shadow-[0_14px_30px_rgba(29,94,255,0.38)]"
          >
            <ScanLine className="size-5" />
          </button>
        ) : (
          <button
            type="button"
            aria-label="Buka Voice AI"
            title="Voice AI"
            onClick={() => setVoiceOpen(true)}
            className="nav-voice v3-preserve-color -mt-9 -translate-y-2.5 flex size-15 items-center justify-center justify-self-center rounded-2xl bg-gradient-to-br from-[#1d5eff] to-[#2563eb] text-white ring-4 ring-blue-500/20 shadow-[0_14px_30px_rgba(29,94,255,0.38)] transition-[transform,box-shadow] duration-200 hover:scale-[1.03] active:scale-95"
          >
            <Mic className="size-5" />
          </button>
        )}
        {mobileItems.slice(isCashier ? 1 : 2).map((item) => (
          <MobileNavItem key={item.path} item={item} active={isActive(location.pathname, item.path)} />
        ))}
      </nav>

      <Button
        type="button"
        onClick={() => setScanOpen(true)}
        className="v3-btn-primary fixed bottom-7 right-7 z-50 hidden h-[52px] rounded-2xl bg-gradient-to-r from-[#1d5eff] to-[#0ea5e9] px-5 text-white shadow-[0_16px_44px_rgba(29,94,255,0.34)] hover:-translate-y-0.5 lg:inline-flex"
      >
        <ScanLine className="size-5" />
        Scan
      </Button>

      {/* Instant Store Switcher Bottom Sheet (Mobile) */}
      <Dialog open={storeSheetOpen} onOpenChange={setStoreSheetOpen}>
        <DialogContent className="border-white/12 bg-[#131c31] text-white sm:max-w-md max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
          <BottomSheetDragHandle onDismiss={() => setStoreSheetOpen(false)} />
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white">
              <Store className="size-5 text-blue-500" />
              Pilih Toko / Cabang
            </DialogTitle>
            <DialogDescription>
              Ketuk cabang untuk langsung berpindah data stok dan transaksi.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[48dvh] space-y-2 overflow-y-auto py-1">
            {stores.map((store) => {
              const selected = store.id === activeStore?.id
              const busy = switchingStoreId === store.id
              return (
                <button
                  key={store.id}
                  type="button"
                  disabled={Boolean(switchingStoreId)}
                  onClick={() => void handleSelectStore(store.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition',
                    selected
                      ? 'border-blue-500/60 bg-blue-500/10'
                      : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] hover:border-blue-400/50',
                  )}
                >
                  <span className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl font-bold',
                    selected ? 'bg-blue-600 text-white' : 'bg-blue-500/12 text-blue-600 dark:text-blue-300',
                  )}>
                    <Store className="size-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{store.name}</span>
                    <span className="mt-0.5 flex items-center gap-1 truncate text-xs opacity-70">
                      <MapPin className="size-3 shrink-0" />
                      {store.address || 'Alamat belum diisi'}
                    </span>
                  </span>
                  {selected ? (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-600 text-white">
                      <Check className="size-4" />
                    </span>
                  ) : busy ? (
                    <span className="text-xs font-semibold text-blue-500">Memuat…</span>
                  ) : null}
                </button>
              )
            })}
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setStoreSheetOpen(false)
                navigate(routes.profile)
              }}
            >
              <Settings className="size-4" />
              Kelola Toko & Cabang
            </Button>
            <Button type="button" onClick={() => setStoreSheetOpen(false)}>Tutup</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SpotlightSearch
        open={spotlightOpen}
        onOpenChange={setSpotlightOpen}
        products={products}
        isCashier={isCashier}
        theme={theme}
        onOpenScanner={() => setScanOpen(true)}
        onOpenVoice={() => setVoiceOpen(true)}
        onOpenStoreSwitch={() => setStoreSheetOpen(true)}
        onToggleTheme={toggleTheme}
        onOpenWhatsApp={handleShutdown}
      />

      <TransactionWorkflow key={activeStore?.id} scannerOpen={scanOpen} onScannerOpenChange={setScanOpen} voiceOpen={voiceOpen} onVoiceOpenChange={setVoiceOpen} />
    </div>
  )
}

function InitialAppSkeleton() {
  const nativeApp = Capacitor.isNativePlatform()

  return (
    <div role="status" className={cn('app-frame min-h-screen text-white', nativeApp && 'native-initial-loading')} aria-busy="true" aria-label="Memuat data toko">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-r border-white/10 bg-[#0d1526]/92 p-4 shadow-2xl backdrop-blur-2xl lg:flex">
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-3">
          <Skeleton className="size-11 rounded-2xl" />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-28" /><Skeleton className="h-3 w-36" /></div>
        </div>
        <div className="mt-6 space-y-3">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      </aside>

      <header className="app-header sticky top-0 z-30 border-b border-white/10 bg-[#0d1526]/85 px-4 py-3 backdrop-blur-2xl lg:fixed lg:left-72 lg:right-0">
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 shrink-0 rounded-2xl" />
          <div className="min-w-0 flex-1 space-y-2 lg:hidden">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-48 max-w-full" />
          </div>
          <div className="hidden flex-1 space-y-2 lg:block"><Skeleton className="h-10 w-full rounded-xl" /></div>
          <Skeleton className="size-11 shrink-0 rounded-2xl" />
        </div>
      </header>

      <main className="app-main px-4 pb-28 pt-5 lg:ml-72 lg:px-8 lg:pb-10 lg:pt-24">
        {nativeApp ? <NativeDashboardSkeleton /> : (
          <section
            className="mx-auto grid max-w-xl justify-items-center gap-5 rounded-3xl border border-blue-400/20 bg-blue-500/[0.06] p-7 text-center sm:p-10"
            aria-label="Memuat halaman transaksi"
          >
            <Skeleton className="size-14 rounded-2xl" />
            <Skeleton className="h-9 w-64 max-w-full" />
            <div className="grid w-full justify-items-center gap-2">
              <Skeleton className="h-4 w-72 max-w-full" />
              <Skeleton className="h-4 w-40 max-w-full" />
            </div>
            <div className="flex w-full flex-wrap justify-center gap-3">
              <Skeleton className="h-12 w-36 rounded-xl" />
              <Skeleton className="h-12 w-36 rounded-xl" />
            </div>
          </section>
        )}
      </main>

      <nav aria-label="Navigasi mobile" aria-hidden="true" className={cn('mobile-bottom-nav fixed inset-x-3 bottom-3 z-50 grid items-end rounded-t-3xl border border-white/12 bg-[#131c31]/95 px-2 pb-2 pt-3 shadow-2xl lg:hidden', nativeApp ? 'grid-cols-[1fr_1fr_72px_1fr_1fr]' : 'grid-cols-[1fr_72px_1fr]')}>
        {nativeApp ? <>
          <StartupNavItem />
          <StartupNavItem />
          <Skeleton className="-mt-9 -translate-y-2.5 size-15 justify-self-center rounded-2xl" />
          <StartupNavItem />
          <StartupNavItem />
        </> : <>
          <StartupNavItem />
          <Skeleton className="-mt-9 -translate-y-2.5 size-15 justify-self-center rounded-2xl" />
          <StartupNavItem />
        </>}
      </nav>
    </div>
  )
}

function NativeDashboardSkeleton() {
  return (
    <div className="mobile-dashboard native-initial-dashboard" aria-label="Memuat ringkasan toko">
      <div className="mobile-page-heading">
        <div className="grid gap-2">
          <Skeleton className="h-8 w-48 bg-[var(--mobile-elevated)]" />
          <Skeleton className="h-4 w-32 bg-[var(--mobile-elevated)]" />
        </div>
        <Skeleton className="h-10 w-[84px] rounded-xl bg-[var(--mobile-elevated)]" />
      </div>

      <section className="revenue-hero" aria-label="Memuat pendapatan hari ini">
        <Skeleton className="h-4 w-32 bg-white/20" />
        <Skeleton className="mt-3 h-9 w-28 bg-white/20" />
        <div className="mt-3 flex items-center gap-2">
          <Skeleton className="h-6 w-20 rounded-full bg-white/20" />
          <Skeleton className="h-3 w-28 bg-white/20" />
        </div>
      </section>

      <section className="mobile-metrics" aria-label="Memuat metrik toko">
        {['produk', 'transaksi', 'stok'].map((item) => (
          <div key={item} className="flex min-h-[86px] min-w-0 flex-col items-start justify-center gap-1 rounded-[18px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3 py-3">
            <Skeleton className="size-4 bg-[var(--mobile-elevated)]" />
            <Skeleton className="h-3 w-16 max-w-full bg-[var(--mobile-elevated)]" />
            <Skeleton className="h-5 w-8 bg-[var(--mobile-elevated)]" />
          </div>
        ))}
      </section>

      <section className="mobile-quick-actions" aria-label="Memuat aksi cepat">
        {['masuk', 'keluar', 'scan', 'tambah'].map((item) => (
          <div key={item} className="flex flex-col items-center gap-1.5">
            <Skeleton className="size-[54px] rounded-[18px] bg-[var(--mobile-elevated)]" />
            <Skeleton className="h-3 w-10 bg-[var(--mobile-elevated)]" />
          </div>
        ))}
      </section>

      <section className="mobile-chart-card" aria-label="Memuat grafik pendapatan tujuh hari">
        <div className="section-heading">
          <Skeleton className="h-5 w-36 bg-[var(--mobile-elevated)]" />
          <Skeleton className="h-4 w-12 bg-[var(--mobile-elevated)]" />
        </div>
        <Skeleton className="mt-4 h-7 w-28 bg-[var(--mobile-elevated)]" />
        <Skeleton className="mt-1 h-3 w-44 max-w-full bg-[var(--mobile-elevated)]" />
        <div className="mt-2 grid h-[122px] grid-cols-7 items-end gap-1.5" aria-hidden="true">
          {[36, 74, 52, 88, 61, 42, 69].map((height, index) => (
            <Skeleton key={index} className="w-full rounded-t-md bg-[var(--mobile-elevated)]" style={{ height: `${height}%` }} />
          ))}
        </div>
      </section>
    </div>
  )
}

function StartupNavItem() {
  return (
    <div className="flex min-h-14 flex-col items-center justify-center gap-1">
      <Skeleton className="size-10 rounded-[13px]" />
      <Skeleton className="h-3 w-10" />
    </div>
  )
}

function NavItem({
  item,
  active,
}: {
  item: (typeof navigationItems)[number]
  active: boolean
}) {
  const Icon = item.icon

  return (
    <NavLink
      to={item.path}
      className={cn(
        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/65 transition hover:bg-white/[0.08] hover:text-white',
        active && 'bg-blue-500/18 text-white shadow-[0_0_24px_rgba(59,130,246,0.16)]',
      )}
    >
      <span
        className={cn(
          'absolute left-0 top-2 h-7 w-1 rounded-full bg-blue-400 opacity-0 transition',
          active && 'opacity-100',
        )}
      />
      <Icon className={cn('size-4 transition group-hover:scale-110', active && 'text-blue-300')} />
      <span>{item.label}</span>
    </NavLink>
  )
}

function MobileNavItem({
  item,
  active,
}: {
  item: (typeof mobileNavigation)[number]
  active: boolean
}) {
  const Icon = item.icon

  return (
    <NavLink
      to={item.path}
      className={cn(
        'group flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-2xl px-1 text-[11px] text-slate-500 transition-colors duration-200 dark:text-slate-400',
        active && 'text-[#1d5eff] dark:text-blue-400',
      )}
    >
      <span className="relative flex size-10 items-center justify-center rounded-2xl">
        {active ? (
          <motion.span
            layoutId="mobile-nav-active-indicator"
            className="absolute inset-0 rounded-2xl bg-[#eff4ff] shadow-[0_6px_18px_rgba(29,94,255,0.16)] dark:bg-blue-500/20"
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          />
        ) : null}
        <Icon
          strokeWidth={active ? 2.4 : 2}
          className={cn(
            'relative z-10 size-5 transition-[color,transform] duration-200 group-hover:scale-105',
            active && 'scale-105 text-[#1d5eff] dark:text-blue-300',
          )}
        />
      </span>
      <span className={cn('transition-colors duration-200', active && 'font-semibold')}>
        {item.label}
      </span>
    </NavLink>
  )
}
