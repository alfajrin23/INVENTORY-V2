import {
  BarChart3,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileText,
  Home,
  Mic,
  Moon,
  Package,
  PackageCheck,
	  PackageMinus,
	  PackagePlus,
	  Printer,
	  Receipt,
	  ScanLine,
  Search,
  Settings,
  Sun,
  TrendingUp,
  UserCog,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

import './interactive-guide.css'

type GuideScene =
  | 'navigation'
  | 'dashboard'
  | 'search'
  | 'scanner'
  | 'products'
  | 'transaction'
  | 'chart'
  | 'reports'
  | 'print'
  | 'voice'
  | 'settings'

type GuideFeature = {
  id: GuideScene
  title: string
  shortTitle: string
  icon: LucideIcon
  location: string
  find: string
  purpose: string
  route: string
  steps: string[]
  result: string
}

const guideFeatures: GuideFeature[] = [
  {
    id: 'navigation',
    title: 'Kenali Tombol Utama & Gestur Swipe',
    shortTitle: 'Navigasi',
    icon: Home,
    location: 'Bottom Navigation & Gestur Layar Mobile',
    find: 'Home, Barang, Voice AI, Laporan, Setelan, dan geser layar kanan/kiri',
    purpose: 'Berpindah halaman utama cukup ketuk tab bawah, geser layar ke kanan/kiri antar menu, atau tarik layar dari atas (Pull-to-Refresh) untuk menyegarkan data.',
    route: 'Menu bawah mobile, atau geser (swipe) horizontal di layar utama.',
    steps: [
      'Kenali bentuk setiap icon di navigasi bawah (Home, Barang, Voice AI, Laporan, Setelan).',
      'Geser layar horizontal untuk berpindah cepat dari Home ↔ Barang ↔ Laporan ↔ Setelan.',
      'Tarik layar dari atas ke bawah (Pull-to-Refresh) untuk sinkronisasi ulang data terbaru.',
      'Ketuk nama toko di header atas kapan saja untuk pindah toko cabang secara instan.',
    ],
    result: 'Navigasi terasa mulus seperti aplikasi native dengan satu tangan.',
  },
  {
    id: 'dashboard',
    title: 'Dashboard V3 & Ringkasan Profit',
    shortTitle: 'Dashboard',
    icon: Home,
    location: 'Bottom Navigation · Home',
    find: 'Icon Home & Kartu Pendapatan Electric Blue',
    purpose: 'Melihat pendapatan hari ini (lengkap split QRIS vs Tunai, tombol mata privasi, dan estimasi profit internal), banner barang perlu restock, grafik 7 hari, serta aktivitas terbaru.',
    route: 'Bottom Navigation → Home.',
    steps: [
      'Tekan Home atau geser ke tab paling kiri.',
      'Gunakan tombol mata di kartu pendapatan bila ingin menyembunyikan nominal di depan pelanggan.',
      'Ketuk bilah Spotlight di bawah judul untuk mencari barang, kategori, atau menu apa saja.',
    ],
    result: 'Ringkasan omzet, profit modal pribadi, dan kondisi stok tampil lengkap dalam satu layar.',
  },
  {
    id: 'search',
    title: 'Pencarian Produk & Spotlight Pintar',
    shortTitle: 'Search',
    icon: Search,
    location: 'Header atas (Spotlight) & bilah atas Data Barang',
    find: 'Icon Search di Header atau kolom pencarian Data Barang',
    purpose: 'Mencari produk secara cepat dengan mesin pintar toleran typo (mis. “kapasitr”, “adptor 12v”, “kipas miyako”), saran instan, filter 12 kategori sparepart, dan hasil berkelompok.',
    route: 'Ketuk ikon kaca pembesar di Header (Spotlight), atau buka Barang → kolom pencarian.',
    steps: [
      'Ketik 2–3 huruf (tidak harus ejaan sempurna) — saran instan langsung muncul.',
      'Geser chip 12 kategori sparepart (Dinamo, Kapasitor, Aki, Lampu, dll.) untuk menyaring cepat.',
      'Jika barang belum ada, gunakan tombol + Tambah langsung dari hasil kosong.',
    ],
    result: 'Sparepart ditemukan seketika meski ada typo atau urutan kata berbeda.',
  },
  {
    id: 'scanner',
    title: 'Scanner Barcode & Senter',
    shortTitle: 'Scanner',
    icon: ScanLine,
    location: 'Data Barang · kanan kolom pencarian / Aksi Cepat Dashboard',
    find: 'Icon ScanLine & tombol Senter (Flash)',
    purpose: 'Membaca barcode lewat kamera (dilengkapi tombol Senter/Flash untuk ruang gelap & lipat kamera), input barcode manual, serta pencarian produk toleran typo.',
    route: 'Barang → icon scanner di kolom pencarian, atau Dashboard → Scan.',
    steps: [
      'Tekan Scanner lalu arahkan kamera ke barcode (aktifkan tombol Senter bila kurang cahaya).',
      'Bila barcode fisik rusak, ketik kode manual atau cari produk di kolom pencarian bawah.',
      'Pilih produk yang ditemukan untuk langsung transaksi atau tambah ke keranjang.',
    ],
    result: 'Produk terdeteksi cepat baik lewat kamera, input manual, maupun pencarian pintar.',
  },
  {
    id: 'products',
    title: 'Data Barang, + Stok Cepat & Harga Modal',
    shortTitle: 'Barang',
    icon: Package,
    location: 'Bottom Navigation · Barang',
    find: 'Icon Package, tombol + Stok, dan tombol Kelola',
    purpose: 'Mengelola katalog sparepart berikon 12 kategori, menambah stok instan lewat tombol + Stok tanpa masuk Edit, mengatur Harga Modal (opsional & pribadi), serta cetak barcode.',
    route: 'Bottom Navigation → Barang.',
    steps: [
      'Tekan + Stok pada kartu barang untuk restock instan (+1, +5, +10, +20, +50) tanpa membuka Edit.',
      'Tekan Kelola untuk membuka Action Sheet modern: Detail, Edit, Barcode, atau Hapus.',
      'Saat Edit Barang, isi Harga Modal (opsional) untuk hitung profit otomatis — tombol Simpan selalu menempel di bawah.',
    ],
    result: 'Stok dan harga modal terkelola cepat; harga modal tetap 100% pribadi dan tidak pernah tampil di transaksi/resi.',
  },
  {
    id: 'transaction',
    title: 'Transaksi Barang Masuk & Keluar',
    shortTitle: 'Transaksi',
    icon: PackagePlus,
    location: 'Dashboard · Aksi Cepat / kartu produk',
    find: 'Masuk = PackagePlus, Keluar = PackageMinus',
    purpose: 'Menambah stok saat restock atau mengurangi stok saat penjualan (Tunai maupun QRIS) dengan konfirmasi aman.',
    route: 'Dashboard → Masuk/Keluar, atau Barang → tombol + Stok / Keluar.',
    steps: ['Pilih Masuk atau Keluar.', 'Pastikan produk dan Qty benar.', 'Periksa jenis transaksi (Tunai / QRIS).', 'Tekan Proses untuk menyelesaikan transaksi.'],
    result: 'Stok dan history diperbarui otomatis, lalu dialog Transaksi selesai muncul.',
  },
  {
    id: 'chart',
    title: 'Grafik Pendapatan & Kondisi Stok',
    shortTitle: 'Grafik',
    icon: BarChart3,
    location: 'Dashboard · Pendapatan 7 hari & Laporan · Donut Stok',
    find: 'Area chart Pendapatan 7 hari & Donut Kondisi Stok',
    purpose: 'Membaca tren penjualan 7 hari, perbandingan omzet bulan ini vs bulan lalu, split QRIS vs Tunai, serta proporsi stok Aman/Menipis/Habis.',
    route: 'Home → gulir ke “Pendapatan 7 hari”, atau buka tab Laporan.',
    steps: ['Lihat tinggi bar per hari.', 'Tekan salah satu bar/hari untuk membaca detail nominal.', 'Buka Laporan untuk melihat Donut Stok & Profit bulanan.'],
    result: 'Tren omzet, profit modal, dan kesehatan stok terbaca sekilas.',
  },
  {
    id: 'reports',
    title: 'Laporan, Belanja & Rekap QRIS',
    shortTitle: 'Laporan',
    icon: TrendingUp,
    location: 'Bottom Navigation · Laporan',
    find: 'Icon TrendingUp',
    purpose: 'Membuka laporan Pendapatan (Harian/Mingguan/Bulanan/Tahunan), Barang Masuk/Keluar, Stok Barang, Belanja Stok prioritas, dan Rekap QRIS bulanan (siap Salin Nominal TF).',
    route: 'Bottom Navigation → Laporan.',
    steps: [
      'Tekan Laporan untuk melihat Hero omzet bulanan, Profit, Donut Stok, & metrik setiap menu.',
      'Buka Transaksi QRIS untuk melihat total bulanan WIB, grafik mingguan, & tombol Salin Nominal TF.',
      'Buka Belanja untuk menyalakan Mode Belanja saat restock ke supplier.',
    ],
    result: 'Seluruh analitik toko, rekap transfer QRIS akhir bulan, dan ekspor PDF siap dalam satu tempat.',
  },
  {
    id: 'print',
    title: 'Print Thermal & PDF',
    shortTitle: 'Print/PDF',
    icon: Printer,
    location: 'Hasil transaksi / Resi Digital / halaman laporan',
    find: 'Printer untuk Print, FileText untuk Simpan PDF',
    purpose: 'Mencetak resi transaksi ke printer thermal atau menyimpan resi/laporan menjadi PDF (tanpa pernah mencantumkan harga modal pribadi).',
    route: 'Selesaikan transaksi → Print/Lihat Resi, atau buka laporan → Simpan PDF.',
    steps: ['Kenali icon Print atau PDF.', 'Tekan Print untuk mencetak struk.', 'Tekan Lihat Resi → Save PDF untuk menyimpan resi digital.'],
    result: 'Struk tercetak rapi dan dokumen PDF siap dibagikan.',
  },
  {
    id: 'voice',
    title: 'Voice AI',
    shortTitle: 'Voice AI',
    icon: Mic,
    location: 'Tombol tengah Bottom Navigation',
    find: 'Tombol bulat Mic',
    purpose: 'Menjalankan perintah transaksi inventory dengan suara dan tetap meminta konfirmasi sebelum stok berubah.',
    route: 'Tekan tombol Mic di tengah menu bawah.',
    steps: ['Tekan Mic.', 'Ucapkan “Barang masuk Charger Samsung 10”.', 'Periksa hasil Produk, Jenis, dan Qty.', 'Kenali lalu tekan tombol Konfirmasi.'],
    result: 'Stok dan history berubah hanya setelah Konfirmasi berhasil.',
  },
  {
    id: 'settings',
    title: 'Setelan & Panduan',
    shortTitle: 'Setelan',
    icon: Settings,
    location: 'Bottom Navigation · Setelan',
    find: 'Icon Settings',
    purpose: 'Mengelola profil & toko, tema Terang/Gelap V3, Printer Thermal, Suara QRIS, Update Aplikasi otomatis tanpa uninstall, Logs Input, serta Panduan Penggunaan.',
    route: 'Bottom Navigation → Setelan.',
    steps: [
      'Tekan Setelan untuk melihat kartu profil, perangkat, dan pengaturan cepat.',
      'Saat versi APK baru terbit, popup Update Aplikasi kini otomatis muncul saat membuka aplikasi/login.',
      'Untuk panduan ini, tekan Panduan Penggunaan kapan saja.',
    ],
    result: 'Pengaturan perangkat, update tanpa uninstall, dan panduan tersusun rapi di satu halaman.',
  },
]

const legend = [
  { label: 'Home', icon: Home },
  { label: 'Barang', icon: Package },
  { label: 'Voice AI', icon: Mic },
  { label: 'Laporan', icon: TrendingUp },
  { label: 'Scanner', icon: ScanLine },
  { label: 'Pencarian', icon: Search },
  { label: 'Setelan', icon: Settings },
  { label: 'Cetak', icon: Printer },
  { label: 'PDF', icon: FileText },
] as const

export function InteractiveGuide({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [activeId, setActiveId] = useState<GuideScene>('navigation')
  const [showLocation, setShowLocation] = useState(true)
  const activeIndex = guideFeatures.findIndex((item) => item.id === activeId)
  const active = guideFeatures[activeIndex] ?? guideFeatures[0]

  useEffect(() => {
    if (!open) return
    setActiveId('navigation')
    setShowLocation(true)
  }, [open])

  const move = (direction: -1 | 1) => {
    const nextIndex = Math.min(Math.max(activeIndex + direction, 0), guideFeatures.length - 1)
    setActiveId(guideFeatures[nextIndex].id)
    setShowLocation(true)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby="inventory-guide-description"
        className="guide-dialog-content"
        data-testid="interactive-guide"
      >
        <div className="guide-shell">
          <header className="guide-header">
            <div className="min-w-0">
              <p className="guide-eyebrow">PANDUAN INTERAKTIF · V3.1</p>
              <DialogTitle className="guide-title">Panduan Penggunaan Inventory V3</DialogTitle>
              <DialogDescription id="inventory-guide-description" className="guide-description">
                Pelajari fitur V3.1: gestur swipe, Spotlight Search, + Stok cepat, profit modal, & rekap QRIS.
              </DialogDescription>
            </div>
            <button type="button" className="guide-close" aria-label="Tutup Panduan" onClick={() => onOpenChange(false)}>
              <X size={20} />
            </button>
          </header>

          <div className="guide-mobile-tabs scroll-snap-row" aria-label="Daftar panduan" data-no-page-swipe="true">
            {guideFeatures.map((feature) => {
              const Icon = feature.icon
              return (
                <button
                  key={feature.id}
                  type="button"
                  className={cn('guide-tab', activeId === feature.id && 'is-active')}
                  onClick={() => { setActiveId(feature.id); setShowLocation(true) }}
                  aria-pressed={activeId === feature.id}
                >
                  <Icon size={16} />
                  <span>{feature.shortTitle}</span>
                </button>
              )
            })}
          </div>

          <div className="guide-layout">
            <aside className="guide-sidebar" aria-label="Bab panduan">
              {guideFeatures.map((feature, index) => {
                const Icon = feature.icon
                return (
                  <button
                    key={feature.id}
                    type="button"
                    className={cn('guide-sidebar-item', activeId === feature.id && 'is-active')}
                    onClick={() => { setActiveId(feature.id); setShowLocation(true) }}
                    aria-pressed={activeId === feature.id}
                  >
                    <span>{index + 1}</span>
                    <Icon size={17} />
                    <strong>{feature.shortTitle}</strong>
                  </button>
                )
              })}
            </aside>

            <main className="guide-content">
              {active.id === 'navigation' && (
                <section className="guide-legend" aria-labelledby="guide-legend-title">
                  <div>
                    <p className="guide-step-label">SIMBOL PENTING</p>
                    <h2 id="guide-legend-title">Kenali icon sebelum mulai</h2>
                  </div>
                  <div className="guide-legend-grid">
                    {legend.map(({ label, icon: Icon }) => (
                      <div key={label}>
                        <span><Icon /></span>
                        <small>{label}</small>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <GuideFeatureEntry
                key={active.id}
                feature={active}
                showLocation={showLocation}
                onShowLocation={() => setShowLocation((value) => !value)}
              />
            </main>
          </div>

          <footer className="guide-footer">
            <Button type="button" variant="outline" onClick={() => move(-1)} disabled={activeIndex === 0}>
              <ChevronLeft className="size-4" /> Sebelumnya
            </Button>
            <span>{activeIndex + 1} / {guideFeatures.length}</span>
            {activeIndex === guideFeatures.length - 1 ? (
              <Button type="button" onClick={() => onOpenChange(false)} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
                <CheckCircle2 className="size-4" /> Tutup Panduan
              </Button>
            ) : (
              <Button type="button" onClick={() => move(1)} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
                Berikutnya <ChevronRight className="size-4" />
              </Button>
            )}
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function GuideFeatureEntry({
  feature,
  showLocation,
  onShowLocation,
}: {
  feature: GuideFeature
  showLocation: boolean
  onShowLocation: () => void
}) {
  const Icon = feature.icon

  return (
    <article className="guide-feature-entry">
      <section className="guide-recognition-card">
        <div className="guide-icon-preview"><Icon /></div>
        <div className="min-w-0">
          <p className="guide-step-label">1 · KENALI SIMBOL</p>
          <h2>{feature.title}</h2>
          <p><strong>Lokasi:</strong> {feature.location}</p>
          <p><strong>Cari:</strong> {feature.find}</p>
        </div>
        <button type="button" className="guide-locate-button" onClick={onShowLocation} aria-expanded={showLocation}>
          {showLocation ? 'Sembunyikan posisi' : 'Lihat posisi tombol'}
        </button>
      </section>

      {showLocation && (
        <section className="guide-location-block">
          <div className="guide-section-heading">
            <div>
              <p className="guide-step-label">2 · LIHAT POSISI TOMBOL</p>
              <h3>Temukan tombol ini pada aplikasi</h3>
            </div>
            <span>spotlight + tap</span>
          </div>
          <GuideScreen scene={feature.id} mode="locate" />
          <p className="guide-route"><strong>Cara membukanya:</strong> {feature.route}</p>
        </section>
      )}

      <section className="guide-explain-grid">
        <div>
          <p className="guide-step-label">3 · FUNGSI</p>
          <h3>Apa fungsinya?</h3>
          <p>{feature.purpose}</p>
        </div>
        <div>
          <p className="guide-step-label">4 · CARA PAKAI</p>
          <h3>Ikuti urutan ini</h3>
          <ol>
            {feature.steps.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}
          </ol>
        </div>
      </section>

      <section className="guide-demo-block">
        <div className="guide-section-heading">
          <div>
            <p className="guide-step-label">DEMO</p>
            <h3>Lihat cara fitur bekerja</h3>
          </div>
          <span>animasi singkat</span>
        </div>
        <GuideScreen scene={feature.id} mode="demo" />
      </section>

      <section className="guide-result">
        <CheckCircle2 />
        <div>
          <p className="guide-step-label">5 · HASIL</p>
          <strong>{feature.result}</strong>
        </div>
      </section>
    </article>
  )
}

function GuideScreen({ scene, mode }: { scene: GuideScene; mode: 'locate' | 'demo' }) {
  const [navPulse, setNavPulse] = useState(0)
  const [voicePhase, setVoicePhase] = useState(0)

  useEffect(() => {
    if (scene !== 'navigation' || mode !== 'locate') return
    const timer = window.setInterval(() => setNavPulse((value) => (value + 1) % 5), 1300)
    return () => window.clearInterval(timer)
  }, [mode, scene])

  useEffect(() => {
    if (scene !== 'voice' || mode !== 'demo') return
    const timer = window.setInterval(() => setVoicePhase((value) => (value + 1) % 4), 1500)
    return () => window.clearInterval(timer)
  }, [mode, scene])

  const content = useMemo(() => {
    if (scene === 'scanner' && mode === 'demo') return <ScannerDemo />
    if (scene === 'transaction' && mode === 'demo') return <TransactionDemo />
    if (scene === 'print' && mode === 'demo') return <PrintDemo />
    if (scene === 'voice' && mode === 'demo') return <VoiceDemo phase={voicePhase} />
    if (scene === 'reports' && mode === 'demo') return <ReportsHubPreview />
    if (scene === 'settings' && mode === 'demo') return <SettingsPreview highlight="guide" annotate={false} />
    if (scene === 'products' && mode === 'demo') return <ProductsPreview target="product-actions" />
    if (scene === 'chart') return <DashboardPreview target="chart" annotate={mode === 'locate'} />
    if (scene === 'dashboard') return <DashboardPreview target={mode === 'locate' ? 'home' : 'summary'} />
    if (scene === 'search') return <ProductsPreview target="search" annotate={mode === 'locate'} />
    if (scene === 'scanner') return <ProductsPreview target="scanner" annotate={mode === 'locate'} />
    if (scene === 'products') return <ProductsPreview target={mode === 'locate' ? 'products-nav' : 'product-actions'} />
    if (scene === 'transaction') return <DashboardPreview target="transactions" />
    if (scene === 'reports') return <DashboardPreview target="reports-nav" />
    if (scene === 'print') return <TransactionDemo locatePrint />
    if (scene === 'voice') return <DashboardPreview target="voice-nav" />
    if (scene === 'settings') return <DashboardPreview target="settings-nav" />
    return <DashboardPreview target="navigation" navPulse={navPulse} />
  }, [mode, navPulse, scene, voicePhase])

  return <div className="guide-screen-stage">{content}</div>
}

type NavTarget = 'navigation' | 'home' | 'products-nav' | 'reports-nav' | 'voice-nav' | 'settings-nav' | 'none'

function PhoneFrame({
  children,
  target = 'none',
  navPulse = 0,
  annotate = true,
}: {
  children: ReactNode
  target?: NavTarget
  navPulse?: number
  annotate?: boolean
}) {
  const navItems = [
    { label: 'Home', icon: Home, key: 'home' as const },
    { label: 'Barang', icon: Package, key: 'products-nav' as const },
    { label: 'Voice AI', icon: Mic, key: 'voice-nav' as const, voice: true },
    { label: 'Laporan', icon: TrendingUp, key: 'reports-nav' as const },
    { label: 'Setelan', icon: Settings, key: 'settings-nav' as const },
  ]

  return (
    <div className="guide-phone">
      <div className="guide-phone-status"><span>09.41</span><span>● Wi-Fi ▰</span></div>
      <div className="guide-phone-body">{children}</div>
      <div className="guide-phone-nav">
        {navItems.map((item, index) => {
          const Icon = item.icon
          const highlighted = target === item.key || (target === 'navigation' && navPulse === index)
          return (
            <div
              key={item.label}
              className={cn('guide-phone-nav-item', item.voice && 'is-voice', highlighted && 'guide-spotlight')}
              data-guide-spotlight={annotate && highlighted ? item.key : undefined}
            >
              <span><Icon /></span>
              <small>{item.label}</small>
              {highlighted && <TapIndicator />}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DashboardPreview({
  target,
  navPulse = 0,
  annotate = true,
}: {
  target: 'navigation' | 'home' | 'summary' | 'chart' | 'transactions' | 'reports-nav' | 'voice-nav' | 'settings-nav'
  navPulse?: number
  annotate?: boolean
}) {
  const navTarget: NavTarget = ['navigation', 'home', 'reports-nav', 'voice-nav', 'settings-nav'].includes(target)
    ? target as NavTarget
    : 'home'

  return (
    <PhoneFrame target={navTarget} navPulse={navPulse} annotate={annotate}>
      <div className="guide-mini-heading"><div><strong>Ringkasan toko</strong><small>Senin, 14 September</small></div><span>Hari ini</span></div>
      <div className={cn('guide-revenue-card', target === 'summary' && 'guide-spotlight')} data-guide-spotlight={annotate && target === 'summary' ? 'summary' : undefined}>
        <small>Pendapatan hari ini</small><strong>Rp 2.450.000</strong><span><TrendingUp /> +8,2% dibanding kemarin</span>
      </div>
      <div className="guide-metrics">
        <div><Package /><span>Produk</span><strong>128</strong></div>
        <div><CreditCard /><span>Transaksi</span><strong>24</strong></div>
        <div><Bell /><span>Stok rendah</span><strong>5</strong></div>
      </div>
      <div className={cn('guide-quick-actions', target === 'transactions' && 'guide-spotlight')} data-guide-spotlight={annotate && target === 'transactions' ? 'transactions' : undefined}>
        <div><span className="incoming"><PackagePlus /></span><small>Masuk</small></div>
        <div><span className="outgoing"><PackageMinus /></span><small>Keluar</small></div>
        <div><span><ScanLine /></span><small>Scan</small></div>
        <div><span><Package /></span><small>Tambah</small></div>
        {target === 'transactions' && <TapIndicator />}
      </div>
      <div className={cn('guide-chart-card', target === 'chart' && 'guide-spotlight')} data-guide-spotlight={annotate && target === 'chart' ? 'chart' : undefined}>
        <div><strong>Pendapatan 7 hari</strong><small>Detail</small></div>
        <b>Rp 8.720.000</b>
        <div className="guide-bars">{[42, 58, 35, 76, 54, 88, 66].map((height, index) => <i key={index} style={{ '--guide-bar': `${height}%` } as CSSProperties} />)}</div>
        {target === 'chart' && <TapIndicator />}
      </div>
    </PhoneFrame>
  )
}

function ProductsPreview({ target, annotate = true }: { target: 'search' | 'scanner' | 'products-nav' | 'product-actions'; annotate?: boolean }) {
  return (
    <PhoneFrame target={target === 'products-nav' ? 'products-nav' : 'products-nav'} annotate={annotate}>
      <div className="guide-mini-heading"><div><strong>Data barang</strong><small>Cari cepat, kelola lebih mudah.</small></div><span>+</span></div>
      <div
        className={cn('guide-search-preview', target === 'search' && 'guide-spotlight')}
        data-guide-spotlight={annotate && target === 'search' ? 'search' : undefined}
      >
        <Search />
        <span className={target === 'search' ? 'guide-type-text' : ''}>Nama, merek, atau barcode</span>
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          className={cn(target === 'scanner' && 'guide-inner-target guide-spotlight')}
          data-guide-spotlight={annotate && target === 'scanner' ? 'scanner' : undefined}
        >
          <ScanLine />
          {target === 'scanner' && <TapIndicator />}
        </button>
        {target === 'search' && <TapIndicator />}
      </div>
      <div className="guide-filter-preview"><span>Semua</span><span>Stok rendah</span><span>Habis</span></div>
      <p className="guide-count-preview">128 dari 128 produk</p>
      <div className="guide-product-card">
        <div><span><Package /></span><div><strong>Charger Samsung 25W</strong><small>Samsung · 8991234567890</small></div></div>
        <div><strong>Rp 249.000</strong><span>Aman · 18 unit</span></div>
        <div className={cn(target === 'product-actions' && 'guide-spotlight')} data-guide-spotlight={annotate && target === 'product-actions' ? 'product-actions' : undefined}>
          <button type="button" tabIndex={-1}><PackagePlus /> Masuk</button>
          <button type="button" tabIndex={-1}><PackageMinus /> Keluar</button>
          {target === 'product-actions' && <TapIndicator />}
        </div>
      </div>
    </PhoneFrame>
  )
}

function ScannerDemo() {
  return (
    <div className="guide-demo-card guide-scanner-demo">
      <div className="guide-demo-title"><ScanLine /><div><strong>Scanner Barcode</strong><small>Arahkan kamera ke barcode</small></div></div>
      <div className="guide-camera">
        <div className="guide-scan-corners" />
        <div className="guide-scan-line" />
        <div className="guide-barcode"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
      </div>
      <div className="guide-detected"><CheckCircle2 /><div><small>Produk ditemukan</small><strong>Charger Samsung 25W</strong></div></div>
    </div>
  )
}

function TransactionDemo({ locatePrint = false }: { locatePrint?: boolean }) {
  if (locatePrint) {
    return (
      <div className="guide-demo-card">
        <div className="guide-demo-title"><CheckCircle2 /><div><strong>Transaksi selesai</strong><small>Stok dan history sudah diperbarui</small></div></div>
        <div className="guide-result-buttons">
          <button type="button" tabIndex={-1}><FileText /> Lihat Resi</button>
          <button type="button" tabIndex={-1} className="guide-spotlight" data-guide-spotlight="print"><Printer /> Print<TapIndicator /></button>
          <button type="button" tabIndex={-1}>Oke</button>
        </div>
      </div>
    )
  }

  return (
    <div className="guide-demo-card">
      <div className="guide-demo-title"><PackagePlus /><div><strong>Keranjang Transaksi</strong><small>1 item aktif</small></div></div>
      <div className="guide-cart-row"><div><strong>Charger Samsung 25W</strong><small>Stok 18 · Rp 249.000</small></div><span>Qty 10</span></div>
      <div className="guide-transaction-kind"><small>Jenis transaksi</small><strong>Barang Masuk (Restock)</strong></div>
      <button type="button" tabIndex={-1} className="guide-process-button guide-spotlight" data-guide-spotlight="process"><CreditCard /> Proses<TapIndicator /></button>
      <p className="guide-note">“Proses” adalah tombol finalisasi/Proceed pada UI produksi.</p>
    </div>
  )
}

function ReportsHubPreview() {
  return (
    <PhoneFrame target="reports-nav">
      <div className="guide-mini-heading"><div><strong>Laporan</strong><small>Kenali ritme tokomu.</small></div></div>
      <div className="guide-report-revenue"><small>Pendapatan bulan ini</small><strong>Rp 32.850.000</strong></div>
      <div className="guide-report-list">
        <div className="guide-spotlight" data-guide-spotlight="revenue-report"><TrendingUp /><span><strong>Pendapatan</strong><small>Harian, mingguan, bulanan, tahunan</small></span><ChevronRight /><TapIndicator /></div>
        <div><PackagePlus /><span><strong>Barang masuk</strong><small>Restock & penambahan stok</small></span><ChevronRight /></div>
        <div><PackageMinus /><span><strong>Barang keluar</strong><small>Penjualan & pengurangan stok</small></span><ChevronRight /></div>
        <div><PackageCheck /><span><strong>Stok barang</strong><small>Stok terkini & nilai persediaan</small></span><ChevronRight /></div>
      </div>
    </PhoneFrame>
  )
}

function PrintDemo() {
  return (
    <div className="guide-demo-card">
      <div className="guide-demo-title"><FileText /><div><strong>Resi Digital</strong><small>Setelah transaksi selesai</small></div></div>
      <div className="guide-receipt-paper">
        <strong>ABElektronik</strong><span>Charger Samsung 25W × 1</span><b>Rp 249.000</b>
      </div>
      <div className="guide-result-buttons">
        <button type="button" tabIndex={-1} className="guide-spotlight guide-receipt-view" data-guide-spotlight="receipt"><Receipt /> Lihat Resi<TapIndicator /></button>
        <button type="button" tabIndex={-1}><FileText /> Save PDF</button>
        <button type="button" tabIndex={-1}><Printer /> Print Resi</button>
	      </div>
      <p className="guide-note">Pada halaman laporan, gunakan tombol FileText “Simpan PDF”.</p>
    </div>
  )
}

function VoiceDemo({ phase }: { phase: number }) {
  const labels = ['Mendengarkan...', 'Memahami perintah...', 'Periksa dan konfirmasi', 'Berhasil']
  return (
    <div className="guide-demo-card guide-voice-demo">
      <div className="guide-demo-title"><Mic /><div><strong>Voice AI</strong><small>{labels[phase]}</small></div></div>
      <div className={cn('guide-voice-orb', phase === 0 && 'is-listening')}><Mic /></div>
      <p className="guide-transcript">“Barang masuk Charger Samsung 10”</p>
      {phase >= 1 && (
        <div className="guide-voice-review">
          <div><small>Produk</small><strong>Charger Samsung 25W</strong></div>
          <div><small>Jenis</small><strong>Barang Masuk</strong></div>
          <div><small>Qty</small><strong>10</strong></div>
        </div>
      )}
      {phase >= 2 && phase < 3 && (
        <button type="button" tabIndex={-1} className="guide-confirm-button guide-spotlight" data-guide-spotlight="voice-confirm">
          <CheckCircle2 /> Konfirmasi<TapIndicator />
        </button>
      )}
      {phase === 3 && <div className="guide-detected"><CheckCircle2 /><strong>Stok dan history berhasil diperbarui.</strong></div>}
    </div>
  )
}

function SettingsPreview({ highlight, annotate = true }: { highlight: 'guide'; annotate?: boolean }) {
  return (
    <PhoneFrame target="settings-nav" annotate={annotate}>
      <div className="guide-mini-heading"><div><strong>Pengaturan</strong><small>Sesuai cara kamu kerja.</small></div></div>
      <p className="guide-mini-label">TAMPILAN</p>
      <div className="guide-theme-preview"><span><Sun /> Terang</span><span><Moon /> Gelap</span></div>
      <p className="guide-mini-label">PREFERENSI TOKO</p>
      <div className="guide-settings-list">
        <div><Bell /><span><strong>Notifikasi Android</strong><small>Ringkasan stok di panel notifikasi</small></span><ChevronRight /></div>
        <div><UserCog /><span><strong>Pengaturan akun</strong><small>Email & kata sandi</small></span><ChevronRight /></div>
        <div className={cn(highlight === 'guide' && 'guide-spotlight')} data-guide-spotlight={annotate ? 'guide-menu' : undefined}>
          <BookOpen /><span><strong>Panduan Penggunaan</strong><small>Tur visual fitur dan tombol aplikasi</small></span><ChevronRight />{highlight === 'guide' && <TapIndicator />}
        </div>
      </div>
    </PhoneFrame>
  )
}

function TapIndicator() {
  return <span className="guide-tap-indicator" aria-hidden="true"><i /></span>
}
