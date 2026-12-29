import { databaseError, requireSupabase } from '@/lib/supabase'
import type { InventoryRepository } from '@/lib/inventory-service'
import type { AuditLog, HistoryItem, Product, ProductInput, StoreInput, StoreRecord, StoreRole, TransactionResult } from '@/lib/types'

const PAGE_SIZE = 1000
const STORE_COLUMNS = 'id,owner_id,name,address,address_link,photo,created_at,updated_at'
const PRODUCT_COLUMNS_WITH_COST = 'id,store_id,nama_barang,brand,harga,harga_modal,stok,barcode,created_at,updated_at'
const PRODUCT_COLUMNS_LEGACY = 'id,store_id,nama_barang,brand,harga,stok,barcode,created_at,updated_at'
const HISTORY_COLUMNS_WITH_COST = 'id,store_id,product_id,barcode,tanggal,nama_barang,brand,kategori,jumlah,harga,harga_modal,keterangan,oleh,updated_at'
const HISTORY_COLUMNS_LEGACY = 'id,store_id,product_id,barcode,tanggal,nama_barang,brand,kategori,jumlah,harga,keterangan,oleh,updated_at'
const AUDIT_COLUMNS = 'id,store_id,actor_id,actor_name,entity,action,record_id,before_data,after_data,created_at'

let supportsCostColumn: boolean | null = null

function isMissingCostColumnError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { code?: unknown; message?: unknown; details?: unknown }
  const code = typeof candidate.code === 'string' ? candidate.code : ''
  const text = `${String(candidate.message ?? '')} ${String(candidate.details ?? '')}`.toLowerCase()
  return code === '42703' || text.includes('harga_modal')
}

function columnsForTable(table: 'stores' | 'products' | 'history', includeCost: boolean) {
  if (table === 'stores') return STORE_COLUMNS
  if (table === 'products') return includeCost ? PRODUCT_COLUMNS_WITH_COST : PRODUCT_COLUMNS_LEGACY
  return includeCost ? HISTORY_COLUMNS_WITH_COST : HISTORY_COLUMNS_LEGACY
}

const names: Record<string, string> = {
  store_id: 'storeId',
  owner_id: 'ownerId',
  product_id: 'productId',
  actor_id: 'actorId',
  actor_name: 'actorName',
  record_id: 'recordId',
  before_data: 'beforeData',
  after_data: 'afterData',
  nama_barang: 'namaBarang',
  harga_modal: 'hargaModal',
  address_link: 'addressLink',
  created_at: 'createdAt',
  updated_at: 'updatedAt',
}

function normalizeOptionalMoney(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

function fromRow<T>(row: Record<string, unknown>): T {
  const mapped: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    const nextKey = names[key] ?? key
    if (nextKey === 'hargaModal') {
      mapped[nextKey] = normalizeOptionalMoney(value)
    } else if (nextKey === 'harga') {
      mapped[nextKey] = Number(value ?? 0)
    } else {
      mapped[nextKey] = value
    }
  }
  return mapped as T
}

function storeRow(s: StoreInput) {
  return { name: s.name, address: s.address, address_link: s.addressLink, photo: s.photo ?? null }
}

function productRow(p: ProductInput, includeCost = true) {
  const base = {
    store_id: p.storeId,
    nama_barang: p.namaBarang,
    brand: p.brand,
    harga: p.harga,
    stok: p.stok,
    barcode: p.barcode,
  }
  if (!includeCost || p.hargaModal === undefined) return base
  return { ...base, harga_modal: normalizeOptionalMoney(p.hargaModal) }
}

function result(data: { products: Record<string, unknown>[]; history: Record<string, unknown>[] }): TransactionResult {
  return { products: data.products.map(fromRow<Product>), history: data.history.map(fromRow<HistoryItem>) }
}

type ReadRowsOptions = {
  storeId?: string
  pageSize?: number
  onFirstPage?: (rows: Record<string, unknown>[]) => void
}

