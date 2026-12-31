import { Database, Flame, PackageCheck, PackageX, Sparkles, TriangleAlert } from 'lucide-react'

import { GlassPanel } from '@/components/shared/glass-panel'
import { Badge } from '@/components/ui/badge'
import { useInventory } from '@/hooks/use-inventory'
import { useRestockRecommendations } from '@/hooks/use-restock-recommendations'
import { formatNumber } from '@/lib/format'
import type { RestockStatus } from '@/lib/restock'

function statusLabel(status: RestockStatus) {
  if (status === 'habis') return 'Habis'
  if (status === 'kritis') return 'Stok kritis'
  return 'Laris'
}

function statusClass(status: RestockStatus) {
  if (status === 'habis') return 'bg-rose-400/18 text-rose-100 ring-1 ring-rose-300/25'
  if (status === 'kritis') return 'bg-amber-300/18 text-amber-100 ring-1 ring-amber-200/25'
  return 'bg-cyan-300/16 text-cyan-100 ring-1 ring-cyan-200/20'
}

function statusIcon(status: RestockStatus) {
  if (status === 'habis') return <PackageX className="size-4" />
  if (status === 'kritis') return <TriangleAlert className="size-4" />
  return <Flame className="size-4" />
}

export function RestockRecommendations() {
  const { loading } = useInventory()
  const { recommendations: allRecommendations, source } = useRestockRecommendations()
  const recommendations = allRecommendations.slice(0, 10)

  return (
    <GlassPanel className="p-4 sm:p-5" glow="amber">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <PackageCheck className="size-5 text-amber-200" />
            <h2 className="text-xl font-semibold text-white">Rekomendasi Restock</h2>
            <Badge className="bg-blue-500/16 text-blue-200">
              {source === 'database' ? <Database className="mr-1 size-3" /> : <Sparkles className="mr-1 size-3" />}
              {source === 'database' ? 'Algoritma Database' : 'Analisis Penjualan'}
            </Badge>
          </div>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-white/55">
            Prioritas otomatis dari stok habis, stok kritis, lalu barang paling laris — diurutkan cerdas berdasarkan frekuensi pembelian &amp; kecepatan jual 7–90 hari (buffer 21 hari).
          </p>
        </div>
        <Badge className="w-fit bg-amber-300/16 text-amber-100">
          {loading ? 'Menghitung...' : `${formatNumber(allRecommendations.length)} perlu perhatian`}
        </Badge>
      </div>

      {loading ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map(item => <div key={item} className="h-44 animate-pulse rounded-2xl border border-white/10 bg-white/[0.05] motion-reduce:animate-none" />)}
        </div>
      ) : recommendations.length ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {recommendations.map((item, index) => (
            <article key={item.id} className="rounded-2xl border border-white/10 bg-white/[0.055] p-4 shadow-lg shadow-black/5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge className={statusClass(item.status)}>
                      {statusIcon(item.status)}
                      {statusLabel(item.status)}
                    </Badge>
                    <span className="text-xs font-medium text-white/45">Prioritas #{index + 1} · Skor {item.priorityScore}</span>
                  </div>
                  <h3 className="mt-2.5 truncate font-semibold text-white">{item.name}</h3>
                  <p className="truncate text-sm text-white/48">{item.brand}</p>
                  <p className="mt-1 text-xs font-medium text-blue-300">{item.reason}</p>
                </div>
                <div className="rounded-xl bg-black/15 px-3 py-2 text-right">
                  <p className="text-[11px] uppercase tracking-wide text-white/38">Stok</p>
                  <p className="font-mono text-xl font-bold text-white">{formatNumber(item.stock)}</p>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-white/8 bg-black/10 p-2">
                  <p className="text-[10px] text-white/45">Keluar 7 hari</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-white">{formatNumber(item.sold7)} unit</p>
                </div>
                <div className="rounded-xl border border-white/8 bg-black/10 p-2">
                  <p className="text-[10px] text-white/45">Keluar 30 hari</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-white">{formatNumber(item.sold30)} unit</p>
                </div>
                <div className="rounded-xl border border-white/8 bg-black/10 p-2">
                  <p className="text-[10px] text-white/45">Frekuensi</p>
                  <p className="mt-0.5 font-mono text-sm font-semibold text-white">{formatNumber(item.txCount30)}× beli</p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.07] px-3 py-2.5">
                <div>
                  <p className="text-xs text-emerald-100/65">Saran restock</p>
                  <p className="text-xs text-white/42">Target stok {formatNumber(item.targetStock)} unit</p>
                </div>
                <p className="font-mono text-xl font-bold text-emerald-200">+{formatNumber(item.suggestedQty)}</p>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-300/15 bg-emerald-300/[0.06] p-4">
          <PackageCheck className="size-5 shrink-0 text-emerald-200" />
          <div>
            <p className="font-medium text-white">Stok masih aman</p>
            <p className="text-sm text-white/52">Belum ada item habis, kritis, atau barang laris yang membutuhkan tambahan stok saat ini.</p>
          </div>
        </div>
      )}
    </GlassPanel>
  )
}
