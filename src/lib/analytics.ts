import {
  type CalendarWeekBucket,
  endOfDay,
  endOfMonth,
  formatCurrency,
  getCalendarWeekIndexForDay,
  getCalendarWeeksOfMonth,
  indonesiaDays,
  indonesiaMonths,
  isWithinDateRange,
  startOfDay,
  startOfMonth,
  toInputDate,
  trendFromValues,
} from '@/lib/format'
import type { HistoryItem, Product, RevenueRow } from '@/lib/types'

export function isQrisHistoryItem(item: HistoryItem) {
  return (item.keterangan ?? '').toLocaleLowerCase('id-ID').includes('qris')
}

export function getDashboardMetrics(products: Product[], history: HistoryItem[]) {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const todayStart = startOfDay(today)
  const todayEnd = endOfDay(today)
  const yesterdayStart = startOfDay(yesterday)
  const yesterdayEnd = endOfDay(yesterday)
  let todayRevenue = 0
  let yesterdayRevenue = 0
  let todayTransactions = 0
  let lowStockCount = 0

  for (const product of products) {
    if (product.stok <= 5) lowStockCount++
  }

  for (const item of history) {
    if (item.kategori !== 'keluar') continue
    if (isWithinDateRange(item.tanggal, todayStart, todayEnd)) {
      todayTransactions++
      todayRevenue += item.harga * item.jumlah
    } else if (isWithinDateRange(item.tanggal, yesterdayStart, yesterdayEnd)) {
      yesterdayRevenue += item.harga * item.jumlah
    }
  }

  return {
    todayRevenue,
    todayRevenueLabel: formatCurrency(todayRevenue),
    totalProducts: products.length,
    todayTransactions,
    lowStockCount,
    revenueTrend: trendFromValues(todayRevenue, yesterdayRevenue),
  }
}

export function getPaymentSplit(history: HistoryItem[], start: Date, end: Date) {
  let qrisTotal = 0
  let cashTotal = 0
  let qrisCount = 0
  let cashCount = 0

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, start, end)) continue
    const amount = item.harga * item.jumlah
    if (isQrisHistoryItem(item)) {
      qrisTotal += amount
      qrisCount += 1
    } else {
      cashTotal += amount
      cashCount += 1
    }
  }

  const grandTotal = qrisTotal + cashTotal
  const qrisPct = grandTotal > 0 ? Math.round((qrisTotal / grandTotal) * 100) : 0
  const cashPct = grandTotal > 0 ? 100 - qrisPct : 0

  return {
    qrisTotal,
    cashTotal,
    qrisCount,
    cashCount,
    grandTotal,
    qrisPct,
    cashPct,
  }
}

export type ProfitSummary = {
  totalRevenue: number
  trackedRevenue: number
  totalCost: number
  totalProfit: number
  marginPct: number
  trackedTransactions: number
  totalTransactions: number
  trackedUnits: number
  hasCostData: boolean
}

export function getProfitSummary(
  history: HistoryItem[],
  products: Product[],
  start: Date,
  end: Date,
): ProfitSummary {
  const byId = new Map<string, number>()
  const byBarcode = new Map<string, number>()
  for (const product of products) {
    if (product.hargaModal !== null && product.hargaModal !== undefined && Number.isFinite(product.hargaModal)) {
      byId.set(product.id, product.hargaModal)
      if (product.barcode) byBarcode.set(product.barcode, product.hargaModal)
    }
  }

  let totalRevenue = 0
  let trackedRevenue = 0
  let totalCost = 0
  let trackedTransactions = 0
  let totalTransactions = 0
  let trackedUnits = 0

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, start, end)) continue
    const revenue = item.harga * item.jumlah
    totalRevenue += revenue
    totalTransactions += 1

    const unitCost =
      item.hargaModal !== null && item.hargaModal !== undefined && Number.isFinite(item.hargaModal)
        ? item.hargaModal
        : (item.productId ? byId.get(item.productId) : undefined) ?? byBarcode.get(item.barcode) ?? null

    if (unitCost !== null) {
      trackedRevenue += revenue
      totalCost += unitCost * item.jumlah
      trackedTransactions += 1
      trackedUnits += item.jumlah
    }
  }

  const totalProfit = trackedRevenue - totalCost
  const marginPct = trackedRevenue > 0 ? (totalProfit / trackedRevenue) * 100 : 0

  return {
    totalRevenue,
    trackedRevenue,
    totalCost,
    totalProfit,
    marginPct,
    trackedTransactions,
    totalTransactions,
    trackedUnits,
    hasCostData: trackedTransactions > 0,
  }
}

