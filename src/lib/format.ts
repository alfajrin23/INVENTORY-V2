import { smartMatchProduct } from '@/lib/smart-search'
import type { HistoryItem, Product, RevenueRow } from '@/lib/types'

export const indonesiaMonths = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
]

export const indonesiaDays = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
]

export function formatCurrency(value: number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0)
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('id-ID').format(Number.isFinite(value) ? value : 0)
}

export function toInputDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function dateLabel(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return '-'
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

export function dateTimeLabel(value: string | Date) {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return '-'
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0)
}

export function endOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999)
}

export function startOfMonth(year: number, monthIndex: number) {
  return new Date(year, monthIndex, 1, 0, 0, 0, 0)
}

export function endOfMonth(year: number, monthIndex: number) {
  return new Date(year, monthIndex + 1, 0, 23, 59, 59, 999)
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000

export type CalendarWeekBucket = {
  year: number
  monthIndex: number
  weekNumber: number
  label: string
  shortLabel: string
  startDay: number
  endDay: number
  rangeLabel: string
  start: Date
  end: Date
  startWibIso: string
  endWibIso: string
}

/**
 * Splits a calendar month into exact Sunday–Saturday wall-calendar weeks (Minggu–Sabtu).
 * Example: December 2026 (Dec 1 = Tuesday) produces 5 weeks:
 *   Minggu ke-1: 1–5, Minggu ke-2: 6–12, Minggu ke-3: 13–19, Minggu ke-4: 20–26, Minggu ke-5: 27–31.
 */
export function getCalendarWeeksOfMonth(year: number, monthIndex: number): CalendarWeekBucket[] {
  const normalized = new Date(Date.UTC(year, monthIndex, 1))
  const y = normalized.getUTCFullYear()
  const m = normalized.getUTCMonth()
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const firstWeekday = new Date(Date.UTC(y, m, 1)).getUTCDay()

  const weeks: CalendarWeekBucket[] = []
  let startDay = 1
  let weekNumber = 1

  while (startDay <= daysInMonth) {
    const endDay = weekNumber === 1
      ? Math.min(daysInMonth, 1 + (6 - firstWeekday))
      : Math.min(daysInMonth, startDay + 6)
    const startWibUtcMs = Date.UTC(y, m, startDay) - WIB_OFFSET_MS
    const endWibUtcMs = Date.UTC(y, m, endDay + 1) - WIB_OFFSET_MS

    weeks.push({
      year: y,
      monthIndex: m,
      weekNumber,
      label: `Minggu ke-${weekNumber}`,
      shortLabel: `Mg ${weekNumber}`,
      startDay,
      endDay,
      rangeLabel: startDay === endDay ? `${startDay}` : `${startDay}–${endDay}`,
      start: new Date(y, m, startDay, 0, 0, 0, 0),
      end: new Date(y, m, endDay, 23, 59, 59, 999),
      startWibIso: new Date(startWibUtcMs).toISOString(),
      endWibIso: new Date(endWibUtcMs).toISOString(),
    })

    startDay = endDay + 1
    weekNumber += 1
  }

  return weeks
}

/** 0-based index into getCalendarWeeksOfMonth(year, monthIndex) for a given day of month (1..31). */
export function getCalendarWeekIndexForDay(year: number, monthIndex: number, dayOfMonth: number) {
  const normalized = new Date(Date.UTC(year, monthIndex, 1))
  const y = normalized.getUTCFullYear()
  const m = normalized.getUTCMonth()
  const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  const firstWeekday = new Date(Date.UTC(y, m, 1)).getUTCDay()
  const safeDay = Math.max(1, Math.min(daysInMonth, Math.trunc(dayOfMonth)))
  return Math.floor((safeDay - 1 + firstWeekday) / 7)
}

export function getCalendarWeekForDate(date: Date): CalendarWeekBucket {
  const weeks = getCalendarWeeksOfMonth(date.getFullYear(), date.getMonth())
  const index = getCalendarWeekIndexForDay(date.getFullYear(), date.getMonth(), date.getDate())
  return weeks[Math.min(index, weeks.length - 1)]
}

export function getWeekRange(year: number, monthIndex: number, week: number) {
  const weeks = getCalendarWeeksOfMonth(year, monthIndex)
  const safeIndex = Math.max(0, Math.min(weeks.length - 1, Math.trunc(week) - 1))
  const bucket = weeks[safeIndex]

  return {
    start: bucket.start,
    end: bucket.end,
    bucket,
  }
}

export function isWithinDateRange(value: string, start: Date, end: Date) {
  const date = new Date(value)
  return date >= start && date <= end
}

export function normalizeSearch(value: string | null | undefined) {
  return (value ?? '').trim().toLocaleLowerCase('id-ID')
}

export function matchProduct(product: Product, query: string) {
  return smartMatchProduct(product, query)
}

export function makeRevenueRows(history: HistoryItem[]): RevenueRow[] {
  return history
    .filter((item) => item.kategori === 'keluar')
    .map((item) => ({
      id: item.id,
      tanggal: item.tanggal,
      namaBarang: item.namaBarang,
      qty: item.jumlah,
      harga: item.harga,
      total: item.harga * item.jumlah,
    }))
}

export function getTodaySales(history: HistoryItem[]) {
  const today = new Date()
  const start = startOfDay(today)
  const end = endOfDay(today)
  return history.filter((item) => item.kategori === 'keluar' && isWithinDateRange(item.tanggal, start, end))
}

export function buildWhatsAppSummary(history: HistoryItem[], storeName: string) {
  const todayItems = getTodaySales(history)
  const total = todayItems.reduce((sum, item) => sum + item.jumlah * item.harga, 0)
  const lines = todayItems.map((item, index) => {
    const subtotal = formatCurrency(item.jumlah * item.harga)
    return `${index + 1}. ${item.namaBarang} x${item.jumlah} - ${subtotal}`
  })

  return [
    `Ringkasan penjualan harian ${storeName}`,
    `Tanggal: ${dateLabel(new Date())}`,
    '',
    lines.length ? lines.join('\n') : 'Belum ada transaksi keluar hari ini.',
    '',
    `Total: ${formatCurrency(total)}`,
  ].join('\n')
}

export function trendFromValues(current: number, previous: number) {
  if (previous === 0 && current > 0) {
    return 100
  }

  if (previous === 0) {
    return 0
  }

  return ((current - previous) / previous) * 100
}
