import {
  ArrowRight,
  BarChart3,
  ChevronRight,
  Lock,
  MessageCircle,
  PackageCheck,
  PackageMinus,
  PackagePlus,
  QrCode,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'

import { GlassPanel } from '@/components/shared/glass-panel'
import { useInventory } from '@/hooks/use-inventory'
import { useRestockRecommendations } from '@/hooks/use-restock-recommendations'
import {
  getMonthlyRevenueComparison,
  getProfitSummary,
  getStockHealthSummary,
  getStockValue,
  isQrisHistoryItem,
} from '@/lib/analytics'
import { formatCurrency, formatNumber, isWithinDateRange } from '@/lib/format'
import { routes } from '@/lib/navigation'
import { demoEnabled, supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const reportCards = [
  {
    title: 'Laporan Barang Masuk',
    detail: 'Restock dan penambahan stok',
    path: routes.incomingReport,
    icon: PackagePlus,
    accent: 'emerald',
  },
  {
    title: 'Laporan Barang Keluar',
    detail: 'Penjualan dan pengurangan stok',
    path: routes.outgoingReport,
    icon: PackageMinus,
    accent: 'amber',
  },
  {
    title: 'Laporan Stok Barang',
    detail: 'Stok terkini dan nilai persediaan',
    path: routes.stockReport,
    icon: PackageCheck,
    accent: 'cyan',
  },
  {
    title: 'Belanja',
    detail: 'Daftar barang yang perlu dibeli/restock',
    path: routes.shopping,
    icon: ShoppingCart,
    accent: 'emerald',
  },
  {
    title: 'Riwayat Transaksi QRIS',
    detail: 'Rekap bulanan & transfer akhir bulan QRIS',
    path: routes.qrisHistory,
    icon: QrCode,
    accent: 'cyan',
  },
  {
    title: 'Pendapatan Harian',
    detail: 'Harian, mingguan, bulanan, tahunan',
    path: routes.revenueDay,
    icon: BarChart3,
    accent: 'violet',
  },
  { title: 'Pendapatan Mingguan', detail: 'Ringkasan per minggu', path: routes.revenueWeek, icon: BarChart3, accent: 'violet' },
  { title: 'Pendapatan Bulanan', detail: 'Ringkasan per bulan', path: routes.revenueMonth, icon: BarChart3, accent: 'amber' },
  { title: 'Pendapatan Tahunan', detail: 'Ringkasan per tahun', path: routes.revenueYear, icon: BarChart3, accent: 'cyan' },
] as const

export function ReportsHubPage() {
  const { activeStore, products, history, storeRole } = useInventory()
  const { openWhatsApp } = useOutletContext<{ openWhatsApp: () => void }>()
  const canSeeProfit = storeRole !== 'cashier'

  const monthly = useMemo(() => getMonthlyRevenueComparison(history), [history])
  const monthlyProfit = useMemo(
    () => getProfitSummary(history, products, monthly.currentStart, monthly.currentEnd),
    [history, products, monthly.currentStart, monthly.currentEnd],
  )
  const stockHealth = useMemo(() => getStockHealthSummary(products), [products])
  const stockValue = useMemo(() => getStockValue(products), [products])
  const { recommendations: restockItems } = useRestockRecommendations()
  const hotRestockCount = useMemo(
    () => restockItems.filter(item => item.priorityScore >= 50).length,
    [restockItems],
  )
  const fallbackQrisCount = useMemo(
    () => history.filter(
      item => item.kategori === 'keluar'
        && isWithinDateRange(item.tanggal, monthly.currentStart, monthly.currentEnd)
        && isQrisHistoryItem(item),
    ).length,
    [history, monthly.currentEnd, monthly.currentStart],
  )
  const [liveQrisSummary, setLiveQrisSummary] = useState<{ storeId: string; total: number; count: number } | null>(null)

  useEffect(() => {
    const storeId = activeStore?.id
    if (demoEnabled || !supabase || !storeId) {
      setLiveQrisSummary(null)
      return
    }
    let cancelled = false
    const wibOffset = 7 * 60 * 60 * 1000
    const nowWib = new Date(Date.now() + wibOffset)
    const startIso = new Date(Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth(), 1) - wibOffset).toISOString()
    const endIso = new Date(Date.UTC(nowWib.getUTCFullYear(), nowWib.getUTCMonth() + 1, 1) - wibOffset).toISOString()

    void (async () => {
      try {
        const { data, error } = await supabase
          .from('qris_payments')
          .select('gross_amount')
          .eq('store_id', storeId)
          .eq('status', 'paid')
          .gte('paid_at', startIso)
          .lt('paid_at', endIso)
          .limit(1000)
        if (error || cancelled || !Array.isArray(data)) return
        const total = data.reduce((sum, row) => sum + Number(row.gross_amount || 0), 0)
        setLiveQrisSummary({ storeId, total, count: data.length })
      } catch {
        // Fallback smoothly to history-based QRIS split
      }
    })()

    return () => { cancelled = true }
  }, [activeStore?.id])

  const qrisMonthTotal = liveQrisSummary && liveQrisSummary.storeId === activeStore?.id
    ? liveQrisSummary.total
    : monthly.paymentSplit.qrisTotal
  const qrisMonthCount = liveQrisSummary && liveQrisSummary.storeId === activeStore?.id
    ? liveQrisSummary.count
    : fallbackQrisCount

  const monthIncomingUnits = useMemo(
    () => history
      .filter(item => item.kategori === 'masuk' && isWithinDateRange(item.tanggal, monthly.currentStart, monthly.currentEnd))
      .reduce((sum, item) => sum + item.jumlah, 0),
    [history, monthly.currentEnd, monthly.currentStart],
  )
  const monthOutgoingUnits = useMemo(
    () => history
      .filter(item => item.kategori === 'keluar' && isWithinDateRange(item.tanggal, monthly.currentStart, monthly.currentEnd))
      .reduce((sum, item) => sum + item.jumlah, 0),
    [history, monthly.currentEnd, monthly.currentStart],
  )

  const trendUp = monthly.trendPct >= 0
  const donutTotal = Math.max(stockHealth.totalCount, 1)
  const safeDeg = (stockHealth.safeCount / donutTotal) * 360
  const lowDeg = (stockHealth.lowCount / donutTotal) * 360
  const donutGradient = stockHealth.totalCount > 0
    ? `conic-gradient(#10b981 0deg ${safeDeg}deg, #f59e0b ${safeDeg}deg ${safeDeg + lowDeg}deg, #f43f5e ${safeDeg + lowDeg}deg 360deg)`
    : 'conic-gradient(#94a3b8 0deg 360deg)'

  const profitSharePct = monthlyProfit.trackedRevenue > 0
    ? Math.max(0, Math.min(100, Math.round((monthlyProfit.totalProfit / monthlyProfit.trackedRevenue) * 100)))
    : 0
  const costSharePct = monthlyProfit.trackedRevenue > 0 ? Math.max(0, 100 - profitSharePct) : 0

  return (
    <div className="space-y-5">
      <div className="mobile-reports lg:hidden">
        <div className="mobile-page-heading">
          <div>
            <h1>Laporan & Analitik</h1>
            <p>Performa toko, profit modal, dan daftar restock terpadu.</p>
          </div>
        </div>

        {/* Monthly Revenue Hero with vs Prev Month & QRIS/Tunai Split */}
        <section className="revenue-hero" aria-label="Pendapatan bulan ini">
          <div className="flex items-center justify-between gap-2">
            <span className="revenue-hero-label">Pendapatan {monthly.monthLabel}</span>
            <span className={cn('hero-trend', !trendUp && 'hero-trend--down')}>
              {trendUp ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
              {trendUp ? '↑' : '↓'} {Math.abs(monthly.trendPct).toFixed(1)}% vs {monthly.prevMonthShort}
            </span>
          </div>
          <strong className="revenue-hero-amount">{formatCurrency(monthly.currentTotal)}</strong>
          <div className="space-y-2">
            <div className="hero-split-bar" aria-hidden="true">
              <span className="hero-split-qris" style={{ width: `${monthly.paymentSplit.qrisPct}%` }} />
              <span className="hero-split-cash" style={{ width: `${monthly.paymentSplit.cashPct}%` }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-100/95">
              <span>● QRIS {monthly.paymentSplit.qrisPct}% ({formatCurrency(monthly.paymentSplit.qrisTotal)})</span>
              <span>● Tunai {monthly.paymentSplit.cashPct}% ({formatCurrency(monthly.paymentSplit.cashTotal)})</span>
            </div>
          </div>
        </section>

        {/* Internal Profit vs Modal Visualization Card (Owner/Manager Only) */}
        {canSeeProfit && (
          <section
            aria-label="Visualisasi profit dan modal bulan ini"
            className="mt-3 rounded-[20px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
                <Lock className="size-3.5" /> Profit & Modal Bulan Ini
              </span>
              {monthlyProfit.hasCostData && (
                <span className="rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Margin {monthlyProfit.marginPct.toFixed(1)}%
                </span>
              )}
            </div>

            {monthlyProfit.hasCostData ? (
              <>
                <div className="mt-2.5 flex items-baseline justify-between gap-2">
                  <strong className="font-mono text-2xl font-bold text-[var(--mobile-text)]">
                    {monthlyProfit.totalProfit >= 0 ? '+' : ''}{formatCurrency(monthlyProfit.totalProfit)}
                  </strong>
                  <span className="text-xs text-[var(--mobile-muted)]">
                    {monthlyProfit.trackedTransactions}/{monthlyProfit.totalTransactions} trx bermodal
                  </span>
                </div>
                <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--mobile-elevated)]" aria-hidden="true">
                  <span className="bg-blue-500" style={{ width: `${costSharePct}%` }} />
                  <span className="bg-emerald-500" style={{ width: `${profitSharePct}%` }} />
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[var(--mobile-elevated)] px-3 py-2">
                    <span className="block text-[var(--mobile-muted)]">Total Modal</span>
                    <strong className="mt-0.5 block font-mono text-sm text-[var(--mobile-text)]">
                      {formatCurrency(monthlyProfit.totalCost)}
                    </strong>
                  </div>
                  <div className="rounded-xl bg-emerald-500/10 px-3 py-2">
                    <span className="block text-emerald-700 dark:text-emerald-300">Omzet Bermodal</span>
                    <strong className="mt-0.5 block font-mono text-sm text-emerald-800 dark:text-emerald-200">
                      {formatCurrency(monthlyProfit.trackedRevenue)}
                    </strong>
                  </div>
                </div>
              </>
            ) : (
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-xs leading-relaxed text-[var(--mobile-muted)]">
                  Isi <strong>Harga Modal (opsional)</strong> di Data Barang untuk melihat estimasi laba bersih & margin toko otomatis.
                </p>
                <Link
                  to={routes.products}
                  className="shrink-0 rounded-xl bg-[var(--mobile-elevated)] px-3 py-2 text-xs font-bold text-[var(--mobile-primary)]"
                >
                  Atur Modal
                </Link>
              </div>
            )}
          </section>
        )}

        {/* Priority Restock Card */}
        <Link
          to={routes.shopping}
          className="mt-3 flex items-center gap-3 rounded-[20px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-500/16 dark:text-amber-300">
            <ShoppingCart className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <strong className="text-sm font-bold text-[var(--mobile-text)]">Belanja Stok (Restock)</strong>
              {restockItems.length > 0 && (
                <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-200">
                  {restockItems.length} prioritas
                </span>
              )}
            </span>
            <small className="mt-1 block text-xs text-[var(--mobile-muted)]">
              {hotRestockCount > 0 ? `${hotRestockCount} laris prioritas · ` : ''}{stockHealth.emptyCount} habis · {stockHealth.lowCount} menipis
            </small>
          </span>
          <ChevronRight size={18} className="shrink-0 text-[var(--mobile-muted)]" />
        </Link>

        {/* Stock Health Donut Visualization */}
        <section
          aria-label="Kondisi stok barang"
          className="mt-3 flex items-center gap-4 rounded-[20px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm"
        >
          <div
            className="relative flex size-20 shrink-0 items-center justify-center rounded-full"
            style={{ background: donutGradient }}
            aria-hidden="true"
          >
            <div className="flex size-13 flex-col items-center justify-center rounded-full bg-[var(--mobile-surface)]">
              <strong className="text-sm font-bold leading-none text-[var(--mobile-text)]">{stockHealth.totalCount}</strong>
              <span className="mt-0.5 text-[10px] text-[var(--mobile-muted)]">SKU</span>
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <h2 className="text-sm font-bold text-[var(--mobile-text)]">Kondisi Stok</h2>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[var(--mobile-text)]">
                <i className="size-2 rounded-full bg-emerald-500" /> Aman <strong>{stockHealth.safeCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--mobile-text)]">
                <i className="size-2 rounded-full bg-amber-500" /> Menipis <strong>{stockHealth.lowCount}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--mobile-text)]">
                <i className="size-2 rounded-full bg-rose-500" /> Habis <strong>{stockHealth.emptyCount}</strong>
              </span>
            </div>
            <p className="text-xs text-[var(--mobile-muted)]">
              Nilai stok jual: <strong className="font-mono text-[var(--mobile-text)]">{formatCurrency(stockValue)}</strong>
            </p>
          </div>
        </section>

        <p className="mobile-section-eyebrow">LAPORAN OPERASIONAL</p>
        <div className="report-list">
          <Link to={routes.revenueDay}>
            <span className="report-icon accent"><TrendingUp /></span>
            <span>
              <strong>Pendapatan</strong>
              <small>Harian, mingguan, bulanan, tahunan</small>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold text-[var(--mobile-text)]">{formatNumber(monthly.transactionCount)} trx</span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.incomingReport}>
            <span className="report-icon incoming"><PackagePlus /></span>
            <span>
              <strong>Barang masuk</strong>
              <small>Restock &amp; penambahan stok</small>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-300">+{formatNumber(monthIncomingUnits)} unit</span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.outgoingReport}>
            <span className="report-icon outgoing"><PackageMinus /></span>
            <span>
              <strong>Barang keluar</strong>
              <small>Penjualan &amp; rekomendasi restock</small>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold text-rose-600 dark:text-rose-300">-{formatNumber(monthOutgoingUnits)} unit</span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.stockReport}>
            <span className="report-icon info"><PackageCheck /></span>
            <span>
              <strong>Stok barang</strong>
              <small>Stok terkini &amp; nilai persediaan</small>
            </span>
            <span className="shrink-0 font-mono text-xs font-bold text-[var(--mobile-text)]">{formatNumber(stockHealth.totalUnits)} unit</span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.shopping}>
            <span className="report-icon incoming"><ShoppingCart /></span>
            <span>
              <strong>Belanja</strong>
              <small>{stockHealth.emptyCount} habis · {stockHealth.lowCount} menipis perlu restock</small>
            </span>
            <span className="shrink-0 text-right">
              <strong className={cn(
                'block font-mono text-xs font-bold',
                restockItems.length > 0 ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300',
              )}>
                {formatNumber(restockItems.length)} item
              </strong>
              <small className="block text-[10px] text-[var(--mobile-muted)]">prioritas</small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.qrisHistory}>
            <span className="report-icon info"><QrCode /></span>
            <span>
              <strong>Transaksi QRIS</strong>
              <small>Rekap {monthly.monthLabel} · siap salin TF</small>
            </span>
            <span className="shrink-0 text-right">
              <strong className="block font-mono text-xs font-bold text-blue-600 dark:text-blue-300">
                {formatCurrency(qrisMonthTotal)}
              </strong>
              <small className="block text-[10px] text-[var(--mobile-muted)]">
                {formatNumber(qrisMonthCount)} trx
              </small>
            </span>
            <ChevronRight size={17} />
          </Link>
        </div>

        <button className="whatsapp-summary" type="button" onClick={openWhatsApp}>
          <MessageCircle size={18} /> Ringkasan WhatsApp Hari Ini
        </button>
      </div>

      {/* Desktop Report Center */}
      <div className="hidden space-y-5 lg:block">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-blue-400">Report Center · V3</p>
            <h1 className="mt-1 text-3xl font-bold text-white lg:text-4xl">Laporan Data Toko</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-2xl border border-white/12 bg-white/[0.06] px-4 py-2.5 text-sm">
              <span className="text-white/60">Omzet {monthly.monthLabel}: </span>
              <strong className="font-mono text-white">{formatCurrency(monthly.currentTotal)}</strong>
              <span className={cn('ml-2 text-xs font-bold', trendUp ? 'text-emerald-400' : 'text-rose-400')}>
                {trendUp ? '↑' : '↓'} {Math.abs(monthly.trendPct).toFixed(1)}% vs {monthly.prevMonthShort}
              </span>
            </div>
            {canSeeProfit && monthlyProfit.hasCostData && (
              <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-2.5 text-sm">
                <span className="text-emerald-300">Estimasi Profit: </span>
                <strong className="font-mono text-emerald-200">{formatCurrency(monthlyProfit.totalProfit)}</strong>
                <span className="ml-1.5 text-xs text-emerald-300/80">({monthlyProfit.marginPct.toFixed(1)}%)</span>
              </div>
            )}
          </div>
        </div>

        <section className="report-grid grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {reportCards.map((card) => {
            const Icon = card.icon
            return (
              <Link key={card.path} to={card.path}>
                <GlassPanel glow={card.accent} className="group min-h-52 p-5 transition duration-300 hover:-translate-y-1 motion-reduce:hover:translate-y-0">
                  <div
                    className={cn(
                      'flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br shadow-inner',
                      card.accent === 'emerald' && 'from-emerald-400/25 to-teal-500/10 text-emerald-300',
                      card.accent === 'amber' && 'from-amber-400/25 to-orange-500/10 text-amber-300',
                      card.accent === 'cyan' && 'from-blue-400/25 to-sky-500/10 text-blue-300',
                      card.accent === 'violet' && 'from-violet-400/25 to-fuchsia-500/10 text-violet-300',
                    )}
                  >
                    <Icon className="size-6 transition group-hover:rotate-6 group-hover:scale-110 motion-reduce:transform-none" />
                  </div>
                  <h2 className="mt-5 text-xl font-semibold text-white">{card.title}</h2>
                  <p className="mt-2 min-h-10 text-sm text-white/56">{card.detail}</p>
                  <div className="report-link mt-6 inline-flex items-center gap-2 text-sm font-medium text-blue-400">
                    Buka laporan
                    <ArrowRight className="size-4 transition group-hover:translate-x-1 motion-reduce:transform-none" />
                  </div>
                </GlassPanel>
              </Link>
            )
          })}
        </section>
      </div>
    </div>
  )
}