export function getProductMargin(product: Pick<Product, 'harga' | 'hargaModal'>) {
  if (product.hargaModal === null || product.hargaModal === undefined || !Number.isFinite(product.hargaModal)) {
    return null
  }
  const profit = product.harga - product.hargaModal
  const marginPct = product.harga > 0 ? (profit / product.harga) * 100 : 0
  return {
    cost: product.hargaModal,
    profit,
    marginPct,
  }
}

export function getMonthlyRevenueComparison(history: HistoryItem[], now = new Date()) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const currentStart = startOfMonth(year, month)
  const currentEnd = endOfMonth(year, month)

  const prevDate = new Date(year, month - 1, 1)
  const prevStart = startOfMonth(prevDate.getFullYear(), prevDate.getMonth())
  const prevEnd = endOfMonth(prevDate.getFullYear(), prevDate.getMonth())

  const currentSplit = getPaymentSplit(history, currentStart, currentEnd)
  const prevSplit = getPaymentSplit(history, prevStart, prevEnd)

  const monthName = indonesiaMonths[month] ?? ''
  const prevMonthFull = indonesiaMonths[prevDate.getMonth()] ?? ''
  const prevMonthShort = prevMonthFull.slice(0, 3)

  return {
    monthLabel: `${monthName} ${year}`,
    prevMonthShort,
    currentTotal: currentSplit.grandTotal,
    previousTotal: prevSplit.grandTotal,
    trendPct: trendFromValues(currentSplit.grandTotal, prevSplit.grandTotal),
    transactionCount: currentSplit.qrisCount + currentSplit.cashCount,
    paymentSplit: currentSplit,
    currentStart,
    currentEnd,
  }
}

export function getStockHealthSummary(products: Product[]) {
  let safeCount = 0
  let lowCount = 0
  let emptyCount = 0
  let totalUnits = 0
  let totalCostValue = 0
  let productsWithCost = 0

  for (const product of products) {
    totalUnits += product.stok
    if (product.stok === 0) emptyCount += 1
    else if (product.stok <= 5) lowCount += 1
    else safeCount += 1

    if (product.hargaModal !== null && product.hargaModal !== undefined && Number.isFinite(product.hargaModal)) {
      totalCostValue += product.hargaModal * product.stok
      productsWithCost += 1
    }
  }

  return {
    safeCount,
    lowCount,
    emptyCount,
    totalCount: products.length,
    totalUnits,
    totalCostValue,
    productsWithCost,
  }
}

export function getDailyRevenueSeries(history: HistoryItem[]) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    return { tanggal: toInputDate(date), hari: indonesiaDays[date.getDay()], pendapatan: 0, transaksi: 0 }
  })
  const byDate = new Map(days.map(day => [day.tanggal, day]))
  for (const item of history) {
    if (item.kategori !== 'keluar') continue
    const day = byDate.get(toInputDate(new Date(item.tanggal)))
    if (!day) continue
    day.pendapatan += item.harga * item.jumlah
    day.transaksi++
  }
  return days
}

export function getTopProductsThisMonth(history: HistoryItem[]) {
  const now = new Date()
  const start = startOfMonth(now.getFullYear(), now.getMonth())
  const end = endOfMonth(now.getFullYear(), now.getMonth())
  const sold = new Map<string, { namaBarang: string; brand: string; jumlah: number; pendapatan: number }>()

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, start, end)) continue
    const key = `${item.brand}-${item.namaBarang}`
    const current = sold.get(key) ?? {
      namaBarang: item.namaBarang,
      brand: item.brand,
      jumlah: 0,
      pendapatan: 0,
    }
    current.jumlah += item.jumlah
    current.pendapatan += item.harga * item.jumlah
    sold.set(key, current)
  }

  return Array.from(sold.values())
    .sort((a, b) => b.jumlah - a.jumlah)
    .slice(0, 10)
}

export function getRevenueRowsByRange(history: HistoryItem[], start: Date, end: Date): RevenueRow[] {
  return history
    .filter((item) => item.kategori === 'keluar' && isWithinDateRange(item.tanggal, start, end))
    .sort((a, b) => new Date(b.tanggal).getTime() - new Date(a.tanggal).getTime())
    .map((item) => ({
      id: item.id,
      tanggal: item.tanggal,
      namaBarang: item.namaBarang,
      qty: item.jumlah,
      harga: item.harga,
      total: item.harga * item.jumlah,
    }))
}

export function getTotalRevenue(rows: RevenueRow[]) {
  return rows.reduce((sum, row) => sum + row.total, 0)
}

export function getStockValue(products: Product[]) {
  return products.reduce((sum, product) => sum + product.harga * product.stok, 0)
}

