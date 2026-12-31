import type { HistoryItem, Product } from '@/lib/types'

export type RestockStatus = 'habis' | 'kritis' | 'laris'
export type RestockPriorityTier = 'sangat_prioritas' | 'prioritas' | 'perlu_stok' | 'pantau'
export type RestockSource = 'database' | 'local'

export type RestockRecommendation = {
  id: string
  name: string
  brand: string
  barcode: string
  stock: number
  sold7: number
  sold30: number
  sold90: number
  txCount7: number
  txCount30: number
  txCount90: number
  activeDays30: number
  dailyVelocity: number
  daysUntilEmpty: number | null
  isBestSeller: boolean
  lastSoldAt: string | null
  targetStock: number
  suggestedQty: number
  status: RestockStatus
  priority: number
  priorityScore: number
  priorityTier: RestockPriorityTier
  reason: string
  source: RestockSource
  product: Product
}

const DAY_MS = 24 * 60 * 60 * 1000
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000
export const MIN_SAFE_STOCK = 5
const COVERAGE_DAYS = 21
const SAFETY_FACTOR = 1.25

function wibDateKey(timestampMs: number) {
  const wib = new Date(timestampMs + WIB_OFFSET_MS)
  return `${wib.getUTCFullYear()}-${wib.getUTCMonth() + 1}-${wib.getUTCDate()}`
}

function priorityTierFromScore(score: number): RestockPriorityTier {
  if (score >= 75) return 'sangat_prioritas'
  if (score >= 50) return 'prioritas'
  if (score >= 30) return 'perlu_stok'
  return 'pantau'
}

function buildReasonLabel(input: {
  stock: number
  sold30: number
  sold90: number
  txCount30: number
  txCount90: number
  daysUntilEmpty: number | null
}) {
  const { stock, sold30, sold90, txCount30, txCount90, daysUntilEmpty } = input
  if (stock === 0 && sold30 > 0) {
    return `Laris & habis · ${txCount30}× dibeli (${sold30} unit / 30 hr)`
  }
  if (stock === 0 && sold90 > 0) {
    return `Stok habis · ${txCount90}× dibeli dalam 90 hr`
  }
  if (stock === 0) {
    return 'Stok habis · belum ada penjualan 90 hr'
  }
  if (daysUntilEmpty !== null && daysUntilEmpty <= 7 && sold30 > 0) {
    return `Laris, habis ~${Math.max(1, Math.ceil(daysUntilEmpty))} hr · ${txCount30}× dibeli (30 hr)`
  }
  if (stock <= MIN_SAFE_STOCK && sold30 > 0) {
    return `Menipis & laris · ${txCount30}× dibeli (${sold30} unit / 30 hr)`
  }
  if (stock <= MIN_SAFE_STOCK && sold90 > 0) {
    return `Stok menipis · ${txCount90}× dibeli dalam 90 hr`
  }
  if (stock <= MIN_SAFE_STOCK) {
    return 'Stok rendah · belum ada penjualan 90 hr'
  }
  if (daysUntilEmpty !== null && daysUntilEmpty <= 14) {
    return `Produk laris, habis ~${Math.max(1, Math.ceil(daysUntilEmpty))} hr · ${txCount30}× dibeli`
  }
  return `Paling laris · ${txCount30}× dibeli (${sold30} unit / 30 hr)`
}

/**
 * Smart restock recommendation algorithm (exact 1:1 mirror of PostgreSQL
 * `public.get_smart_restock_recommendations` RPC):
 * Prioritizes best-selling & frequently purchased products that are empty/low/fast-depleting
 * ahead of stagnant/zero-sale items.
 */
