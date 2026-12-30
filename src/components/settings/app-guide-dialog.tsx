import {
  ArrowLeftRight,
  Barcode,
  BarChart3,
  BookOpenCheck,
  Download,
  FileText,
  Flashlight,
  History,
  Lock,
  MessageCircle,
  Mic,
  PackagePlus,
  QrCode,
  RefreshCw,
  ScanLine,
  Search,
  Settings,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Store,
  TrendingUp,
  X,
} from 'lucide-react'
import type { ComponentType } from 'react'

import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

type AppGuideDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const quickGuides = [
  { icon: Search, label: 'Spotlight Search', text: 'Cari toleran typo, saran instan, kategori, aksi, & menu cepat.' },
  { icon: PackagePlus, label: '+ Stok Cepat', text: 'Restock instan (+1/+5/+10/+20) langsung dari kartu barang.' },
  { icon: Lock, label: 'Modal & Profit', text: 'Harga modal opsional & pribadi — hitung laba tanpa tampil di resi.' },
  { icon: QrCode, label: 'Rekap QRIS TF', text: 'Total QRIS bulanan WIB + tombol 1-tap Salin Nominal TF.' },
  { icon: ArrowLeftRight, label: 'Swipe & Tarik', text: 'Geser antar menu utama & tarik dari atas untuk muat ulang.' },
  { icon: Download, label: 'Auto-Update', text: 'Popup update muncul otomatis saat buka APK/login tanpa uninstall.' },
]

function SmartSearchScreenshot() {
  return (
    <div className="guide-phone-shot" aria-label="Contoh tampilan Smart Search & 12 kategori V3.1">
      <div className="guide-shot-header">
        <span>Data barang · V3.1</span>
        <span className="guide-dot" />
      </div>
      <div className="guide-search-field">
        <Search className="size-4" />
        <span>kapasitr, adptor 12v...</span>
        <ScanLine className="size-4" />
      </div>
      <div className="guide-chip-row">
        <span className="active">Semua</span>
        <span>Dinamo</span>
        <span>Kapasitor</span>
      </div>
      <div className="guide-product-card">
        <ProductCategoryBadge namaBarang="Kapasitor Kipas 2uF" brand="San-Ei" size="sm" />
        <span>
          <strong>Kapasitor Kipas 2uF</strong>
          <small>San-Ei · + Stok | Kelola</small>
        </span>
        <b>Aman</b>
      </div>
    </div>
  )
}

function QuickStockScreenshot() {
  return (
    <div className="guide-phone-shot" aria-label="Contoh Tambah Stok Cepat dan Aksi Modern">
      <div className="guide-shot-header">
        <span>Tambah Stok Cepat</span>
        <PackagePlus className="size-4" />
      </div>
      <div className="guide-revenue-card">
        <small>Adaptor DC 12V 2A · Stok sekarang 5</small>
        <strong>+10 → Jadi 15 unit</strong>
      </div>
      <div className="guide-chip-row">
        <span>+1</span>
        <span>+5</span>
        <span className="active">+10</span>
        <span>+20</span>
      </div>
      <p>Langsung tercatat ke riwayat barang masuk tanpa buka form Edit.</p>
    </div>
  )
}

function ReportsProfitScreenshot() {
  return (
    <div className="guide-phone-shot" aria-label="Contoh Laporan V3.1 dengan Profit dan QRIS">
      <div className="guide-shot-header">
        <span>Laporan &amp; QRIS</span>
        <span>WIB</span>
      </div>
      <div className="guide-revenue-card">
        <small>Pendapatan Bulan Ini · ↑ 11.8% vs lalu</small>
        <strong>Rp 48.250.000</strong>
      </div>
      <div className="guide-chip-row">
        <span className="active">QRIS 62%</span>
        <span>Tunai 38%</span>
        <span>Profit 🔒</span>
      </div>
      <p>Rekap QRIS dilengkapi tombol Salin Nominal TF untuk transfer akhir bulan.</p>
    </div>
  )
}

function ScannerScreenshot() {
  return (
    <div className="guide-scanner-shot" aria-label="Contoh tampilan scanner barcode dengan senter">
      <div className="guide-scanner-top">
        <ScanLine className="size-4" />
        <span>Scanner + Senter</span>
      </div>
      <div className="guide-scan-frame">
        <div className="guide-barcode-image" aria-hidden="true">
          {[5, 11, 4, 15, 7, 3, 13, 5, 10, 4, 14, 6, 9, 4, 12, 7, 3, 11].map((width, index) => (
            <span key={index} style={{ width: `${width}px` }} />
          ))}
        </div>
        <span className="guide-scanline" />
      </div>
      <p>Aktifkan Senter di tempat gelap, atau pakai input manual &amp; cari pintar.</p>
    </div>
  )
}

