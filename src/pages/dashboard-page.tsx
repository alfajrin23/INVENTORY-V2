import {
  ArrowRight,
  AlertTriangle,
  ClipboardList,
  Eye,
  EyeOff,
  History,
  Package,
  ReceiptText,
  Search,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  WalletCards,
  PackagePlus,
  PackageMinus,
  ScanLine,
  Plus,
  Box,
  ArrowUpRight,
} from 'lucide-react'
import { Link, useNavigate, useOutletContext } from 'react-router-dom'
import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { EmptyState, ErrorState, LoadingGrid } from '@/components/shared/data-state'
import { GlassPanel } from '@/components/shared/glass-panel'
import { MetricCard } from '@/components/shared/metric-card'
import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useInventory } from '@/hooks/use-inventory'
import { useMediaQuery } from '@/hooks/use-media-query'
import {
  getDailyRevenueSeries,
  getDashboardMetrics,
  getPaymentSplit,
  getProfitSummary,
  getTopProductsThisMonth,
} from '@/lib/analytics'
import { dateTimeLabel, endOfDay, formatCurrency, formatNumber, startOfDay } from '@/lib/format'
import { routes } from '@/lib/navigation'

const chartTextColor = '#475569'
const chartGridColor = 'rgba(148,163,184,0.18)'
const PRIVACY_KEY = 'ab:hide-revenue-amounts:v1'