// Supabase defaults to a row limit. Page explicitly so reports never silently omit rows.
// PAGE_SIZE=1000 cuts request count while onFirstPage keeps the UI responsive.
async function readRows(table: 'stores' | 'products' | 'history', options: ReadRowsOptions = {}) {
  const rows: Record<string, unknown>[] = []
  const pageSize = options.pageSize ?? PAGE_SIZE
  for (let offset = 0; ; offset += pageSize) {
    const client: any = requireSupabase()
    let includeCost = table !== 'stores' && supportsCostColumn !== false
    let query = client.from(table).select(columnsForTable(table, includeCost))
    if (options.storeId) query = query.eq('store_id', options.storeId)
    if (table === 'history') {
      query = query.order('tanggal', { ascending: false }).order('id')
    } else {
      query = query.order('id')
    }
    let { data, error } = await query.range(offset, offset + pageSize - 1)
    if (error && includeCost && isMissingCostColumnError(error)) {
      supportsCostColumn = false
      includeCost = false
      let fallbackQuery = client.from(table).select(columnsForTable(table, false))
      if (options.storeId) fallbackQuery = fallbackQuery.eq('store_id', options.storeId)
      if (table === 'history') {
        fallbackQuery = fallbackQuery.order('tanggal', { ascending: false }).order('id')
      } else {
        fallbackQuery = fallbackQuery.order('id')
      }
      const fallback = await fallbackQuery.range(offset, offset + pageSize - 1)
      data = fallback.data
      error = fallback.error
    } else if (!error && includeCost && table !== 'stores') {
      supportsCostColumn = true
    }
    if (error) throw databaseError(error)
    const pageRows = (data ?? []) as unknown as Record<string, unknown>[]
    rows.push(...pageRows)
    if (offset === 0) options.onFirstPage?.([...rows])
    if (pageRows.length < pageSize) return rows
  }
}

async function stores() {
  return (await readRows('stores')).map(fromRow<StoreRecord>)
}

