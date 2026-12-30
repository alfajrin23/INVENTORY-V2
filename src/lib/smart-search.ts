import { ALL_PRODUCT_CATEGORIES, getProductCategoryMeta, type ProductCategoryId } from '@/lib/product-category-icon'
import { routes } from '@/lib/navigation'
import type { Product } from '@/lib/types'

export type SmartSearchMatch<T> = {
  item: T
  score: number
  isFuzzy: boolean
}

export type SpotlightAction = {
  id: string
  label: string
  description: string
  shortcut?: string
  keywords: string[]
  kind: 'action' | 'navigation'
  path?: string
  action?: 'scan' | 'voice' | 'create-product' | 'toggle-theme' | 'whatsapp' | 'switch-store'
  cashierAllowed?: boolean
}

export type SpotlightResultGroup = {
  products: SmartSearchMatch<Product>[]
  categories: Array<{ id: ProductCategoryId; label: string; count: number }>
  actions: SpotlightAction[]
  navigations: SpotlightAction[]
  suggestions: string[]
  didYouMean: string[]
}

const SPOTLIGHT_ACTIONS: SpotlightAction[] = [
  {
    id: 'act-scan',
    label: 'Scan Barcode / Cari Cepat',
    description: 'Buka kamera barcode, input manual, atau senter',
    shortcut: 'S',
    keywords: ['scan', 'barcode', 'kamera', 'qr', 'senter', 'flash'],
    kind: 'action',
    action: 'scan',
    cashierAllowed: true,
  },
  {
    id: 'act-voice',
    label: 'Perintah Suara (Voice AI)',
    description: 'Catat transaksi masuk/keluar lewat suara',
    shortcut: 'V',
    keywords: ['voice', 'suara', 'mic', 'bicara', 'ai'],
    kind: 'action',
    action: 'voice',
    cashierAllowed: true,
  },
  {
    id: 'act-add-product',
    label: 'Tambah Barang Baru',
    description: 'Buat produk sparepart baru di toko aktif',
    shortcut: 'N',
    keywords: ['tambah', 'baru', 'produk', 'barang', 'create', 'input'],
    kind: 'action',
    action: 'create-product',
    cashierAllowed: false,
  },
  {
    id: 'act-store',
    label: 'Pindah Toko Cabang',
    description: 'Buka daftar toko & pindah cabang instan',
    keywords: ['toko', 'cabang', 'pindah', 'store', 'switch'],
    kind: 'action',
    action: 'switch-store',
    cashierAllowed: true,
  },
  {
    id: 'act-theme',
    label: 'Ganti Mode Gelap / Terang',
    description: 'Ubah tema tampilan aplikasi V3',
    keywords: ['tema', 'gelap', 'terang', 'dark', 'light', 'mode'],
    kind: 'action',
    action: 'toggle-theme',
    cashierAllowed: true,
  },
  {
    id: 'act-whatsapp',
    label: 'Ringkasan WhatsApp Hari Ini',
    description: 'Siapkan rekap omzet untuk dikirim ke WhatsApp',
    keywords: ['whatsapp', 'wa', 'kirim', 'ringkasan', 'share'],
    kind: 'action',
    action: 'whatsapp',
    cashierAllowed: false,
  },
]

