import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  ListFilter,
  QrCode,
  RefreshCw,
  Search,
  XCircle,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { GlassPanel } from '@/components/shared/glass-panel'
import { TableSkeleton } from '@/components/shared/data-state'
import { BottomSheetDragHandle } from '@/components/shared/mobile-gestures'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { formatCurrency, getCalendarWeekIndexForDay, getCalendarWeeksOfMonth } from '@/lib/format'
import { smartMatchText } from '@/lib/smart-search'
import { demoEnabled, supabase } from '@/lib/supabase'
import type { StoreRecord } from '@/lib/types'
import { cn } from '@/lib/utils'

type QrisPayment = {
  id: string
  order_id: string
  gross_amount: number | string
  status: 'creating' | 'pending' | 'paid' | 'expired' | 'failed' | 'inventory_error'
  provider_status: string | null
  confirmation_source: 'manual' | 'notification' | 'provider' | null
  failure_reason: string | null
  created_at: string
  expires_at: string
  paid_at: string | null
}

const wibOffset = 7 * 60 * 60 * 1000
const monthFormatter = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })

function qrisMonthForOffset(monthOffset = 0, now = new Date()) {
  const wib = new Date(now.getTime() + wibOffset)
  const normalized = new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() + monthOffset, 1))
  const year = normalized.getUTCFullYear()
  const monthIndex = normalized.getUTCMonth()
  const startUtcMs = Date.UTC(year, monthIndex, 1) - wibOffset
  const endUtcMs = Date.UTC(year, monthIndex + 1, 1) - wibOffset
  return {
    year,
    monthIndex,
    label: monthFormatter.format(new Date(startUtcMs + wibOffset)),
    start: new Date(startUtcMs).toISOString(),
    end: new Date(endUtcMs).toISOString(),
  }
}

async function loadMonthlyRevenue(
  client: NonNullable<typeof supabase>,
  storeId: string,
  period: ReturnType<typeof qrisMonthForOffset>,
) {
  let amount = 0
  let count = 0
  let lastId: string | undefined

  // Read all confirmed payments, even if the API caps the number of rows per response.
  while (true) {
    const query = client.from('qris_payments')
      .select('id, gross_amount')
      .eq('store_id', storeId)
      .in('status', ['paid', 'inventory_error'])
      .gte('paid_at', period.start)
      .lt('paid_at', period.end)
      .order('id')
      .limit(500)
    const { data, error } = await (lastId ? query.gt('id', lastId) : query)
    if (error) throw error
    if (!data.length) return { amount, count }

    for (const payment of data) amount += Number(payment.gross_amount)
    count += data.length
    lastId = data[data.length - 1].id
  }
}

function paymentState(payment: QrisPayment) {
  if (payment.status === 'pending' && new Date(payment.expires_at).getTime() <= Date.now()) {
    return { label: 'Batas reservasi lewat · cek GoBiz', tone: 'border-amber-400/30 bg-amber-400/14 text-amber-700 dark:text-amber-200' }
  }
  if (payment.status === 'failed' && payment.provider_status === 'manual_failed') {
    return { label: 'Transaksi gagal / batal', tone: 'border-rose-400/35 bg-rose-500/14 text-rose-700 dark:text-rose-200' }
  }
  const states = {
    creating: { label: 'Menyiapkan QR', tone: 'border-blue-400/30 bg-blue-400/14 text-blue-700 dark:text-blue-200' },
    pending: { label: 'Menunggu pembayaran', tone: 'border-amber-400/30 bg-amber-400/14 text-amber-700 dark:text-amber-200' },
    paid: { label: 'Lunas', tone: 'border-emerald-400/30 bg-emerald-400/14 text-emerald-700 dark:text-emerald-200' },
    expired: { label: 'Batas reservasi lewat · cek GoBiz', tone: 'border-amber-400/30 bg-amber-400/14 text-amber-700 dark:text-amber-200' },
    failed: { label: 'Gagal menyiapkan QR', tone: 'border-rose-400/30 bg-rose-400/14 text-rose-700 dark:text-rose-200' },
    inventory_error: { label: 'Dana dikonfirmasi · stok perlu ditinjau', tone: 'border-orange-400/30 bg-orange-400/14 text-orange-700 dark:text-orange-200' },
  }
  return states[payment.status]
}

