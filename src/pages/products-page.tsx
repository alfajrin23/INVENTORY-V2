import JsBarcode from 'jsbarcode'
import {
  ArrowRight,
  Barcode,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  FileText,
  Lock,
  Minus,
  PackageMinus,
  PackagePlus,
  Plus,
  Save,
  ScanLine,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Wand2,
  X,
} from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { ScannerDialog } from '@/components/inventory/scanner-dialog'
import { EmptyState, ErrorState, TableSkeleton } from '@/components/shared/data-state'
import { GlassPanel } from '@/components/shared/glass-panel'
import { BottomSheetDragHandle } from '@/components/shared/mobile-gestures'
import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { getProductMargin } from '@/lib/analytics'
import {
  lookupScannedProduct,
  productReferenceBrands,
  productReferenceNames,
  type ProductScanSuggestion,
} from '@/lib/barcode-product-reference'
import { formatCurrency, formatNumber } from '@/lib/format'
import { routes } from '@/lib/navigation'
import {
  ALL_PRODUCT_CATEGORIES,
  getProductCategoryMeta,
  type ProductCategoryId,
} from '@/lib/product-category-icon'
import {
  getDidYouMeanSuggestions,
  getLiveSuggestions,
  smartMatchText,
  smartSearchProducts,
} from '@/lib/smart-search'
import type { Product, ProductInput } from '@/lib/types'
import { cn } from '@/lib/utils'

type ProductFormState = {
  namaBarang: string
  brand: string
  harga: string
  hargaModal: string
  stok: string
  barcode: string
}

type ProductSort = 'az' | 'price-desc' | 'price-asc' | 'barcode-desc' | 'barcode-asc'

const emptyForm: ProductFormState = {
  namaBarang: '',
  brand: '',
  harga: '',
  hargaModal: '',
  stok: '1',
  barcode: '',
}

const PRODUCTS_PER_PAGE = 7
const QUICK_STOCK_PRESETS = [1, 5, 10, 20, 50] as const
const productTextCollator = new Intl.Collator('id-ID', { numeric: true, sensitivity: 'base' })

const productSortLabels: Record<ProductSort, string> = {
  az: 'A-Z',
  'price-desc': 'Harga tertinggi',
  'price-asc': 'Harga terendah',
  'barcode-desc': 'Barcode tertinggi',
  'barcode-asc': 'Barcode terendah',
}

const scanSourceLabels: Record<ProductScanSuggestion['source'], string> = {
  store: 'Data toko',
  'barcode-reference': 'Referensi barcode',
  'scan-text': 'Teks scan',
  'brand-reference': 'Referensi brand',
  'barcode-only': 'Barcode baru',
}

const scanConfidenceLabels: Record<ProductScanSuggestion['confidence'], string> = {
  high: 'Akurat',
  medium: 'Perlu cek',
  low: 'Lengkapi manual',
}

function cleanNumber(value: string) {
  return value.replace(/\D/g, '')
}

function compareProducts(sort: ProductSort, a: Product, b: Product) {
  if (sort === 'price-desc') return b.harga - a.harga || productTextCollator.compare(a.namaBarang, b.namaBarang)
  if (sort === 'price-asc') return a.harga - b.harga || productTextCollator.compare(a.namaBarang, b.namaBarang)
  if (sort === 'barcode-desc') return productTextCollator.compare(b.barcode, a.barcode)
  if (sort === 'barcode-asc') return productTextCollator.compare(a.barcode, b.barcode)
  return productTextCollator.compare(a.namaBarang, b.namaBarang) || productTextCollator.compare(a.brand, b.brand)
}

function productToForm(product: Product): ProductFormState {
  return {
    namaBarang: product.namaBarang,
    brand: product.brand,
    harga: String(product.harga),
    hargaModal:
      product.hargaModal !== null && product.hargaModal !== undefined && Number.isFinite(product.hargaModal)
        ? String(product.hargaModal)
        : '',
    stok: String(product.stok),
    barcode: product.barcode,
  }
}

function productToScanSuggestion(product: Product): ProductScanSuggestion {
  return {
    barcode: product.barcode,
    namaBarang: product.namaBarang,
    brand: product.brand,
    harga: product.harga,
    stok: product.stok,
    source: 'store',
    confidence: 'high',
    reason: 'Barcode sama dengan produk di toko aktif.',
  }
}

function generateUniqueBarcode(existingProducts: Product[]) {
  const existing = new Set(existingProducts.map(item => item.barcode))
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const suffix = `${Date.now().toString().slice(-7)}${Math.floor(100 + Math.random() * 900)}`
    const code = `899${suffix}`
    if (!existing.has(code)) return code
  }
  return `899${Date.now()}`
}

const BARCODE_LABEL_WIDTH = 700
const BARCODE_LABEL_HEIGHT = 280

function safeDownloadName(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'barcode'
}

