import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Calendar,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Lock,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  RefreshCcw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { EmptyState, ErrorState, TableSkeleton } from '@/components/shared/data-state'
import { GlassPanel } from '@/components/shared/glass-panel'
import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import { TransactionActions, TransactionRevisionDialog, type RevisionAction } from '@/components/inventory/transaction-revision-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useInventory } from '@/hooks/use-inventory'
import {
  getAnnualMonthlyRevenueSeries,
  getDailyTimeBlockSeries,
  getMonthlyWeeklyRevenueSeries,
  getPaymentSplit,
  getProfitSummary,
  getRevenueRowsByRange,
  getStockHealthSummary,
  getStockValue,
  getTotalRevenue,
  getWeekDailyRevenueSeries,
  isQrisHistoryItem,
} from '@/lib/analytics'
import {
  dateLabel,
  dateTimeLabel,
  endOfDay,
  endOfMonth,
  formatCurrency,
  formatNumber,
  getCalendarWeekForDate,
  getCalendarWeeksOfMonth,
  indonesiaMonths,
  isWithinDateRange,
  startOfDay,
  startOfMonth,
  toInputDate,
  trendFromValues,
} from '@/lib/format'
import { routes } from '@/lib/navigation'
import { downloadMovementPdf, downloadRevenuePdf, downloadStockPdf } from '@/lib/pdf'
import { getProductCategoryMeta } from '@/lib/product-category-icon'
import { smartMatchText, smartSearchProducts } from '@/lib/smart-search'
import type { HistoryItem, Product, RevenueRow, TransactionCategory } from '@/lib/types'
import { cn } from '@/lib/utils'

function inputDateToRange(value: string, edge: 'start' | 'end') {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day, edge === 'start' ? 0 : 23, edge === 'start' ? 0 : 59, edge === 'start' ? 0 : 59, edge === 'start' ? 0 : 999)
}

function PageTitle({ eyebrow, title, subtitle }: { eyebrow: string; title: string; subtitle?: string }) {
  return (
    <div className="flex items-start gap-3">
      <Link
        to={routes.reports}
        aria-label="Kembali ke Laporan"
        className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)] shadow-sm transition hover:border-[var(--mobile-primary)] lg:hidden"
      >
        <ArrowLeft className="size-4" />
      </Link>
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-500 dark:text-blue-300">{eyebrow}</p>
        <h1 className="mt-0.5 text-2xl font-bold leading-tight text-white lg:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 text-xs text-white/58 lg:text-sm">{subtitle}</p>}
      </div>
    </div>
  )
}

function RevenueTabs() {
  const navigate = useNavigate()
  const location = useLocation()
  const valueByPath = {
    [routes.revenueDay]: 'harian',
    [routes.revenueWeek]: 'mingguan',
    [routes.revenueMonth]: 'bulanan',
    [routes.revenueYear]: 'tahunan',
  } as Record<string, string>
  const pathByValue = {
    harian: routes.revenueDay,
    mingguan: routes.revenueWeek,
    bulanan: routes.revenueMonth,
    tahunan: routes.revenueYear,
  } as Record<string, string>

  const activeValue = valueByPath[location.pathname] ?? 'tahunan'

  const items = [
    { value: 'harian', label: 'Harian', icon: Calendar },
    { value: 'mingguan', label: 'Mingguan', icon: CalendarRange },
    { value: 'bulanan', label: 'Bulanan', icon: CalendarDays },
    { value: 'tahunan', label: 'Tahunan', icon: BarChart3 },
  ] as const

  return (
    <Tabs value={activeValue} onValueChange={(value) => navigate(pathByValue[value])} className="w-full lg:w-auto">
      <TabsList
        aria-label="Filter periode pendapatan"
        className="grid h-auto w-full grid-cols-2 gap-1.5 rounded-[20px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-1.5 shadow-[0_4px_16px_rgba(15,23,42,0.06)] dark:border-white/12 dark:bg-[#131c31]/92 sm:grid-cols-4 lg:min-w-[440px]"
      >
        {items.map(({ value, label, icon: Icon }) => (
          <TabsTrigger
            key={value}
            value={value}
            className={cn(
              'min-h-12 gap-1.5 rounded-[14px] border border-transparent px-3 py-2 text-xs font-bold transition-all sm:text-[13px]',
              'text-slate-600 hover:bg-slate-100/90 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white',
              'data-[state=active]:border-blue-500/40 data-[state=active]:bg-gradient-to-r data-[state=active]:from-[#1d5eff] data-[state=active]:to-[#2563eb] data-[state=active]:text-white data-[state=active]:shadow-[0_6px_16px_rgba(29,94,255,0.3)]',
            )}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span>{label}</span>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

function MovementReport({ category }: { category: TransactionCategory }) {
  const { history, loading, error, refresh } = useInventory()
  const [revision, setRevision] = useState<{ item: HistoryItem; action: RevisionAction } | null>(null)
  const today = toInputDate(new Date())
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState(today)
  const [query, setQuery] = useState('')
  const isIncoming = category === 'masuk'
  const title = isIncoming ? 'Laporan Barang Masuk Terbaru' : 'Laporan Barang Keluar Terbaru'

  const rows = useMemo(() => {
    const start = inputDateToRange(startDate, 'start')
    const end = inputDateToRange(endDate, 'end')
    return history
      .filter((item) =>
        item.kategori === category
        && isWithinDateRange(item.tanggal, start, end)
        && (!query.trim() || smartMatchText([item.namaBarang, item.brand, item.barcode, item.keterangan, item.oleh], query)),
      )
      .sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime())
  }, [category, endDate, history, query, startDate])

  const summary = useMemo(() => {
    const totalUnits = rows.reduce((sum, item) => sum + item.jumlah, 0)
    const totalValue = rows.reduce((sum, item) => sum + item.harga * item.jumlah, 0)
    return { totalUnits, totalValue, count: rows.length }
  }, [rows])

  const applyPreset = (preset: 'today' | 'week' | '7d' | 'month') => {
    const now = new Date()
    if (preset === 'today') {
      const t = toInputDate(now)
      setStartDate(t)
      setEndDate(t)
      return
    }
    if (preset === 'week') {
      const currentWeek = getCalendarWeekForDate(now)
      setStartDate(toInputDate(currentWeek.start))
      setEndDate(toInputDate(currentWeek.end))
      return
    }
    if (preset === '7d') {
      const past = new Date(now)
      past.setDate(now.getDate() - 6)
      setStartDate(toInputDate(past))
      setEndDate(toInputDate(now))
      return
    }
    const first = new Date(now.getFullYear(), now.getMonth(), 1)
    setStartDate(toInputDate(first))
    setEndDate(toInputDate(now))
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => void refresh()} />
  }

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <PageTitle
          eyebrow={isIncoming ? 'Mutasi Masuk' : 'Mutasi Keluar'}
          title={title}
          subtitle={isIncoming ? 'Riwayat restock & penambahan stok toko.' : 'Riwayat penjualan & pengurangan stok toko.'}
        />
        <Button
          type="button"
          onClick={() => downloadMovementPdf(title, rows)}
          className="v3-btn-primary h-11 rounded-2xl bg-blue-600 px-4 text-white hover:bg-blue-500"
        >
          <FileText className="size-4" />
          Simpan PDF
        </Button>
      </div>

      {/* V3 Movement Hero Summary */}
      <section
        aria-label={isIncoming ? 'Ringkasan barang masuk' : 'Ringkasan barang keluar'}
        className={cn(
          'v3-preserve-color rounded-[24px] p-5 text-white shadow-lg',
          isIncoming
            ? 'bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700'
            : 'bg-gradient-to-br from-[#1d5eff] via-blue-600 to-indigo-700',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85">
            {isIncoming ? <PackagePlus className="size-4" /> : <PackageMinus className="size-4" />}
            Total {isIncoming ? 'Unit Masuk' : 'Unit Keluar'}
          </span>
          <span className="rounded-full bg-white/18 px-2.5 py-0.5 text-xs font-bold">
            {formatNumber(summary.count)} catatan
          </span>
        </div>
        <strong className="mt-2 block font-mono text-3xl font-extrabold tracking-tight">
          {isIncoming ? '+' : '-'}{formatNumber(summary.totalUnits)} unit
        </strong>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/16 px-3.5 py-2 text-xs text-white/90">
          <span>Estimasi nilai mutasi</span>
          <strong className="font-mono text-sm font-bold">{formatCurrency(summary.totalValue)}</strong>
        </div>
      </section>

      {/* Date Range + Quick Presets (Scroll Snap) + Smart Search */}
      <GlassPanel className="space-y-3 p-4" glow={isIncoming ? 'emerald' : 'amber'}>
        <div className="scroll-snap-row flex items-center gap-2" data-no-page-swipe="true">
          <button
            type="button"
            onClick={() => applyPreset('today')}
            className={cn(
              'scroll-snap-item shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition',
              startDate === today && endDate === today
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)]',
            )}
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => applyPreset('week')}
            className="scroll-snap-item shrink-0 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3.5 py-1.5 text-xs font-bold text-[var(--mobile-text)] transition hover:border-blue-500"
          >
            Minggu Ini
          </button>
          <button
            type="button"
            onClick={() => applyPreset('7d')}
            className="scroll-snap-item shrink-0 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3.5 py-1.5 text-xs font-bold text-[var(--mobile-text)] transition hover:border-blue-500"
          >
            7 Hari Terakhir
          </button>
          <button
            type="button"
            onClick={() => applyPreset('month')}
            className="scroll-snap-item shrink-0 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3.5 py-1.5 text-xs font-bold text-[var(--mobile-text)] transition hover:border-blue-500"
          >
            Bulan Ini
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate(today)
              setEndDate(today)
              setQuery('')
            }}
            className="scroll-snap-item inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--mobile-muted)]"
          >
            <RefreshCcw className="size-3" /> Reset
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr]">
          <DateField id="start-date" label="Tanggal Awal" value={startDate} onChange={setStartDate} />
          <DateField id="end-date" label="Tanggal Akhir" value={endDate} onChange={setEndDate} />
          <div className="space-y-2 sm:col-span-2 lg:col-span-1">
            <Label htmlFor="movement-search" className="text-white/70">Cari Barang</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/42" />
              <Input
                id="movement-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari barang, merek, atau catatan..."
                className="h-11 border-white/12 bg-white/[0.07] pl-10 pr-9 text-white placeholder:text-white/38"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Hapus pencarian mutasi"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-white/55 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </GlassPanel>

      <GlassPanel className="overflow-hidden p-0" glow="cyan">
        {loading ? (
          <div className="p-5">
            <TableSkeleton />
          </div>
        ) : rows.length ? (
          <MovementTable rows={rows} isIncoming={isIncoming} onAction={(item, action) => setRevision({ item, action })} />
        ) : (
          <div className="p-5">
            <EmptyState title="Data kosong" description="Tidak ada transaksi pada rentang tanggal atau filter ini." />
          </div>
        )}
      </GlassPanel>
      {revision && <TransactionRevisionDialog key={`${revision.item.id}-${revision.action}`} item={revision.item} action={revision.action} onClose={() => setRevision(null)} />}
    </div>
  )
}

