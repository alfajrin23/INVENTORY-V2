import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useInventory } from '@/hooks/use-inventory'
import {
  buildRestockRecommendations,
  hydrateDatabaseRestockRows,
  type DbRestockRow,
  type RestockRecommendation,
  type RestockSource,
} from '@/lib/restock'
import { demoEnabled, supabase } from '@/lib/supabase'
import type { Product } from '@/lib/types'

let supportsSmartRestockRpc: boolean | null = null

function isMissingRpcError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { code?: unknown; message?: unknown }
  const code = typeof candidate.code === 'string' ? candidate.code : ''
  const message = String(candidate.message ?? '')
  return code === '42883' || code === 'PGRST202' || /Could not find the function|get_smart_restock_recommendations/i.test(message)
}

async function fetchDatabaseRestockRecommendations(
  storeId: string,
  products: Product[],
): Promise<RestockRecommendation[] | null> {
  if (demoEnabled || !supabase || !storeId || supportsSmartRestockRpc === false) return null

  const { data, error } = await supabase.rpc('get_smart_restock_recommendations', {
    p_store_id: storeId,
  })

  if (error) {
    if (isMissingRpcError(error)) {
      supportsSmartRestockRpc = false
    }
    return null
  }

  supportsSmartRestockRpc = true
  if (!Array.isArray(data)) return null
  return hydrateDatabaseRestockRows(data as DbRestockRow[], products)
}

export function useRestockRecommendations() {
  const { activeStore, products, history, mode, productsReady } = useInventory()
  const storeId = activeStore?.id
  const requestCounter = useRef(0)

  const localRecommendations = useMemo(
    () => buildRestockRecommendations(products, history, storeId),
    [history, products, storeId],
  )

  const [dbState, setDbState] = useState<{
    storeId: string
    items: RestockRecommendation[]
  } | null>(null)
  const [syncingDatabase, setSyncingDatabase] = useState(false)

  // Stable fingerprint so DB RPC refreshes after restocks/sales without excessive calls
  const inventorySignature = useMemo(
    () => `${storeId ?? ''}:${products.length}:${history.length}:${history[0]?.id ?? ''}:${products.reduce((s, p) => s + p.stok, 0)}`,
    [history, products, storeId],
  )

  const refreshRecommendations = useCallback(async () => {
    if (!storeId || mode !== 'supabase' || demoEnabled || !supabase || !productsReady) return
    const currentRequest = ++requestCounter.current
    setSyncingDatabase(true)
    try {
      const dbItems = await fetchDatabaseRestockRecommendations(storeId, products)
      if (currentRequest !== requestCounter.current) return
      if (dbItems !== null) {
        setDbState({ storeId, items: dbItems })
      }
    } finally {
      if (currentRequest === requestCounter.current) setSyncingDatabase(false)
    }
  }, [mode, products, productsReady, storeId])

  useEffect(() => {
    if (!storeId || mode !== 'supabase' || demoEnabled || !supabase || !productsReady) return
    let cancelled = false
    const currentRequest = ++requestCounter.current
    void (async () => {
      const dbItems = await fetchDatabaseRestockRecommendations(storeId, products)
      if (cancelled || currentRequest !== requestCounter.current) return
      if (dbItems !== null) {
        setDbState({ storeId, items: dbItems })
      }
    })()
    return () => { cancelled = true }
  }, [inventorySignature, mode, products, productsReady, storeId])

  const useDatabase = Boolean(dbState && dbState.storeId === storeId && mode === 'supabase' && !demoEnabled && supabase && productsReady)
  const recommendations = useDatabase && dbState ? dbState.items : localRecommendations
  const source: RestockSource = useDatabase ? 'database' : 'local'

  return {
    recommendations,
    source,
    syncingDatabase,
    refreshRecommendations,
  }
}