function VoiceScreenshot() {
  return (
    <div className="guide-phone-shot" aria-label="Contoh Voice AI">
      <div className="guide-shot-header">
        <span>Voice AI</span>
        <Mic className="size-4" />
      </div>
      <div className="guide-voice-orb"><Mic className="size-5" /></div>
      <div className="guide-voice-wave" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => <span key={index} style={{ animationDelay: `${index * 75}ms` }} />)}
      </div>
      <p>&ldquo;barang masuk kapasitor 4uf sepuluh&rdquo;</p>
    </div>
  )
}

function StepList({ items }: { items: string[] }) {
  return (
    <ol className="guide-step-list">
      {items.map((item, index) => (
        <li key={item}>
          <span>{index + 1}</span>
          <p>{item}</p>
        </li>
      ))}
    </ol>
  )
}

function SymbolList({ items }: { items: { icon: ComponentType<{ className?: string }>; title: string; text: string }[] }) {
  return (
    <div className="guide-symbol-grid">
      {items.map((item) => {
        const Icon = item.icon
        return (
          <div key={item.title} className="guide-symbol-item">
            <Icon className="size-4" />
            <span>
              <strong>{item.title}</strong>
              <small>{item.text}</small>
            </span>
          </div>
        )
      })}
    </div>
  )
}

