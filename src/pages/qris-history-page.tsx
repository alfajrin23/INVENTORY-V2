import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, ListFilter, RefreshCw, QrCode, Search } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { GlassPanel } from '@/components/shared/glass-panel'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { formatCurrency } from '@/lib/format'
import { demoEnabled, supabase } from '@/lib/supabase'
import type { StoreRecord } from '@/lib/types'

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

function currentQrisMonth(now = new Date()) {
  const wib = new Date(now.getTime() + wibOffset)
  const year = wib.getUTCFullYear()
  const month = wib.getUTCMonth()
  return {
    label: monthFormatter.format(now),
    start: new Date(Date.UTC(year, month, 1) - wibOffset).toISOString(),
    end: new Date(Date.UTC(year, month + 1, 1) - wibOffset).toISOString(),
  }
}

async function loadMonthlyRevenue(
  client: NonNullable<typeof supabase>,
  storeId: string,
  period: ReturnType<typeof currentQrisMonth>,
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
    return { label: 'Batas reservasi lewat · cek GoBiz', tone: 'border-amber-300/25 bg-amber-300/10 text-amber-100' }
  }
  const states = {
    creating: { label: 'Menyiapkan QR', tone: 'border-cyan-300/25 bg-cyan-300/10 text-cyan-100' },
    pending: { label: 'Menunggu pembayaran', tone: 'border-amber-300/25 bg-amber-300/10 text-amber-100' },
    paid: { label: 'Lunas', tone: 'border-emerald-300/25 bg-emerald-300/10 text-emerald-100' },
    expired: { label: 'Batas reservasi lewat · cek GoBiz', tone: 'border-amber-300/25 bg-amber-300/10 text-amber-100' },
    failed: { label: 'Gagal menyiapkan QR', tone: 'border-rose-300/25 bg-rose-300/10 text-rose-100' },
    inventory_error: { label: 'Dana dikonfirmasi · stok perlu ditinjau', tone: 'border-orange-300/25 bg-orange-300/10 text-orange-100' },
  }
  return states[payment.status]
}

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
  const [period, setPeriod] = useState(currentQrisMonth)
  const [monthlyResult, setMonthlyResult] = useState<{
    monthStart: string
    revenue: Awaited<ReturnType<typeof loadMonthlyRevenue>> | null
  } | null>(null)
  const currentMonthlyResult = monthlyResult?.monthStart === period.start ? monthlyResult : null
  const [loading, setLoading] = useState(true)
  const refreshId = useRef(0)
  const [confirmingId, setConfirmingId] = useState('')
  const [completedAmount, setCompletedAmount] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortOrder, setSortOrder] = useState('newest')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const hasAdvancedFilters = Boolean(dateFrom || dateTo || sortOrder !== 'newest')

  const refresh = useCallback(async (showSpinner = true) => {
    const client = supabase
    if (!activeStoreId || !client || isDemo || demoEnabled) return
    const requestId = ++refreshId.current
    const month = currentQrisMonth()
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
  }, [activeStoreId, isDemo])

  const filteredPayments = useMemo(() => {
    const normalizedSearch = search.toLocaleLowerCase('id-ID').replace(/[\s./,_-]+/g, '')
    const fromTime = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : Number.NEGATIVE_INFINITY
    const toTime = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : Number.POSITIVE_INFINITY

    return payments
      .filter(payment => {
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

        return searchableText.includes(normalizedSearch)
      })
      .sort((a, b) => {
        const createdDifference = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        const amountDifference = Number(a.gross_amount) - Number(b.gross_amount)
        if (sortOrder === 'oldest') return createdDifference
        if (sortOrder === 'amount-high') return amountDifference * -1 || createdDifference * -1
        if (sortOrder === 'amount-low') return amountDifference || createdDifference * -1
        return createdDifference * -1
      })
  }, [dateFrom, dateTo, payments, search, sortOrder])

  const clearFilters = () => {
    setSearch('')
    setDateFrom('')
    setDateTo('')
    setSortOrder('newest')
  }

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
    if (!activeStoreId || isDemo) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && currentQrisMonth().start !== period.start) void refresh(false)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [activeStoreId, isDemo, period.start, refresh])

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

  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-white sm:text-3xl lg:text-4xl">Riwayat Transaksi QRIS</h1>
      <Button type="button" variant="outline" className="h-11 w-11 shrink-0 sm:w-auto" onClick={() => void refresh()} disabled={loading || !canLoadHistory}>
        <RefreshCw aria-hidden="true" className={`size-4 ${loading && canLoadHistory ? 'animate-spin' : ''}`} />
        <span className="sr-only sm:not-sr-only">Muat ulang</span>
      </Button>
    </div>

    {canLoadHistory ? <section aria-labelledby="qris-revenue-title" className="rounded-xl border border-white/12 bg-white/[0.075] px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="qris-revenue-title" className="text-sm font-medium text-white">Total pendapatan QRIS</h2>
        <p className="text-xs font-medium text-white/65">{period.label} · WIB</p>
      </div>
      <div className="mt-2" role="status" aria-live="polite">
        {currentMonthlyResult?.revenue ? <>
          <p className="break-words text-3xl font-semibold tracking-tight text-white tabular-nums sm:text-4xl">
            {formatCurrency(currentMonthlyResult.revenue.amount)}
          </p>
          <p className="mt-1 text-xs text-white/65">
            {currentMonthlyResult.revenue.count.toLocaleString('id-ID')} pembayaran {isCashier ? 'Anda ' : ''}terkonfirmasi
          </p>
        </> : <p className="min-h-11 content-center text-sm text-white/70">
          {currentMonthlyResult ? 'Total gagal dimuat. Coba muat ulang.' : 'Memuat total pendapatan…'}
        </p>}
      </div>
    </section> : null}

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
      Cek GoPay Merchant sebelum konfirmasi manual. QR masih mungkin dibayar setelah batas reservasi stok lewat.
    </p> : null}

    {!activeStore ? <GlassPanel className="p-6 text-sm text-white/65">Pilih toko untuk melihat riwayat QRIS.</GlassPanel>
      : !canLoadHistory ? <GlassPanel className="p-6 text-sm text-white/65">
        Riwayat pembayaran asli tersedia setelah aplikasi terhubung ke Supabase.
      </GlassPanel>
      : error ? <GlassPanel className="border-rose-300/20 p-6 text-sm text-rose-100" role="alert">{error}</GlassPanel>
      : loading && !payments.length ? <GlassPanel className="p-6 text-sm text-white/65" role="status">Memuat riwayat QRIS…</GlassPanel>
      : !payments.length ? <GlassPanel className="p-8 text-center text-white/65">
        <QrCode className="mx-auto mb-3 size-8 text-cyan-200" />
        Belum ada transaksi QRIS untuk {activeStore.name}.
      </GlassPanel>
      : !filteredPayments.length ? <GlassPanel className="p-8 text-center text-white/65">
        <Search aria-hidden="true" className="mx-auto mb-3 size-8 text-cyan-200" />
        Tidak ada transaksi QRIS yang cocok dengan pencarian atau filter tanggal.
      </GlassPanel>
      : <div className="grid gap-3">
        <p className="text-xs text-white/55" role="status">Menampilkan {filteredPayments.length} dari {payments.length} transaksi QRIS.</p>
        {filteredPayments.map(payment => {
          const state = paymentState(payment)
          const canConfirm = ['pending', 'expired', 'inventory_error'].includes(payment.status)
          return <GlassPanel key={payment.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-all font-mono text-sm font-semibold text-white">{payment.order_id}</h2>
                <Badge className={state.tone}>{state.label}</Badge>
              </div>
              <p className="mt-1 text-xs text-white/55">Dibuat {dateLabel(payment.created_at)}{payment.paid_at ? ` · Lunas ${dateLabel(payment.paid_at)}` : ''}</p>
              {payment.confirmation_source ? <p className="mt-1 text-xs text-cyan-100/65">Konfirmasi: {payment.confirmation_source === 'notification' ? 'Otomatis dari notifikasi' : payment.confirmation_source === 'manual' ? 'Manual setelah cek GoPay Merchant' : 'Provider'}</p> : null}
              {payment.failure_reason ? <p className="mt-2 flex items-start gap-1.5 text-xs text-rose-100/85"><Activity className="mt-0.5 size-3 shrink-0" />{payment.failure_reason}</p> : null}
            </div>
            <p className="font-mono text-lg font-semibold text-white">{formatCurrency(Number(payment.gross_amount))}</p>
            {canConfirm ? <Button type="button" variant={payment.status === 'inventory_error' ? 'outline' : 'default'}
              disabled={Boolean(confirmingId)} onClick={() => void confirmPayment(payment)}>
              {confirmingId === payment.id ? 'Menyimpan…' : payment.status === 'inventory_error' ? 'Coba simpan stok' : 'Konfirmasi manual'}
            </Button> : null}
          </GlassPanel>
        })}
      </div>}

    <Dialog open={completedAmount !== null} onOpenChange={open => { if (!open) setCompletedAmount(null) }}>
      <DialogContent className="border-white/12 bg-[#121827]/96 text-white shadow-2xl sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-white">Transaksi selesai</DialogTitle>
          <DialogDescription className="text-white/62">
            Pembayaran QRIS {completedAmount === null ? '' : formatCurrency(completedAmount)} telah dicatat dan stok diperbarui.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter><Button type="button" onClick={() => setCompletedAmount(null)}>Oke</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}