function DateField({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-white/70">
        {label}
      </Label>
      <div className="relative">
        <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/42" />
        <Input
          id={id}
          type="date"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-11 border-white/12 bg-white/[0.07] pl-10 text-white"
        />
      </div>
    </div>
  )
}

function MovementTable({
  rows,
  isIncoming,
  onAction,
}: {
  rows: HistoryItem[]
  isIncoming: boolean
  onAction: (item: HistoryItem, action: RevisionAction) => void
}) {
  return (
    <>
      <div className="hidden max-h-[620px] overflow-auto lg:block">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-[#131c31]/95">
            <TableRow className="border-white/10 hover:bg-transparent">
              <TableHead className="text-white/62">No</TableHead>
              <TableHead className="text-white/62">Nama Barang</TableHead>
              <TableHead className="text-white/62">Tanggal</TableHead>
              <TableHead className="text-white/62">Jumlah</TableHead>
              <TableHead className="text-right text-white/62">Nilai</TableHead>
              <TableHead className="text-right text-white/62">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((item, index) => (
              <TableRow key={item.id} className="border-white/10 hover:bg-white/[0.05]">
                <TableCell className="font-mono text-white/54">{index + 1}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <ProductCategoryBadge namaBarang={item.namaBarang} brand={item.brand} size="sm" />
                    <div>
                      <p className="font-semibold text-white">{item.namaBarang}</p>
                      <p className="text-xs text-white/46">{item.brand}{item.keterangan ? ` · ${item.keterangan}` : ''}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="text-white/62">{dateTimeLabel(item.tanggal)}</TableCell>
                <TableCell>
                  <Badge className={isIncoming ? 'bg-emerald-500/18 text-emerald-200' : 'bg-rose-500/18 text-rose-200'}>
                    {isIncoming ? '+' : '-'}{item.jumlah}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-white">{formatCurrency(item.harga * item.jumlah)}</TableCell>
                <TableCell><TransactionActions item={item} onAction={onAction} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-3 p-3.5 lg:hidden">
        {rows.map((item) => (
          <div key={item.id} className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <ProductCategoryBadge namaBarang={item.namaBarang} brand={item.brand} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-[var(--mobile-text)]">{item.namaBarang}</p>
                <p className="mt-0.5 text-xs text-[var(--mobile-muted)]">
                  {item.brand} · {dateTimeLabel(item.tanggal)}
                </p>
                {item.keterangan && <p className="mt-1 text-xs text-[var(--mobile-muted)]">{item.keterangan}</p>}
              </div>
              <span className={cn(
                'shrink-0 rounded-full px-2.5 py-1 font-mono text-xs font-bold',
                isIncoming
                  ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
                  : 'bg-rose-500/14 text-rose-700 dark:text-rose-300',
              )}>
                {isIncoming ? '+' : '-'}{item.jumlah}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-[var(--mobile-border)] pt-3">
              <span className="font-mono text-sm font-bold text-[var(--mobile-text)]">{formatCurrency(item.harga * item.jumlah)}</span>
              <TransactionActions item={item} onAction={onAction} />
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

export function IncomingReportPage() {
  return <MovementReport category="masuk" />
}

export function OutgoingReportPage() {
  return <MovementReport category="keluar" />
}

export function StockReportPage() {
  const { products, storeRole, loading, error, refresh } = useInventory()
  const canSeeCost = storeRole !== 'cashier'
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'safe' | 'low' | 'empty'>('all')

  const stockHealth = useMemo(() => getStockHealthSummary(products), [products])

  const filteredProducts = useMemo(() => {
    const byStatus = products.filter(product => {
      if (statusFilter === 'safe') return product.stok > 5
      if (statusFilter === 'low') return product.stok > 0 && product.stok <= 5
      if (statusFilter === 'empty') return product.stok === 0
      return true
    })
    if (!query.trim()) return byStatus
    return smartSearchProducts(byStatus, query).map(m => m.item)
  }, [products, query, statusFilter])

  const filteredUnits = useMemo(
    () => filteredProducts.reduce((sum, item) => sum + item.stok, 0),
    [filteredProducts],
  )
  const filteredValue = useMemo(() => getStockValue(filteredProducts), [filteredProducts])
  const filteredCostValue = useMemo(
    () => filteredProducts.reduce(
      (sum, item) => sum + (item.hargaModal != null && item.hargaModal >= 0 ? item.hargaModal * item.stok : 0),
      0,
    ),
    [filteredProducts],
  )
  const hasCostItems = useMemo(
    () => filteredProducts.some(item => item.hargaModal != null && item.hargaModal >= 0),
    [filteredProducts],
  )

  if (error) {
    return <ErrorState message={error} onRetry={() => void refresh()} />
  }

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <PageTitle eyebrow="Inventory" title="Laporan Stok Barang" subtitle="Nilai persediaan & kondisi stok terkini." />
        <Button
          type="button"
          onClick={() => downloadStockPdf('Laporan Stok Barang', filteredProducts)}
          className="v3-btn-primary h-11 rounded-2xl bg-blue-600 px-4 text-white hover:bg-blue-500"
        >
          <FileText className="size-4" />
          Simpan PDF
        </Button>
      </div>

      {/* V3 Stock Value Hero */}
      <section className="revenue-hero" aria-label="Ringkasan nilai stok">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-100">
            <PackageCheck className="size-4" /> Nilai Persediaan Jual
          </span>
          <span className="rounded-full bg-white/18 px-2.5 py-0.5 text-xs font-bold text-white">
            {formatNumber(filteredProducts.length)} SKU · {formatNumber(filteredUnits)} unit
          </span>
        </div>
        <strong className="revenue-hero-amount">{formatCurrency(filteredValue)}</strong>
        <div className="flex flex-wrap items-center gap-2 text-xs text-blue-100/90">
          <span>Aman {stockHealth.safeCount}</span>
          <span>·</span>
          <span>Menipis {stockHealth.lowCount}</span>
          <span>·</span>
          <span>Habis {stockHealth.emptyCount}</span>
        </div>
        {canSeeCost && hasCostItems && (
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-black/18 px-3.5 py-2 text-xs text-blue-50">
            <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" /> Nilai Modal Stok (Pribadi)</span>
            <strong className="font-mono font-bold text-emerald-300">{formatCurrency(filteredCostValue)}</strong>
          </div>
        )}
      </section>

      {/* Sticky Smart Search + Scroll-Snap Stock Status Filter */}
      <div className="sticky-subbar space-y-2.5 lg:static lg:m-0 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--mobile-muted)]" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari pintar nama barang, brand, kategori (toleran typo)"
            className="h-11 rounded-2xl border-[var(--mobile-border)] bg-[var(--mobile-surface)] pl-10 pr-9 text-[var(--mobile-text)]"
          />
          {query && (
            <button
              type="button"
              aria-label="Bersihkan pencarian stok"
              onClick={() => setQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--mobile-muted)]"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
        <div className="scroll-snap-row flex items-center gap-2" data-no-page-swipe="true" role="group" aria-label="Filter kondisi stok">
          {([
            ['all', `Semua (${products.length})`],
            ['safe', `Aman (${stockHealth.safeCount})`],
            ['low', `Menipis (${stockHealth.lowCount})`],
            ['empty', `Habis (${stockHealth.emptyCount})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={statusFilter === key}
              onClick={() => setStatusFilter(key)}
              className={cn(
                'scroll-snap-item shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition',
                statusFilter === key
                  ? 'border-blue-500 bg-blue-600 text-white'
                  : 'border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)]',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <GlassPanel className="overflow-hidden p-0" glow="cyan">
        {loading ? (
          <div className="p-5">
            <TableSkeleton />
          </div>
        ) : filteredProducts.length ? (
          <StockTable products={filteredProducts} />
        ) : (
          <div className="p-5">
            <EmptyState title="Stok tidak ditemukan" description="Tidak ada produk yang cocok dengan filter ini." />
          </div>
        )}
      </GlassPanel>
    </div>
  )
}

function StockTable({ products }: { products: Product[] }) {
  return (
    <>
      <div className="hidden max-h-[640px] overflow-auto lg:block">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-[#131c31]/95">
            <TableRow className="border-white/10 hover:bg-transparent">
              <TableHead className="w-[60px] text-white/62">ID</TableHead>
              <TableHead className="text-white/62">Nama</TableHead>
              <TableHead className="text-white/62">Brand</TableHead>
              <TableHead className="text-white/62">Stok</TableHead>
              <TableHead className="text-right text-white/62">Harga</TableHead>
              <TableHead className="text-right text-white/62">Nilai Stok</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.map((product, index) => (
              <TableRow key={product.id} className="border-white/10 hover:bg-white/[0.05]">
                <TableCell className="font-mono text-white/54">{index + 1}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2.5">
                    <ProductCategoryBadge namaBarang={product.namaBarang} brand={product.brand} size="sm" />
                    <span className="font-semibold text-white">{product.namaBarang}</span>
                  </div>
                </TableCell>
                <TableCell className="text-white/68">{product.brand}</TableCell>
                <TableCell>
                  <Badge className={product.stok === 0 ? 'bg-rose-400/18 text-rose-200' : product.stok <= 5 ? 'bg-amber-300/16 text-amber-100' : 'bg-emerald-300/14 text-emerald-100'}>
                    {product.stok}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-white">{formatCurrency(product.harga)}</TableCell>
                <TableCell className="text-right font-mono text-blue-300">{formatCurrency(product.harga * product.stok)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-3 p-3.5 lg:hidden">
        {products.map((product) => {
          const cat = getProductCategoryMeta(product.namaBarang, product.brand)
          const tone = product.stok === 0 ? 'empty' : product.stok <= 5 ? 'low' : 'safe'
          const ratio = Math.min(100, Math.max(product.stok > 0 ? 12 : 4, Math.round((product.stok / 25) * 100)))
          return (
            <div key={product.id} className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <ProductCategoryBadge namaBarang={product.namaBarang} brand={product.brand} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[var(--mobile-text)]">{product.namaBarang}</p>
                  <p className="text-xs text-[var(--mobile-muted)]">{product.brand} · {cat.label}</p>
                </div>
                <span className={`stock-pill ${tone}`}>
                  {product.stok === 0 ? 'Habis' : product.stok <= 5 ? 'Menipis' : 'Aman'} · {product.stok}
                </span>
              </div>
              <div className="my-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--mobile-elevated)]" aria-hidden="true">
                <div
                  className={tone === 'empty' ? 'h-full rounded-full bg-rose-500' : tone === 'low' ? 'h-full rounded-full bg-amber-500' : 'h-full rounded-full bg-emerald-500'}
                  style={{ width: `${ratio}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--mobile-muted)]">Harga: <strong className="font-mono text-[var(--mobile-text)]">{formatCurrency(product.harga)}</strong></span>
                <span className="text-[var(--mobile-muted)]">Nilai: <strong className="font-mono text-blue-600 dark:text-blue-300">{formatCurrency(product.harga * product.stok)}</strong></span>
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

function parseOptionalInt(value: string | null) {
  if (value === null || value.trim() === '') return null
  const parsed = Number(value)
  return Number.isInteger(parsed) ? parsed : null
}

function shiftInputDate(value: string, deltaDays: number) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day + deltaDays)
  return toInputDate(date)
}

export function RevenueAnnualPage() {
  const { history, loading, error, refresh } = useInventory()
  const navigate = useNavigate()
  const currentYear = new Date().getFullYear()
  const [year, setYear] = useState(String(currentYear))
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number | null>(null)
  const numericYear = Number(year)
  const rangeStart = useMemo(() => new Date(numericYear, 0, 1, 0, 0, 0, 0), [numericYear])
  const rangeEnd = useMemo(() => new Date(numericYear, 11, 31, 23, 59, 59, 999), [numericYear])
  const prevStart = useMemo(() => new Date(numericYear - 1, 0, 1, 0, 0, 0, 0), [numericYear])
  const prevEnd = useMemo(() => new Date(numericYear - 1, 11, 31, 23, 59, 59, 999), [numericYear])
  const rows = useMemo(() => getRevenueRowsByRange(history, rangeStart, rangeEnd), [history, rangeEnd, rangeStart])
  const prevTotal = useMemo(
    () => getTotalRevenue(getRevenueRowsByRange(history, prevStart, prevEnd)),
    [history, prevEnd, prevStart],
  )
  const total = getTotalRevenue(rows)
  const monthlySeries = useMemo(() => getAnnualMonthlyRevenueSeries(history, numericYear), [history, numericYear])
  const maxMonthRevenue = Math.max(...monthlySeries.map(item => item.revenue), 1)
  const activeMonthPoint = selectedMonthIdx !== null ? monthlySeries[selectedMonthIdx] : null

  return (
    <RevenueReportShell
      title={`Laporan Pendapatan Tahunan ${year}`}
      periodLabel={`Januari – Desember ${year}`}
      comparison={{ previousTotal: prevTotal, label: String(numericYear - 1) }}
      rangeStart={rangeStart}
      rangeEnd={rangeEnd}
      loading={loading}
      error={error}
      onRetry={refresh}
      rows={rows}
      total={total}
      periodChart={
        <GlassPanel glow="none" className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-4 text-blue-500" />
              <div>
                <h2 className="text-sm font-bold text-white">Visualisasi Pendapatan 12 Bulan ({year})</h2>
                <p className="text-[11px] text-white/55">Ketuk bulan untuk melihat detail omzet</p>
              </div>
            </div>
            {activeMonthPoint && (
              <button
                type="button"
                onClick={() => navigate(`${routes.revenueMonth}?year=${numericYear}&month=${activeMonthPoint.monthIndex}`)}
                className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-blue-500/14 px-2.5 py-1 text-xs font-bold text-blue-600 transition hover:bg-blue-500/22 dark:text-blue-300"
              >
                Buka {activeMonthPoint.shortLabel} <ArrowUpRight className="size-3.5" />
              </button>
            )}
          </div>

          <div
            className="mt-4 grid grid-cols-6 gap-1.5 sm:grid-cols-12 sm:gap-2"
            role="group"
            aria-label="Grafik pendapatan 12 bulan"
            data-no-page-swipe="true"
          >
            {monthlySeries.map((point, index) => {
              const heightPct = point.revenue > 0 ? Math.max(14, Math.round((point.revenue / maxMonthRevenue) * 100)) : 6
              const active = selectedMonthIdx === index
              return (
                <button
                  key={point.monthIndex}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${point.label} ${year}: ${formatCurrency(point.revenue)}`}
                  onClick={() => setSelectedMonthIdx(active ? null : index)}
                  className={cn(
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 transition',
                    active
                      ? 'border-blue-500 bg-blue-500/14 shadow-sm'
                      : 'border-white/10 bg-white/[0.04] hover:border-blue-400/40',
                  )}
                >
                  <div className="flex h-16 w-full items-end justify-center px-1">
                    <span
                      className={cn(
                        'block w-full rounded-t-md transition-all',
                        active
                          ? 'bg-gradient-to-t from-blue-600 to-cyan-400'
                          : point.revenue > 0
                            ? 'bg-gradient-to-t from-blue-600/85 to-sky-400/85'
                            : 'bg-slate-400/28',
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="truncate text-[10px] font-bold sm:text-[11px]">{point.shortLabel}</span>
                </button>
              )
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
            {activeMonthPoint ? (
              <>
                <span className="opacity-80">
                  {activeMonthPoint.label} {year} · {formatNumber(activeMonthPoint.transactions)} trx · {formatNumber(activeMonthPoint.units)} unit
                </span>
                <strong className="font-mono text-sm font-bold">{formatCurrency(activeMonthPoint.revenue)}</strong>
              </>
            ) : (
              <span className="opacity-70">
                Total tahun {year}: {formatNumber(rows.length)} transaksi dari {monthlySeries.filter(m => m.revenue > 0).length} bulan aktif
              </span>
            )}
          </div>
        </GlassPanel>
      }
      controls={
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-white/70">Pilih Tahun</Label>
          <Select value={year} onValueChange={(value) => { setYear(value); setSelectedMonthIdx(null) }}>
            <SelectTrigger aria-label="Pilih tahun" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[currentYear, currentYear - 1, currentYear - 2].map((item) => (
                <SelectItem key={item} value={String(item)}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    />
  )
}

export function RevenueDailyPage() {
  const { history, loading, error, refresh } = useInventory()
  const todayStr = toInputDate(new Date())
  const [date, setDate] = useState(todayStr)
  const selectedDateObj = useMemo(() => inputDateToRange(date, 'start'), [date])
  const rangeStart = useMemo(() => startOfDay(selectedDateObj), [selectedDateObj])
  const rangeEnd = useMemo(() => endOfDay(selectedDateObj), [selectedDateObj])
  const prevDateObj = useMemo(() => inputDateToRange(shiftInputDate(date, -1), 'start'), [date])
  const prevTotal = useMemo(
    () => getTotalRevenue(getRevenueRowsByRange(history, startOfDay(prevDateObj), endOfDay(prevDateObj))),
    [history, prevDateObj],
  )
  const rows = useMemo(() => getRevenueRowsByRange(history, rangeStart, rangeEnd), [history, rangeEnd, rangeStart])
  const total = getTotalRevenue(rows)
  const timeBlocks = useMemo(() => getDailyTimeBlockSeries(history, selectedDateObj), [history, selectedDateObj])
  const maxBlockRevenue = Math.max(...timeBlocks.map(block => block.revenue), 1)
  const currentCalendarWeek = useMemo(() => getCalendarWeekForDate(selectedDateObj), [selectedDateObj])

  return (
    <RevenueReportShell
      title={`Laporan Pendapatan Harian (${date})`}
      periodLabel={`${dateLabel(selectedDateObj)} · ${currentCalendarWeek.label} (tgl ${currentCalendarWeek.rangeLabel})`}
      comparison={{ previousTotal: prevTotal, label: 'kemarin' }}
      rangeStart={rangeStart}
      rangeEnd={rangeEnd}
      loading={loading}
      error={error}
      onRetry={refresh}
      rows={rows}
      total={total}
      periodChart={
        <GlassPanel glow="none" className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock3 className="size-4 text-blue-500" />
              <div>
                <h2 className="text-sm font-bold text-white">Distribusi Penjualan per Waktu</h2>
                <p className="text-[11px] text-white/55">{dateLabel(selectedDateObj)} · Pagi hingga Malam</p>
              </div>
            </div>
            <span className="rounded-full bg-blue-500/12 px-2.5 py-0.5 text-[11px] font-bold text-blue-600 dark:text-blue-300">
              {formatNumber(rows.length)} trx
            </span>
          </div>

          <div className="mt-3.5 grid grid-cols-4 gap-2" role="group" aria-label="Grafik pendapatan per waktu">
            {timeBlocks.map(block => {
              const heightPct = block.revenue > 0 ? Math.max(16, Math.round((block.revenue / maxBlockRevenue) * 100)) : 8
              return (
                <div
                  key={block.key}
                  className="flex min-w-0 flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1.5 py-2.5"
                >
                  <div className="flex h-16 w-full items-end justify-center px-2">
                    <span
                      className={cn(
                        'block w-full rounded-t-lg transition-all',
                        block.revenue > 0 ? 'bg-gradient-to-t from-blue-600 to-sky-400' : 'bg-slate-400/28',
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-xs font-bold">{block.label}</span>
                  <span className="font-mono text-[10px] opacity-65">{block.range}</span>
                  <span className="truncate font-mono text-[10px] font-semibold text-blue-600 dark:text-blue-300">
                    {block.transactions > 0 ? `${block.transactions} trx` : '—'}
                  </span>
                </div>
              )
            })}
          </div>
        </GlassPanel>
      }
      controls={
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="revenue-date" className="text-xs font-semibold text-white/70">Tanggal</Label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Hari sebelumnya"
                onClick={() => setDate(current => shiftInputDate(current, -1))}
                className="flex size-9 min-h-9 min-w-9 items-center justify-center rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)] transition hover:border-blue-500"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setDate(todayStr)}
                disabled={date === todayStr}
                className="min-h-9 rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-2.5 text-xs font-bold text-[var(--mobile-text)] transition hover:border-blue-500 disabled:opacity-45"
              >
                Hari Ini
              </button>
              <button
                type="button"
                aria-label="Hari berikutnya"
                onClick={() => setDate(current => shiftInputDate(current, 1))}
                className="flex size-9 min-h-9 min-w-9 items-center justify-center rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)] transition hover:border-blue-500"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/42" />
            <Input
              id="revenue-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="h-11 border-white/12 bg-white/[0.07] pl-10 text-white"
            />
          </div>
        </div>
      }
    />
  )
}

export function RevenueWeeklyPage() {
  const { history, loading, error, refresh } = useInventory()
  const [searchParams] = useSearchParams()
  const now = new Date()
  const currentYear = now.getFullYear()
  const defaultWeek = getCalendarWeekForDate(now)

  const initialYear = (() => {
    const parsed = parseOptionalInt(searchParams.get('year'))
    return parsed !== null && parsed >= 2020 && parsed <= currentYear + 1 ? parsed : currentYear
  })()
  const initialMonth = (() => {
    const parsed = parseOptionalInt(searchParams.get('month'))
    return parsed !== null && parsed >= 0 && parsed <= 11 ? parsed : now.getMonth()
  })()
  const initialWeek = (() => {
    const parsed = parseOptionalInt(searchParams.get('week'))
    const weeks = getCalendarWeeksOfMonth(initialYear, initialMonth)
    if (parsed !== null && parsed >= 1 && parsed <= weeks.length) return parsed
    return initialYear === currentYear && initialMonth === now.getMonth() ? defaultWeek.weekNumber : 1
  })()

  const [year, setYear] = useState(String(initialYear))
  const [month, setMonth] = useState(String(initialMonth))
  const [week, setWeek] = useState(String(initialWeek))

  const numericYear = Number(year)
  const numericMonth = Number(month)
  const calendarWeeks = useMemo(() => getCalendarWeeksOfMonth(numericYear, numericMonth), [numericMonth, numericYear])
  const safeWeekNumber = Math.max(1, Math.min(calendarWeeks.length, Number(week) || 1))
  const activeBucket = calendarWeeks[safeWeekNumber - 1]
  const monthName = indonesiaMonths[numericMonth]
  const monthShort = monthName.slice(0, 3)

  const weeklySeries = useMemo(
    () => getMonthlyWeeklyRevenueSeries(history, numericYear, numericMonth),
    [history, numericMonth, numericYear],
  )
  const dailySeries = useMemo(
    () => getWeekDailyRevenueSeries(history, activeBucket),
    [activeBucket, history],
  )
  const maxWeekRevenue = Math.max(...weeklySeries.map(item => item.revenue), 1)
  const maxDayRevenue = Math.max(...dailySeries.map(item => item.revenue), 1)

  const prevBucket = useMemo(() => {
    if (safeWeekNumber > 1) return calendarWeeks[safeWeekNumber - 2]
    const prevMonthWeeks = getCalendarWeeksOfMonth(numericYear, numericMonth - 1)
    return prevMonthWeeks[prevMonthWeeks.length - 1]
  }, [calendarWeeks, numericMonth, numericYear, safeWeekNumber])

  const rows = useMemo(
    () => getRevenueRowsByRange(history, activeBucket.start, activeBucket.end),
    [activeBucket.end, activeBucket.start, history],
  )
  const prevTotal = useMemo(
    () => getTotalRevenue(getRevenueRowsByRange(history, prevBucket.start, prevBucket.end)),
    [history, prevBucket.end, prevBucket.start],
  )
  const total = getTotalRevenue(rows)

  const handleMonthChange = (nextMonth: string) => {
    setMonth(nextMonth)
    const nextWeeks = getCalendarWeeksOfMonth(numericYear, Number(nextMonth))
    if (safeWeekNumber > nextWeeks.length) setWeek(String(nextWeeks.length))
  }

  const handleYearChange = (nextYear: string) => {
    setYear(nextYear)
    const nextWeeks = getCalendarWeeksOfMonth(Number(nextYear), numericMonth)
    if (safeWeekNumber > nextWeeks.length) setWeek(String(nextWeeks.length))
  }

  return (
    <RevenueReportShell
      title={`Laporan Pendapatan Mingguan (${monthName}, ${activeBucket.label})`}
      periodLabel={`${activeBucket.label} · tgl ${activeBucket.rangeLabel} ${monthName} ${numericYear} (${calendarWeeks.length} minggu kalender)`}
      comparison={{
        previousTotal: prevTotal,
        label: safeWeekNumber > 1
          ? `Mg ${safeWeekNumber - 1}`
          : `${indonesiaMonths[prevBucket.monthIndex].slice(0, 3)} Mg ${prevBucket.weekNumber}`,
      }}
      rangeStart={activeBucket.start}
      rangeEnd={activeBucket.end}
      loading={loading}
      error={error}
      onRetry={refresh}
      rows={rows}
      total={total}
      periodChart={
        <GlassPanel glow="none" className="space-y-4 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-4 text-blue-500" />
              <div>
                <h2 className="text-sm font-bold text-white">Pendapatan per Minggu ({monthName} {numericYear})</h2>
                <p className="text-[11px] text-white/55">Sesuai kalender · {calendarWeeks.length} minggu (Min–Sab) · ketuk batang untuk pilih minggu</p>
              </div>
            </div>
            <span className="rounded-full bg-blue-500/14 px-2.5 py-0.5 font-mono text-[11px] font-bold text-blue-600 dark:text-blue-300">
              tgl {activeBucket.rangeLabel} {monthShort}
            </span>
          </div>

          <div
            className="grid gap-1.5 sm:gap-2"
            style={{ gridTemplateColumns: `repeat(${weeklySeries.length}, minmax(0, 1fr))` }}
            role="group"
            aria-label="Grafik pendapatan mingguan sesuai kalender"
            data-no-page-swipe="true"
          >
            {weeklySeries.map(point => {
              const heightPct = point.revenue > 0 ? Math.max(14, Math.round((point.revenue / maxWeekRevenue) * 100)) : 6
              const active = point.bucket.weekNumber === safeWeekNumber
              return (
                <button
                  key={`${point.bucket.year}-${point.bucket.monthIndex}-${point.bucket.weekNumber}`}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${point.bucket.label} tanggal ${point.bucket.rangeLabel}: ${formatCurrency(point.revenue)}`}
                  onClick={() => setWeek(String(point.bucket.weekNumber))}
                  className={cn(
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 transition sm:px-2',
                    active
                      ? 'border-blue-500 bg-blue-500/14 shadow-sm'
                      : 'border-white/10 bg-white/[0.04] hover:border-blue-400/40',
                  )}
                >
                  <div className="flex h-20 w-full items-end justify-center px-1 sm:px-2">
                    <span
                      className={cn(
                        'block w-full rounded-t-lg transition-all',
                        active
                          ? 'bg-gradient-to-t from-blue-600 to-cyan-400'
                          : point.revenue > 0
                            ? 'bg-gradient-to-t from-blue-600/80 to-sky-400/80'
                            : 'bg-slate-400/28',
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="truncate text-[11px] font-bold sm:text-xs">{point.bucket.shortLabel}</span>
                  <span className="truncate font-mono text-[10px] font-semibold text-blue-500 dark:text-blue-300">{point.bucket.rangeLabel}</span>
                  <span className="truncate text-[10px] opacity-65">{point.transactions} trx</span>
                </button>
              )
            })}
          </div>

          <div className="border-t border-white/10 pt-3">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-semibold opacity-80">Rincian harian {activeBucket.label} (tgl {activeBucket.rangeLabel} {monthShort})</span>
              <strong className="font-mono text-xs font-bold text-blue-600 dark:text-blue-300">{formatCurrency(total)}</strong>
            </div>
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: `repeat(${dailySeries.length}, minmax(0, 1fr))` }}
              aria-label="Rincian harian minggu terpilih"
            >
              {dailySeries.map(day => {
                const heightPct = day.revenue > 0 ? Math.max(18, Math.round((day.revenue / maxDayRevenue) * 100)) : 8
                return (
                  <div
                    key={day.dateStr}
                    className="flex min-w-0 flex-col items-center gap-0.5 rounded-xl border border-white/8 bg-white/[0.03] px-1 py-1.5"
                  >
                    <div className="flex h-10 w-full items-end justify-center px-1">
                      <span
                        className={cn(
                          'block w-full rounded-t-md',
                          day.revenue > 0 ? 'bg-emerald-500' : 'bg-slate-400/25',
                        )}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold opacity-75">{day.weekdayShort}</span>
                    <span className="font-mono text-[10px] font-bold">{day.day}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </GlassPanel>
      }
      controls={
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-white/70">Bulan</Label>
            <Select value={month} onValueChange={handleMonthChange}>
              <SelectTrigger aria-label="Pilih bulan mingguan" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {indonesiaMonths.map((name, index) => (
                  <SelectItem key={name} value={String(index)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-white/70">Minggu Kalender</Label>
            <Select value={String(safeWeekNumber)} onValueChange={setWeek}>
              <SelectTrigger aria-label="Pilih minggu kalender" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {calendarWeeks.map(item => (
                  <SelectItem key={item.weekNumber} value={String(item.weekNumber)}>
                    {item.label} ({item.rangeLabel} {monthShort})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-white/70">Tahun</Label>
            <Select value={year} onValueChange={handleYearChange}>
              <SelectTrigger aria-label="Pilih tahun mingguan" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[currentYear, currentYear - 1, currentYear - 2].map(item => (
                  <SelectItem key={item} value={String(item)}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  )
}

export function RevenueMonthlyPage() {
  const { history, loading, error, refresh } = useInventory()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const now = new Date()
  const currentYear = now.getFullYear()

  const initialYear = (() => {
    const parsed = parseOptionalInt(searchParams.get('year'))
    return parsed !== null && parsed >= 2020 && parsed <= currentYear + 1 ? parsed : currentYear
  })()
  const initialMonth = (() => {
    const parsed = parseOptionalInt(searchParams.get('month'))
    return parsed !== null && parsed >= 0 && parsed <= 11 ? parsed : now.getMonth()
  })()

  const [year, setYear] = useState(String(initialYear))
  const [month, setMonth] = useState(String(initialMonth))
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number | null>(null)
  const numericYear = Number(year)
  const numericMonth = Number(month)
  const rangeStart = useMemo(() => startOfMonth(numericYear, numericMonth), [numericMonth, numericYear])
  const rangeEnd = useMemo(() => endOfMonth(numericYear, numericMonth), [numericMonth, numericYear])
  const prevMonthDate = useMemo(() => new Date(numericYear, numericMonth - 1, 1), [numericMonth, numericYear])
  const prevTotal = useMemo(
    () => getTotalRevenue(getRevenueRowsByRange(
      history,
      startOfMonth(prevMonthDate.getFullYear(), prevMonthDate.getMonth()),
      endOfMonth(prevMonthDate.getFullYear(), prevMonthDate.getMonth()),
    )),
    [history, prevMonthDate],
  )
  const rows = useMemo(() => getRevenueRowsByRange(history, rangeStart, rangeEnd), [history, rangeEnd, rangeStart])
  const total = getTotalRevenue(rows)
  const monthName = indonesiaMonths[numericMonth]
  const weeklySeries = useMemo(
    () => getMonthlyWeeklyRevenueSeries(history, numericYear, numericMonth),
    [history, numericMonth, numericYear],
  )
  const maxWeekRevenue = Math.max(...weeklySeries.map(item => item.revenue), 1)
  const activeWeekPoint = selectedWeekIdx !== null ? weeklySeries[selectedWeekIdx] ?? null : null

  return (
    <RevenueReportShell
      title={`Laporan Pendapatan Bulanan ${monthName}`}
      periodLabel={`${monthName} ${numericYear} · ${weeklySeries.length} minggu kalender`}
      comparison={{ previousTotal: prevTotal, label: indonesiaMonths[prevMonthDate.getMonth()].slice(0, 3) }}
      rangeStart={rangeStart}
      rangeEnd={rangeEnd}
      loading={loading}
      error={error}
      onRetry={refresh}
      rows={rows}
      total={total}
      periodChart={
        <GlassPanel glow="none" className="p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-4 text-blue-500" />
              <div>
                <h2 className="text-sm font-bold text-white">Visualisasi per Minggu ({monthName} {numericYear})</h2>
                <p className="text-[11px] text-white/55">Sesuai kalender · {weeklySeries.length} minggu (Min–Sab)</p>
              </div>
            </div>
            {activeWeekPoint && (
              <button
                type="button"
                onClick={() => navigate(`${routes.revenueWeek}?year=${numericYear}&month=${numericMonth}&week=${activeWeekPoint.bucket.weekNumber}`)}
                className="inline-flex min-h-9 items-center gap-1 rounded-xl bg-blue-500/14 px-2.5 py-1 text-xs font-bold text-blue-600 transition hover:bg-blue-500/22 dark:text-blue-300"
              >
                Detail {activeWeekPoint.bucket.shortLabel} <ArrowUpRight className="size-3.5" />
              </button>
            )}
          </div>

          <div
            className="mt-4 grid gap-1.5 sm:gap-2"
            style={{ gridTemplateColumns: `repeat(${weeklySeries.length}, minmax(0, 1fr))` }}
            role="group"
            aria-label="Grafik mingguan laporan bulanan"
            data-no-page-swipe="true"
          >
            {weeklySeries.map((point, index) => {
              const heightPct = point.revenue > 0 ? Math.max(14, Math.round((point.revenue / maxWeekRevenue) * 100)) : 6
              const active = selectedWeekIdx === index
              return (
                <button
                  key={`${point.bucket.year}-${point.bucket.monthIndex}-${point.bucket.weekNumber}`}
                  type="button"
                  aria-pressed={active}
                  aria-label={`${point.bucket.label} tanggal ${point.bucket.rangeLabel}: ${formatCurrency(point.revenue)}`}
                  onClick={() => setSelectedWeekIdx(active ? null : index)}
                  className={cn(
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border px-1 py-2 transition sm:px-2',
                    active
                      ? 'border-blue-500 bg-blue-500/14 shadow-sm'
                      : 'border-white/10 bg-white/[0.04] hover:border-blue-400/40',
                  )}
                >
                  <div className="flex h-20 w-full items-end justify-center px-1 sm:px-2">
                    <span
                      className={cn(
                        'block w-full rounded-t-lg transition-all',
                        active
                          ? 'bg-gradient-to-t from-blue-600 to-cyan-400'
                          : point.revenue > 0
                            ? 'bg-gradient-to-t from-blue-600/85 to-sky-400/85'
                            : 'bg-slate-400/28',
                      )}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="truncate text-[11px] font-bold sm:text-xs">{point.bucket.shortLabel}</span>
                  <span className="truncate font-mono text-[10px] font-semibold text-blue-500 dark:text-blue-300">{point.bucket.rangeLabel}</span>
                  <span className="truncate text-[10px] opacity-65">{point.transactions} trx</span>
                </button>
              )
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
            {activeWeekPoint ? (
              <>
                <span className="opacity-80">
                  {activeWeekPoint.bucket.label} (tgl {activeWeekPoint.bucket.rangeLabel} {monthName}) · {activeWeekPoint.transactions} trx · {activeWeekPoint.units} unit
                </span>
                <strong className="font-mono text-sm font-bold">{formatCurrency(activeWeekPoint.revenue)}</strong>
              </>
            ) : (
              <span className="opacity-70">
                Ketuk minggu kalender untuk lihat omzet per minggu ({weeklySeries.map(w => `${w.bucket.shortLabel}: ${w.bucket.rangeLabel}`).join(' · ')})
              </span>
            )}
          </div>
        </GlassPanel>
      }
      controls={
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-white/70">Bulan</Label>
            <Select value={month} onValueChange={(value) => { setMonth(value); setSelectedWeekIdx(null) }}>
              <SelectTrigger aria-label="Pilih bulan laporan bulanan" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {indonesiaMonths.map((name, index) => (
                  <SelectItem key={name} value={String(index)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-white/70">Tahun</Label>
            <Select value={year} onValueChange={(value) => { setYear(value); setSelectedWeekIdx(null) }}>
              <SelectTrigger aria-label="Pilih tahun laporan bulanan" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[currentYear, currentYear - 1, currentYear - 2].map(item => (
                  <SelectItem key={item} value={String(item)}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  )
}

function RevenueReportShell({
  title,
  periodLabel,
  comparison,
  periodChart,
  rangeStart,
  rangeEnd,
  loading,
  error,
  onRetry,
  rows,
  total,
  controls,
}: {
  title: string
  periodLabel?: string
  comparison?: { previousTotal: number; label: string }
  periodChart?: ReactNode
  rangeStart: Date
  rangeEnd: Date
  loading: boolean
  error: string | null
  onRetry: () => Promise<void>
  rows: RevenueRow[]
  total: number
  controls: ReactNode
}) {
  const { history, products, storeRole } = useInventory()
  const canSeeProfit = storeRole !== 'cashier'
  const [query, setQuery] = useState('')
  const [methodFilter, setMethodFilter] = useState<'all' | 'qris' | 'tunai'>('all')
  const [revision, setRevision] = useState<{ item: HistoryItem; action: RevisionAction } | null>(null)
  const historyById = useMemo(() => new Map(history.map(item => [item.id, item])), [history])
  const split = useMemo(() => getPaymentSplit(history, rangeStart, rangeEnd), [history, rangeEnd, rangeStart])
  const profit = useMemo(() => getProfitSummary(history, products, rangeStart, rangeEnd), [history, products, rangeEnd, rangeStart])

  const filteredRows = useMemo(() => {
    return rows.filter(row => {
      const h = historyById.get(row.id)
      const qris = h ? isQrisHistoryItem(h) : false
      if (methodFilter === 'qris' && !qris) return false
      if (methodFilter === 'tunai' && qris) return false
      if (!query.trim()) return true
      return smartMatchText([row.namaBarang, h?.brand, h?.keterangan, h?.oleh, qris ? 'qris' : 'tunai'], query)
    })
  }, [historyById, methodFilter, query, rows])

  const totalUnits = useMemo(() => filteredRows.reduce((sum, r) => sum + r.qty, 0), [filteredRows])
  const visibleTotal = useMemo(
    () => (query.trim() || methodFilter !== 'all' ? getTotalRevenue(filteredRows) : total),
    [filteredRows, methodFilter, query, total],
  )
  const avgPerTransaction = filteredRows.length > 0 ? Math.round(visibleTotal / filteredRows.length) : 0
  const trendPct = comparison ? trendFromValues(total, comparison.previousTotal) : null
  const trendUp = (trendPct ?? 0) >= 0

  const openRevision = (id: string, action: RevisionAction) => {
    const item = historyById.get(id)
    if (item) setRevision({ item, action })
  }
  if (error) {
    return <ErrorState message={error} onRetry={() => void onRetry()} />
  }

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <PageTitle eyebrow="Pendapatan" title={title} subtitle={periodLabel} />
        <RevenueTabs />
      </div>

      {/* V3.2 Electric Blue Revenue Hero */}
      <section className="revenue-hero" aria-label="Total pendapatan periode">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-100">
            <TrendingUp className="size-4" /> Total Pendapatan
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {trendPct !== null && comparison && (
              <span className={cn('hero-trend', !trendUp && 'hero-trend--down')}>
                {trendUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {trendUp ? '↑' : '↓'} {Math.abs(trendPct).toFixed(1)}% vs {comparison.label}
              </span>
            )}
            <span className="rounded-full bg-white/18 px-2.5 py-0.5 text-xs font-bold text-white">
              {formatNumber(filteredRows.length)} trx · {formatNumber(totalUnits)} unit
            </span>
          </div>
        </div>
        <strong className="revenue-hero-amount" aria-live="polite">
          {formatCurrency(visibleTotal)}
        </strong>
        {avgPerTransaction > 0 && (
          <p className="text-xs text-blue-100/88">
            Rata-rata {formatCurrency(avgPerTransaction)} / transaksi
          </p>
        )}
        {split.grandTotal > 0 && (
          <div className="mt-2.5 space-y-1.5">
            <div className="hero-split-bar" aria-hidden="true">
              <span className="hero-split-qris" style={{ width: `${split.qrisPct}%` }} />
              <span className="hero-split-cash" style={{ width: `${split.cashPct}%` }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-100/95">
              <span>● QRIS {split.qrisPct}% ({formatCurrency(split.qrisTotal)})</span>
              <span>● Tunai {split.cashPct}% ({formatCurrency(split.cashTotal)})</span>
            </div>
          </div>
        )}
        {canSeeProfit && profit.hasCostData && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-black/18 px-3.5 py-2 text-xs text-blue-50">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="size-3.5" /> Estimasi Profit ({profit.marginPct.toFixed(1)}%)
            </span>
            <strong className="font-mono font-bold text-emerald-300">
              {profit.totalProfit >= 0 ? '+' : ''}{formatCurrency(profit.totalProfit)}
            </strong>
          </div>
        )}
      </section>

      {/* Period-specific Interactive Visualization */}
      {periodChart}

      {/* Filter Controls + Method Pills + Smart Search + V3 Simpan PDF */}
      <GlassPanel className="space-y-3 p-4" glow="cyan">
        <div>{controls}</div>

        <div className="scroll-snap-row flex items-center gap-1.5" role="group" aria-label="Filter metode pembayaran" data-no-page-swipe="true">
          {([
            ['all', `Semua (${rows.length})`],
            ['qris', `QRIS (${split.qrisCount})`],
            ['tunai', `Tunai (${split.cashCount})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={methodFilter === key}
              onClick={() => setMethodFilter(key)}
              className={cn(
                'scroll-snap-item shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-bold transition',
                methodFilter === key
                  ? 'border-blue-500 bg-blue-600 text-white v3-preserve-color'
                  : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)]',
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="revenue-search" className="text-xs font-semibold text-white/70">Cari Transaksi</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/42" />
              <Input
                id="revenue-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari barang, brand, atau metode..."
                className="h-11 border-white/12 bg-white/[0.07] pl-10 pr-9 text-white placeholder:text-white/38"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Hapus pencarian pendapatan"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-white/55 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              )}
            </div>
          </div>
          <Button
            type="button"
            onClick={() => downloadRevenuePdf(title, filteredRows, visibleTotal)}
            className="v3-btn-primary h-11 rounded-2xl bg-blue-600 px-5 text-white hover:bg-blue-500"
          >
            <FileText className="size-4" />
            Simpan PDF
          </Button>
        </div>
      </GlassPanel>

      <GlassPanel className="overflow-hidden p-0" glow="violet">
        {loading ? (
          <div className="p-5">
            <TableSkeleton />
          </div>
        ) : filteredRows.length ? (
          <RevenueTable rows={filteredRows} historyById={historyById} onAction={openRevision} />
        ) : (
          <div className="p-5">
            <EmptyState title="Pendapatan kosong" description="Tidak ada transaksi keluar pada periode atau pencarian ini." />
          </div>
        )}
      </GlassPanel>
      {revision && <TransactionRevisionDialog key={`${revision.item.id}-${revision.action}`} item={revision.item} action={revision.action} onClose={() => setRevision(null)} />}
    </div>
  )
}

function RevenueTable({ rows, historyById, onAction }: { rows: RevenueRow[]; historyById: Map<string, HistoryItem>; onAction: (id: string, action: RevisionAction) => void }) {
  return (
    <>
      <div className="hidden max-h-[620px] overflow-auto lg:block">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-[#131c31]/95">
            <TableRow className="border-white/10 hover:bg-transparent">
              <TableHead className="text-white/62">Tanggal</TableHead>
              <TableHead className="text-white/62">Nama Barang</TableHead>
              <TableHead className="text-white/62">Qty</TableHead>
              <TableHead className="text-right text-white/62">Harga</TableHead>
              <TableHead className="text-right text-white/62">Total</TableHead>
              <TableHead className="text-right text-white/62">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const historyItem = historyById.get(row.id)
              return (
                <TableRow key={row.id} className="border-white/10 hover:bg-white/[0.05]">
                  <TableCell className="text-white/62">{dateTimeLabel(row.tanggal)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <ProductCategoryBadge namaBarang={row.namaBarang} brand={historyItem?.brand} size="sm" />
                      <div>
                        <p className="font-semibold text-white">{row.namaBarang}</p>
                        {historyItem && (
                          <p className="text-xs text-white/46">
                            {historyItem.brand}{isQrisHistoryItem(historyItem) ? ' · QRIS' : ' · Tunai'}
                          </p>
                        )}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-white">{row.qty}</TableCell>
                  <TableCell className="text-right font-mono text-white/72">{formatCurrency(row.harga)}</TableCell>
                  <TableCell className="text-right font-mono font-semibold text-white">{formatCurrency(row.total)}</TableCell>
                  <TableCell>{historyItem && <TransactionActions item={historyItem} onAction={(_, action) => onAction(row.id, action)} />}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      <div className="space-y-3 p-3.5 lg:hidden">
        {rows.map((row) => {
          const historyItem = historyById.get(row.id)
          const qris = historyItem ? isQrisHistoryItem(historyItem) : false
          return (
            <div key={row.id} className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <ProductCategoryBadge namaBarang={row.namaBarang} brand={historyItem?.brand} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[var(--mobile-text)]">{row.namaBarang}</p>
                  <p className="mt-0.5 text-xs text-[var(--mobile-muted)]">
                    {dateTimeLabel(row.tanggal)} · {qris ? 'QRIS' : 'Tunai'}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-blue-500/14 px-2.5 py-1 font-mono text-xs font-bold text-blue-600 dark:text-blue-300">
                  {row.qty}×
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-[var(--mobile-border)] pt-3">
                <span className="font-mono text-base font-bold text-[var(--mobile-text)]">{formatCurrency(row.total)}</span>
                {historyItem && <TransactionActions item={historyItem} onAction={(_, action) => onAction(row.id, action)} />}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