export function buildRestockRecommendations(
  products: Product[],
  history: HistoryItem[],
  storeId?: string,
  now = Date.now(),
): RestockRecommendation[] {
  const sevenDaysAgo = now - 7 * DAY_MS
  const fourteenDaysAgo = now - 14 * DAY_MS
  const thirtyDaysAgo = now - 30 * DAY_MS
  const ninetyDaysAgo = now - 90 * DAY_MS

  type SalesAcc = {
    sold7: number
    sold30: number
    sold90: number
    txCount7: number
    txCount30: number
    txCount90: number
    activeDays30: Set<string>
    lastSoldMs: number | null
  }

  const emptySales = (): SalesAcc => ({
    sold7: 0,
    sold30: 0,
    sold90: 0,
    txCount7: 0,
    txCount30: 0,
    txCount90: 0,
    activeDays30: new Set<string>(),
    lastSoldMs: null,
  })

  const salesByProductId = new Map<string, SalesAcc>()
  const salesByBarcode = new Map<string, SalesAcc>()

  const recordInto = (map: Map<string, SalesAcc>, key: string, qty: number, time: number) => {
    const acc = map.get(key) ?? emptySales()
    acc.sold90 += qty
    acc.txCount90 += 1
    if (time >= thirtyDaysAgo) {
      acc.sold30 += qty
      acc.txCount30 += 1
      acc.activeDays30.add(wibDateKey(time))
    }
    if (time >= sevenDaysAgo) {
      acc.sold7 += qty
      acc.txCount7 += 1
    }
    if (acc.lastSoldMs === null || time > acc.lastSoldMs) acc.lastSoldMs = time
    map.set(key, acc)
  }

  for (const item of history) {
    if (item.kategori !== 'keluar') continue
    if (storeId && item.storeId !== storeId) continue
    const time = new Date(item.tanggal).getTime()
    if (!Number.isFinite(time) || time < ninetyDaysAgo || time > now) continue

    if (item.productId) {
      recordInto(salesByProductId, item.productId, item.jumlah, time)
    } else if (item.barcode) {
      recordInto(salesByBarcode, item.barcode, item.jumlah, time)
    }
  }

  const scopedProducts = storeId ? products.filter(product => product.storeId === storeId) : products

  const metrics = scopedProducts.map(product => {
    const byId = salesByProductId.get(product.id)
    const byCode = product.barcode ? salesByBarcode.get(product.barcode) : undefined
    const activeDays = new Set<string>()
    if (byId) for (const day of byId.activeDays30) activeDays.add(day)
    if (byCode) for (const day of byCode.activeDays30) activeDays.add(day)
    const lastSoldMs = Math.max(byId?.lastSoldMs ?? -1, byCode?.lastSoldMs ?? -1)

    return {
      product,
      sold7: (byId?.sold7 ?? 0) + (byCode?.sold7 ?? 0),
      sold30: (byId?.sold30 ?? 0) + (byCode?.sold30 ?? 0),
      sold90: (byId?.sold90 ?? 0) + (byCode?.sold90 ?? 0),
      txCount7: (byId?.txCount7 ?? 0) + (byCode?.txCount7 ?? 0),
      txCount30: (byId?.txCount30 ?? 0) + (byCode?.txCount30 ?? 0),
      txCount90: (byId?.txCount90 ?? 0) + (byCode?.txCount90 ?? 0),
      activeDays30: activeDays.size,
      lastSoldMs: lastSoldMs >= 0 ? lastSoldMs : null,
    }
  })

  const maxSold30 = Math.max(...metrics.map(item => item.sold30), 0)
  const maxTx30 = Math.max(...metrics.map(item => item.txCount30), 0)
  const activeSellers = metrics
    .filter(item => item.sold30 > 0)
    .sort((a, b) => b.sold30 - a.sold30 || b.txCount30 - a.txCount30 || b.sold7 - a.sold7 || a.product.stok - b.product.stok)
  const topSellerCutoff = Math.max(3, Math.ceil(activeSellers.length * 0.25))
  const topSellerIds = new Set(activeSellers.slice(0, topSellerCutoff).map(item => item.product.id))

  return metrics
    .map((entry): RestockRecommendation | null => {
      const { product, sold7, sold30, sold90, txCount7, txCount30, txCount90, activeDays30, lastSoldMs } = entry
      const dailyVelocity = Math.max(sold7 / 7, sold30 / 30, (sold90 / 90) * 0.7)
      const projectedBuffer = Math.ceil(dailyVelocity * COVERAGE_DAYS * SAFETY_FACTOR)
      const targetStock = Math.max(MIN_SAFE_STOCK, projectedBuffer)
      const suggestedQty = Math.max(product.stok === 0 ? MIN_SAFE_STOCK : 0, targetStock - product.stok)
      const daysUntilEmpty = dailyVelocity > 0 ? Math.round((product.stok / dailyVelocity) * 10) / 10 : null
      const isBestSeller = sold30 > 0 && (topSellerIds.has(product.id) || txCount30 >= 3 || sold7 >= 4)

      let status: RestockStatus | null = null
      let priority = 0
      if (product.stok === 0) {
        status = 'habis'
        priority = 3
      } else if (product.stok <= MIN_SAFE_STOCK) {
        status = 'kritis'
        priority = 2
      } else if ((isBestSeller || (daysUntilEmpty !== null && daysUntilEmpty <= 14)) && suggestedQty > 0) {
        status = 'laris'
        priority = 1
      }

      if (!status) return null

      // Demand Score (0–52)
      const volumeScore = maxSold30 > 0 && sold30 > 0
        ? (23 * Math.log(1 + sold30)) / Math.log(1 + maxSold30)
        : sold90 > 0 ? 5 : 0
      const freqScore = maxTx30 > 0 && txCount30 > 0
        ? (19 * Math.log(1 + txCount30)) / Math.log(1 + maxTx30)
        : txCount90 > 0 ? 4 : 0
      const momentumScore = (sold7 > 0 && sold7 / 7 > sold30 / 30 ? 2.5 : 0) + (activeDays30 >= 3 ? 2.5 : 0)
      const recencyScore = sold7 > 0
        ? 5
        : lastSoldMs !== null && lastSoldMs >= fourteenDaysAgo
          ? 3
          : sold30 > 0
            ? 1.5
            : sold90 > 0
              ? 0.5
              : 0

      // Stock Urgency Score (0–48)
      let urgencyScore = 14
      if (sold30 > 0) {
        if (product.stok === 0) urgencyScore = 48
        else if (daysUntilEmpty !== null && daysUntilEmpty <= 3) urgencyScore = 38
        else if ((daysUntilEmpty !== null && daysUntilEmpty <= 7) || product.stok <= 2) urgencyScore = 32
        else if ((daysUntilEmpty !== null && daysUntilEmpty <= 14) || product.stok <= MIN_SAFE_STOCK) urgencyScore = 25
        else if (daysUntilEmpty !== null && daysUntilEmpty <= 21) urgencyScore = 18
        else urgencyScore = 12
      } else if (sold90 > 0) {
        if (product.stok === 0) urgencyScore = 32
        else if (product.stok <= 2) urgencyScore = 24
        else if (product.stok <= MIN_SAFE_STOCK) urgencyScore = 19
        else urgencyScore = 12
      } else {
        urgencyScore = product.stok === 0 ? 22 : 14
      }

      const priorityScore = Math.min(100, Math.max(1, Math.round(volumeScore + freqScore + momentumScore + recencyScore + urgencyScore)))

      return {
        id: product.id,
        name: product.namaBarang,
        brand: product.brand,
        barcode: product.barcode,
        stock: product.stok,
        sold7,
        sold30,
        sold90,
        txCount7,
        txCount30,
        txCount90,
        activeDays30,
        dailyVelocity: Math.round(dailyVelocity * 100) / 100,
        daysUntilEmpty,
        isBestSeller,
        lastSoldAt: lastSoldMs !== null ? new Date(lastSoldMs).toISOString() : null,
        targetStock,
        suggestedQty,
        status,
        priority,
        priorityScore,
        priorityTier: priorityTierFromScore(priorityScore),
        reason: buildReasonLabel({
          stock: product.stok,
          sold30,
          sold90,
          txCount30,
          txCount90,
          daysUntilEmpty,
        }),
        source: 'local',
        product,
      }
    })
    .filter((item): item is RestockRecommendation => item !== null)
    .sort((a, b) =>
      b.priorityScore - a.priorityScore
      || b.txCount30 - a.txCount30
      || b.sold30 - a.sold30
      || b.sold7 - a.sold7
      || b.suggestedQty - a.suggestedQty
      || a.stock - b.stock
      || a.name.localeCompare(b.name, 'id-ID'),
    )
}