const SPOTLIGHT_NAVIGATIONS: SpotlightAction[] = [
  {
    id: 'nav-dashboard',
    label: 'Beranda / Ringkasan Toko',
    description: 'Omzet hari ini, grafik 7 hari, aktivitas terbaru',
    keywords: ['home', 'beranda', 'dashboard', 'ringkasan', 'utama'],
    kind: 'navigation',
    path: routes.dashboard,
    cashierAllowed: true,
  },
  {
    id: 'nav-products',
    label: 'Data Barang & Stok',
    description: 'Kelola produk, tambah stok cepat, cetak barcode',
    keywords: ['barang', 'produk', 'stok', 'inventory', 'sku', 'katalog', 'modal'],
    kind: 'navigation',
    path: routes.products,
    cashierAllowed: false,
  },
  {
    id: 'nav-history',
    label: 'Riwayat Transaksi',
    description: 'Catatan barang masuk, barang keluar, dan revisi',
    keywords: ['riwayat', 'history', 'transaksi', 'penjualan', 'masuk', 'keluar'],
    kind: 'navigation',
    path: routes.history,
    cashierAllowed: false,
  },
  {
    id: 'nav-reports',
    label: 'Laporan & Analitik',
    description: 'Omzet bulanan vs bulan lalu, profit, donut stok',
    keywords: ['laporan', 'analitik', 'report', 'profit', 'laba', 'margin'],
    kind: 'navigation',
    path: routes.reports,
    cashierAllowed: false,
  },
  {
    id: 'nav-qris',
    label: 'Riwayat Transaksi QRIS',
    description: 'Rekap bulanan WIB & salin nominal transfer akhir bulan',
    keywords: ['qris', 'transfer', 'tf', 'pembayaran', 'gopay', 'bulanan'],
    kind: 'navigation',
    path: routes.qrisHistory,
    cashierAllowed: true,
  },
  {
    id: 'nav-shopping',
    label: 'Belanja Stok (Restock)',
    description: 'Daftar barang habis & menipis + Mode Belanja',
    keywords: ['belanja', 'restock', 'habis', 'menipis', 'beli', 'kulakan'],
    kind: 'navigation',
    path: routes.shopping,
    cashierAllowed: false,
  },
  {
    id: 'nav-revenue',
    label: 'Laporan Pendapatan',
    description: 'Harian, mingguan, bulanan, tahunan + ekspor PDF',
    keywords: ['pendapatan', 'omzet', 'revenue', 'harian', 'bulanan', 'pdf'],
    kind: 'navigation',
    path: routes.revenueDay,
    cashierAllowed: false,
  },
  {
    id: 'nav-stock-report',
    label: 'Laporan Stok Barang',
    description: 'Nilai persediaan & ekspor daftar stok PDF',
    keywords: ['stok barang', 'nilai stok', 'persediaan', 'audit'],
    kind: 'navigation',
    path: routes.stockReport,
    cashierAllowed: false,
  },
  {
    id: 'nav-settings',
    label: 'Setelan & Pengaturan',
    description: 'Profil, printer thermal, suara QRIS, update, panduan',
    keywords: ['setelan', 'pengaturan', 'settings', 'printer', 'update', 'panduan'],
    kind: 'navigation',
    path: routes.settings,
    cashierAllowed: false,
  },
  {
    id: 'nav-updates',
    label: 'Pembaruan Aplikasi / Yang Baru',
    description: 'Lihat catatan rilis dan versi terbaru aplikasi',
    keywords: ['update', 'versi', 'baru', 'changelog', 'rilis'],
    kind: 'navigation',
    path: routes.updates,
    cashierAllowed: true,
  },
]

export function cleanSearchText(value: string | null | undefined) {
  return (value ?? '')
    .toLocaleLowerCase('id-ID')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function tokenizeQuery(value: string) {
  return cleanSearchText(value).split(/\s+/).filter(Boolean)
}

/**
 * Bounded Damerau-Levenshtein distance with fast early exit.
 * Returns maxDist + 1 immediately when strings cannot match within maxDist.
 */
export function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > maxDist) return maxDist + 1
  if (a === b) return 0
  if (m === 0) return n <= maxDist ? n : maxDist + 1
  if (n === 0) return m <= maxDist ? m : maxDist + 1

  let prevPrev: number[] | null = null
  let prev = new Array<number>(n + 1)
  for (let j = 0; j <= n; j += 1) prev[j] = j

  for (let i = 1; i <= m; i += 1) {
    const curr = new Array<number>(n + 1)
    curr[0] = i
    let rowMin = curr[0]
    const ai = a.charCodeAt(i - 1)

    for (let j = 1; j <= n; j += 1) {
      const bj = b.charCodeAt(j - 1)
      const cost = ai === bj ? 0 : 1
      let val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      )
      if (
        prevPrev
        && i > 1
        && j > 1
        && ai === b.charCodeAt(j - 2)
        && a.charCodeAt(i - 2) === bj
      ) {
        val = Math.min(val, prevPrev[j - 2] + 1)
      }
      curr[j] = val
      if (val < rowMin) rowMin = val
    }

    if (rowMin > maxDist) return maxDist + 1
    prevPrev = prev
    prev = curr
  }

  return prev[n]
}

