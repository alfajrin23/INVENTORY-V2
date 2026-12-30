import {
  ArrowRight,
  Compass,
  FolderKanban,
  MessageCircle,
  Mic,
  Moon,
  Plus,
  ScanLine,
  Search,
  Sparkles,
  Store,
  Sun,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { BottomSheetDragHandle } from '@/components/shared/mobile-gestures'
import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatCurrency } from '@/lib/format'
import { routes } from '@/lib/navigation'
import { getProductCategoryMeta } from '@/lib/product-category-icon'
import { getSpotlightResults, type SpotlightAction } from '@/lib/smart-search'
import type { Product } from '@/lib/types'
import { cn } from '@/lib/utils'

type SpotlightItem =
  | { kind: 'product'; key: string; product: Product; isFuzzy: boolean }
  | { kind: 'category'; key: string; id: string; label: string; count: number }
  | { kind: 'action'; key: string; action: SpotlightAction }
  | { kind: 'navigation'; key: string; action: SpotlightAction }

export function SpotlightSearch({
  open,
  onOpenChange,
  products,
  isCashier,
  theme,
  onOpenScanner,
  onOpenVoice,
  onOpenStoreSwitch,
  onToggleTheme,
  onOpenWhatsApp,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  products: Product[]
  isCashier: boolean
  theme: 'light' | 'dark'
  onOpenScanner: () => void
  onOpenVoice: () => void
  onOpenStoreSwitch: () => void
  onToggleTheme: () => void
  onOpenWhatsApp: () => void
}) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    if (!open) {
      setQuery('')
      setActiveIndex(0)
      return
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60)
    return () => window.clearTimeout(timer)
  }, [open])

  const results = useMemo(
    () => getSpotlightResults({ products, query, isCashier }),
    [isCashier, products, query],
  )

  const flatItems = useMemo<SpotlightItem[]>(() => {
    const items: SpotlightItem[] = []
    for (const match of results.products) {
      items.push({ kind: 'product', key: `p-${match.item.id}`, product: match.item, isFuzzy: match.isFuzzy })
    }
    for (const cat of results.categories) {
      items.push({ kind: 'category', key: `c-${cat.id}`, id: cat.id, label: cat.label, count: cat.count })
    }
    for (const action of results.actions) {
      items.push({ kind: 'action', key: action.id, action })
    }
    for (const nav of results.navigations) {
      items.push({ kind: 'navigation', key: nav.id, action: nav })
    }
    return items
  }, [results])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  const close = () => onOpenChange(false)

  const runAction = (item: SpotlightAction) => {
    close()
    if (item.path) {
      navigate(item.path)
      return
    }
    switch (item.action) {
      case 'scan':
        onOpenScanner()
        break
      case 'voice':
        onOpenVoice()
        break
      case 'create-product':
        navigate(`${routes.products}?create=1`)
        break
      case 'switch-store':
        onOpenStoreSwitch()
        break
      case 'toggle-theme':
        onToggleTheme()
        break
      case 'whatsapp':
        onOpenWhatsApp()
        break
    }
  }

  const selectItem = (item: SpotlightItem) => {
    if (item.kind === 'product') {
      close()
      if (isCashier) {
        onOpenScanner()
        return
      }
      navigate(`${routes.products}?q=${encodeURIComponent(item.product.namaBarang)}`)
      return
    }
    if (item.kind === 'category') {
      close()
      if (!isCashier) {
        navigate(`${routes.products}?category=${encodeURIComponent(item.id)}`)
      }
      return
    }
    runAction(item.action)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex(curr => (flatItems.length ? (curr + 1) % flatItems.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex(curr => (flatItems.length ? (curr - 1 + flatItems.length) % flatItems.length : 0))
    } else if (event.key === 'Enter' && flatItems[activeIndex]) {
      event.preventDefault()
      selectItem(flatItems[activeIndex])
    }
  }

  const hasAnyResults =
    results.products.length > 0
    || results.categories.length > 0
    || results.actions.length > 0
    || results.navigations.length > 0

  const renderActionIcon = (action: SpotlightAction) => {
    if (action.action === 'scan') return <ScanLine className="size-4" />
    if (action.action === 'voice') return <Mic className="size-4" />
    if (action.action === 'create-product') return <Plus className="size-4" />
    if (action.action === 'switch-store') return <Store className="size-4" />
    if (action.action === 'toggle-theme') return theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />
    if (action.action === 'whatsapp') return <MessageCircle className="size-4" />
    return <Compass className="size-4" />
  }

  let runningIndex = -1
  const nextIndex = () => {
    runningIndex += 1
    return runningIndex
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-label="Pencarian cepat Spotlight"
        className="flex max-h-[88dvh] flex-col gap-0 overflow-hidden border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-0 text-[var(--mobile-text)] shadow-2xl sm:max-w-xl max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl"
      >
        <BottomSheetDragHandle onDismiss={close} />
        <DialogHeader className="sr-only">
          <DialogTitle>Spotlight Smart Search</DialogTitle>
          <DialogDescription>Cari barang toleran typo, kategori sparepart, aksi cepat, atau navigasi halaman.</DialogDescription>
        </DialogHeader>

        {/* Spotlight Input Header */}
        <div className="flex items-center gap-2.5 border-b border-[var(--mobile-border)] px-4 py-3">
          <Search className="size-5 shrink-0 text-[var(--mobile-primary)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Cari barang, kategori, aksi, atau menu... (toleran typo)"
            aria-label="Cari di Spotlight"
            className="h-10 min-w-0 flex-1 bg-transparent text-sm font-medium text-[var(--mobile-text)] outline-none placeholder:text-[var(--mobile-muted)]"
          />
          {query && (
            <button
              type="button"
              aria-label="Hapus pencarian Spotlight"
              onClick={() => setQuery('')}
              className="flex size-8 items-center justify-center rounded-lg text-[var(--mobile-muted)] hover:bg-[var(--mobile-elevated)]"
            >
              <X className="size-4" />
            </button>
          )}
          <button
            type="button"
            aria-label="Tutup Spotlight"
            onClick={close}
            className="rounded-lg border border-[var(--mobile-border)] px-2 py-1 text-xs font-semibold text-[var(--mobile-muted)] hover:bg-[var(--mobile-elevated)]"
          >
            Esc
          </button>
        </div>

        {/* Live Suggestions Strip (Scroll Snap) */}
        {results.suggestions.length > 0 && (
          <div className="border-b border-[var(--mobile-border)] bg-[var(--mobile-elevated)]/55 px-4 py-2">
            <div className="scroll-snap-row flex items-center gap-2" data-no-page-swipe="true">
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--mobile-primary)]">
                <Sparkles className="size-3" /> Saran
              </span>
              {results.suggestions.map(suggestion => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => setQuery(suggestion)}
                  className="scroll-snap-item shrink-0 rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3 py-1 text-xs font-semibold text-[var(--mobile-text)] transition hover:border-[var(--mobile-primary)]"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Scrollable Grouped Results */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {hasAnyResults ? (
            <>
              {results.products.length > 0 && (
                <section aria-label="Hasil produk">
                  <p className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--mobile-muted)]">
                    <span>Produk ({results.products.length})</span>
                    {results.products.some(item => item.isFuzzy) && (
                      <span className="rounded-full bg-blue-500/12 px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-300">
                        Cocok toleran typo
                      </span>
                    )}
                  </p>
                  <div className="space-y-1.5">
                    {results.products.map(match => {
                      const idx = nextIndex()
                      const product = match.item
                      const cat = getProductCategoryMeta(product.namaBarang, product.brand)
                      return (
                        <button
                          key={product.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => selectItem({ kind: 'product', key: `p-${product.id}`, product, isFuzzy: match.isFuzzy })}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition',
                            activeIndex === idx
                              ? 'border-blue-500/45 bg-blue-500/10'
                              : 'border-transparent hover:bg-[var(--mobile-elevated)]',
                          )}
                        >
                          <ProductCategoryBadge namaBarang={product.namaBarang} brand={product.brand} size="sm" />
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-sm font-semibold text-[var(--mobile-text)]">{product.namaBarang}</strong>
                            <small className="block truncate text-xs text-[var(--mobile-muted)]">
                              {product.brand} · {cat.label} · Stok {product.stok}
                            </small>
                          </span>
                          <span className="shrink-0 font-mono text-xs font-bold text-[var(--mobile-text)]">
                            {formatCurrency(product.harga)}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}

              {results.categories.length > 0 && !isCashier && (
                <section aria-label="Hasil kategori">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--mobile-muted)]">
                    <FolderKanban className="size-3.5" /> Kategori Sparepart
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {results.categories.map(cat => {
                      const idx = nextIndex()
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => selectItem({ kind: 'category', key: `c-${cat.id}`, ...cat })}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                            activeIndex === idx
                              ? 'border-blue-500 bg-blue-500/12 text-blue-600 dark:text-blue-300'
                              : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] text-[var(--mobile-text)]',
                          )}
                        >
                          <span>{cat.label}</span>
                          <span className="rounded-full bg-[var(--mobile-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--mobile-muted)]">
                            {cat.count}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}

              {results.actions.length > 0 && (
                <section aria-label="Aksi cepat">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--mobile-muted)]">
                    <Zap className="size-3.5" /> Aksi Cepat
                  </p>
                  <div className="space-y-1">
                    {results.actions.map(action => {
                      const idx = nextIndex()
                      return (
                        <button
                          key={action.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => runAction(action)}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition',
                            activeIndex === idx
                              ? 'border-blue-500/45 bg-blue-500/10'
                              : 'border-transparent hover:bg-[var(--mobile-elevated)]',
                          )}
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/14 text-blue-600 dark:text-blue-300">
                            {renderActionIcon(action)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <strong className="block truncate text-sm font-semibold text-[var(--mobile-text)]">{action.label}</strong>
                            <small className="block truncate text-xs text-[var(--mobile-muted)]">{action.description}</small>
                          </span>
                          {action.shortcut && (
                            <kbd className="hidden rounded-md border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--mobile-muted)] sm:inline-block">
                              {action.shortcut}
                            </kbd>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}

              {results.navigations.length > 0 && (
                <section aria-label="Navigasi halaman">
                  <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--mobile-muted)]">
                    <Compass className="size-3.5" /> Navigasi
                  </p>
                  <div className="space-y-1">
                    {results.navigations.map(nav => {
                      const idx = nextIndex()
                      return (
                        <button
                          key={nav.id}
                          type="button"
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => runAction(nav)}
                          className={cn(
                            'flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition',
                            activeIndex === idx
                              ? 'border-blue-500/45 bg-blue-500/10'
                              : 'border-transparent hover:bg-[var(--mobile-elevated)]',
                          )}
                        >
                          <span className="min-w-0">
                            <strong className="block truncate text-sm font-semibold text-[var(--mobile-text)]">{nav.label}</strong>
                            <small className="block truncate text-xs text-[var(--mobile-muted)]">{nav.description}</small>
                          </span>
                          <ArrowRight className="size-4 shrink-0 text-[var(--mobile-muted)]" />
                        </button>
                      )
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            /* Useful Empty State — never a dead end! */
            <div className="space-y-4 rounded-2xl border border-dashed border-[var(--mobile-border)] bg-[var(--mobile-elevated)]/60 p-5 text-center">
              <div>
                <p className="text-sm font-bold text-[var(--mobile-text)]">Tidak ada hasil untuk “{query}”</p>
                <p className="mt-1 text-xs text-[var(--mobile-muted)]">
                  Coba ejaan terdekat, pilih kategori, atau langsung tambahkan sebagai barang baru.
                </p>
              </div>

              {results.didYouMean.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[var(--mobile-muted)]">Maksud Anda:</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {results.didYouMean.map(term => (
                      <button
                        key={term}
                        type="button"
                        onClick={() => setQuery(term)}
                        className="rounded-full border border-blue-500/35 bg-blue-500/10 px-3 py-1 text-xs font-bold text-blue-600 dark:text-blue-300"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {!isCashier && (
                  <button
                    type="button"
                    onClick={() => {
                      const draft = query.trim()
                      close()
                      navigate(`${routes.products}?create=1&name=${encodeURIComponent(draft)}`)
                    }}
                    className="v3-btn-primary inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white"
                  >
                    <Plus className="size-4" />
                    Tambah “{query.trim().slice(0, 24)}”
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    close()
                    onOpenScanner()
                  }}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-4 py-2 text-xs font-bold text-[var(--mobile-text)]"
                >
                  <ScanLine className="size-4" />
                  Scan Barcode
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="hidden items-center justify-between border-t border-[var(--mobile-border)] bg-[var(--mobile-elevated)]/60 px-4 py-2 text-[11px] text-[var(--mobile-muted)] sm:flex">
          <span>↑↓ pilih · ↵ buka · Esc tutup</span>
          <span>⌘K / Ctrl+K Spotlight</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
