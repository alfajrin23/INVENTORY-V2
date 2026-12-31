import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Flame,
  Layers,
  PackageCheck,
  PackageX,
  RefreshCw,
  Search,
  ShoppingCart,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { BottomSheetDragHandle } from '@/components/shared/mobile-gestures'
import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useInventory } from '@/hooks/use-inventory'
import { useRestockRecommendations } from '@/hooks/use-restock-recommendations'
import { useToast } from '@/hooks/use-toast'
import { clearShoppingNotification, showShoppingNotification } from '@/lib/android-notifications'
import { formatNumber } from '@/lib/format'
import {
  buildShoppingWhatsAppText,
  type RestockRecommendation,
  type RestockStatus,
} from '@/lib/restock'
import { smartMatchText } from '@/lib/smart-search'
import { cn } from '@/lib/utils'

type ShoppingFilter = 'semua' | RestockStatus

type CompletedShoppingItem = {
  id: string
  name: string
  brand: string
  quantity: number
  completedAt: string
}

type ShoppingModeState = {
  active: boolean
  completed: CompletedShoppingItem[]
}

const EMPTY_MODE: ShoppingModeState = { active: false, completed: [] }

function storageKey(storeId: string) {
  return `ab:shopping-mode:v1:${storeId}`
}

function readMode(storeId: string): ShoppingModeState {
  try {
    const raw = localStorage.getItem(storageKey(storeId))
    if (!raw) return EMPTY_MODE
    const parsed = JSON.parse(raw) as Partial<ShoppingModeState>
    return {
      active: Boolean(parsed.active),
      completed: Array.isArray(parsed.completed) ? parsed.completed : [],
    }
  } catch {
    return EMPTY_MODE
  }
}

function saveMode(storeId: string, state: ShoppingModeState) {
  localStorage.setItem(storageKey(storeId), JSON.stringify(state))
}

function statusLabel(status: RestockStatus) {
  if (status === 'habis') return 'Habis'
  if (status === 'kritis') return 'Menipis'
  return 'Laris'
}

function StatusIcon({ status }: { status: RestockStatus }) {
  if (status === 'habis') return <PackageX className="size-3.5" />
  if (status === 'kritis') return <TriangleAlert className="size-3.5" />
  return <Flame className="size-3.5" />
}