function maxTypoDistance(token: string) {
  // Never fuzz numeric specs/model numbers (e.g. 12v ≠ 15v, 4uf ≠ 6uf, 149 ≠ 148)
  if (/\d/.test(token)) return 0
  if (token.length <= 2) return 0
  if (token.length <= 4) return 1
  return 2
}

/**
 * Score a single query token against pre-tokenized haystack words & full haystack string.
 * Returns { score, isFuzzy }. score = 0 means no match.
 */
function scoreToken(token: string, haystack: string, words: string[]): { score: number; isFuzzy: boolean } {
  if (!token) return { score: 0, isFuzzy: false }

  // Exact word match
  for (const word of words) {
    if (word === token) return { score: 120, isFuzzy: false }
  }

  // Word prefix match
  for (const word of words) {
    if (word.startsWith(token)) return { score: 95, isFuzzy: false }
  }

  // Contiguous substring match
  if (haystack.includes(token)) return { score: 75, isFuzzy: false }

  // Typo-tolerant fuzzy match against each word & prefix slices
  const allowed = maxTypoDistance(token)
  if (allowed === 0) return { score: 0, isFuzzy: false }

  let bestDist = allowed + 1
  for (const word of words) {
    if (word.length < 3) continue
    const dist = boundedEditDistance(token, word, allowed)
    if (dist < bestDist) bestDist = dist
    // Also check prefix of longer words (e.g. "kapasitr" vs "kapasitor" or "adptor" vs "adaptor12v")
    if (word.length > token.length + 1) {
      const slice = word.slice(0, token.length + 1)
      const sliceDist = boundedEditDistance(token, slice, allowed)
      if (sliceDist < bestDist) bestDist = sliceDist
    }
    if (bestDist === 1) break
  }

  if (bestDist <= allowed) {
    return { score: bestDist === 1 ? 52 : 34, isFuzzy: true }
  }

  return { score: 0, isFuzzy: false }
}

/**
 * Reusable typo-tolerant + multi-token matcher for any text fields (History, Logs, QRIS, Shopping, etc.).
 */
export function scoreTextMatch(fields: Array<string | null | undefined>, query: string): { score: number; isFuzzy: boolean } {
  const cleanedQuery = cleanSearchText(query)
  if (!cleanedQuery) return { score: 1, isFuzzy: false }

  const haystack = cleanSearchText(fields.filter(Boolean).join(' '))
  if (!haystack) return { score: 0, isFuzzy: false }

  // Fast exact/prefix full-query boost
  if (haystack === cleanedQuery) return { score: 400, isFuzzy: false }
  if (haystack.startsWith(cleanedQuery)) return { score: 260, isFuzzy: false }
  const fullIncludes = haystack.includes(cleanedQuery)

  const tokens = cleanedQuery.split(/\s+/).filter(Boolean)
  const words = haystack.split(/\s+/).filter(Boolean)

  let totalScore = fullIncludes ? 140 : 0
  let anyFuzzy = false
  let matchedCount = 0

  for (const token of tokens) {
    const res = scoreToken(token, haystack, words)
    if (res.score === 0) {
      // Allow partial miss ONLY if user typed 3+ tokens and most match; otherwise require all tokens
      if (tokens.length <= 2) return { score: 0, isFuzzy: false }
      continue
    }
    matchedCount += 1
    totalScore += res.score
    if (res.isFuzzy) anyFuzzy = true
  }

  if (matchedCount === 0) return { score: 0, isFuzzy: false }
  if (tokens.length > 2 && matchedCount < Math.ceil(tokens.length * 0.7)) {
    return { score: 0, isFuzzy: false }
  }

  // Bonus when every query token matched
  if (matchedCount === tokens.length) totalScore += 40
  return { score: totalScore, isFuzzy: anyFuzzy && !fullIncludes }
}