export function AppGuideDialog({ open, onOpenChange }: AppGuideDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-guide-dialog border-white/12 bg-[#101827]/98 p-0 text-white shadow-2xl sm:max-w-5xl">
        <DialogHeader className="app-guide-header">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-blue-500/18 text-blue-400">
            <BookOpenCheck className="size-6" />
          </div>
          <div>
            <DialogTitle className="text-white">Panduan ABElektronik Inventory V3.1</DialogTitle>
            <DialogDescription className="text-white/65">
              Panduan lengkap versi V3.1: Spotlight Search, + Stok Cepat, Harga Modal &amp; Profit, Rekap QRIS, Scanner Senter, Gestur Swipe, dan Auto-Update.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="app-guide-body">
          <section className="guide-hero-panel" aria-label="Ringkasan fitur V3.1">
            <div>
              <p className="guide-eyebrow">ABElektronik Inventory V3.1</p>
              <h2>Navigasi cepat bergaya aplikasi native dengan pencarian pintar &amp; analitik lengkap.</h2>
              <p>Semua transaksi tetap melalui konfirmasi sebelum stok berubah, dan data Harga Modal bersifat 100% pribadi (tidak pernah muncul di transaksi maupun resi).</p>
            </div>
            <div className="guide-quick-grid">
              {quickGuides.map((item) => {
                const Icon = item.icon
                return (
                  <article key={item.label}>
                    <Icon className="size-4" />
                    <strong>{item.label}</strong>
                    <span>{item.text}</span>
                  </article>
                )
              })}
            </div>
          </section>

          <section className="app-guide-section">
            <div className="guide-copy">
              <p className="guide-eyebrow">Smart Search &amp; 12 Simbol Kategori</p>
              <h3>Search dipakai untuk pencarian pintar toleran typo &amp; Spotlight di semua halaman.</h3>
              <p>Ketuk ikon kaca pembesar di Header (atau Ctrl+K di desktop) untuk membuka Spotlight. Ketik 2–3 huruf — meski salah ketik seperti &ldquo;kapasitr&rdquo; atau &ldquo;adptor 12v&rdquo;, barang tetap ketemu dan dikelompokkan berdasarkan Produk, Kategori, Aksi Cepat, &amp; Navigasi.</p>
              <SymbolList
                items={[
                  { icon: Sparkles, title: 'Toleran Typo', text: 'Tetap ketemu walau salah eja atau urutan kata berbeda.' },
                  { icon: SlidersHorizontal, title: '12 Kategori', text: 'Geser chip Dinamo, Kapasitor, Aki, Lampu, dll.' },
                  { icon: ArrowLeftRight, title: 'Geser Menu', text: 'Swipe kanan/kiri untuk pindah Home ↔ Barang ↔ Laporan ↔ Setelan.' },
                ]}
              />
            </div>
            <SmartSearchScreenshot />
          </section>

          <section className="app-guide-section">
            <div className="guide-copy">
              <p className="guide-eyebrow">Data Barang · + Stok Cepat &amp; Dropdown Urutan</p>
              <h3>Dropdown mengatur urutan daftar, sementara + Stok Cepat &amp; Edit 3-zona mempercepat kerja.</h3>
              <p>Gunakan tombol <strong>+ Stok</strong> langsung di kartu barang untuk menambah stok (+1, +5, +10, +20, +50) yang langsung tercatat ke riwayat masuk. Tekan <strong>Kelola</strong> untuk membuka Action Sheet modern (Detail, Edit, Barcode, Hapus). Saat Edit, tombol Simpan selalu menempel rapi di bawah.</p>
              <SymbolList
                items={[
                  { icon: PackagePlus, title: '+ Stok Cepat', text: 'Restock cepat dengan chip preset & preview stok.' },
                  { icon: Lock, title: 'Modal Opsional', text: 'Pribadi untuk hitung profit, tidak tercetak di resi.' },
                  { icon: Barcode, title: 'Auto Barcode', text: 'Buat kode otomatis atau scan kamera langsung di form.' },
                ]}
              />
            </div>
            <QuickStockScreenshot />
          </section>

          <section className="app-guide-section">
            <div className="guide-copy">
              <p className="guide-eyebrow">Dashboard, Laporan, Belanja &amp; Rekap QRIS</p>
              <h3>Grafik dashboard &amp; Laporan memantau omzet vs bulan lalu, profit, Donut Stok, &amp; QRIS TF.</h3>
              <p>Halaman Laporan merangkum pendapatan bulanan (split QRIS vs Tunai), estimasi profit &amp; margin, kondisi stok, serta metrik langsung pada tombol Belanja &amp; Transaksi QRIS. Di halaman QRIS, pilih bulan WIB lalu ketuk <strong>Salin Nominal TF</strong> untuk rekap transfer akhir bulan.</p>
              <SymbolList
                items={[
                  { icon: TrendingUp, title: 'vs Bulan Lalu', text: 'Bandingkan tren kenaikan/penurunan omzet.' },
                  { icon: BarChart3, title: 'Donut Stok', text: 'Lihat jumlah SKU Aman, Menipis, & Habis.' },
                  { icon: ShoppingCart, title: 'Mode Belanja', text: 'Daftar restock otomatis saat belanja ke supplier.' },
                ]}
              />
            </div>
            <ReportsProfitScreenshot />
          </section>

          <section className="app-guide-section">
            <div className="guide-copy">
              <p className="guide-eyebrow">Scanner Barcode &amp; Senter</p>
              <h3>Scanner dipakai dengan senter ruang gelap, input manual, atau cari produk pintar.</h3>
              <StepList
                items={[
                  'Tekan tombol Scan dari Beranda, Data Barang, atau Spotlight.',
                  'Aktifkan tombol Senter/Flash bila area rak kurang pencahayaan, atau lipat kamera saat memakai pencarian.',
                  'Gunakan Input Barcode Manual jika stiker barcode tergores.',
                  'Barang yang belum terdaftar otomatis disiapkan sebagai draft barang baru.',
                ]}
              />
            </div>
            <ScannerScreenshot />
          </section>

          <section className="app-guide-section">
            <div className="guide-copy">
              <p className="guide-eyebrow">Transaksi, Voice AI &amp; Gestur Native</p>
              <h3>Barang masuk menambah stok lewat + Stok/Voice AI, &amp; tarik layar untuk muat ulang.</h3>
              <p>Tekan tombol Mic di tengah menu bawah untuk mencatat barang masuk/keluar lewat suara (tetap menampilkan konfirmasi sebelum disimpan). Tarik layar dari paling atas (Pull-to-Refresh) kapan saja untuk memuat ulang data toko dari server.</p>
              <SymbolList
                items={[
                  { icon: Mic, title: 'Voice AI', text: 'Perintah suara masuk, keluar, & tambah barang.' },
                  { icon: RefreshCw, title: 'Pull-to-Refresh', text: 'Tarik layar ke bawah untuk sinkron ulang data.' },
                  { icon: Flashlight, title: 'Swipe Tutup', text: 'Tarik handle bottom sheet ke bawah untuk menutup.' },
                ]}
              />
            </div>
            <VoiceScreenshot />
          </section>

          <section className="guide-wide-panel">
            <div>
              <p className="guide-eyebrow">Fitur Tambahan &amp; Auto-Update</p>
              <h3>Pindah toko instan, cetak thermal/PDF, dan update otomatis tanpa uninstall.</h3>
            </div>
            <div className="guide-feature-list">
              <article><Store className="size-5" /><strong>Pindah Toko Instan</strong><span>Ketuk nama toko di header atas untuk langsung berpindah cabang tanpa masuk pengaturan.</span></article>
              <article><Download className="size-5" /><strong>Auto-Update Modal</strong><span>Setiap versi APK baru terbit, popup update muncul otomatis saat membuka aplikasi/login tanpa hapus data.</span></article>
              <article><History className="size-5" /><strong>Riwayat &amp; Revisi</strong><span>Lihat mutasi masuk/keluar, edit transaksi, cetak ulang struk, atau simpan PDF.</span></article>
              <article><FileText className="size-5" /><strong>Ekspor PDF</strong><span>Simpan laporan Pendapatan, Barang Masuk, Barang Keluar, dan Stok Barang ke PDF.</span></article>
              <article><MessageCircle className="size-5" /><strong>Ringkasan WhatsApp</strong><span>Bagikan ringkasan penjualan harian langsung ke WhatsApp.</span></article>
              <article><Settings className="size-5" /><strong>Logs Input &amp; Printer</strong><span>Audit seluruh perubahan data dan atur printer thermal Bluetooth/suara QRIS.</span></article>
            </div>
          </section>
        </div>

        <DialogFooter className="app-guide-footer">
          <Button type="button" onClick={() => onOpenChange(false)} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
            <X className="size-4" />
            Tutup Panduan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