export type DbRestockRow = {
  id: string
  name: string
  brand: string
  barcode: string
  stock: number
  sold7: number
  sold30: number
  sold90: number
  txCount7: number
  txCount30: number
  txCount90: number
  activeDays30: number
  dailyVelocity: number
  daysUntilEmpty: number | null
  isBestSeller: boolean
  lastSoldAt: string | null
  targetStock: number
  suggestedQty: number
  status: RestockStatus
  priority: number
  priorityScore: number
  priorityTier: RestockPriorityTier
  reason: string
}

export function hydrateDatabaseRestockRows(
  rows: DbRestockRow[],
  products: Product[],
): RestockRecommendation[] {
  const byId = new Map(products.map(product => [product.id, product]))
  const resolved: RestockRecommendation[] = []

  for (const raw of rows) {
    const product = byId.get(raw.id)
    if (!product) continue
    const score = Number(raw.priorityScore ?? 50)
    resolved.push({
      id: raw.id,
      name: raw.name ?? product.namaBarang,
      brand: raw.brand ?? product.brand,
      barcode: raw.barcode ?? product.barcode,
      stock: Number(raw.stock ?? product.stok),
      sold7: Number(raw.sold7 ?? 0),
      sold30: Number(raw.sold30 ?? 0),
      sold90: Number(raw.sold90 ?? 0),
      txCount7: Number(raw.txCount7 ?? 0),
      txCount30: Number(raw.txCount30 ?? 0),
      txCount90: Number(raw.txCount90 ?? 0),
      activeDays30: Number(raw.activeDays30 ?? 0),
      dailyVelocity: Number(raw.dailyVelocity ?? 0),
      daysUntilEmpty: raw.daysUntilEmpty === null || raw.daysUntilEmpty === undefined ? null : Number(raw.daysUntilEmpty),
      isBestSeller: Boolean(raw.isBestSeller),
      lastSoldAt: raw.lastSoldAt ?? null,
      targetStock: Number(raw.targetStock ?? MIN_SAFE_STOCK),
      suggestedQty: Number(raw.suggestedQty ?? 0),
      status: raw.status,
      priority: Number(raw.priority ?? 1),
      priorityScore: score,
      priorityTier: raw.priorityTier ?? priorityTierFromScore(score),
      reason: raw.reason || '',
      source: 'database',
      product,
    })
  }

  return resolved
}

export function buildShoppingWhatsAppText(storeName: string, items: RestockRecommendation[]) {
  const top = items.slice(0, 30)
  const lines = top.map((item, idx) => {
    const freq = item.txCount30 > 0 ? ` · ${item.txCount30}× dibeli/30hr` : ''
    return `${idx + 1}. ${item.name} (${item.brand}) — Stok: ${item.stock}, Beli: +${item.suggestedQty}${freq}`
  })
  return [
    `Daftar Belanja Restock Prioritas — ${storeName}`,
    `Total rekomendasi: ${items.length} produk`,
    '',
    lines.length ? lines.join('\n') : 'Semua stok saat ini aman.',
  ].join('\n')
}