export type MonthlyWeeklyRevenuePoint = {
  bucket: CalendarWeekBucket
  revenue: number
  transactions: number
  units: number
  qrisTotal: number
  cashTotal: number
}

export function getMonthlyWeeklyRevenueSeries(
  history: HistoryItem[],
  year: number,
  monthIndex: number,
): MonthlyWeeklyRevenuePoint[] {
  const weeks = getCalendarWeeksOfMonth(year, monthIndex)
  const points: MonthlyWeeklyRevenuePoint[] = weeks.map(bucket => ({
    bucket,
    revenue: 0,
    transactions: 0,
    units: 0,
    qrisTotal: 0,
    cashTotal: 0,
  }))
  const monthStart = startOfMonth(year, monthIndex)
  const monthEnd = endOfMonth(year, monthIndex)

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, monthStart, monthEnd)) continue
    const date = new Date(item.tanggal)
    const weekIdx = getCalendarWeekIndexForDay(year, monthIndex, date.getDate())
    const point = points[weekIdx]
    if (!point) continue
    const amount = item.harga * item.jumlah
    point.revenue += amount
    point.transactions += 1
    point.units += item.jumlah
    if (isQrisHistoryItem(item)) point.qrisTotal += amount
    else point.cashTotal += amount
  }

  return points
}

export type WeekDailyRevenuePoint = {
  day: number
  dateStr: string
  weekdayShort: string
  revenue: number
  transactions: number
  units: number
}

export function getWeekDailyRevenueSeries(
  history: HistoryItem[],
  bucket: CalendarWeekBucket,
): WeekDailyRevenuePoint[] {
  const points: WeekDailyRevenuePoint[] = []
  const byDay = new Map<number, WeekDailyRevenuePoint>()

  for (let day = bucket.startDay; day <= bucket.endDay; day += 1) {
    const date = new Date(bucket.year, bucket.monthIndex, day)
    const point: WeekDailyRevenuePoint = {
      day,
      dateStr: toInputDate(date),
      weekdayShort: indonesiaDays[date.getDay()].slice(0, 3),
      revenue: 0,
      transactions: 0,
      units: 0,
    }
    points.push(point)
    byDay.set(day, point)
  }

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, bucket.start, bucket.end)) continue
    const date = new Date(item.tanggal)
    const point = byDay.get(date.getDate())
    if (!point) continue
    point.revenue += item.harga * item.jumlah
    point.transactions += 1
    point.units += item.jumlah
  }

  return points
}

export type DailyTimeBlockPoint = {
  key: 'pagi' | 'siang' | 'sore' | 'malam'
  label: string
  range: string
  revenue: number
  transactions: number
}

export function getDailyTimeBlockSeries(history: HistoryItem[], date: Date): DailyTimeBlockPoint[] {
  const blocks: DailyTimeBlockPoint[] = [
    { key: 'pagi', label: 'Pagi', range: '00–11', revenue: 0, transactions: 0 },
    { key: 'siang', label: 'Siang', range: '11–15', revenue: 0, transactions: 0 },
    { key: 'sore', label: 'Sore', range: '15–19', revenue: 0, transactions: 0 },
    { key: 'malam', label: 'Malam', range: '19–24', revenue: 0, transactions: 0 },
  ]
  const start = startOfDay(date)
  const end = endOfDay(date)

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, start, end)) continue
    const hour = new Date(item.tanggal).getHours()
    const index = hour < 11 ? 0 : hour < 15 ? 1 : hour < 19 ? 2 : 3
    blocks[index].revenue += item.harga * item.jumlah
    blocks[index].transactions += 1
  }

  return blocks
}

export type AnnualMonthlyRevenuePoint = {
  monthIndex: number
  shortLabel: string
  label: string
  revenue: number
  transactions: number
  units: number
}

export function getAnnualMonthlyRevenueSeries(history: HistoryItem[], year: number): AnnualMonthlyRevenuePoint[] {
  const points: AnnualMonthlyRevenuePoint[] = indonesiaMonths.map((label, monthIndex) => ({
    monthIndex,
    shortLabel: label.slice(0, 3),
    label,
    revenue: 0,
    transactions: 0,
    units: 0,
  }))
  const yearStart = new Date(year, 0, 1, 0, 0, 0, 0)
  const yearEnd = new Date(year, 11, 31, 23, 59, 59, 999)

  for (const item of history) {
    if (item.kategori !== 'keluar' || !isWithinDateRange(item.tanggal, yearStart, yearEnd)) continue
    const date = new Date(item.tanggal)
    const point = points[date.getMonth()]
    if (!point) continue
    point.revenue += item.harga * item.jumlah
    point.transactions += 1
    point.units += item.jumlah
  }

  return points
}