function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  const link = document.createElement('a')
  link.download = filename
  link.href = canvas.toDataURL('image/png')
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function downloadBlob(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.download = filename
  link.href = url
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function drawBarcodeCanvas(product: Product) {
  const canvas = document.createElement('canvas')
  canvas.width = BARCODE_LABEL_WIDTH
  canvas.height = BARCODE_LABEL_HEIGHT
  const context = canvas.getContext('2d')
  if (!context) {
    return canvas
  }

  const barcodeCanvas = document.createElement('canvas')
  JsBarcode(barcodeCanvas, product.barcode, {
    format: 'CODE128',
    width: 2,
    height: 118,
    margin: 0,
    displayValue: true,
    fontSize: 24,
    background: '#ffffff',
    lineColor: '#0f172a',
  })

  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#0f172a'
  context.font = 'bold 28px Arial'
  context.fillText(`${product.brand} - ${product.namaBarang}`, 28, 42, canvas.width - 56)
  context.font = '24px Arial'
  context.fillText(formatCurrency(product.harga), 28, 76, canvas.width - 56)
  context.drawImage(barcodeCanvas, 24, 96, canvas.width - 48, 150)
  return canvas
}

function drawBarcodeSheetCanvas(products: Product[]) {
  if (products.length === 1) {
    return drawBarcodeCanvas(products[0])
  }

  const columns = 2
  const gap = 24
  const padding = 24
  const rows = Math.ceil(products.length / columns)
  const canvas = document.createElement('canvas')
  canvas.width = (BARCODE_LABEL_WIDTH * columns) + (gap * (columns - 1)) + (padding * 2)
  canvas.height = (BARCODE_LABEL_HEIGHT * rows) + (gap * (rows - 1)) + (padding * 2)
  const context = canvas.getContext('2d')
  if (!context) {
    return canvas
  }

  context.fillStyle = '#f8fafc'
  context.fillRect(0, 0, canvas.width, canvas.height)
  products.forEach((product, index) => {
    const label = drawBarcodeCanvas(product)
    const column = index % columns
    const row = Math.floor(index / columns)
    const x = padding + column * (BARCODE_LABEL_WIDTH + gap)
    const y = padding + row * (BARCODE_LABEL_HEIGHT + gap)
    context.drawImage(label, x, y)
  })

  return canvas
}

function downloadBarcodePng(products: Product[]) {
  if (!products.length) {
    throw new Error('Pilih minimal satu produk')
  }

  const canvas = drawBarcodeSheetCanvas(products)
  const filename =
    products.length === 1
      ? `${safeDownloadName(`${products[0].brand}-${products[0].namaBarang}-${products[0].barcode}`)}.png`
      : `barcode-abelektronik-${products.length}-produk.png`
  downloadCanvas(canvas, filename)
}

async function downloadBarcodePdf(products: Product[]) {
  if (!products.length) {
    throw new Error('Pilih minimal satu produk')
  }

  const { default: jsPDF } = await import('jspdf')
  const doc = new jsPDF('p', 'mm', 'a4')
  const columns = 4
  const rows = 8
  const labelWidth = 48
  const labelHeight = 31
  const startX = 9
  const startY = 10

  products.forEach((product, index) => {
    if (index > 0 && index % (columns * rows) === 0) {
      doc.addPage()
    }

    const pageIndex = index % (columns * rows)
    const column = pageIndex % columns
    const row = Math.floor(pageIndex / columns)
    const x = startX + column * labelWidth
    const y = startY + row * labelHeight
    const canvas = drawBarcodeCanvas(product)

    doc.setDrawColor(226, 232, 240)
    doc.roundedRect(x, y, labelWidth - 2, labelHeight - 2, 2, 2)
    doc.setFontSize(6)
    doc.text(product.namaBarang.slice(0, 28), x + 2, y + 5)
    doc.text(formatCurrency(product.harga), x + 2, y + 9)
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', x + 2, y + 11, labelWidth - 6, 15)
  })

  downloadBlob(doc.output('blob'), 'barcode-abelektronik.pdf')
}

export function ProductsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const handledParams = useRef('')
  const {
    activeStore,
    storeRole,
    products,
    loading,
    productsReady,
    error,
    refresh,
    addProduct,
    updateProduct,
    deleteProduct,
    processTransaction,
  } = useInventory()
  const { showToast } = useToast()
  const canManageCost = storeRole !== 'cashier'
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const deferredSearch = useDeferredValue(search)
  const [sort, setSort] = useState<ProductSort>('az')
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'empty'>('all')
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategoryId>('all')
  const [page, setPage] = useState(0)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [formOpen, setFormOpen] = useState(false)
  const [detailProduct, setDetailProduct] = useState<Product | null>(null)
  const [actionProduct, setActionProduct] = useState<Product | null>(null)
  const [quickStockProduct, setQuickStockProduct] = useState<Product | null>(null)
  const [quickStockQty, setQuickStockQty] = useState(1)
  const [quickStockNote, setQuickStockNote] = useState('')
  const [quickStockSaving, setQuickStockSaving] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [barcodeOpen, setBarcodeOpen] = useState(false)
  const [fullscreenOpen, setFullscreenOpen] = useState(false)
  const [fullscreenIndex, setFullscreenIndex] = useState(0)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [form, setForm] = useState<ProductFormState>(emptyForm)
  const [scanSuggestion, setScanSuggestion] = useState<ProductScanSuggestion | null>(null)
  const [focusedField, setFocusedField] = useState<'name' | 'brand' | null>(null)

  const categoryCounts = useMemo(() => {
    const map = new Map<ProductCategoryId, number>()
    for (const product of products) {
      const cat = getProductCategoryMeta(product.namaBarang, product.brand).id
      map.set(cat, (map.get(cat) ?? 0) + 1)
    }
    return map
  }, [products])

  const activeCategoryTabs = useMemo(
    () => ALL_PRODUCT_CATEGORIES.filter(cat => (categoryCounts.get(cat.id) ?? 0) > 0),
    [categoryCounts],
  )

  const searchState = useMemo(() => {
    const baseFiltered = products.filter((product) => {
      const stockOk = stockFilter === 'all' || (stockFilter === 'low' ? product.stok <= 5 : product.stok === 0)
      if (!stockOk) return false
      if (categoryFilter === 'all') return true
      return getProductCategoryMeta(product.namaBarang, product.brand).id === categoryFilter
    })

    if (!deferredSearch.trim()) {
      return {
        items: [...baseFiltered].sort((a, b) => compareProducts(sort, a, b)),
        hasFuzzy: false,
      }
    }

    const matches = smartSearchProducts(baseFiltered, deferredSearch)
    const items = sort === 'az'
      ? matches.map(m => m.item)
      : [...matches.map(m => m.item)].sort((a, b) => compareProducts(sort, a, b))
    return {
      items,
      hasFuzzy: matches.some(m => m.isFuzzy),
    }
  }, [products, deferredSearch, sort, stockFilter, categoryFilter])

  const filteredProducts = searchState.items

  const liveSuggestions = useMemo(
    () => getLiveSuggestions(products, deferredSearch, 5),
    [deferredSearch, products],
  )

  const didYouMean = useMemo(
    () => (filteredProducts.length === 0 && deferredSearch.trim().length >= 2
      ? getDidYouMeanSuggestions(products, deferredSearch, 4)
      : []),
    [deferredSearch, filteredProducts.length, products],
  )

  const lastPage = Math.max(0, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE) - 1)
  const visiblePage = Math.min(page, lastPage)
  const visibleProducts = useMemo(
    () => filteredProducts.slice(visiblePage * PRODUCTS_PER_PAGE, (visiblePage + 1) * PRODUCTS_PER_PAGE),
    [filteredProducts, visiblePage],
  )
  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const selectedProducts = useMemo(
    () => products.filter((product) => selectedIdSet.has(product.id)),
    [products, selectedIdSet],
  )

  const knownNames = useMemo(
    () => Array.from(new Set([...products.map((product) => product.namaBarang), ...productReferenceNames])),
    [products],
  )
  const knownBrands = useMemo(() => {
    const counts = new Map<string, number>()
    for (const product of products) {
      if (product.brand?.trim()) {
        counts.set(product.brand.trim(), (counts.get(product.brand.trim()) ?? 0) + 1)
      }
    }
    const storeBrands = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id-ID'))
      .map(([brand]) => brand)
    return Array.from(new Set([...storeBrands, ...productReferenceBrands]))
  }, [products])

  const popularBrandChips = useMemo(() => knownBrands.slice(0, 8), [knownBrands])

  const nameSuggestions = useMemo(() => {
    const q = form.namaBarang.trim()
    if (q.length < 2) return []
    return knownNames
      .filter(name => name.toLocaleLowerCase('id-ID') !== q.toLocaleLowerCase('id-ID') && smartMatchText([name], q))
      .slice(0, 5)
  }, [form.namaBarang, knownNames])

  const brandSuggestions = useMemo(() => {
    const q = form.brand.trim()
    if (q.length < 1) return []
    return knownBrands
      .filter(brand => brand.toLocaleLowerCase('id-ID') !== q.toLocaleLowerCase('id-ID') && smartMatchText([brand], q))
      .slice(0, 5)
  }, [form.brand, knownBrands])

  const formCategoryMeta = useMemo(
    () => getProductCategoryMeta(form.namaBarang, form.brand),
    [form.brand, form.namaBarang],
  )

  const formHarga = Number(cleanNumber(form.harga)) || 0
  const formModalRaw = cleanNumber(form.hargaModal)
  const formModal = formModalRaw ? Number(formModalRaw) : null
  const formMargin = useMemo(
    () => (formHarga > 0 && formModal !== null ? getProductMargin({ harga: formHarga, hargaModal: formModal }) : null),
    [formHarga, formModal],
  )
  const parsedStok = Number(form.stok)
  const stockDelta = editingProduct && Number.isSafeInteger(parsedStok) ? parsedStok - editingProduct.stok : 0

  useEffect(() => {
    setPage(0)
    setSelectedIds([])
  }, [activeStore?.id])

  useEffect(() => {
    const pendingBarcode = sessionStorage.getItem('pendingBarcode')
    if (pendingBarcode) {
      sessionStorage.removeItem('pendingBarcode')
      setForm({ ...emptyForm, barcode: pendingBarcode })
      setEditingProduct(null)
      setFormOpen(true)
    }
  }, [])

  useEffect(() => {
    const key = searchParams.toString()
    if (!key || handledParams.current === key) return
    handledParams.current = key
    if (searchParams.get('stock') === 'low') setStockFilter('low')
    const qParam = searchParams.get('q')
    if (qParam) {
      setSearch(qParam)
      setPage(0)
    }
    const catParam = searchParams.get('category') as ProductCategoryId | null
    if (catParam && ALL_PRODUCT_CATEGORIES.some(c => c.id === catParam)) {
      setCategoryFilter(catParam)
      setPage(0)
    }
    if (searchParams.get('create') === '1') {
      const draftName = searchParams.get('name') ?? ''
      setEditingProduct(null)
      setScanSuggestion(null)
      setForm({ ...emptyForm, namaBarang: draftName })
      setFormOpen(true)
    }
  }, [searchParams])

  const openCreateForm = (draftName = '') => {
    setActionProduct(null)
    setEditingProduct(null)
    setScanSuggestion(null)
    setForm({ ...emptyForm, namaBarang: draftName })
    setFormOpen(true)
  }

  const openEditForm = (product: Product) => {
    setActionProduct(null)
    setDetailProduct(null)
    setEditingProduct(product)
    setScanSuggestion(null)
    setForm(productToForm(product))
    setFormOpen(true)
  }

  const openQuickStock = (product: Product) => {
    setActionProduct(null)
    setDetailProduct(null)
    setQuickStockProduct(product)
    setQuickStockQty(1)
    setQuickStockNote('')
  }

  const handleQuickStockSave = async () => {
    if (!quickStockProduct || quickStockSaving) return
    const qty = Math.max(1, Math.trunc(quickStockQty))
    setQuickStockSaving(true)
    try {
      await processTransaction({
        category: 'masuk',
        items: [{ product: quickStockProduct, quantity: qty }],
        note: quickStockNote.trim() || 'Restock cepat',
      })
      showToast(`+${qty} stok ditambahkan ke ${quickStockProduct.namaBarang}`, 'success')
      setQuickStockProduct(null)
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Gagal menambah stok cepat', 'error')
    } finally {
      setQuickStockSaving(false)
    }
  }

  const applyScanSuggestion = (value: string) => {
    const suggestion = lookupScannedProduct(value, products)
    setScanSuggestion(suggestion)
    setForm((current) => {
      const replaceKnownFields = suggestion.confidence === 'high' || suggestion.source === 'scan-text'
      const next: ProductFormState = {
        ...current,
        barcode: suggestion.barcode || current.barcode,
      }

      if (suggestion.namaBarang && (replaceKnownFields || !current.namaBarang.trim())) {
        next.namaBarang = suggestion.namaBarang
      }

      if (suggestion.brand && (replaceKnownFields || !current.brand.trim())) {
        next.brand = suggestion.brand
      }

      if (suggestion.harga !== null && (replaceKnownFields || !current.harga.trim())) {
        next.harga = String(suggestion.harga)
      }

      if (suggestion.stok !== null && (replaceKnownFields || !current.stok.trim() || current.stok === emptyForm.stok)) {
        next.stok = String(suggestion.stok)
      }

      return next
    })

    return suggestion
  }

  const closeScannerWithDraft = () => {
    setScannerOpen(false)
    showToast(
      scanSuggestion?.namaBarang || scanSuggestion?.brand
        ? 'Referensi scan masuk ke form'
        : 'Barcode masuk ke form',
      'info',
    )
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  const handleSelectAll = (checked: boolean) => {
    setSelectedIds(current => {
      const next = new Set(current)
      for (const product of filteredProducts) {
        if (checked) next.add(product.id)
        else next.delete(product.id)
      }
      return [...next]
    })
  }

  const handleDelete = async (product: Product) => {
    setActionProduct(null)
    const confirmed = window.confirm(`Hapus ${product.namaBarang}?`)
    if (!confirmed) {
      return
    }

    try {
      await deleteProduct(product.id)
      setSelectedIds((current) => current.filter((id) => id !== product.id))
      if (detailProduct?.id === product.id) setDetailProduct(null)
      showToast('Produk dihapus', 'success')
    } catch (e) { showToast(e instanceof Error ? e.message : 'Produk gagal dihapus', 'error') }
  }

  const validateForm = () => {
    if (!activeStore) {
      return 'Pilih toko terlebih dahulu'
    }

    if (!form.namaBarang.trim()) {
      return 'Nama barang wajib diisi'
    }

    if (!form.brand.trim()) {
      return 'Brand wajib diisi'
    }

    if (Number(cleanNumber(form.harga)) <= 0) {
      return 'Harga harus lebih dari 0'
    }

    if (form.hargaModal.trim() && Number(cleanNumber(form.hargaModal)) < 0) {
      return 'Harga modal tidak boleh negatif'
    }

    if (!Number.isSafeInteger(Number(form.stok)) || Number(form.stok) < 0) return 'Stok harus bilangan bulat minimal 0'

    if (!form.barcode.trim()) {
      return 'Barcode wajib diisi'
    }

    const duplicate = products.some(
      (product) => product.barcode === form.barcode.trim() && product.id !== editingProduct?.id,
    )
    if (duplicate) {
      return 'Barcode sudah terdaftar'
    }

    return ''
  }

  const handleSave = async () => {
    if (saving) return
    const validation = validateForm()
    if (validation) {
      showToast(validation, 'error')
      return
    }

    setSaving(true)
    try {
      const cleanedCost = cleanNumber(form.hargaModal)
      const payload: ProductInput = {
        namaBarang: form.namaBarang.trim(),
        brand: form.brand.trim(),
        harga: Number(cleanNumber(form.harga)),
        hargaModal: canManageCost ? (cleanedCost ? Number(cleanedCost) : null) : editingProduct?.hargaModal ?? null,
        stok: Math.max(Number(cleanNumber(form.stok)), 0),
        barcode: form.barcode.trim(),
        storeId: activeStore?.id ?? '',
      }

      if (editingProduct) {
        await updateProduct(editingProduct.id, payload, editingProduct.stok)
        showToast('Produk diperbarui', 'success')
      } else {
        await addProduct(payload)
        showToast('Produk baru disimpan', 'success')
      }

      setFormOpen(false)
    } catch (e) { showToast(e instanceof Error ? e.message : 'Produk gagal disimpan', 'error') } finally { setSaving(false) }
  }

  const openBarcodePreview = () => {
    if (!selectedProducts.length) {
      showToast('Pilih minimal satu produk', 'error')
      return
    }

    setBarcodeOpen(true)
  }

  const handleDownloadBarcodePng = () => {
    try {
      downloadBarcodePng(selectedProducts)
      showToast(selectedProducts.length > 1 ? 'Sheet barcode PNG disimpan' : 'Barcode PNG disimpan', 'success')
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Barcode PNG gagal disimpan', 'error')
    }
  }

  const handleDownloadBarcodePdf = async () => {
    try {
      await downloadBarcodePdf(selectedProducts)
      showToast('Barcode PDF disimpan', 'success')
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Barcode PDF gagal disimpan', 'error')
    }
  }

  if (error) {
    return <ErrorState message={error} onRetry={() => void refresh()} />
  }

  return (
    <div className="products-page space-y-5">
      <div className="mobile-products-intro lg:hidden">
        <div className="mobile-page-heading">
          <div>
            <h1>Data barang</h1>
            <p>Tambah stok cepat, pencarian pintar toleran typo &amp; 12 kategori.</p>
          </div>
          <button type="button" aria-label="Tambah barang" onClick={() => openCreateForm()}><Plus size={20} /></button>
        </div>

        {/* Sticky Smart Search + Scroll-Snap Filters */}
        <div className="sticky-subbar space-y-2.5">
          <div className="mobile-search">
            <Search size={18} />
            <input
              aria-label="Cari barang"
              value={search}
              onChange={event => { setSearch(event.target.value); setPage(0) }}
              placeholder="Cari pintar (toleran typo, merek, barcode)"
            />
            {search && (
              <button type="button" aria-label="Bersihkan pencarian" onClick={() => { setSearch(''); setPage(0) }}>
                <X size={16} />
              </button>
            )}
            <button type="button" aria-label="Buka scanner" onClick={() => setScannerOpen(true)}><ScanLine size={18} /></button>
          </div>

          {liveSuggestions.length > 0 && (
            <div className="scroll-snap-row flex items-center gap-1.5" data-no-page-swipe="true" aria-label="Saran pencarian langsung">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--mobile-primary)]">
                <Sparkles className="size-3" /> Saran:
              </span>
              {liveSuggestions.map(item => (
                <button
                  key={item}
                  type="button"
                  onClick={() => { setSearch(item); setPage(0) }}
                  className="scroll-snap-item shrink-0 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--mobile-text)]"
                >
                  {item}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="mobile-filter-row scroll-snap-row !mt-0 flex-1" role="group" aria-label="Filter stok" data-no-page-swipe="true">
              {([['all', 'Semua'], ['low', 'Stok rendah'], ['empty', 'Habis']] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={stockFilter === value}
                  className={cn('scroll-snap-item shrink-0', stockFilter === value && 'selected')}
                  onClick={() => { setStockFilter(value); setPage(0) }}
                >
                  {label}
                </button>
              ))}
            </div>
            <label className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--mobile-text)]">
              <SlidersHorizontal className="size-3.5 text-[var(--mobile-primary)]" />
              <select
                aria-label="Urutkan produk"
                value={sort}
                onChange={(event) => { setSort(event.target.value as ProductSort); setPage(0) }}
                className="bg-transparent text-xs font-semibold outline-none"
              >
                {(Object.entries(productSortLabels) as [ProductSort, string][]).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
          </div>

          {activeCategoryTabs.length > 1 && (
            <div className="scroll-snap-row flex items-center gap-1.5 pb-0.5" data-no-page-swipe="true" aria-label="Filter kategori sparepart">
              <button
                type="button"
                onClick={() => { setCategoryFilter('all'); setPage(0) }}
                className={cn(
                  'scroll-snap-item shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition',
                  categoryFilter === 'all'
                    ? 'border-[var(--mobile-primary)] bg-[var(--mobile-primary)] text-white'
                    : 'border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-muted)]',
                )}
              >
                Semua kategori
              </button>
              {activeCategoryTabs.map(cat => {
                const Icon = cat.Icon
                const active = categoryFilter === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => { setCategoryFilter(active ? 'all' : cat.id); setPage(0) }}
                    className={cn(
                      'scroll-snap-item inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition',
                      active
                        ? 'border-[var(--mobile-primary)] bg-[var(--mobile-primary)] text-white'
                        : 'border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)]',
                    )}
                  >
                    <Icon className="size-3.5" />
                    <span>{cat.label}</span>
                    <span className={cn('font-mono text-[10px]', active ? 'text-blue-100' : 'text-[var(--mobile-muted)]')}>
                      {categoryCounts.get(cat.id) ?? 0}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="mobile-results-row mt-2">
          <span className="inline-flex items-center gap-1.5">
            {filteredProducts.length} dari {products.length} produk
            {searchState.hasFuzzy && (
              <span className="rounded-full bg-blue-500/12 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-300">
                Toleran typo
              </span>
            )}
          </span>
          <div className="flex items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="!text-xs !font-medium !text-[var(--mobile-muted)]"
              >
                Batal pilih
              </button>
            )}
            <button type="button" onClick={openBarcodePreview}>
              <Barcode size={15} /> Barcode {selectedIds.length > 0 ? `(${selectedIds.length})` : ''}
            </button>
          </div>
        </div>
      </div>

      {/* Desktop Header */}
      <div className="hidden flex-col gap-4 lg:flex lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm text-blue-400">Inventory CRUD · V3.1</p>
          <h1 className="mt-1 text-3xl font-bold text-white lg:text-4xl">Stok Data Barang</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={openBarcodePreview} className="border-white/12 bg-white/[0.07] text-white">
            <Barcode className="size-4" />
            Generate Barcode
          </Button>
          <Button type="button" onClick={() => openCreateForm()} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
            <Plus className="size-4" />
            Tambah Barang
          </Button>
        </div>
      </div>

      <GlassPanel className="hidden space-y-3 p-4 lg:block" glow="cyan">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_220px_auto] lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/42" />
            <Input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(0) }}
              placeholder="Cari nama barang, brand, barcode"
              className="h-11 border-white/12 bg-white/[0.07] pl-10 text-white placeholder:text-white/38"
            />
          </div>
          <Select value={sort} onValueChange={(value) => { setSort(value as ProductSort); setPage(0) }}>
            <SelectTrigger aria-label="Urutkan data barang" className="h-11 w-full border-white/12 bg-white/[0.07] text-white">
              <span className="flex min-w-0 items-center gap-2">
                <SlidersHorizontal className="size-4 text-blue-400" />
                <SelectValue placeholder="Urutkan" />
              </span>
            </SelectTrigger>
            <SelectContent align="end">
              {(Object.entries(productSortLabels) as [ProductSort, string][]).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2 text-sm text-white/56">
            <Badge className="bg-emerald-400/18 text-emerald-200">{formatNumber(products.length)} produk</Badge>
            <Badge className="bg-blue-400/18 text-blue-200">{formatNumber(selectedIds.length)} dipilih</Badge>
          </div>
        </div>
        {liveSuggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-300">
              <Sparkles className="size-3.5" /> Saran:
            </span>
            {liveSuggestions.map(item => (
              <button
                key={item}
                type="button"
                onClick={() => { setSearch(item); setPage(0) }}
                className="rounded-full border border-white/12 bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/85 transition hover:border-blue-400/50 hover:bg-blue-500/15"
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </GlassPanel>

      <GlassPanel className="product-list-panel overflow-hidden p-0" glow="emerald">
        {loading && !productsReady ? (
          <div className="p-5">
            <TableSkeleton />
          </div>
        ) : filteredProducts.length ? (
          <>
            {/* Desktop Table */}
            <div className="hidden max-h-[560px] overflow-auto lg:block">
              <Table className="text-xs">
                <TableHeader className="sticky top-0 z-10 bg-[#131c31]/95 backdrop-blur">
                  <TableRow className="h-9 border-white/10 hover:bg-transparent">
                    <TableHead className="w-10 px-3 py-2">
                      <Checkbox
                        checked={filteredProducts.length > 0 && filteredProducts.every(product => selectedIdSet.has(product.id))}
                        onCheckedChange={(checked) => handleSelectAll(Boolean(checked))}
                        aria-label="Pilih semua produk"
                      />
                    </TableHead>
                    <TableHead className="px-3 py-2 text-white/62">ID</TableHead>
                    <TableHead className="px-3 py-2 text-white/62">Nama Barang</TableHead>
                    <TableHead className="px-3 py-2 text-white/62">Brand</TableHead>
                    <TableHead className="px-3 py-2 text-white/62">Harga Jual</TableHead>
                    {canManageCost && <TableHead className="px-3 py-2 text-white/62">Modal / Profit</TableHead>}
                    <TableHead className="px-3 py-2 text-white/62">Stok</TableHead>
                    <TableHead className="px-3 py-2 text-right text-white/62">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleProducts.map((product, index) => {
                    const margin = canManageCost ? getProductMargin(product) : null
                    return (
                      <TableRow
                        key={product.id}
                        className="h-15 border-white/10 transition hover:bg-blue-400/[0.06]"
                      >
                        <TableCell className="px-3 py-2">
                          <Checkbox
                            checked={selectedIdSet.has(product.id)}
                            onCheckedChange={() => toggleSelect(product.id)}
                            aria-label={`Pilih ${product.namaBarang}`}
                          />
                        </TableCell>
                        <TableCell className="px-3 py-2 font-mono text-white/58">{visiblePage * PRODUCTS_PER_PAGE + index + 1}</TableCell>
                        <TableCell className="px-3 py-2">
                          <div className="flex items-center gap-2.5">
                            <ProductCategoryBadge namaBarang={product.namaBarang} brand={product.brand} size="sm" />
                            <div>
                              <p className="text-sm font-semibold leading-tight text-white">{product.namaBarang}</p>
                              <p className="font-mono text-xs text-white/46">{product.barcode}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-3 py-2 text-white/72">{product.brand}</TableCell>
                        <TableCell className="px-3 py-2">
                          <p className="font-mono text-sm font-semibold text-white">{formatCurrency(product.harga)}</p>
                        </TableCell>
                        {canManageCost && (
                          <TableCell className="px-3 py-2">
                            {margin ? (
                              <div>
                                <p className="font-mono text-xs text-white/70">Modal {formatCurrency(margin.cost)}</p>
                                <p className="font-mono text-xs font-semibold text-emerald-400">
                                  {margin.profit >= 0 ? '+' : ''}{formatCurrency(margin.profit)} ({margin.marginPct.toFixed(0)}%)
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-white/40">Opsional</span>
                            )}
                          </TableCell>
                        )}
                        <TableCell className="px-3 py-2">
                          <Badge className={product.stok === 0 ? 'bg-rose-400/18 text-rose-200' : product.stok <= 5 ? 'bg-amber-400/18 text-amber-200' : 'bg-emerald-400/16 text-emerald-200'}>
                            {product.stok}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              aria-label={`Tambah stok cepat ${product.namaBarang}`}
                              onClick={() => openQuickStock(product)}
                              className="h-8 rounded-xl bg-emerald-500/18 px-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/28"
                            >
                              <Plus className="size-3.5" /> Stok
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Detail ${product.namaBarang}`}
                              onClick={() => setDetailProduct(product)}
                              className="rounded-xl border-blue-400/25 bg-blue-500/12 text-blue-200 hover:bg-blue-500/22"
                            >
                              <Eye className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Edit ${product.namaBarang}`}
                              onClick={() => openEditForm(product)}
                              className="rounded-xl border-amber-400/25 bg-amber-500/12 text-amber-200 hover:bg-amber-500/22"
                            >
                              <Edit3 className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Barcode ${product.namaBarang}`}
                              onClick={() => { setSelectedIds([product.id]); setBarcodeOpen(true) }}
                              className="rounded-xl border-cyan-400/25 bg-cyan-500/12 text-cyan-200 hover:bg-cyan-500/22"
                            >
                              <Barcode className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Hapus ${product.namaBarang}`}
                              onClick={() => void handleDelete(product)}
                              className="rounded-xl border-rose-400/25 bg-rose-500/12 text-rose-300 hover:bg-rose-500/22"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Product Cards with Quick Stock Add + Modern Action Triggers */}
            <div className="mobile-product-list space-y-3 p-0 lg:hidden">
              {visibleProducts.map((product) => {
                const category = getProductCategoryMeta(product.namaBarang, product.brand)
                const margin = canManageCost ? getProductMargin(product) : null
                const stockRatio = Math.min(100, Math.max(product.stok > 0 ? 12 : 4, Math.round((product.stok / 25) * 100)))
                const stockTone = product.stok === 0 ? 'empty' : product.stok <= 5 ? 'low' : 'safe'

                return (
                  <div key={product.id} className="mobile-product-card">
                    <div className="product-head">
                      <button
                        type="button"
                        onClick={() => setDetailProduct(product)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <ProductCategoryBadge namaBarang={product.namaBarang} brand={product.brand} size="md" />
                        <div className="min-w-0 flex-1">
                          <strong>{product.namaBarang}</strong>
                          <small>{product.brand} · {category.label} · {product.barcode}</small>
                        </div>
                      </button>
                      <Checkbox
                        aria-label={`Pilih ${product.namaBarang} untuk barcode`}
                        checked={selectedIdSet.has(product.id)}
                        onCheckedChange={() => toggleSelect(product.id)}
                      />
                    </div>

                    <div className="product-facts">
                      <div>
                        <strong>{formatCurrency(product.harga)}</strong>
                        {margin && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="text-[var(--mobile-muted)]">Modal {formatCurrency(margin.cost)}</span>
                            <span className="rounded-md bg-emerald-500/12 px-1.5 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                              {margin.profit >= 0 ? '+' : ''}{formatCurrency(margin.profit)} ({margin.marginPct.toFixed(0)}%)
                            </span>
                          </div>
                        )}
                      </div>
                      <span className={`stock-pill ${stockTone}`}>
                        {product.stok === 0 ? 'Habis' : product.stok <= 5 ? 'Menipis' : 'Aman'} · {product.stok}
                      </span>
                    </div>

                    <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--mobile-elevated)]" aria-hidden="true">
                      <div
                        className={
                          stockTone === 'empty'
                            ? 'h-full rounded-full bg-rose-500'
                            : stockTone === 'low'
                              ? 'h-full rounded-full bg-amber-500'
                              : 'h-full rounded-full bg-emerald-500'
                        }
                        style={{ width: `${stockRatio}%` }}
                      />
                    </div>

                    {/* Modern Action Bar: Quick Stock Add + Outgoing + Modern Kelola Pill */}
                    <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
                      <button
                        type="button"
                        aria-label={`Tambah stok cepat ${product.namaBarang}`}
                        onClick={() => openQuickStock(product)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/12 px-3 text-xs font-bold text-emerald-700 transition active:scale-[0.98] dark:text-emerald-300"
                      >
                        <PackagePlus size={16} /> + Stok
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate(`${routes.history}?action=keluar&product=${encodeURIComponent(product.id)}`)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3 text-xs font-bold text-[var(--mobile-text)] transition active:scale-[0.98]"
                      >
                        <PackageMinus size={16} /> Keluar
                      </button>
                      <button
                        type="button"
                        aria-label={`Aksi lainnya untuk ${product.namaBarang}`}
                        onClick={() => setActionProduct(product)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-blue-500/30 bg-blue-500/12 px-3.5 text-xs font-bold text-blue-600 transition active:scale-[0.98] dark:text-blue-300"
                      >
                        <SlidersHorizontal size={15} /> Kelola
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>

            {filteredProducts.length > PRODUCTS_PER_PAGE && (
              <div className="flex flex-wrap items-center justify-start gap-6 border-t border-white/10 px-4 py-3 text-sm text-white/60">
                <span>{visiblePage * PRODUCTS_PER_PAGE + 1}-{Math.min((visiblePage + 1) * PRODUCTS_PER_PAGE, filteredProducts.length)} dari {formatNumber(filteredProducts.length)} produk</span>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="icon" aria-label="Halaman sebelumnya" title="Halaman sebelumnya" disabled={visiblePage === 0} onClick={() => setPage(visiblePage - 1)}><ChevronLeft className="size-4" /></Button>
                  <span className="min-w-14 text-center font-semibold">{visiblePage + 1}/{lastPage + 1}</span>
                  <Button type="button" variant="outline" size="icon" aria-label="Halaman berikutnya" title="Halaman berikutnya" disabled={visiblePage === lastPage} onClick={() => setPage(visiblePage + 1)}><ChevronRight className="size-4" /></Button>
                </div>
              </div>
            )}
          </>
        ) : (
          /* Useful Smart Empty State */
          <div className="p-5">
            <EmptyState
              title="Produk tidak ditemukan"
              description={
                search.trim()
                  ? `Tidak ada hasil untuk “${search.trim()}”. Coba saran ejaan terdekat, reset filter, atau langsung tambahkan barang baru.`
                  : 'Tambahkan produk baru atau ubah filter stok/kategori.'
              }
              action={
                <div className="flex flex-col items-center gap-3">
                  {didYouMean.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-2">
                      <span className="self-center text-xs text-white/60">Maksud Anda:</span>
                      {didYouMean.map(term => (
                        <button
                          key={term}
                          type="button"
                          onClick={() => { setSearch(term); setPage(0) }}
                          className="rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1 text-xs font-bold text-blue-300"
                        >
                          {term}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button type="button" onClick={() => openCreateForm(search.trim())} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
                      <Plus className="size-4" />
                      {search.trim() ? `Tambah “${search.trim().slice(0, 22)}”` : 'Tambah Barang'}
                    </Button>
                    {(search || stockFilter !== 'all' || categoryFilter !== 'all') && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setSearch('')
                          setStockFilter('all')
                          setCategoryFilter('all')
                          setPage(0)
                        }}
                      >
                        Reset filter
                      </Button>
                    )}
                  </div>
                </div>
              }
            />
          </div>
        )}
      </GlassPanel>

      {/* Modern Action Sheet (Detail, Edit, Barcode, Hapus) */}
      <Dialog open={Boolean(actionProduct)} onOpenChange={(open) => { if (!open) setActionProduct(null) }}>
        <DialogContent className="border-white/12 bg-[#131c31] text-white sm:max-w-md max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
          <BottomSheetDragHandle onDismiss={() => setActionProduct(null)} />
          {actionProduct && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <ProductCategoryBadge namaBarang={actionProduct.namaBarang} brand={actionProduct.brand} size="md" />
                  <div className="min-w-0 text-left">
                    <DialogTitle className="truncate text-white">{actionProduct.namaBarang}</DialogTitle>
                    <DialogDescription className="truncate">
                      {actionProduct.brand} · {formatCurrency(actionProduct.harga)} · Stok {actionProduct.stok}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div role="menu" aria-label={`Menu aksi ${actionProduct.namaBarang}`} className="grid grid-cols-2 gap-2.5 py-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const target = actionProduct
                    setActionProduct(null)
                    setDetailProduct(target)
                  }}
                  className="flex flex-col items-start gap-2 rounded-2xl border border-blue-500/25 bg-blue-500/10 p-3.5 text-left transition active:scale-[0.98]"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-blue-600 text-white">
                    <Eye className="size-5" />
                  </span>
                  <span>
                    <strong className="block text-sm font-bold text-[var(--mobile-text)]">Detail barang</strong>
                    <small className="block text-xs text-[var(--mobile-muted)]">Info stok &amp; profit</small>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openEditForm(actionProduct)}
                  className="flex flex-col items-start gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-left transition active:scale-[0.98]"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
                    <Edit3 className="size-5" />
                  </span>
                  <span>
                    <strong className="block text-sm font-bold text-[var(--mobile-text)]">Edit barang</strong>
                    <small className="block text-xs text-[var(--mobile-muted)]">Ubah harga &amp; data</small>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const id = actionProduct.id
                    setActionProduct(null)
                    setSelectedIds([id])
                    setBarcodeOpen(true)
                  }}
                  className="flex flex-col items-start gap-2 rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-3.5 text-left transition active:scale-[0.98]"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-cyan-600 text-white">
                    <Barcode className="size-5" />
                  </span>
                  <span>
                    <strong className="block text-sm font-bold text-[var(--mobile-text)]">Barcode</strong>
                    <small className="block text-xs text-[var(--mobile-muted)]">Cetak PNG / PDF</small>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleDelete(actionProduct)}
                  className="flex flex-col items-start gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 p-3.5 text-left transition active:scale-[0.98]"
                >
                  <span className="flex size-10 items-center justify-center rounded-xl bg-rose-600 text-white">
                    <Trash2 className="size-5" />
                  </span>
                  <span>
                    <strong className="block text-sm font-bold text-rose-700 dark:text-rose-300">Hapus barang</strong>
                    <small className="block text-xs text-[var(--mobile-muted)]">Hapus dari toko</small>
                  </span>
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Quick Stock Add Bottom Sheet (+ Stok tanpa Edit!) */}
      <Dialog open={Boolean(quickStockProduct)} onOpenChange={(open) => { if (!open && !quickStockSaving) setQuickStockProduct(null) }}>
        <DialogContent
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="border-white/12 bg-[#131c31] text-white sm:max-w-md max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl"
        >
          <BottomSheetDragHandle onDismiss={() => { if (!quickStockSaving) setQuickStockProduct(null) }} />
          {quickStockProduct && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-3">
                  <ProductCategoryBadge namaBarang={quickStockProduct.namaBarang} brand={quickStockProduct.brand} size="md" />
                  <div className="min-w-0 text-left">
                    <DialogTitle className="truncate text-white">Tambah Stok Cepat</DialogTitle>
                    <DialogDescription className="truncate">
                      {quickStockProduct.namaBarang} · {quickStockProduct.brand}
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-4 py-1">
                {/* Stepper */}
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-3">
                  <button
                    type="button"
                    aria-label="Kurangi jumlah tambah stok"
                    onClick={() => setQuickStockQty(curr => Math.max(1, curr - 1))}
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)] active:scale-95"
                  >
                    <Minus className="size-5" />
                  </button>
                  <div className="flex-1 text-center">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--mobile-muted)]">Jumlah Masuk</span>
                    <input
                      aria-label="Jumlah tambah stok cepat"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      value={quickStockQty}
                      onChange={(event) => setQuickStockQty(Math.max(1, Number(cleanNumber(event.target.value)) || 1))}
                      className="mt-0.5 w-full border-0 bg-transparent text-center font-mono text-3xl font-extrabold text-[var(--mobile-text)] outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="Tambah jumlah tambah stok"
                    onClick={() => setQuickStockQty(curr => curr + 1)}
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white active:scale-95"
                  >
                    <Plus className="size-5" />
                  </button>
                </div>

                {/* Preset Quick Chips (Scroll Snap) */}
                <div className="scroll-snap-row flex items-center gap-2" data-no-page-swipe="true">
                  {QUICK_STOCK_PRESETS.map(preset => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setQuickStockQty(curr => curr + preset)}
                      className="scroll-snap-item min-h-10 shrink-0 rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-3.5 py-1.5 font-mono text-xs font-bold text-emerald-700 transition active:scale-95 dark:text-emerald-300"
                    >
                      +{preset}
                    </button>
                  ))}
                </div>

                {/* Live Stock Preview */}
                <div className="flex items-center justify-between rounded-2xl border border-blue-500/25 bg-blue-500/10 px-4 py-3 text-xs">
                  <span>Stok sekarang <strong className="font-mono">{quickStockProduct.stok}</strong></span>
                  <ArrowRight className="size-4 text-blue-500" />
                  <span>Setelah ditambah <strong className="font-mono text-sm text-emerald-600 dark:text-emerald-300">{quickStockProduct.stok + quickStockQty} (+{quickStockQty})</strong></span>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="quickStockNote">Catatan (opsional)</Label>
                  <Input
                    id="quickStockNote"
                    value={quickStockNote}
                    onChange={(event) => setQuickStockNote(event.target.value)}
                    placeholder="Contoh: Restock dari supplier"
                    className="h-11"
                  />
                </div>
              </div>

              <DialogFooter className="gap-2 sm:grid sm:grid-cols-2">
                <Button type="button" variant="outline" disabled={quickStockSaving} onClick={() => setQuickStockProduct(null)}>
                  Batal
                </Button>
                <Button
                  type="button"
                  disabled={quickStockSaving}
                  onClick={() => void handleQuickStockSave()}
                  className="v3-btn-primary bg-emerald-600 text-white hover:bg-emerald-500"
                >
                  <PackagePlus className="size-4" />
                  {quickStockSaving ? 'Menyimpan...' : `Tambah +${quickStockQty} Stok`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Detail Barang Sheet (includes internal Harga Modal & Profit Margin) */}
      <Dialog open={Boolean(detailProduct)} onOpenChange={(open) => { if (!open) setDetailProduct(null) }}>
        <DialogContent className="border-white/12 bg-[#131c31] text-white sm:max-w-md max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
          <BottomSheetDragHandle onDismiss={() => setDetailProduct(null)} />
          {detailProduct && (() => {
            const cat = getProductCategoryMeta(detailProduct.namaBarang, detailProduct.brand)
            const margin = canManageCost ? getProductMargin(detailProduct) : null
            return (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <ProductCategoryBadge namaBarang={detailProduct.namaBarang} brand={detailProduct.brand} size="lg" />
                    <div className="min-w-0 text-left">
                      <DialogTitle className="truncate text-white">{detailProduct.namaBarang}</DialogTitle>
                      <DialogDescription className="truncate">
                        {detailProduct.brand} · {cat.label}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-3.5">
                    <span className="block text-xs opacity-70">Harga Jual</span>
                    <strong className="mt-1 block font-mono text-base font-bold">{formatCurrency(detailProduct.harga)}</strong>
                  </div>
                  <div className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-3.5">
                    <span className="block text-xs opacity-70">Stok Tersedia</span>
                    <strong className="mt-1 block font-mono text-base font-bold">{formatNumber(detailProduct.stok)} unit</strong>
                  </div>
                </div>

                {canManageCost && (
                  <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-1.5"><Lock className="size-3.5" /> Harga Modal &amp; Profit (Pribadi)</span>
                      {margin && <span>Margin {margin.marginPct.toFixed(1)}%</span>}
                    </div>
                    {margin ? (
                      <div className="mt-2.5 grid grid-cols-2 gap-3 text-sm">
                        <div>
                          <span className="block text-xs opacity-70">Harga Modal</span>
                          <strong className="font-mono font-bold">{formatCurrency(margin.cost)}</strong>
                        </div>
                        <div>
                          <span className="block text-xs opacity-70">Profit / unit</span>
                          <strong className="font-mono font-bold text-emerald-600 dark:text-emerald-300">
                            {margin.profit >= 0 ? '+' : ''}{formatCurrency(margin.profit)}
                          </strong>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs opacity-75">Harga modal belum diisi (opsional). Ketuk Edit untuk menambahkan agar profit terhitung otomatis.</p>
                    )}
                    <p className="mt-2 text-[11px] opacity-65">Hanya tampil untuk pengelola — tidak pernah ditampilkan di transaksi maupun dicetak ke resi.</p>
                  </div>
                )}

                <div className="flex items-center justify-between rounded-xl border border-[var(--mobile-border)] px-3.5 py-2.5 text-xs">
                  <span className="opacity-70">Barcode</span>
                  <span className="font-mono font-semibold">{detailProduct.barcode}</span>
                </div>

                <DialogFooter className="gap-2 sm:grid sm:grid-cols-2">
                  <Button type="button" variant="outline" onClick={() => openEditForm(detailProduct)}>
                    <Edit3 className="size-4" /> Edit Barang
                  </Button>
                  <Button type="button" onClick={() => openQuickStock(detailProduct)} className="v3-btn-primary bg-emerald-600 text-white hover:bg-emerald-500">
                    <PackagePlus className="size-4" /> + Stok Cepat
                  </Button>
                </DialogFooter>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>

      {/* Redesigned 3-Zone Edit / Tambah Barang Bottom Sheet (Sticky Header & Sticky Footer) */}
      <Dialog open={formOpen} onOpenChange={(next) => { setFormOpen(next); if (!next) setFocusedField(null) }}>
        <DialogContent
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden border-white/12 bg-[#131c31]/98 p-0 text-white shadow-2xl sm:max-w-2xl max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl"
        >
          <BottomSheetDragHandle onDismiss={() => setFormOpen(false)} />

          {/* Sticky Header with Live Category Badge */}
          <DialogHeader className="shrink-0 border-b border-[var(--mobile-border)] px-5 pb-3.5 pt-2 text-left sm:pt-5">
            <div className="flex items-center gap-3 pr-8">
              <ProductCategoryBadge namaBarang={form.namaBarang} brand={form.brand} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="text-white">{editingProduct ? 'Edit Barang' : 'Tambah Barang'}</DialogTitle>
                  <span className="rounded-full bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-bold text-blue-600 dark:text-blue-300">
                    {formCategoryMeta.label}
                  </span>
                </div>
                <DialogDescription className="mt-0.5 text-xs text-white/58">
                  Kategori terdeteksi otomatis · Harga modal bersifat pribadi (tidak tercetak di resi).
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Scrollable Form Body */}
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            {/* Smart Autocomplete Nama Barang */}
            <div className="relative space-y-1.5">
              <Label htmlFor="namaBarang">Nama Barang</Label>
              <Input
                id="namaBarang"
                autoComplete="off"
                placeholder="Contoh: Kapasitor 4uF, Adaptor DC 12V 2A"
                value={form.namaBarang}
                onFocus={() => setFocusedField('name')}
                onBlur={() => window.setTimeout(() => setFocusedField(curr => (curr === 'name' ? null : curr)), 160)}
                onChange={(event) => setForm((current) => ({ ...current, namaBarang: event.target.value }))}
                className="h-11 border-white/12 bg-white/8 text-white"
              />
              {focusedField === 'name' && nameSuggestions.length > 0 && (
                <div className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-1.5 shadow-lg">
                  <p className="px-2.5 py-1 text-[11px] font-semibold text-[var(--mobile-muted)]">Saran nama barang</p>
                  {nameSuggestions.map(name => (
                    <button
                      key={name}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setForm(current => ({ ...current, namaBarang: name }))
                        setFocusedField(null)
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--mobile-text)] hover:bg-[var(--mobile-elevated)]"
                    >
                      <Sparkles className="size-3.5 shrink-0 text-[var(--mobile-primary)]" />
                      <span className="truncate">{name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Smart Autocomplete Brand + Quick Brand Chips */}
            <div className="space-y-1.5">
              <Label htmlFor="brand">Brand</Label>
              <Input
                id="brand"
                autoComplete="off"
                placeholder="Contoh: Philips, Miyako, Klop, Tanpa Merk"
                value={form.brand}
                onFocus={() => setFocusedField('brand')}
                onBlur={() => window.setTimeout(() => setFocusedField(curr => (curr === 'brand' ? null : curr)), 160)}
                onChange={(event) => setForm((current) => ({ ...current, brand: event.target.value }))}
                className="h-11 border-white/12 bg-white/8 text-white"
              />
              {focusedField === 'brand' && brandSuggestions.length > 0 ? (
                <div className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-1.5 shadow-lg">
                  {brandSuggestions.map(brand => (
                    <button
                      key={brand}
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setForm(current => ({ ...current, brand }))
                        setFocusedField(null)
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-[var(--mobile-text)] hover:bg-[var(--mobile-elevated)]"
                    >
                      <Sparkles className="size-3.5 shrink-0 text-[var(--mobile-primary)]" />
                      <span className="truncate">{brand}</span>
                    </button>
                  ))}
                </div>
              ) : popularBrandChips.length > 0 ? (
                <div className="scroll-snap-row flex items-center gap-1.5 pt-0.5" data-no-page-swipe="true">
                  {popularBrandChips.map(brand => (
                    <button
                      key={brand}
                      type="button"
                      onClick={() => setForm(current => ({ ...current, brand }))}
                      className={cn(
                        'scroll-snap-item shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                        form.brand.trim().toLowerCase() === brand.toLowerCase()
                          ? 'border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-300'
                          : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-muted)]',
                      )}
                    >
                      {brand}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {/* Side-by-Side 2-Column Price Grid (Harga Jual + Harga Modal Opsional) */}
            <div className={cn('grid gap-3', canManageCost ? 'grid-cols-2' : 'grid-cols-1')}>
              <div className="space-y-1.5">
                <Label htmlFor="harga">Harga</Label>
                <Input
                  id="harga"
                  inputMode="numeric"
                  placeholder="Harga jual"
                  value={form.harga ? formatNumber(Number(cleanNumber(form.harga))) : ''}
                  onChange={(event) => setForm((current) => ({ ...current, harga: cleanNumber(event.target.value) }))}
                  className="h-11 border-white/12 bg-white/8 font-mono text-white"
                />
              </div>
              {canManageCost && (
                <div className="space-y-1.5">
                  <Label htmlFor="hargaModal" className="flex items-center gap-1">
                    <span className="truncate">Harga Modal (Opsional)</span>
                    <Lock className="size-3 shrink-0 text-emerald-400" aria-hidden="true" />
                  </Label>
                  <Input
                    id="hargaModal"
                    inputMode="numeric"
                    placeholder="Opsional"
                    value={form.hargaModal ? formatNumber(Number(cleanNumber(form.hargaModal))) : ''}
                    onChange={(event) => setForm((current) => ({ ...current, hargaModal: cleanNumber(event.target.value) }))}
                    className="h-11 border-white/12 bg-white/8 font-mono text-white"
                  />
                </div>
              )}
            </div>

            {canManageCost && (
              formMargin ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-300">
                    <TrendingUp className="size-4" />
                    Estimasi profit / unit (pribadi)
                  </span>
                  <strong className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-200">
                    {formMargin.profit >= 0 ? '+' : ''}{formatCurrency(formMargin.profit)} ({formMargin.marginPct.toFixed(1)}%)
                  </strong>
                </div>
              ) : (
                <p className="text-[11px] opacity-65">Harga modal bersifat pribadi — hanya untuk hitung profit internal, tidak tampil di transaksi/resi.</p>
              )
            )}

            {/* Smart Stock Stepper */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="stok">Stok</Label>
                <div className="flex items-center gap-1.5">
                  {[1, 5, 10].map(step => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => setForm(curr => ({ ...curr, stok: String(Math.max(0, (Number(curr.stok) || 0) + step)) }))}
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                    >
                      +{step}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Kurangi stok"
                  onClick={() => setForm(curr => ({ ...curr, stok: String(Math.max(0, (Number(curr.stok) || 0) - 1)) }))}
                  className="size-11 shrink-0 rounded-xl"
                >
                  <Minus className="size-4" />
                </Button>
                <Input
                  id="stok"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={form.stok}
                  onChange={(event) => setForm((current) => ({ ...current, stok: event.target.value }))}
                  className="h-11 border-white/12 bg-white/8 text-center font-mono text-base font-bold text-white"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Tambah stok"
                  onClick={() => setForm(curr => ({ ...curr, stok: String(Math.max(0, (Number(curr.stok) || 0) + 1)) }))}
                  className="size-11 shrink-0 rounded-xl"
                >
                  <Plus className="size-4" />
                </Button>
              </div>
              {editingProduct && stockDelta !== 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-blue-400/25 bg-blue-500/10 px-3 py-1.5 text-xs font-medium">
                  <span>Sekarang {editingProduct.stok}</span>
                  <ArrowRight className="size-3.5" />
                  <strong>Setelah disimpan {parsedStok} ({stockDelta > 0 ? `+${stockDelta}` : stockDelta})</strong>
                </div>
              )}
            </div>

            {/* Smart Barcode Row (Scan + Auto-Generate) */}
            <div className="space-y-1.5">
              <Label htmlFor="barcode">Barcode</Label>
              <div className="flex gap-2">
                <Input
                  id="barcode"
                  placeholder="Scan atau buat kode otomatis"
                  value={form.barcode}
                  onChange={(event) => {
                    setScanSuggestion(null)
                    setForm((current) => ({ ...current, barcode: event.target.value }))
                  }}
                  className="h-11 border-white/12 bg-white/8 font-mono text-white"
                />
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Buat barcode otomatis"
                  title="Buat kode otomatis"
                  onClick={() => setForm(curr => ({ ...curr, barcode: generateUniqueBarcode(products) }))}
                  className="h-11 shrink-0 border-white/12 bg-white/8 px-3"
                >
                  <Wand2 className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  aria-label="Scan Barcode"
                  onClick={() => setScannerOpen(true)}
                  className="h-11 shrink-0 border-white/12 bg-white/8 px-3"
                >
                  <ScanLine className="size-4" />
                </Button>
              </div>
            </div>

            {scanSuggestion ? (
              <div className="space-y-3 rounded-xl border border-blue-300/25 bg-blue-500/10 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <Barcode className="size-4 text-blue-400" />
                    Referensi scan
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge className="bg-blue-400/20 text-blue-200">{scanSourceLabels[scanSuggestion.source]}</Badge>
                    <Badge className="bg-emerald-400/20 text-emerald-200">{scanConfidenceLabels[scanSuggestion.confidence]}</Badge>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <p><span className="opacity-65">Nama</span><br /><span className="font-medium">{scanSuggestion.namaBarang || '-'}</span></p>
                  <p><span className="opacity-65">Brand</span><br /><span className="font-medium">{scanSuggestion.brand || '-'}</span></p>
                  <p><span className="opacity-65">Barcode</span><br /><span className="font-mono">{scanSuggestion.barcode || '-'}</span></p>
                  <p><span className="opacity-65">Harga</span><br /><span className="font-mono">{scanSuggestion.harga !== null ? formatCurrency(scanSuggestion.harga) : '-'}</span></p>
                </div>
                <p className="opacity-70">{scanSuggestion.reason}</p>
              </div>
            ) : null}
          </div>

          {/* Sticky Footer (always pinned above keyboard!) */}
          <DialogFooter className="shrink-0 flex-row gap-2 border-t border-[var(--mobile-border)] px-5 py-3.5 sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)} className="flex-1 sm:flex-none">
              <X className="size-4" />
              Batal
            </Button>
            <Button type="button" disabled={saving} onClick={() => void handleSave()} className="v3-btn-primary flex-1 bg-blue-600 text-white hover:bg-blue-500 sm:flex-none">
              <Save className="size-4" />
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        products={products}
        title="Scan Barcode Produk"
        description="Scan barcode atau QR produk. Jika barcode belum terdaftar, hasil scan dipakai sebagai draft barang baru."
        onRawBarcode={applyScanSuggestion}
        onDetected={(product) => {
          setScanSuggestion(productToScanSuggestion(product))
          setForm(productToForm(product))
          setScannerOpen(false)
          showToast('Barcode dikenali', 'success')
        }}
        onMissingBarcode={closeScannerWithDraft}
      />

      <Dialog open={barcodeOpen} onOpenChange={setBarcodeOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white">
              <Barcode className="size-5 text-blue-400" />
              Preview Barcode
            </DialogTitle>
            <DialogDescription className="text-white/58">
              {selectedProducts.length} barcode siap dicetak.
            </DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[56vh] gap-4 overflow-y-auto sm:grid-cols-2 xl:grid-cols-3">
            {selectedProducts.map((product) => (
              <BarcodePreview key={product.id} product={product} />
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={handleDownloadBarcodePng}>
              <Download className="size-4" />
              Save PNG
            </Button>
            <Button type="button" variant="outline" onClick={() => void handleDownloadBarcodePdf()}>
              <FileText className="size-4" />
              Save PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFullscreenIndex(0)
                setFullscreenOpen(true)
              }}
            >
              <Eye className="size-4" />
              Lihat
            </Button>
            <Button type="button" onClick={() => setBarcodeOpen(false)}>
              <X className="size-4" />
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={fullscreenOpen} onOpenChange={setFullscreenOpen}>
        <DialogContent className="border-white/12 bg-black/95 text-white shadow-2xl sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="text-white">Barcode {fullscreenIndex + 1}/{selectedProducts.length}</DialogTitle>
          </DialogHeader>
          {selectedProducts[fullscreenIndex] ? (
            <div className="flex flex-col items-center gap-4">
              <BarcodePreview product={selectedProducts[fullscreenIndex]} large />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={fullscreenIndex === 0}
                  onClick={() => setFullscreenIndex((current) => Math.max(current - 1, 0))}
                >
                  <ChevronLeft className="size-4" />
                  Prev
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={fullscreenIndex === selectedProducts.length - 1}
                  onClick={() => setFullscreenIndex((current) => Math.min(current + 1, selectedProducts.length - 1))}
                >
                  <ChevronRight className="size-4" />
                  Next
                </Button>
                <Button type="button" onClick={() => setFullscreenOpen(false)}>
                  <X className="size-4" />
                  Tutup
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function BarcodePreview({ product, large = false }: { product: Product; large?: boolean }) {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    if (svgRef.current) {
      JsBarcode(svgRef.current, product.barcode, {
        format: 'CODE128',
        width: large ? 2.5 : 1.6,
        height: large ? 120 : 78,
        displayValue: true,
        fontSize: large ? 22 : 14,
        margin: 12,
      })
    }
  }, [large, product.barcode])

  return (
    <div className="rounded-xl bg-white p-4 text-slate-950 shadow-xl">
      <div className="mb-2">
        <p className="truncate text-sm font-bold">{product.brand} - {product.namaBarang}</p>
        <p className="font-mono text-sm text-slate-500">{formatCurrency(product.harga)}</p>
      </div>
      <Separator className="mb-3 bg-slate-200" />
      <svg ref={svgRef} className={large ? 'h-auto w-full max-w-3xl' : 'h-auto w-full'} />
    </div>
  )
}