export function smartMatchText(fields: Array<string | null | undefined>, query: string): boolean {
  return scoreTextMatch(fields, query).score > 0
}

/**
 * Score & match a single product (NEVER includes private hargaModal!).
 */
export function scoreProductMatch(product: Product, query: string): { score: number; isFuzzy: boolean } {
  const cleaned = cleanSearchText(query)
  if (!cleaned) return { score: 1, isFuzzy: false }

  const barcode = cleanSearchText(product.barcode)
  if (barcode && barcode === cleaned) return { score: 500, isFuzzy: false }
  if (barcode && barcode.includes(cleaned)) return { score: 280, isFuzzy: false }

  const category = getProductCategoryMeta(product.namaBarang, product.brand)
  const nameClean = cleanSearchText(product.namaBarang)
  const base = scoreTextMatch([product.namaBarang, product.brand, product.barcode, category.label], cleaned)
  if (base.score <= 0) return base

  // Boost when product name itself starts with the query
  const nameBoost = nameClean.startsWith(cleaned) ? 80 : nameClean.includes(cleaned) ? 35 : 0
  return { score: base.score + nameBoost, isFuzzy: base.isFuzzy }
}

export function smartMatchProduct(product: Product, query: string): boolean {
  return scoreProductMatch(product, query).score > 0
}

export function smartSearchProducts(products: Product[], query: string): SmartSearchMatch<Product>[] {
  const cleaned = cleanSearchText(query)
  if (!cleaned) {
    return products.map(item => ({ item, score: 1, isFuzzy: false }))
  }

  const matches: SmartSearchMatch<Product>[] = []
  for (const product of products) {
    const res = scoreProductMatch(product, cleaned)
    if (res.score > 0) {
      matches.push({ item: product, score: res.score, isFuzzy: res.isFuzzy })
    }
  }
  matches.sort((a, b) => b.score - a.score || a.item.namaBarang.localeCompare(b.item.namaBarang, 'id-ID'))
  return matches
}

/**
 * Generate instant live query suggestions (product names, brands, categories) after 2+ chars.
 */
export function getLiveSuggestions(products: Product[], query: string, limit = 6): string[] {
  const cleaned = cleanSearchText(query)
  if (cleaned.length < 2) return []

  const candidates = new Map<string, number>()

  for (const cat of ALL_PRODUCT_CATEGORIES) {
    const res = scoreTextMatch([cat.label], cleaned)
    if (res.score > 0) {
      candidates.set(cat.label, Math.max(candidates.get(cat.label) ?? 0, res.score + 10))
    }
  }

  for (const product of products) {
    const nameRes = scoreTextMatch([product.namaBarang], cleaned)
    if (nameRes.score > 0) {
      candidates.set(product.namaBarang, Math.max(candidates.get(product.namaBarang) ?? 0, nameRes.score + 20))
    }
    if (product.brand) {
      const brandRes = scoreTextMatch([product.brand], cleaned)
      if (brandRes.score > 0) {
        candidates.set(product.brand, Math.max(candidates.get(product.brand) ?? 0, brandRes.score))
      }
    }
  }

  return Array.from(candidates.entries())
    .filter(([label]) => cleanSearchText(label) !== cleaned)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id-ID'))
    .slice(0, limit)
    .map(([label]) => label)
}