const FAIL_REASON_PRESETS = [
  'Salah buat QRIS / nominal',
  'Pembeli bayar tunai',
  'Dana tidak masuk di GoPay Merchant',
  'Salah klik / transaksi dibatalkan',
] as const

function dateLabel(value: string | null) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function QrisHistoryPage() {
  const { activeStore, mode, storeRole } = useInventory()
  return <QrisHistory key={activeStore?.id} activeStore={activeStore} isDemo={mode === 'demo'} isCashier={storeRole === 'cashier'} />
}

function QrisHistory({ activeStore, isDemo, isCashier }: { activeStore: StoreRecord | null; isDemo: boolean; isCashier: boolean }) {
  const { showToast } = useToast()
  const activeStoreId = activeStore?.id
  const [payments, setPayments] = useState<QrisPayment[]>([])
  const [monthOffset, setMonthOffset] = useState(0)
  const [period, setPeriod] = useState(() => qrisMonthForOffset(0))
  const [monthlyResult, setMonthlyResult] = useState<{
    monthStart: string
    revenue: Awaited<ReturnType<typeof loadMonthlyRevenue>> | null
  } | null>(null)
  const currentMonthlyResult = monthlyResult?.monthStart === period.start ? monthlyResult : null
  const [loading, setLoading] = useState(true)
  const refreshId = useRef(0)
  const [confirmingId, setConfirmingId] = useState('')
  const [failingId, setFailingId] = useState('')
  const [failingPayment, setFailingPayment] = useState<QrisPayment | null>(null)
  const [failReason, setFailReason] = useState<string>(FAIL_REASON_PRESETS[0])
  const [statusFilter, setStatusFilter] = useState<'all' | 'actionable' | 'paid' | 'failed'>('all')
  const [completedAmount, setCompletedAmount] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [hideTotal, setHideTotal] = useState(false)
  const [copiedTf, setCopiedTf] = useState(false)
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null)
  const hasAdvancedFilters = Boolean(dateFrom || dateTo || sortOrder !== 'newest')

  const refresh = useCallback(async (showSpinner = true, targetOffset = monthOffset) => {
    const client = supabase
    if (!activeStoreId || !client || isDemo || demoEnabled) return
    const requestId = ++refreshId.current
    const month = qrisMonthForOffset(targetOffset)
    setPeriod(previous => previous.start === month.start ? previous : month)
    if (showSpinner) setLoading(true)
    const history = async () => {
      try {
        const { data, error: queryError } = await client.from('qris_payments')
          .select('id, order_id, gross_amount, status, provider_status, confirmation_source, failure_reason, created_at, expires_at, paid_at')
          .eq('store_id', activeStoreId)
          .order('created_at', { ascending: false })
          .limit(200)
        if (queryError) throw queryError
        if (requestId !== refreshId.current) return
        setPayments(data as QrisPayment[])
        setError('')
      } catch {
        if (requestId === refreshId.current) setError('Riwayat QRIS gagal dimuat. Coba muat ulang.')
      } finally {
        if (requestId === refreshId.current) setLoading(false)
      }
    }
    const revenue = loadMonthlyRevenue(client, activeStoreId, month)
      .catch(() => null)
      .then(result => {
        if (requestId === refreshId.current) setMonthlyResult({ monthStart: month.start, revenue: result })
      })
    await Promise.all([history(), revenue])
  }, [activeStoreId, isDemo, monthOffset])

  const changeMonth = (delta: number) => {
    const nextOffset = Math.min(0, monthOffset + delta)
    if (nextOffset === monthOffset) return
    setMonthOffset(nextOffset)
    setSelectedWeek(null)
    void refresh(false, nextOffset)
  }

  // Client-side visual analytics derived purely from loaded payments for the selected WIB month (zero extra queries).
  // Weeks strictly follow the calendar month (Sun–Sat), e.g. Dec 2026 = 5 weeks: 1–5, 6–12, 13–19, 20–26, 27–31.
  const monthVisuals = useMemo(() => {
    const startMs = new Date(period.start).getTime()
    const endMs = new Date(period.end).getTime()
    const calendarWeeks = getCalendarWeeksOfMonth(period.year, period.monthIndex)
    const weeks = calendarWeeks.map(bucket => ({
      weekNumber: bucket.weekNumber,
      label: bucket.shortLabel,
      fullLabel: bucket.label,
      range: bucket.rangeLabel,
      amount: 0,
      count: 0,
    }))
    let autoCount = 0
    let manualCount = 0

    for (const payment of payments) {
      if (payment.status !== 'paid' && payment.status !== 'inventory_error') continue
      const paidRef = payment.paid_at ?? payment.created_at
      const paidMs = new Date(paidRef).getTime()
      if (paidMs < startMs || paidMs >= endMs) continue
      const dayOfMonth = new Date(paidMs + wibOffset).getUTCDate()
      const weekIndex = Math.min(
        weeks.length - 1,
        getCalendarWeekIndexForDay(period.year, period.monthIndex, dayOfMonth),
      )
      weeks[weekIndex].amount += Number(payment.gross_amount)
      weeks[weekIndex].count += 1
      if (payment.confirmation_source === 'notification' || payment.confirmation_source === 'provider') autoCount += 1
      else manualCount += 1
    }

    const maxWeekAmount = Math.max(...weeks.map(week => week.amount), 1)
    const totalTracked = autoCount + manualCount
    const autoPct = totalTracked > 0 ? Math.round((autoCount / totalTracked) * 100) : 0

    return { weeks, maxWeekAmount, autoCount, manualCount, totalTracked, autoPct }
  }, [payments, period.end, period.monthIndex, period.start, period.year])

  const copyTransferAmount = async () => {
    const amount = currentMonthlyResult?.revenue?.amount
    if (amount === undefined || amount === null) return
    const rawDigits = String(Math.round(amount))
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rawDigits)
      } else {
        const helper = document.createElement('textarea')
        helper.value = rawDigits
        helper.style.position = 'fixed'
        helper.style.opacity = '0'
        document.body.appendChild(helper)
        helper.select()
        document.execCommand('copy')
        helper.remove()
      }
      setCopiedTf(true)
      showToast(`Nominal TF ${formatCurrency(amount)} (${rawDigits}) disalin`, 'success')
      window.setTimeout(() => setCopiedTf(false), 2200)
    } catch {
      showToast('Gagal menyalin nominal transfer', 'error')
    }
  }

  const statusCounts = useMemo(() => {
    let actionable = 0
    let paid = 0
    let failed = 0
    for (const payment of payments) {
      if (payment.status === 'paid' || payment.status === 'inventory_error') paid += 1
      else if (payment.status === 'failed') failed += 1
      else actionable += 1
    }
    return { all: payments.length, actionable, paid, failed }
  }, [payments])

  const filteredPayments = useMemo(() => {
    const normalizedSearch = search.toLocaleLowerCase('id-ID').replace(/[\s./,_-]+/g, '')
    const fromTime = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY
    const toTime = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY

    return payments
      .filter(payment => {
        if (statusFilter === 'actionable' && !['creating', 'pending', 'expired'].includes(payment.status)) return false
        if (statusFilter === 'paid' && !['paid', 'inventory_error'].includes(payment.status)) return false
        if (statusFilter === 'failed' && payment.status !== 'failed') return false

        const createdAt = new Date(payment.created_at)
        const createdTime = createdAt.getTime()
        if (createdTime < fromTime || createdTime > toTime) return false
        if (!normalizedSearch) return true

        const amount = Number(payment.gross_amount)
        const searchableText = [
          payment.order_id,
          String(amount),
          formatCurrency(amount),
          dateLabel(payment.created_at),
          createdAt.toLocaleDateString('id-ID'),
          payment.created_at.slice(0, 10),
          payment.paid_at ? dateLabel(payment.paid_at) : '',
        ].join(' ').toLocaleLowerCase('id-ID').replace(/[\s./,_-]+/g, '')

        return (
          searchableText.includes(normalizedSearch)
          || smartMatchText([payment.order_id, String(amount), dateLabel(payment.created_at), payment.status], search)
        )
      })
      .sort((a, b) => {
        const createdDifference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        const amountDifference = Number(a.gross_amount) - Number(b.gross_amount)
        if (sortOrder === 'oldest') return createdDifference
        if (sortOrder === 'amount-high') return amountDifference * -1 || createdDifference * -1
        if (sortOrder === 'amount-low') return amountDifference || createdDifference * -1
        return createdDifference * -1
      })
  }, [dateFrom, dateTo, payments, search, sortOrder, statusFilter])

  const clearFilters = () => {
    setSearch('')
    setDateFrom('')
    setDateTo('')
    setSortOrder('newest')
    setStatusFilter('all')
  }

  const openFailDialog = (payment: QrisPayment) => {
    setFailingPayment(payment)
    setFailReason(FAIL_REASON_PRESETS[0])
  }

  const markPaymentFailed = async () => {
    const client = supabase
    if (!client || !failingPayment || failingId) return
    const target = failingPayment
    setFailingId(target.id)
    try {
      const { data, error: failError } = await client.rpc('fail_qris_payment', {
        p_payment_id: target.id,
        p_reason: failReason.trim() || FAIL_REASON_PRESETS[0],
      })
      if (failError) {
        const msg = failError.message ?? ''
        if (failError.code === '42883' || /Could not find the function|fail_qris_payment/i.test(msg)) {
          throw new Error('Jalankan SQL migrasi fail_qris_payment di Supabase SQL Editor untuk mengaktifkan tombol Tandai Gagal.')
        }
        throw failError
      }
      const result = data as { status?: string } | null
      if (result?.status !== 'failed') throw new Error('Status transaksi QRIS tidak dapat diperbarui.')
      setFailingPayment(null)
      showToast(`QRIS ${formatCurrency(Number(target.gross_amount))} ditandai gagal dan tidak masuk ke pendapatan.`, 'success')
      await refresh(false)
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : 'Gagal menandai transaksi QRIS.', 'error')
    } finally {
      setFailingId('')
    }
  }

  // PROTECTED INVARIANT: QRIS confirmation RPC call unchanged
  const confirmPayment = async (payment: QrisPayment) => {
    const client = supabase
    if (!client || confirmingId) return
    setConfirmingId(payment.id)
    try {
      const { data, error: confirmError } = await client.rpc('confirm_qris_payment', { p_payment_id: payment.id })
      if (confirmError) throw confirmError
      const result = data as { status?: string; message?: string } | null
      if (result?.status === 'paid') {
        setCompletedAmount(Number(payment.gross_amount))
        showToast(`Pembayaran ${formatCurrency(Number(payment.gross_amount))} dikonfirmasi.`, 'success')
      }
      else if (result?.status === 'inventory_error') showToast('Dana dikonfirmasi, tetapi stok perlu ditinjau admin.', 'error')
      else throw new Error('Status pembayaran tidak dikenali. Muat ulang riwayat QRIS.')
      await refresh(false)
    } catch (failure) {
      showToast(failure instanceof Error ? failure.message : 'Konfirmasi QRIS gagal.', 'error')
    } finally {
      setConfirmingId('')
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh() }, 0)
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refresh(false)
    }
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      refreshId.current += 1
    }
  }, [refresh])

  useEffect(() => {
    if (!activeStoreId || isDemo || monthOffset !== 0) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && qrisMonthForOffset(0).start !== period.start) void refresh(false, 0)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [activeStoreId, isDemo, monthOffset, period.start, refresh])

  useEffect(() => {
    const client = supabase
    if (!client || demoEnabled || !activeStoreId) return
    const channel = client.channel(`qris-history-${activeStoreId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'qris_payments', filter: `store_id=eq.${activeStoreId}`,
      }, () => { void refresh(false) })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [activeStoreId, refresh])

  const canLoadHistory = Boolean(activeStore && !isDemo && !demoEnabled && supabase)
  const confirmedSummary = currentMonthlyResult?.revenue ?? null
  const avgPerTransaction = confirmedSummary && confirmedSummary.count > 0
    ? Math.round(confirmedSummary.amount / confirmedSummary.count)
    : 0

  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-white sm:text-3xl lg:text-4xl">Riwayat Transaksi QRIS</h1>
        <p className="mt-0.5 text-xs text-white/60 sm:text-sm">Rekap bulanan untuk transfer akhir bulan &amp; verifikasi transaksi.</p>
      </div>
      <Button type="button" variant="outline" className="h-11 w-11 shrink-0 sm:w-auto" onClick={() => void refresh()} disabled={loading || !canLoadHistory}>
        <RefreshCw aria-hidden="true" className={`size-4 ${loading && canLoadHistory ? 'animate-spin' : ''}`} />
        <span className="sr-only sm:not-sr-only">Muat ulang</span>
      </Button>
    </div>

    {canLoadHistory ? (
      <section
        aria-labelledby="qris-revenue-title"
        className="qris-hero-card relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#1d4ed8] via-[#1d5eff] to-[#2563eb] p-4 text-white shadow-[0_14px_32px_rgba(29,78,216,0.28)] sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="qris-revenue-title" className="v3-preserve-color text-sm font-semibold text-blue-100">Total pendapatan QRIS</h2>
            <p className="v3-preserve-color mt-0.5 text-xs font-medium text-blue-100/85">{period.label} · WIB</p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              onClick={() => changeMonth(-1)}
              className="v3-preserve-color flex size-9 min-h-9 min-w-9 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Bulan berikutnya"
              disabled={monthOffset >= 0}
              onClick={() => changeMonth(1)}
              className="v3-preserve-color flex size-9 min-h-9 min-w-9 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-40"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              aria-label={hideTotal ? 'Tampilkan total QRIS' : 'Sembunyikan total QRIS'}
              onClick={() => setHideTotal(v => !v)}
              className="v3-preserve-color flex size-9 min-h-9 min-w-9 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
            >
              {hideTotal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>

        <div className="mt-3" role="status" aria-live="polite">
          {confirmedSummary ? (
            <>
              <p className="v3-preserve-color break-words text-3xl font-bold tracking-tight text-white tabular-nums sm:text-4xl">
                {hideTotal ? 'Rp •••••••' : formatCurrency(confirmedSummary.amount)}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <p className="v3-preserve-color text-xs text-blue-100/90">
                  {confirmedSummary.count.toLocaleString('id-ID')} pembayaran {isCashier ? 'Anda ' : ''}terkonfirmasi
                  {avgPerTransaction > 0 && !hideTotal ? ` · rata-rata ${formatCurrency(avgPerTransaction)}` : ''}
                </p>
              </div>
              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void copyTransferAmount()}
                  className="v3-preserve-color inline-flex min-h-10 items-center gap-2 rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-[#1d4ed8] shadow-sm transition hover:bg-blue-50"
                >
                  {copiedTf ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                  {copiedTf ? 'Nominal Tersalin' : 'Salin Nominal TF'}
                </button>
                <span className="v3-preserve-color text-xs text-blue-100/85">Siap untuk rekap transfer akhir bulan</span>
              </div>
            </>
          ) : (
            <p className="v3-preserve-color min-h-11 content-center text-sm text-blue-100">
              {currentMonthlyResult ? 'Total gagal dimuat. Coba muat ulang.' : 'Memuat total pendapatan…'}
            </p>
          )}
        </div>
      </section>
    ) : null}

    {/* Weekly QRIS Breakdown Visualization (Calendar-accurate weeks per month, read-only from loaded payments) */}
    {canLoadHistory && (monthVisuals.totalTracked > 0 || (confirmedSummary?.count ?? 0) > 0) ? (
      <GlassPanel glow="none" className="p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BarChart3 className="size-4 text-blue-500" />
            <div>
              <h2 className="text-sm font-bold text-white">Visualisasi QRIS per Minggu ({period.label})</h2>
              <p className="text-[11px] text-white/55">Sesuai kalender · {monthVisuals.weeks.length} minggu (Min–Sab)</p>
            </div>
          </div>
          {monthVisuals.totalTracked > 0 && (
            <span className="text-xs text-white/60">
              Otomatis {monthVisuals.autoPct}% · Manual {100 - monthVisuals.autoPct}%
            </span>
          )}
        </div>

        <div
          className="mt-4 grid gap-1.5 sm:gap-2"
          style={{ gridTemplateColumns: `repeat(${monthVisuals.weeks.length}, minmax(0, 1fr))` }}
          role="group"
          aria-label="Grafik mingguan QRIS"
          data-no-page-swipe="true"
        >
          {monthVisuals.weeks.map((week, index) => {
            const heightPct = week.amount > 0 ? Math.max(14, Math.round((week.amount / monthVisuals.maxWeekAmount) * 100)) : 6
            const active = selectedWeek === index
            return (
              <button
                key={`${period.year}-${period.monthIndex}-${week.weekNumber}`}
                type="button"
                aria-label={`${week.fullLabel} tanggal ${week.range}: ${week.count} transaksi`}
                aria-pressed={active}
                onClick={() => setSelectedWeek(active ? null : index)}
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
                        : week.amount > 0
                          ? 'bg-gradient-to-t from-blue-600/85 to-sky-400/85'
                          : 'bg-slate-400/28',
                    )}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="truncate text-[11px] font-bold sm:text-xs">{week.label}</span>
                <span className="truncate font-mono text-[10px] font-semibold text-blue-500 dark:text-blue-300">{week.range}</span>
                <span className="truncate text-[10px] opacity-65">{week.count} trx</span>
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs">
          {selectedWeek !== null && monthVisuals.weeks[selectedWeek] ? (
            <>
              <span className="opacity-80">
                {monthVisuals.weeks[selectedWeek].fullLabel} (tgl {monthVisuals.weeks[selectedWeek].range} {period.label}) · {monthVisuals.weeks[selectedWeek].count} transaksi
              </span>
              <strong className="font-mono text-sm font-bold">
                {hideTotal ? 'Rp •••••' : formatCurrency(monthVisuals.weeks[selectedWeek].amount)}
              </strong>
            </>
          ) : (
            <span className="opacity-75">
              Ketuk minggu kalender di atas untuk rincian · Otomatis: {monthVisuals.autoCount} · Manual: {monthVisuals.manualCount}
            </span>
          )}
        </div>
      </GlassPanel>
    ) : null}

    {canLoadHistory ? <GlassPanel glow="none" className="p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <label htmlFor="qris-search" className="relative min-w-0 flex-1">
          <span className="sr-only">Cari transaksi</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/45" />
          <Input id="qris-search" value={search} onChange={event => setSearch(event.target.value)}
            placeholder="Cari transaksi"
            className="h-11 border-white/12 bg-white/[0.07] pl-9 text-white placeholder:text-white/55" />
        </label>
        <Button type="button" variant={hasAdvancedFilters ? 'default' : 'outline'}
          aria-expanded={filtersOpen} aria-controls="qris-filters"
          onClick={() => setFiltersOpen(open => !open)} className="h-11 shrink-0">
          <ListFilter aria-hidden="true" className="size-4" />
          {hasAdvancedFilters ? 'Filter aktif' : 'Filter'}
        </Button>
      </div>
      <div className="mt-2.5 scroll-snap-row flex items-center gap-1.5" role="group" aria-label="Filter status QRIS" data-no-page-swipe="true">
        {([
          ['all', `Semua (${statusCounts.all})`],
          ['actionable', `Perlu Konfirmasi (${statusCounts.actionable})`],
          ['paid', `Lunas (${statusCounts.paid})`],
          ['failed', `Gagal / Batal (${statusCounts.failed})`],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={statusFilter === key}
            onClick={() => setStatusFilter(key)}
            className={cn(
              'scroll-snap-item shrink-0 rounded-full border px-3 py-1 text-xs font-bold transition',
              statusFilter === key
                ? 'border-blue-500 bg-blue-600 text-white'
                : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)]',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div id="qris-filters" hidden={!filtersOpen} className="mt-3 border-t border-white/12 pt-3">
        {filtersOpen ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
          <label htmlFor="qris-date-from" className="grid min-w-0 gap-1.5 text-xs font-medium text-white/70">
            Dari tanggal
            <Input id="qris-date-from" type="date" value={dateFrom} max={dateTo || undefined}
              onChange={event => setDateFrom(event.target.value)}
              className="h-11 min-w-0 border-white/12 bg-white/[0.07] px-2 text-sm text-white [color-scheme:light] dark:[color-scheme:dark]" />
          </label>
          <label htmlFor="qris-date-to" className="grid min-w-0 gap-1.5 text-xs font-medium text-white/70">
            Sampai tanggal
            <Input id="qris-date-to" type="date" value={dateTo} min={dateFrom || undefined}
              onChange={event => setDateTo(event.target.value)}
              className="h-11 min-w-0 border-white/12 bg-white/[0.07] px-2 text-sm text-white [color-scheme:light] dark:[color-scheme:dark]" />
          </label>
          <div className="col-span-2 grid min-w-0 gap-1.5 text-xs font-medium text-white/70 sm:col-span-1">
            Urutkan
            <Select value={sortOrder} onValueChange={setSortOrder}>
              <SelectTrigger aria-label="Urutkan transaksi QRIS" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Tanggal terbaru</SelectItem>
                <SelectItem value="oldest">Tanggal terlama</SelectItem>
                <SelectItem value="amount-high">Nominal terbesar</SelectItem>
                <SelectItem value="amount-low">Nominal terkecil</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="button" variant="outline" onClick={clearFilters}
            disabled={!search && !hasAdvancedFilters} className="col-span-2 h-11 sm:col-span-1">
            Hapus filter
          </Button>
        </div> : null}
      </div>
    </GlassPanel> : null}

    {canLoadHistory && payments.some(payment => payment.status === 'pending' || payment.status === 'expired') ? <p className="text-xs leading-relaxed text-white/65">
      Cek GoPay Merchant / GoBiz terlebih dahulu: pilih <strong>Konfirmasi manual (Berhasil)</strong> bila dana masuk, atau <strong>Tandai Gagal</strong> bila salah buat/dibatalkan agar tidak masuk ke total pendapatan QRIS.
    </p> : null}

    {!activeStore ? <GlassPanel className="p-6 text-sm text-white/65">Pilih toko untuk melihat riwayat QRIS.</GlassPanel>
      : !canLoadHistory ? <GlassPanel className="p-6 text-sm text-white/65">
        Riwayat pembayaran asli &amp; rekap transfer QRIS bulanan tersedia setelah aplikasi terhubung ke Supabase.
      </GlassPanel>
      : error ? <GlassPanel className="border-rose-300/20 p-6 text-sm text-rose-100" role="alert">{error}</GlassPanel>
      : loading && !payments.length ? <GlassPanel className="p-4" role="status"><p className="mb-3 text-xs text-white/60">Memuat riwayat QRIS…</p><TableSkeleton rows={4} /></GlassPanel>
      : !payments.length ? <GlassPanel className="p-8 text-center text-white/65">
        <QrCode className="mx-auto mb-3 size-8 text-blue-400" />
        Belum ada transaksi QRIS untuk {activeStore.name}.
      </GlassPanel>
      : !filteredPayments.length ? <GlassPanel className="p-8 text-center text-white/65">
        <Search aria-hidden="true" className="mx-auto mb-3 size-8 text-blue-400" />
        Tidak ada transaksi QRIS yang cocok dengan pencarian atau filter tanggal.
      </GlassPanel>
      : <div className="grid gap-3">
        <p className="text-xs text-white/55" role="status">Menampilkan {filteredPayments.length} dari {payments.length} transaksi QRIS.</p>
        {filteredPayments.map(payment => {
          const state = paymentState(payment)
          const canConfirm = ['pending', 'expired', 'inventory_error'].includes(payment.status)
          const canMarkFailed = ['creating', 'pending', 'expired'].includes(payment.status)
          return <GlassPanel key={payment.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-all font-mono text-sm font-semibold text-white">{payment.order_id}</h2>
                <Badge className={state.tone}>{state.label}</Badge>
              </div>
              <p className="mt-1 text-xs text-white/55">Dibuat {dateLabel(payment.created_at)}{payment.paid_at ? ` · Lunas ${dateLabel(payment.paid_at)}` : ''}</p>
              {payment.confirmation_source && payment.status !== 'failed' ? <p className="mt-1 text-xs text-blue-400">Konfirmasi: {payment.confirmation_source === 'notification' ? 'Otomatis dari notifikasi' : payment.confirmation_source === 'manual' ? 'Manual setelah cek GoPay Merchant' : 'Provider'}</p> : null}
              {payment.status === 'failed' ? <p className="mt-1 text-xs font-medium text-rose-400">Tidak dihitung ke Total Pendapatan QRIS</p> : null}
              {payment.failure_reason ? <p className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-400"><Activity className="mt-0.5 size-3 shrink-0" />{payment.failure_reason}</p> : null}
            </div>
            <p className={cn('font-mono text-lg font-semibold', payment.status === 'failed' ? 'text-white/45 line-through' : 'text-white')}>
              {formatCurrency(Number(payment.gross_amount))}
            </p>
            {(canConfirm || canMarkFailed) ? (
              <div className="flex flex-wrap items-center gap-2">
                {canConfirm ? (
                  <Button
                    type="button"
                    variant={payment.status === 'inventory_error' ? 'outline' : 'default'}
                    disabled={Boolean(confirmingId) || Boolean(failingId)}
                    onClick={() => void confirmPayment(payment)}
                    className={payment.status === 'inventory_error' ? '' : 'v3-btn-primary bg-emerald-600 text-white hover:bg-emerald-500'}
                  >
                    <CheckCircle2 className="size-4" />
                    {confirmingId === payment.id
                      ? 'Menyimpan…'
                      : payment.status === 'inventory_error'
                        ? 'Coba simpan stok'
                        : 'Konfirmasi manual (Berhasil)'}
                  </Button>
                ) : null}
                {canMarkFailed ? (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={Boolean(confirmingId) || Boolean(failingId)}
                    onClick={() => openFailDialog(payment)}
                    className="border-rose-500/35 bg-rose-500/10 text-rose-600 hover:bg-rose-500/18 dark:text-rose-300"
                  >
                    <XCircle className="size-4" />
                    Tandai Gagal
                  </Button>
                ) : null}
              </div>
            ) : null}
          </GlassPanel>
        })}
      </div>}

    <Dialog open={completedAmount !== null} onOpenChange={open => { if (!open) setCompletedAmount(null) }}>
      <DialogContent className="border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-white">Transaksi selesai</DialogTitle>
          <DialogDescription className="text-white/62">
            Pembayaran QRIS {completedAmount === null ? '' : formatCurrency(completedAmount)} telah dicatat dan stok diperbarui.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter><Button type="button" onClick={() => setCompletedAmount(null)}>Oke</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Bottom Sheet Konfirmasi Transaksi QRIS Gagal / Batal */}
    <Dialog open={Boolean(failingPayment)} onOpenChange={open => { if (!open && !failingId) setFailingPayment(null) }}>
      <DialogContent className="border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-md max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
        <BottomSheetDragHandle onDismiss={() => { if (!failingId) setFailingPayment(null) }} />
        {failingPayment && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-white">
                <XCircle className="size-5 text-rose-400" />
                Tandai Transaksi QRIS Gagal?
              </DialogTitle>
              <DialogDescription className="text-white/62">
                {failingPayment.order_id} · <strong>{formatCurrency(Number(failingPayment.gross_amount))}</strong>.
                Stok yang tertahan akan dibebaskan dan nominal ini <strong>tidak masuk ke Total Pendapatan QRIS</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-1">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-white/70">Pilih alasan cepat:</p>
                <div className="flex flex-wrap gap-1.5">
                  {FAIL_REASON_PRESETS.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFailReason(preset)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                        failReason === preset
                          ? 'border-rose-500 bg-rose-500/18 text-rose-600 dark:text-rose-200'
                          : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)]',
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
              <Input
                aria-label="Alasan transaksi QRIS gagal"
                value={failReason}
                onChange={event => setFailReason(event.target.value)}
                placeholder="Tulis alasan pembatalan..."
                className="h-11"
              />
            </div>

            <DialogFooter className="gap-2 sm:grid sm:grid-cols-2">
              <Button type="button" variant="outline" disabled={Boolean(failingId)} onClick={() => setFailingPayment(null)}>
                Batal
              </Button>
              <Button
                type="button"
                disabled={Boolean(failingId)}
                onClick={() => void markPaymentFailed()}
                className="v3-btn-primary bg-rose-600 text-white hover:bg-rose-500"
              >
                <XCircle className="size-4" />
                {failingId ? 'Menyimpan…' : 'Ya, Tandai Gagal'}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  </div>
}