export function ShoppingPage() {
  const { activeStore, processTransaction, loading } = useInventory()
  const { recommendations, source, syncingDatabase, refreshRecommendations } = useRestockRecommendations()
  const { showToast } = useToast()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ShoppingFilter>('semua')
  const [onlySelling, setOnlySelling] = useState(false)
  const [mode, setMode] = useState<ShoppingModeState>(() => (activeStore?.id ? readMode(activeStore.id) : EMPTY_MODE))
  const [hydratedStoreId, setHydratedStoreId] = useState<string>(() => activeStore?.id ?? '')
  const [selected, setSelected] = useState<RestockRecommendation | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [saving, setSaving] = useState(false)
  const [copiedList, setCopiedList] = useState(false)
  const [notificationMessage, setNotificationMessage] = useState('')

  useEffect(() => {
    if (!activeStore?.id) {
      setMode(EMPTY_MODE)
      setHydratedStoreId('')
      return
    }
    setMode(readMode(activeStore.id))
    setHydratedStoreId(activeStore.id)
  }, [activeStore?.id])

  useEffect(() => {
    if (!activeStore?.id || hydratedStoreId !== activeStore.id) return
    saveMode(activeStore.id, mode)
  }, [activeStore?.id, hydratedStoreId, mode])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    if (!mode.active) {
      void clearShoppingNotification().catch(() => undefined)
      return
    }
    void showShoppingNotification(recommendations).catch(() => undefined)
  }, [mode.active, recommendations])

  const counts = useMemo(() => {
    let habis = 0
    let kritis = 0
    let laris = 0
    let topPriority = 0
    let totalSuggestedUnits = 0
    for (const item of recommendations) {
      if (item.status === 'habis') habis += 1
      else if (item.status === 'kritis') kritis += 1
      else laris += 1
      if (item.priorityScore >= 50) topPriority += 1
      totalSuggestedUnits += item.suggestedQty
    }
    return {
      semua: recommendations.length,
      habis,
      kritis,
      laris,
      topPriority,
      totalSuggestedUnits,
    }
  }, [recommendations])

  const filtered = useMemo(() => {
    return recommendations.filter(item => {
      if (filter !== 'semua' && item.status !== filter) return false
      if (onlySelling && item.sold30 <= 0 && item.sold90 <= 0) return false
      if (!query.trim()) return true
      return smartMatchText([item.name, item.brand, item.barcode, item.reason], query)
    })
  }, [filter, onlySelling, query, recommendations])

  const totalSessionItems = recommendations.length + mode.completed.length
  const progressPct = totalSessionItems > 0 ? Math.round((mode.completed.length / totalSessionItems) * 100) : 0

  const startMode = async () => {
    setNotificationMessage('')
    setMode({ active: true, completed: [] })
    if (!Capacitor.isNativePlatform()) return
    try {
      let permission = await LocalNotifications.checkPermissions()
      if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions()
      if (permission.display !== 'granted') {
        setNotificationMessage('Mode Belanja tetap aktif, tetapi notifikasi Android belum diizinkan.')
        return
      }
      await showShoppingNotification(recommendations)
    } catch (cause) {
      setNotificationMessage(cause instanceof Error ? cause.message : 'Notifikasi Mode Belanja belum dapat ditampilkan.')
    }
  }

  const finishMode = async () => {
    setMode(EMPTY_MODE)
    setSelected(null)
    setNotificationMessage('')
    if (Capacitor.isNativePlatform()) await clearShoppingNotification().catch(() => undefined)
    showToast('Mode Belanja selesai', 'success')
  }

  const copyShoppingList = async () => {
    if (!filtered.length) return
    const text = buildShoppingWhatsAppText(activeStore?.name ?? 'ABElektronik', filtered)
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const helper = document.createElement('textarea')
        helper.value = text
        helper.style.position = 'fixed'
        helper.style.opacity = '0'
        document.body.appendChild(helper)
        helper.select()
        document.execCommand('copy')
        helper.remove()
      }
      setCopiedList(true)
      showToast(`Daftar belanja (${Math.min(filtered.length, 30)} prioritas) disalin untuk WhatsApp`, 'success')
      window.setTimeout(() => setCopiedList(false), 2200)
    } catch {
      showToast('Gagal menyalin daftar belanja', 'error')
    }
  }

  const openQuantity = (item: RestockRecommendation) => {
    setSelected(item)
    setQuantity(Math.max(1, item.suggestedQty || 1))
  }

  const confirmRestock = async () => {
    if (!selected || !activeStore || saving) return
    const safeQuantity = Math.trunc(quantity)
    if (!Number.isFinite(safeQuantity) || safeQuantity < 1 || safeQuantity > 1_000_000) {
      showToast('Jumlah beli harus 1 sampai 1.000.000', 'error')
      return
    }

    setSaving(true)
    try {
      await processTransaction({
        category: 'masuk',
        items: [{ product: selected.product, quantity: safeQuantity }],
        note: 'Belanja stok',
        operator: 'Mode Belanja',
      })
      const completed: CompletedShoppingItem = {
        id: selected.id,
        name: selected.name,
        brand: selected.brand,
        quantity: safeQuantity,
        completedAt: new Date().toISOString(),
      }
      setMode(current => ({
        ...current,
        completed: [completed, ...current.completed.filter(item => item.id !== completed.id)],
      }))
      setSelected(null)
      showToast(`${selected.name} ditambahkan ke stok`, 'success')
    } catch (cause) {
      showToast(cause instanceof Error ? cause.message : 'Stok gagal ditambahkan', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4 pb-8">
      <section className="rounded-3xl border border-white/10 bg-white/[0.045] p-4 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-500 dark:text-blue-300">
              <ShoppingCart className="size-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-600 dark:text-blue-300">Belanja Pintar · Restock</p>
                <span className="shopping-engine-pill inline-flex items-center gap-1 rounded-full bg-blue-500/14 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-200">
                  {source === 'database' ? <Database className="size-3" /> : <Sparkles className="size-3" />}
                  {source === 'database' ? 'Algoritma Database' : 'Analisis Penjualan'}
                </span>
              </div>
              <h1 className="mt-1 text-2xl font-bold text-white">Belanja Stok</h1>
              <p className="mt-1 text-xs leading-relaxed text-white/58 sm:text-sm">
                {loading
                  ? 'Menghitung prioritas restock…'
                  : 'Diurutkan otomatis dari barang paling laris & sering dibeli yang stoknya habis atau menipis.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode.active ? (
              <div role="status" className="flex min-h-11 items-center gap-2 rounded-xl border border-blue-400/30 bg-blue-500/10 px-3.5 text-sm font-bold text-blue-600 dark:text-blue-200">
                <span className="size-2.5 animate-pulse rounded-full bg-blue-500 motion-reduce:animate-none" />
                Mode Belanja Aktif
              </div>
            ) : (
              <Button type="button" className="v3-btn-primary min-h-11 rounded-2xl bg-blue-600 text-sm font-bold text-white hover:bg-blue-500 sm:min-h-12 sm:text-base" onClick={() => void startMode()}>
                <ShoppingCart className="size-4 sm:size-5" />
                Mulai Mode Belanja
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={!filtered.length}
              onClick={() => void copyShoppingList()}
              className="min-h-11 rounded-2xl border-white/15 px-3 text-xs font-bold sm:text-sm"
            >
              {copiedList ? <Check className="size-4 text-emerald-500" /> : <Copy className="size-4" />}
              {copiedList ? 'Tersalin' : 'Salin WA'}
            </Button>
            {source === 'database' && (
              <Button
                type="button"
                variant="outline"
                aria-label="Segarkan rekomendasi database"
                disabled={syncingDatabase}
                onClick={() => void refreshRecommendations()}
                className="min-h-11 w-11 rounded-2xl border-white/15 p-0"
              >
                <RefreshCw className={cn('size-4', syncingDatabase && 'animate-spin')} />
              </Button>
            )}
          </div>
        </div>

        {/* Smart Restock KPI Strip */}
        <div className="mt-4 grid grid-cols-3 gap-2" aria-label="Ringkasan rekomendasi belanja">
          <div className="shopping-stat-tile rounded-2xl border border-blue-500/20 bg-blue-500/10 px-3 py-2.5">
            <span className="block text-[11px] font-semibold opacity-75">Prioritas Laris</span>
            <strong className="mt-0.5 block font-mono text-lg font-extrabold">{formatNumber(counts.topPriority)}</strong>
          </div>
          <div className="shopping-stat-tile rounded-2xl border border-rose-500/20 bg-rose-500/10 px-3 py-2.5">
            <span className="block text-[11px] font-semibold opacity-75">Stok Habis</span>
            <strong className="mt-0.5 block font-mono text-lg font-extrabold">{formatNumber(counts.habis)}</strong>
          </div>
          <div className="shopping-stat-tile rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2.5">
            <span className="block text-[11px] font-semibold opacity-75">Total Saran</span>
            <strong className="mt-0.5 block font-mono text-lg font-extrabold">+{formatNumber(counts.totalSuggestedUnits)}</strong>
          </div>
        </div>

        {mode.active && (
          <div className="mt-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span>Progres belanja sesi ini</span>
              <span>{mode.completed.length} / {totalSessionItems} item ({progressPct}%)</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800" aria-hidden="true">
              <div className="h-full rounded-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {notificationMessage ? <p role="status" className="mt-3 rounded-xl border border-amber-300/30 bg-amber-400/10 p-3 text-sm text-amber-700 dark:text-amber-100">{notificationMessage}</p> : null}

        <div className="mt-4 space-y-2.5">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-white/38" />
              <Input
                aria-label="Cari nama barang merek atau barcode"
                value={query}
                onChange={event => setQuery(event.target.value)}
                placeholder="Cari nama barang / merek / barcode"
                className="h-12 border-white/12 bg-black/15 pl-11 text-base text-white placeholder:text-white/38"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Filter belanja stok">
              {([
                ['semua', `Semua (${counts.semua})`, Layers],
                ['habis', `Habis (${counts.habis})`, PackageX],
                ['kritis', `Menipis (${counts.kritis})`, TriangleAlert],
                ['laris', `Laris (${counts.laris})`, Flame],
              ] as const).map(([value, label, Icon]) => (
                <Button
                  key={value}
                  type="button"
                  variant={filter === value ? 'default' : 'outline'}
                  aria-pressed={filter === value}
                  className="min-h-11 whitespace-nowrap rounded-xl border-white/15 px-2.5 text-xs font-bold sm:text-sm"
                  onClick={() => setFilter(value)}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  {label}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              aria-pressed={onlySelling}
              onClick={() => setOnlySelling(v => !v)}
              className={cn(
                'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition',
                onlySelling
                  ? 'border-blue-500 bg-blue-600 text-white v3-preserve-color'
                  : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)]',
              )}
            >
              <Flame className="size-3.5" />
              Hanya yang pernah laku (90 hr)
            </button>
            <span className="text-xs opacity-65">
              Menampilkan {formatNumber(filtered.length)} barang
            </span>
          </div>
        </div>
      </section>

      <section aria-label="Daftar barang yang perlu dibeli" className="space-y-2.5">
        {filtered.map((item, index) => {
          const rank = index + 1
          const isHot = item.priorityScore >= 75
          return (
            <article
              key={item.id}
              className={cn(
                'flex min-h-[96px] items-start gap-3 rounded-2xl border border-white/10 bg-[#131c31] p-3.5 shadow-sm transition',
                isHot && 'border-blue-500/35',
              )}
            >
              <button
                type="button"
                aria-label={`Tandai ${item.name} sudah dibeli`}
                onClick={() => openQuantity(item)}
                className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl border-2 border-white/25 text-white/55 outline-none transition hover:border-blue-400 hover:text-blue-400 focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <Check className="size-5" />
              </button>
              <div className="mt-0.5 shrink-0">
                <ProductCategoryBadge namaBarang={item.name} brand={item.brand} size="sm" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className={cn(
                    'shopping-rank-pill inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-[11px] font-extrabold',
                    rank <= 3
                      ? 'bg-blue-600 text-white v3-preserve-color'
                      : 'bg-slate-500/18 text-slate-300',
                  )}>
                    #{rank}
                  </span>
                  <h2 className="text-sm font-bold leading-snug text-white sm:text-base">{item.name}</h2>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className={cn(
                    'shopping-status-pill inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
                    item.status === 'habis'
                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200'
                      : item.status === 'kritis'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                        : 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-200',
                  )}>
                    <StatusIcon status={item.status} />
                    {statusLabel(item.status)}
                  </span>
                  <span className={cn(
                    'shopping-score-pill rounded-full px-2 py-0.5 font-mono text-[11px] font-bold',
                    isHot
                      ? 'bg-amber-500/18 text-amber-700 dark:text-amber-200'
                      : 'bg-slate-500/14 text-slate-600 dark:text-slate-300',
                  )}>
                    Skor {item.priorityScore}
                  </span>
                  {item.txCount30 > 0 && (
                    <span className="shopping-freq-pill rounded-full bg-emerald-500/14 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                      {formatNumber(item.txCount30)}× dibeli
                    </span>
                  )}
                </div>

                <p className="mt-1.5 text-xs font-medium text-blue-500 dark:text-blue-300">
                  {item.reason}
                </p>

                <p className="mt-1 text-xs text-slate-300">
                  {item.brand} · <span className="font-mono text-[11px] text-slate-400">{item.barcode}</span>
                </p>

                <div className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs sm:text-sm">
                  <span className="text-slate-300">
                    Stok: <strong className="font-mono text-white">{formatNumber(item.stock)}</strong>
                  </span>
                  <span className="text-slate-300">
                    Saran beli: <strong className="shopping-suggested-qty font-mono text-emerald-600 dark:text-emerald-300">+{formatNumber(item.suggestedQty)}</strong>
                  </span>
                  {item.sold30 > 0 && (
                    <span className="text-slate-300">
                      Terjual 30 hr: <strong className="font-mono text-white">{formatNumber(item.sold30)} unit</strong>
                    </span>
                  )}
                  {item.daysUntilEmpty !== null && item.stock > 0 && (
                    <span className="text-slate-300">
                      Estimasi habis: <strong className="font-mono text-white">~{Math.max(1, Math.ceil(item.daysUntilEmpty))} hr</strong>
                    </span>
                  )}
                </div>
              </div>
            </article>
          )
        })}

        {!loading && filtered.length === 0 ? (
          <div className="rounded-2xl border border-emerald-300/25 bg-emerald-300/[0.08] p-5 text-center">
            <PackageCheck className="mx-auto size-7 text-emerald-500 dark:text-emerald-300" />
            <p className="mt-2 font-bold text-white">Tidak ada barang pada filter ini</p>
            <p className="mt-1 text-sm text-white/60">Stok bisa sudah aman atau pencarian tidak cocok.</p>
          </div>
        ) : null}
      </section>

      {mode.completed.length ? (
        <section className="rounded-3xl border border-white/10 bg-white/[0.035] p-4" aria-labelledby="shopping-completed-title">
          <h2 id="shopping-completed-title" className="flex items-center gap-2 text-lg font-bold text-white">
            <CheckCircle2 className="size-5 text-emerald-500 dark:text-emerald-300" />
            Sudah dibeli ({mode.completed.length})
          </h2>
          <div className="mt-3 space-y-2">
            {mode.completed.map(item => (
              <div key={`${item.id}-${item.completedAt}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/8 bg-black/10 px-3 py-2.5 text-sm">
                <span className="min-w-0"><strong className="block truncate text-white">{item.name}</strong><span className="text-white/48">{item.brand}</span></span>
                <span className="shrink-0 font-mono font-bold text-emerald-600 dark:text-emerald-300">+{formatNumber(item.quantity)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {mode.active ? (
        <Button type="button" variant="outline" className="min-h-12 w-full rounded-2xl border-emerald-300/30 bg-emerald-300/[0.06] text-base font-bold text-emerald-100" onClick={() => void finishMode()}>
          <CheckCircle2 className="size-5" />
          Selesaikan Belanja
        </Button>
      ) : null}

      <Dialog open={Boolean(selected)} onOpenChange={open => { if (!open && !saving) setSelected(null) }}>
        <DialogContent className="border-white/12 bg-[#131c31]/98 text-white sm:max-w-sm max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
          <BottomSheetDragHandle onDismiss={() => { if (!saving) setSelected(null) }} />
          <DialogHeader>
            <DialogTitle>Berapa barang yang dibeli?</DialogTitle>
            <DialogDescription className="text-white/58">Stok baru ditambahkan setelah Anda menekan Tambah ke Stok.</DialogDescription>
          </DialogHeader>
          {selected ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/15 p-3">
                <ProductCategoryBadge namaBarang={selected.name} brand={selected.brand} size="sm" />
                <div className="min-w-0">
                  <p className="truncate font-bold text-white">{selected.name}</p>
                  <p className="mt-0.5 text-xs text-white/55">
                    Stok sekarang {selected.stock} · Saran +{formatNumber(selected.suggestedQty)}
                    {selected.txCount30 > 0 ? ` · ${selected.txCount30}× dibeli/30hr` : ''}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Preset jumlah belanja">
                {Array.from(new Set([Math.max(1, selected.suggestedQty), 5, 10, 20, 50])).map(preset => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQuantity(preset)}
                    className={cn(
                      'min-h-9 rounded-full border px-3 py-1 font-mono text-xs font-bold transition',
                      quantity === preset
                        ? 'border-blue-500 bg-blue-600 text-white v3-preserve-color'
                        : 'border-white/15 bg-white/[0.06] text-white',
                    )}
                  >
                    {preset === selected.suggestedQty ? `Saran (${preset})` : `+${preset}`}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] gap-2">
                <Button type="button" variant="outline" className="min-h-12 border-white/15 text-xl" aria-label="Kurangi jumlah" onClick={() => setQuantity(value => Math.max(1, value - 1))}>−</Button>
                <Input
                  aria-label="Jumlah barang dibeli"
                  type="number"
                  min={1}
                  max={1_000_000}
                  value={quantity}
                  onChange={event => setQuantity(Number(event.target.value))}
                  className="h-12 border-white/15 bg-black/20 text-center text-xl font-bold text-white"
                />
                <Button type="button" variant="outline" className="min-h-12 border-white/15 text-xl" aria-label="Tambah jumlah" onClick={() => setQuantity(value => Math.min(1_000_000, value + 1))}>+</Button>
              </div>
            </div>
          ) : null}
          <DialogFooter className="gap-2 sm:grid sm:grid-cols-2">
            <Button type="button" variant="outline" className="min-h-11 border-white/15" disabled={saving} onClick={() => setSelected(null)}>Batal</Button>
            <Button type="button" className="min-h-11" disabled={saving} onClick={() => void confirmRestock()}>{saving ? 'Menyimpan…' : 'Tambah ke Stok'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