/**
 * When search yields 0 exact/fuzzy products, find closest "Maksud Anda..." keywords from vocabulary.
 */
export function getDidYouMeanSuggestions(products: Product[], query: string, limit = 4): string[] {
  const cleaned = cleanSearchText(query)
  if (cleaned.length < 2) return []

  const vocab = new Set<string>()
  for (const product of products) {
    for (const word of cleanSearchText(product.namaBarang).split(/\s+/)) {
      if (word.length >= 3) vocab.add(word)
    }
    if (product.brand && product.brand.trim().length >= 3) {
      vocab.add(product.brand.trim())
    }
  }
  for (const cat of ALL_PRODUCT_CATEGORIES) {
    vocab.add(cat.label)
  }

  const queryToken = tokenizeQuery(cleaned)[0] ?? cleaned
  const scored: Array<{ term: string; dist: number }> = []
  for (const term of vocab) {
    const termClean = cleanSearchText(term)
    if (!termClean || termClean === cleaned) continue
    const maxAllowed = Math.min(3, Math.max(2, Math.floor(queryToken.length / 2)))
    const dist = boundedEditDistance(queryToken, termClean.split(/\s+/)[0] ?? termClean, maxAllowed)
    if (dist <= maxAllowed) {
      scored.push({ term, dist })
    }
  }

  scored.sort((a, b) => a.dist - b.dist || a.term.localeCompare(b.term, 'id-ID'))
  return scored.slice(0, limit).map(entry => entry.term)
}

export function getSpotlightResults({
  products,
  query,
  isCashier,
}: {
  products: Product[]
  query: string
  isCashier: boolean
}): SpotlightResultGroup {
  const cleaned = cleanSearchText(query)

  const categoryCounts = new Map<ProductCategoryId, number>()
  for (const product of products) {
    const meta = getProductCategoryMeta(product.namaBarang, product.brand)
    categoryCounts.set(meta.id, (categoryCounts.get(meta.id) ?? 0) + 1)
  }

  const allowedActions = SPOTLIGHT_ACTIONS.filter(item => !isCashier || item.cashierAllowed)
  const allowedNavs = SPOTLIGHT_NAVIGATIONS.filter(item => !isCashier || item.cashierAllowed)

  if (!cleaned) {
    const topCategories = ALL_PRODUCT_CATEGORIES
      .map(cat => ({ id: cat.id, label: cat.label, count: categoryCounts.get(cat.id) ?? 0 }))
      .filter(cat => cat.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)

    return {
      products: products.slice(0, 4).map(item => ({ item, score: 1, isFuzzy: false })),
      categories: topCategories,
      actions: allowedActions.slice(0, 4),
      navigations: allowedNavs.slice(0, 5),
      suggestions: [],
      didYouMean: [],
    }
  }

  const matchedProducts = smartSearchProducts(products, cleaned).slice(0, 6)
  const matchedCategories = ALL_PRODUCT_CATEGORIES
    .map(cat => ({
      id: cat.id,
      label: cat.label,
      count: categoryCounts.get(cat.id) ?? 0,
      score: scoreTextMatch([cat.label, cat.id], cleaned).score,
    }))
    .filter(cat => cat.score > 0)
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, 4)
    .map(({ id, label, count }) => ({ id, label, count }))

  const matchedActions = allowedActions
    .map(item => ({ item, score: scoreTextMatch([item.label, item.description, ...item.keywords], cleaned).score }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item)

  const matchedNavs = allowedNavs
    .map(item => ({ item, score: scoreTextMatch([item.label, item.description, ...item.keywords], cleaned).score }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item)

  const suggestions = getLiveSuggestions(products, cleaned, 5)
  const didYouMean = matchedProducts.length === 0 ? getDidYouMeanSuggestions(products, cleaned, 4) : []

  return {
    products: matchedProducts,
    categories: matchedCategories,
    actions: matchedActions,
    navigations: matchedNavs,
    suggestions,
    didYouMean,
  }
}