export function DashboardPage() {
  const { products, history, storeRole, loading, productsReady, error, refresh } = useInventory()
  const desktop = useMediaQuery('(min-width: 1024px)')
  const navigate = useNavigate()
  const { openScanner, openSpotlight } = useOutletContext<{ openScanner: () => void; openSpotlight?: () => void }>()
  const [selectedDay, setSelectedDay] = useState(6)
  const [hideAmounts, setHideAmounts] = useState(() => {
    try {
      return localStorage.getItem(PRIVACY_KEY) === '1'
    } catch {
      return false
    }
  })

  const canSeeProfit = storeRole !== 'cashier'

  const togglePrivacy = () => {
    setHideAmounts(current => {
      const next = !current
      try {
        localStorage.setItem(PRIVACY_KEY, next ? '1' : '0')
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

  const metrics = useMemo(() => getDashboardMetrics(products, history), [products, history])
  const todaySplit = useMemo(() => {
    const now = new Date()
    return getPaymentSplit(history, startOfDay(now), endOfDay(now))
  }, [history])
  const todayProfit = useMemo(() => {
    const now = new Date()
    return getProfitSummary(history, products, startOfDay(now), endOfDay(now))
  }, [history, products])
  const dailyRevenue = useMemo(() => getDailyRevenueSeries(history), [history])
  const topProducts = useMemo(() => getTopProductsThisMonth(history), [history])
  const recentHistory = useMemo(() => history.slice(0, 6), [history])
  const trendPositive = metrics.revenueTrend >= 0

  if (error) {
    return <ErrorState message={error} onRetry={() => void refresh()} />
  }

  return (
    <div className="space-y-6">
      {!desktop && <div className="mobile-dashboard lg:hidden">
        <div className="mobile-page-heading">
          <div>
            <h1>Ringkasan toko</h1>
            <p>{new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>
          </div>
          <span className="mobile-date-badge">Hari ini</span>
        </div>

        <button
          type="button"
          onClick={() => openSpotlight?.()}
          className="mb-3.5 flex min-h-11 w-full items-center gap-2.5 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3.5 py-2.5 text-left text-xs text-[var(--mobile-muted)] shadow-sm transition hover:border-[var(--mobile-primary)]"
        >
          <Search className="size-4 shrink-0 text-[var(--mobile-primary)]" />
          <span className="min-w-0 flex-1 truncate">Cari sparepart, kategori, atau menu cepat...</span>
          <span className="shrink-0 rounded-lg bg-[var(--mobile-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mobile-primary)]">Spotlight</span>
        </button>

        {loading && !productsReady ? <LoadingGrid rows={3} /> : <>
          <section className="revenue-hero" aria-label="Pendapatan hari ini">
            <div className="flex items-center justify-between gap-2">
              <span className="revenue-hero-label">Pendapatan hari ini</span>
              <button
                type="button"
                aria-label={hideAmounts ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
                onClick={togglePrivacy}
                className="v3-preserve-color flex size-9 min-h-9 min-w-9 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
              >
                {hideAmounts ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            <strong className="revenue-hero-amount">
              {hideAmounts ? 'Rp •••••••' : metrics.todayRevenueLabel}
            </strong>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`hero-trend ${trendPositive ? '' : 'hero-trend--down'}`}>
                {trendPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {trendPositive ? '+' : ''}{metrics.revenueTrend.toFixed(1)}%
              </span>
              <span>dibanding kemarin</span>
            </div>

            {todaySplit.grandTotal > 0 && (
              <div className="mt-3.5 space-y-1.5">
                <div className="hero-split-bar" aria-hidden="true">
                  <span className="hero-split-qris" style={{ width: `${todaySplit.qrisPct}%` }} />
                  <span className="hero-split-cash" style={{ width: `${todaySplit.cashPct}%` }} />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-blue-100/90">
                  <span>● QRIS {todaySplit.qrisPct}% ({hideAmounts ? '•••' : formatCurrency(todaySplit.qrisTotal)})</span>
                  <span>● Tunai {todaySplit.cashPct}% ({hideAmounts ? '•••' : formatCurrency(todaySplit.cashTotal)})</span>
                </div>
              </div>
            )}

            {canSeeProfit && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-2xl bg-black/18 px-3 py-2 text-xs text-blue-50">
                {todayProfit.hasCostData ? (
                  <>
                    <span>Estimasi profit ({todayProfit.trackedTransactions}/{todayProfit.totalTransactions} trx)</span>
                    <strong className="font-mono font-bold text-emerald-300">
                      {hideAmounts ? 'Rp •••••' : `${todayProfit.totalProfit >= 0 ? '+' : ''}${formatCurrency(todayProfit.totalProfit)}`}
                    </strong>
                  </>
                ) : (
                  <>
                    <span>Profit otomatis aktif bila harga modal diisi</span>
                    <Link to={routes.products} className="font-semibold text-white underline underline-offset-2">Atur</Link>
                  </>
                )}
              </div>
            )}
          </section>

          {metrics.lowStockCount > 0 && (
            <Link
              to={routes.shopping}
              className="mt-3.5 flex items-center justify-between gap-3 rounded-2xl border border-amber-300/60 bg-amber-50 px-3.5 py-3 text-amber-950 transition dark:border-amber-400/30 dark:bg-amber-500/12 dark:text-amber-100"
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/25 text-amber-700 dark:text-amber-300">
                  <ShoppingCart className="size-4" />
                </span>
                <span className="min-w-0">
                  <strong className="block truncate text-xs font-bold">{metrics.lowStockCount} barang perlu restock</strong>
                  <small className="block truncate text-xs opacity-80">Buka daftar Belanja Stok otomatis</small>
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0" />
            </Link>
          )}

          <section className="mobile-metrics" aria-label="Metrik toko">
            <button onClick={() => navigate(routes.products)}>
              <Package size={17} />
              <span>Produk</span>
              <strong>{formatNumber(metrics.totalProducts)}</strong>
            </button>
            <button onClick={() => navigate(routes.history)}>
              <ReceiptText size={17} />
              <span>Transaksi keluar</span>
              <strong>{formatNumber(metrics.todayTransactions)}</strong>
            </button>
            <button className={metrics.lowStockCount > 0 ? 'warning' : ''} onClick={() => navigate(`${routes.products}?stock=low`)}>
              <AlertTriangle size={17} />
              <span>Stok rendah</span>
              <strong>{formatNumber(metrics.lowStockCount)}</strong>
            </button>
          </section>

          <section className="mobile-quick-actions" aria-label="Aksi cepat">
            <button onClick={() => navigate(`${routes.history}?action=masuk`)}>
              <span className="action-icon incoming"><PackagePlus /></span>
              <span>Masuk</span>
            </button>
            <button onClick={() => navigate(`${routes.history}?action=keluar`)}>
              <span className="action-icon outgoing"><PackageMinus /></span>
              <span>Keluar</span>
            </button>
            <button onClick={openScanner}>
              <span className="action-icon scan"><ScanLine /></span>
              <span>Scan</span>
            </button>
            <button onClick={() => navigate(`${routes.products}?create=1`)}>
              <span className="action-icon add"><Plus /></span>
              <span>Tambah</span>
            </button>
          </section>

          <section className="mobile-chart-card">
            <div className="section-heading">
              <h2>Pendapatan 7 Hari</h2>
              <Link to={routes.revenueDay}>Detail <ArrowUpRight size={15} /></Link>
            </div>
            <strong className="chart-total">
              {hideAmounts ? 'Rp •••••••' : formatCurrency(dailyRevenue.reduce((total, day) => total + day.pendapatan, 0))}
            </strong>
            <p className="chart-period">7 hari terakhir · transaksi keluar</p>
            <div className="mobile-chart" role="group" aria-label="Pilih hari pendapatan" data-no-page-swipe="true">
              {dailyRevenue.map((day, index) => (
                <button
                  key={day.tanggal}
                  className={selectedDay === index ? 'selected' : ''}
                  onClick={() => setSelectedDay(index)}
                  aria-label={`${day.hari}, ${day.tanggal}: ${formatCurrency(day.pendapatan)}`}
                  aria-pressed={selectedDay === index}
                >
                  <span className="bar-track">
                    <span style={{ height: `${Math.max(8, day.pendapatan / Math.max(...dailyRevenue.map(point => point.pendapatan), 1) * 100)}%` }} />
                  </span>
                  <span>{day.hari.slice(0, 3)}</span>
                </button>
              ))}
            </div>
            <div className="chart-selection">
              <span>{dailyRevenue[selectedDay]?.tanggal} · {dailyRevenue[selectedDay]?.transaksi ?? 0} trx</span>
              <strong>{hideAmounts ? 'Rp •••••' : formatCurrency(dailyRevenue[selectedDay]?.pendapatan ?? 0)}</strong>
            </div>
          </section>

          <section className="mobile-activity">
            <div className="section-heading">
              <h2>Aktivitas terbaru</h2>
              <Link to={routes.history}>Semua <ArrowRight size={15} /></Link>
            </div>
            {recentHistory.length ? recentHistory.slice(0, 4).map(item => (
              <Link to={routes.history} className="activity-row" key={item.id}>
                <ProductCategoryBadge namaBarang={item.namaBarang} brand={item.brand} size="sm" />
                <span className="activity-copy">
                  <strong>{item.namaBarang}</strong>
                  <small>{item.kategori === 'keluar' ? 'Keluar' : 'Masuk'} · {dateTimeLabel(item.tanggal)} · {item.oleh || 'Kasir'}</small>
                </span>
                <span className="activity-value">
                  <strong>{hideAmounts ? 'Rp ••••' : formatCurrency(item.harga * item.jumlah)}</strong>
                  <small className={item.kategori === 'keluar' ? 'text-rose-600 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'}>
                    {item.kategori === 'keluar' ? '−' : '+'}{item.jumlah} unit
                  </small>
                </span>
              </Link>
            )) : (
              <EmptyState title="Belum ada aktivitas" description="Transaksi masuk dan keluar akan muncul di sini." />
            )}
          </section>

          <section className="mobile-top-products">
            <div className="section-heading">
              <h2>Terlaris bulan ini</h2>
              <span>Unit terjual</span>
            </div>
            {topProducts.length ? topProducts.slice(0, 4).map((product, index) => (
              <div className="top-product-row" key={`${product.brand}-${product.namaBarang}`}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                <ProductCategoryBadge namaBarang={product.namaBarang} brand={product.brand} size="sm" />
                <div>
                  <strong>{product.namaBarang}</strong>
                  <i style={{ width: `${Math.max(12, product.jumlah / (topProducts[0]?.jumlah || 1) * 100)}%` }} />
                </div>
                <strong>{product.jumlah}</strong>
              </div>
            )) : (
              <p className="mobile-empty-copy mt-3"><Box size={18} /> Produk terlaris muncul setelah ada penjualan.</p>
            )}
          </section>
        </>}
      </div>}

      {desktop && <div className="hidden space-y-6 lg:block">
        <section className="dashboard-metrics grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {loading && !productsReady ? (
            <LoadingGrid rows={4} className="md:col-span-2 xl:col-span-4 xl:grid-cols-4" />
          ) : (
            <>
              {loading ? <Skeleton className="h-32 rounded-lg bg-white/10" /> : <MetricCard
                label="Pendapatan Hari Ini"
                value={metrics.todayRevenueLabel}
                detail={canSeeProfit && todayProfit.hasCostData
                  ? `Estimasi profit ${formatCurrency(todayProfit.totalProfit)} (${todayProfit.marginPct.toFixed(0)}%)`
                  : 'Transaksi keluar tersimpan'}
                trend={metrics.revenueTrend}
                icon={<WalletCards className="size-5" />}
                accent="emerald"
              />}
              <MetricCard
                label="Total Produk"
                value={formatNumber(metrics.totalProducts)}
                detail="SKU pada toko aktif"
                icon={<Package className="size-5" />}
                accent="cyan"
              />
              {loading ? <Skeleton className="h-32 rounded-lg bg-white/10" /> : <MetricCard
                label="Transaksi Hari Ini"
                value={formatNumber(metrics.todayTransactions)}
                detail="Barang keluar tercatat"
                icon={<ReceiptText className="size-5" />}
                accent="violet"
              />}
              <MetricCard
                label="Stok Rendah"
                value={formatNumber(metrics.lowStockCount)}
                detail="Produk stok 5 atau kurang"
                icon={<AlertTriangle className="size-5" />}
                accent={metrics.lowStockCount ? 'amber' : 'emerald'}
              />
            </>
          )}
        </section>

        <section className="grid gap-5 xl:grid-cols-2">
          <GlassPanel className="min-h-[370px] p-5" glow="cyan">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Pendapatan 7 Hari</h2>
                <p className="text-sm text-white/52">Bar dan line transaksi keluar</p>
              </div>
              <Badge className="bg-blue-500/18 text-blue-200">Mixed chart</Badge>
            </div>
            <div className="h-[290px]">
              {loading ? <Skeleton className="h-full w-full rounded-lg bg-white/10" /> : <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={dailyRevenue} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={chartGridColor} vertical={false} />
                  <XAxis dataKey="hari" stroke={chartTextColor} tickLine={false} axisLine={false} />
                  <YAxis
                    yAxisId="revenue"
                    stroke={chartTextColor}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(value) => `${Number(value) / 1000}k`}
                  />
                  <Tooltip
                    contentStyle={{
                      background: 'rgba(19,28,49,0.96)',
                      border: '1px solid rgba(148,163,184,0.2)',
                      borderRadius: 14,
                      color: '#fff',
                    }}
                    formatter={(value, name) =>
                      name === 'pendapatan' ? [formatCurrency(Number(value)), 'Pendapatan'] : [value, 'Transaksi']
                    }
                  />
                  <YAxis yAxisId="transactions" orientation="right" width={28} allowDecimals={false} tickLine={false} axisLine={false} stroke={chartTextColor} />
                  <Legend />
                  <Bar yAxisId="revenue" dataKey="pendapatan" fill="#2563eb" radius={[8, 8, 0, 0]} isAnimationActive={false} />
                  <Line yAxisId="transactions" type="monotone" dataKey="transaksi" stroke="#10b981" strokeWidth={3} dot={{ r: 4 }} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>}
            </div>
          </GlassPanel>

          <GlassPanel className="min-h-[370px] p-5" glow="violet">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Top Produk Bulan Ini</h2>
                <p className="text-sm text-white/52">Urutan berdasarkan jumlah terjual</p>
              </div>
              <Badge className="bg-violet-400/18 text-violet-200">Top 10</Badge>
            </div>
            <div className="h-[290px]">
              {loading ? <Skeleton className="h-full w-full rounded-lg bg-white/10" /> : topProducts.length ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topProducts} layout="vertical" margin={{ top: 4, right: 20, left: 8, bottom: 4 }}>
                    <CartesianGrid stroke={chartGridColor} horizontal={false} />
                    <XAxis type="number" stroke={chartTextColor} tickLine={false} axisLine={false} />
                    <YAxis
                      type="category"
                      dataKey="namaBarang"
                      width={126}
                      stroke={chartTextColor}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: 'rgba(19,28,49,0.96)',
                        border: '1px solid rgba(148,163,184,0.2)',
                        borderRadius: 14,
                        color: '#fff',
                      }}
                      formatter={(value) => [formatNumber(Number(value)), 'Terjual']}
                    />
                    <Bar dataKey="jumlah" fill="#3b82f6" radius={[0, 8, 8, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyState title="Belum ada penjualan" description="Produk terlaris akan muncul setelah transaksi keluar tercatat." />
              )}
            </div>
          </GlassPanel>
        </section>

        <section className="grid gap-5 xl:grid-cols-[0.8fr_1.2fr]">
          <GlassPanel className="p-5" glow="amber">
            <div className="mb-4 flex items-center gap-2">
              <TrendingUp className="size-5 text-blue-400" />
              <h2 className="text-lg font-semibold text-white">Aksi Cepat</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
              <Button asChild className="v3-btn-primary h-14 justify-start bg-blue-600 text-white hover:bg-blue-500">
                <Link to={routes.products}>
                  <Package className="size-5" />
                  Data Barang
                </Link>
              </Button>
              <Button asChild className="v3-btn-primary h-14 justify-start bg-emerald-600 text-white hover:bg-emerald-500">
                <Link to={routes.history}>
                  <History className="size-5" />
                  History Barang
                </Link>
              </Button>
              <Button asChild className="v3-btn-primary h-14 justify-start bg-amber-500 text-slate-950 hover:bg-amber-400">
                <Link to={routes.reports}>
                  <ClipboardList className="size-5" />
                  Laporan
                </Link>
              </Button>
            </div>
          </GlassPanel>

          <GlassPanel className="p-5" glow="emerald">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-white">Transaksi Terkini</h2>
                <p className="text-sm text-white/52">Masuk dan keluar dari toko aktif</p>
              </div>
              <Button asChild variant="outline" className="border-white/12 bg-white/[0.06] text-white hover:bg-white/12">
                <Link to={routes.history}>
                  <ArrowRight className="size-4" />
                  Lihat semua
                </Link>
              </Button>
            </div>

            <div className="hidden overflow-hidden rounded-xl border border-white/10 lg:block">
              <Table>
                <TableHeader className="bg-white/[0.07]">
                  <TableRow className="border-white/10 hover:bg-transparent">
                    <TableHead className="text-white/62">Barang</TableHead>
                    <TableHead className="text-white/62">Kategori</TableHead>
                    <TableHead className="text-white/62">Qty</TableHead>
                    <TableHead className="text-white/62">Tanggal</TableHead>
                    <TableHead className="text-right text-white/62">Nilai</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentHistory.map((item) => (
                    <TableRow key={item.id} className="border-white/10 hover:bg-white/[0.05]">
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <ProductCategoryBadge namaBarang={item.namaBarang} brand={item.brand} size="sm" />
                          <div>
                            <p className="font-medium text-white">{item.namaBarang}</p>
                            <p className="text-xs text-white/46">{item.brand}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={
                            item.kategori === 'keluar'
                              ? 'bg-rose-400/16 text-rose-200'
                              : 'bg-emerald-400/16 text-emerald-200'
                          }
                        >
                          {item.kategori === 'keluar' ? 'Keluar' : 'Masuk'}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-white/72">{item.jumlah}</TableCell>
                      <TableCell className="text-white/60">{dateTimeLabel(item.tanggal)}</TableCell>
                      <TableCell className="text-right font-mono text-white">{formatCurrency(item.harga * item.jumlah)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </GlassPanel>
        </section>
      </div>}
    </div>
  )
}