export const supabaseRepository: InventoryRepository = {
  mode: 'supabase',
  fetchStores: stores,
  async getSnapshot(onPartial) {
    const storedId = localStorage.getItem('activeStoreId')
    const storesRequest = stores()
    const productRequest = storedId ? readRows('products', { storeId: storedId }) : null
    // A store can be removed while its cached ID remains in this browser.
    void productRequest?.catch(() => undefined)
    const allStores = await storesRequest
    const activeStore = allStores.find(s => s.id === storedId) ?? allStores[0] ?? null
    if (!activeStore) {
      const empty = { stores: allStores, activeStore: null, storeRole: null, products: [], history: [] }
      onPartial?.(empty)
      return empty
    }
    localStorage.setItem('activeStoreId', activeStore.id)
    const client = requireSupabase()
    const roleRequest = client.rpc('current_store_role', { p_store_id: activeStore.id })
    const userRequest = client.auth.getUser()
    const productRows = await (storedId === activeStore.id ? productRequest! : readRows('products', { storeId: activeStore.id }))
    const roleResult = await roleRequest
    const userResult = await userRequest
    if (userResult.error || !userResult.data.user) throw new Error('Sesi login tidak valid. Silakan masuk kembali.')
    const storeRole = (roleResult.data as StoreRole | null)
      ?? (activeStore.ownerId === userResult.data.user.id ? 'owner' : null)
    if (roleResult.error && !storeRole) throw databaseError(roleResult.error)
    if (!storeRole) throw new Error('Akses ke cabang ini sudah tidak aktif. Pilih cabang lain atau hubungi pemilik toko.')
    const products = productRows.map(fromRow<Product>)
    onPartial?.({ stores: allStores, activeStore, storeRole, products, history: [] })
    const historyRows = await readRows('history', {
      storeId: activeStore.id,
      onFirstPage: rows => onPartial?.({ stores: allStores, activeStore, storeRole, products, history: rows.map(fromRow<HistoryItem>) }),
    })
    return { stores: allStores, activeStore, storeRole, products, history: historyRows.map(fromRow<HistoryItem>) }
  },
  async setActiveStore(id) { localStorage.setItem('activeStoreId', id) },
  async addStore(store) {
    const { data, error } = await requireSupabase().rpc('create_owned_store', {
      p_name: store.name,
      p_address: store.address,
      p_address_link: store.addressLink,
      p_photo: store.photo?.trim() || null,
    })
    if (error) throw databaseError(error)
    if (!data || typeof data !== 'object' || !('id' in data)) throw new Error('Toko baru belum tersimpan. Silakan coba lagi.')
    localStorage.setItem('activeStoreId', data.id)
    return fromRow<StoreRecord>(data)
  },
  async updateStore(id, store) {
    const { error } = await requireSupabase().from('stores').update(storeRow(store)).eq('id', id).select('id').single()
    if (error) throw databaseError(error)
  },
  async deleteStore(id) {
    const { error } = await requireSupabase().from('stores').delete().eq('id', id).select('id').single()
    if (error) throw databaseError(error)
  },
  async addProduct(product) {
    const includeCost = supportsCostColumn !== false
    const client: any = requireSupabase()
    let { data, error } = await client
      .from('products')
      .insert(productRow(product, includeCost))
      .select(columnsForTable('products', includeCost))
      .single()
    if (error && includeCost && isMissingCostColumnError(error)) {
      supportsCostColumn = false
      if (normalizeOptionalMoney(product.hargaModal) !== null) {
        throw new Error('Kolom harga_modal belum terpasang di Supabase. Jalankan skrip SQL V3 di Supabase SQL Editor atau kosongkan Harga Modal sementara.')
      }
      const fallback = await client
        .from('products')
        .insert(productRow(product, false))
        .select(PRODUCT_COLUMNS_LEGACY)
        .single()
      data = fallback.data
      error = fallback.error
    } else if (!error && includeCost) {
      supportsCostColumn = true
    }
    if (error) throw databaseError(error)
    return fromRow<Product>(data)
  },
  async updateProduct(id, product, expectedStock) {
    const { data, error } = await requireSupabase().rpc('update_inventory_product', {
      p_id: id,
      p_store_id: product.storeId,
      p_expected_stock: expectedStock,
      p_product: productRow(product, supportsCostColumn !== false),
    })
    if (error) throw databaseError(error)
    return result(data)
  },
  async deleteProduct(id) {
    const { error } = await requireSupabase().from('products').delete().eq('id', id).select('id').single()
    if (error) throw databaseError(error)
  },
  async processTransaction(input) {
    const { data, error } = await requireSupabase().rpc('process_inventory_transaction', {
      p_store_id: input.items[0].product.storeId,
      p_request_id: input.requestId,
      p_category: input.category,
      p_items: input.items.map(i => ({ productId: i.product.id, quantity: i.quantity })),
      p_note: input.note ?? null,
      p_operator: input.operator ?? null,
      p_date: input.date ?? null,
    })
    if (error) throw databaseError(error)
    return result(data)
  },
  async reviseTransaction(current, change) {
    if (!current.updatedAt) throw new Error('Migrasi transaksi terbaru belum terpasang. Hubungi administrator.')
    const { data, error } = await requireSupabase().rpc('revise_inventory_transaction', {
      p_store_id: current.storeId,
      p_history_id: current.id,
      p_expected_updated_at: current.updatedAt,
      p_change: change,
      p_delete: change === null,
    })
    if (error) throw databaseError(error)
    return { ...result(data), deletedId: data.deletedId }
  },
  async getAuditLogs(storeId) {
    const { data, error } = await requireSupabase()
      .from('audit_logs')
      .select(AUDIT_COLUMNS)
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw databaseError(error)
    return data.map(fromRow<AuditLog>)
  },
}
