import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { getCalendarWeekIndexForDay, getCalendarWeeksOfMonth } from '../../src/lib/format'
import { buildRestockRecommendations } from '../../src/lib/restock'

test('V3 optional harga modal stays strictly private — never shown in cart, receipt preview, PDF, or print', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/databarang.html')

  // 1. Add product WITH optional harga modal
  await page.getByRole('button', { name: 'Tambah barang', exact: true }).click()
  await page.getByLabel('Nama Barang', { exact: true }).fill('Dinamo Kipas Cosmos 16"')
  await page.getByLabel('Brand', { exact: true }).fill('Cosmos')
  await page.getByLabel('Harga', { exact: true }).fill('95000')
  await page.getByLabel('Harga Modal (Opsional)').fill('57500')
  await expect(page.getByText(/Estimasi profit/i)).toBeVisible()
  await page.getByLabel('Stok', { exact: true }).fill('12')
  await page.getByLabel('Barcode', { exact: true }).fill('V3MODAL01')
  await page.getByRole('button', { name: 'Simpan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 2. Add product WITHOUT optional harga modal (must succeed cleanly)
  await page.getByRole('button', { name: 'Tambah barang', exact: true }).click()
  await page.getByLabel('Nama Barang', { exact: true }).fill('Doble Tape Hijau')
  await page.getByLabel('Brand', { exact: true }).fill('Umum')
  await page.getByLabel('Harga', { exact: true }).fill('12000')
  await page.getByLabel('Stok', { exact: true }).fill('20')
  await page.getByLabel('Barcode', { exact: true }).fill('V3NOMODAL02')
  await page.getByRole('button', { name: 'Simpan', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // 3. Scan the product with cost price and complete cash sale + verify privacy on Cart, Payment, Resi Preview, PDF, Print
  await page.goto('/')
  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Nyalakan senter' })).toBeVisible()
  await page.getByLabel('Input barcode manual').fill('V3MODAL01')
  await page.getByRole('button', { name: 'Cari barcode' }).click()

  const cartDialog = page.getByRole('dialog', { name: 'Keranjang Transaksi' })
  await expect(cartDialog).toBeVisible()
  await expect(cartDialog).toContainText('95.000')
  await expect(cartDialog).not.toContainText('57.500')
  await expect(cartDialog).not.toContainText(/Harga Modal/i)

  await cartDialog.getByRole('button', { name: 'Proses', exact: true }).click()
  const paymentDialog = page.getByRole('dialog', { name: 'Pilih pembayaran' })
  await expect(paymentDialog).toBeVisible()
  await expect(paymentDialog).not.toContainText('57.500')
  await paymentDialog.getByRole('button', { name: /Tunai/ }).click()

  const doneDialog = page.getByRole('dialog', { name: 'Transaksi selesai' })
  await expect(doneDialog).toBeVisible()
  await doneDialog.getByRole('button', { name: 'Lihat Resi' }).click()

  const receiptDialog = page.getByRole('dialog', { name: 'Resi Digital' })
  await expect(receiptDialog).toBeVisible()
  await expect(receiptDialog).toContainText('95.000')
  await expect(receiptDialog).not.toContainText('57.500')
  await expect(receiptDialog).not.toContainText(/modal/i)

  const downloadPromise = page.waitForEvent('download')
  await receiptDialog.getByRole('button', { name: 'Save PDF', exact: true }).click()
  const pdf = await downloadPromise
  const pdfText = await readFile(await pdf.path(), 'latin1')
  expect(pdfText).not.toContain('57.500')
  expect(pdfText).not.toContain('57500')

  const popupPromise = page.waitForEvent('popup')
  await receiptDialog.getByRole('button', { name: 'Print Resi' }).click()
  const popup = await popupPromise
  const printReceipt = popup.getByTestId('receipt-pdf-matched-print')
  await expect(printReceipt).toContainText('95.000')
  await expect(printReceipt).not.toContainText('57.500')
  await expect(printReceipt).not.toContainText(/modal/i)

  // 4. Verify Reports Hub displays internal Profit & Modal card + Stock Health + MoM comparison + Belanja & QRIS metrics
  await page.goto('/laporan.html')
  await expect(page.getByRole('region', { name: 'Visualisasi profit dan modal bulan ini' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Kondisi stok barang' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pendapatan bulan ini' }).getByText(/vs [A-Z][a-z]{2}/)).toBeVisible()
  await expect(page.locator('.report-list a', { hasText: 'Belanja' })).toContainText(/item/i)
  await expect(page.locator('.report-list a', { hasText: 'Transaksi QRIS' })).toContainText(/Rp/)

  // 5. Verify Instant Store Switcher from mobile header
  await page.goto('/')
  await page.getByRole('button', { name: 'Pilih toko cabang' }).click()
  await expect(page.getByRole('heading', { name: 'Pilih Toko / Cabang' })).toBeVisible()
  await page.getByRole('button', { name: /ABElektronik Service/ }).click()
  await expect(page.getByRole('button', { name: 'Pilih toko cabang' })).toContainText('ABElektronik Service')

  expect(errors).toEqual([])
})

test('V3.1 Smart Search Spotlight, Quick Stock Add, Modern Action Sheet, and Redesigned Reports work cleanly', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/databarang.html')

  // 1. Typo-tolerant Smart Search in Products ("speker" -> "Speaker Bluetooth Mini")
  await page.getByLabel('Cari barang', { exact: true }).fill('speker')
  await expect(page.locator('.mobile-product-list').getByText('Speaker Bluetooth Mini')).toBeVisible()
  await page.getByRole('button', { name: 'Bersihkan pencarian' }).click()

  // 2. Quick Stock Add (+ Stok) without opening Edit form (using real seed product)
  await page.getByLabel('Cari barang', { exact: true }).fill('Speaker Bluetooth Mini')
  await page.locator('.mobile-product-list').getByRole('button', { name: 'Tambah stok cepat Speaker Bluetooth Mini' }).click()
  const quickDialog = page.getByRole('dialog')
  await expect(quickDialog).toContainText('Tambah Stok Cepat')
  await quickDialog.getByRole('button', { name: '+5', exact: true }).click()
  await quickDialog.getByRole('button', { name: /Tambah \+6 Stok/ }).click()
  await expect(page.getByText(/\+6 stok ditambahkan/)).toBeVisible()

  // 3. Modern Action Sheet ("Kelola" button) with all 4 modern tiles
  await page.locator('.mobile-product-list').getByRole('button', { name: 'Aksi lainnya untuk Speaker Bluetooth Mini' }).click()
  await expect(page.getByRole('menuitem', { name: /Detail barang/ })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /Edit barang/ })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /Barcode/ })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /Hapus barang/ })).toBeVisible()
  await page.getByRole('menuitem', { name: /Edit barang/ }).click()
  await expect(page.getByRole('button', { name: 'Buat barcode otomatis' })).toBeVisible()
  await page.getByRole('button', { name: 'Batal', exact: true }).click()

  // 4. Spotlight Command Palette from mobile header
  await page.getByRole('button', { name: 'Cari cepat Spotlight' }).click()
  const spotlight = page.getByRole('dialog', { name: 'Spotlight Smart Search' })
  await expect(spotlight).toBeVisible()
  await spotlight.getByLabel('Cari di Spotlight').fill('speker')
  await expect(spotlight).toContainText('Speaker Bluetooth Mini')
  await spotlight.getByLabel('Cari di Spotlight').fill('barangtidakadakatalogxyz')
  await expect(spotlight.getByRole('button', { name: /Tambah “barangtidakadakatalogxyz”/i })).toBeVisible()
  await spotlight.getByRole('button', { name: 'Tutup Spotlight' }).click()

  // 5. Redesigned Report Pages (Revenue, Incoming, Outgoing, Stock)
  for (const path of ['/pendapatanharian.html', '/laporanbarangmasuk.html', '/laporanbarangkeluar.html', '/laporanstokbarang.html']) {
    await page.goto(path)
    await expect(page.getByRole('button', { name: 'Simpan PDF' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  }

  // 6. Auto-Update Modal appears automatically on fresh start even if recently checked (< 30 min ago)
  await page.route('https://raw.githubusercontent.com/alfajrin23/INVENTORY-V2/feat/qris-dynamic-midtrans/public/app-update.json**', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      version: '3.3.0',
      title: 'ABElektronik Inventory 3.3.0',
      body: '- Pembaruan otomatis saat buka APK.',
      apkUrl: 'https://github.com/alfajrin23/INVENTORY-V2/releases/download/v3.3.0/ABElektronik-Inventory.apk',
      releaseUrl: 'https://github.com/alfajrin23/INVENTORY-V2/releases/tag/v3.3.0',
      publishedAt: '2026-12-31T02:00:00Z',
    }),
  }))
  await page.addInitScript(() => {
    localStorage.setItem('ab:last-update-check-at', String(Date.now() - 60_000))
    localStorage.setItem('ab:last-seen-release-notes-version:v1', '3.2.0')
    sessionStorage.removeItem('ab:session-update-dismissed-version')
    const fakeWindow = window as typeof window & { androidBridge: object; Capacitor: object }
    fakeWindow.androidBridge = {}
    fakeWindow.Capacitor = {
      PluginHeaders: [
        {
          name: 'ABAppUpdate',
          methods: [
            { name: 'getAppInfo', rtype: 'promise' },
            { name: 'canInstallPackages', rtype: 'promise' },
            { name: 'addListener', rtype: 'callback' },
            { name: 'removeListener', rtype: 'promise' },
          ],
        },
        {
          name: 'LocalNotifications',
          methods: [
            { name: 'addListener', rtype: 'callback' },
            { name: 'removeListener', rtype: 'promise' },
            { name: 'createChannel', rtype: 'promise' },
            { name: 'registerActionTypes', rtype: 'promise' },
            { name: 'checkPermissions', rtype: 'promise' },
            { name: 'requestPermissions', rtype: 'promise' },
            { name: 'areEnabled', rtype: 'promise' },
            { name: 'listChannels', rtype: 'promise' },
            { name: 'schedule', rtype: 'promise' },
            { name: 'getDeliveredNotifications', rtype: 'promise' },
            { name: 'cancel', rtype: 'promise' },
            { name: 'removeDeliveredNotificationsById', rtype: 'promise' },
          ],
        },
      ],
      nativePromise: (plugin: string, method: string) => {
        if (plugin === 'ABAppUpdate' && method === 'getAppInfo') return Promise.resolve({ versionName: '3.2.0', versionCode: 32 })
        if (plugin === 'ABAppUpdate' && method === 'canInstallPackages') return Promise.resolve({ granted: true })
        if (method === 'checkPermissions' || method === 'requestPermissions') return Promise.resolve({ display: 'granted' })
        if (method === 'areEnabled') return Promise.resolve({ value: true })
        if (method === 'listChannels') return Promise.resolve({ channels: [] })
        if (method === 'getDeliveredNotifications') return Promise.resolve({ notifications: [] })
        return Promise.resolve()
      },
      nativeCallback: () => Promise.resolve('listener-1'),
    }
  })
  await page.goto('/')
  await expect(page.getByRole('dialog')).toContainText('Update aplikasi tersedia')
  await expect(page.getByRole('dialog')).toContainText('versi 3.3.0')

  expect(errors).toEqual([])
})

test('V3.2 calendar weeks follow real Sun–Sat wall calendar across months (Dec 2026 = 5 weeks: 1–5 to 27–31)', () => {
  const dec2026 = getCalendarWeeksOfMonth(2026, 11)
  expect(dec2026.map(w => w.rangeLabel)).toEqual(['1–5', '6–12', '13–19', '20–26', '27–31'])
  expect(getCalendarWeekIndexForDay(2026, 11, 1)).toBe(0)
  expect(getCalendarWeekIndexForDay(2026, 11, 5)).toBe(0)
  expect(getCalendarWeekIndexForDay(2026, 11, 6)).toBe(1)
  expect(getCalendarWeekIndexForDay(2026, 11, 12)).toBe(1)
  expect(getCalendarWeekIndexForDay(2026, 11, 27)).toBe(4)
  expect(getCalendarWeekIndexForDay(2026, 11, 31)).toBe(4)

  const feb2026 = getCalendarWeeksOfMonth(2026, 1)
  expect(feb2026.map(w => w.rangeLabel)).toEqual(['1–7', '8–14', '15–21', '22–28'])

  const aug2026 = getCalendarWeeksOfMonth(2026, 7)
  expect(aug2026.map(w => w.rangeLabel)).toEqual(['1', '2–8', '9–15', '16–22', '23–29', '30–31'])
})

test('V3.2 smart restock prioritizes best-selling low/empty items ahead of stagnant zero-sale items', () => {
  const now = new Date('2026-12-31T08:00:00Z').getTime()
  const dayAgo = (d: number) => new Date(now - d * 24 * 60 * 60 * 1000).toISOString()
  const products = [
    { id: 'dead-0', storeId: 's1', namaBarang: 'IC Mati Lama', brand: 'Generic', harga: 15000, stok: 0, barcode: 'D0', createdAt: dayAgo(90) },
    { id: 'hot-low', storeId: 's1', namaBarang: 'Kapasitor 4uF Laris', brand: 'San-Ei', harga: 12000, stok: 3, barcode: 'H1', createdAt: dayAgo(90) },
    { id: 'hot-empty', storeId: 's1', namaBarang: 'Saklar Kipas Terlaris', brand: 'Miyako', harga: 10000, stok: 0, barcode: 'H0', createdAt: dayAgo(90) },
    { id: 'fast-8', storeId: 's1', namaBarang: 'Kabel Power Fast', brand: 'Eterna', harga: 18000, stok: 8, barcode: 'F8', createdAt: dayAgo(90) },
  ]
  const history = [
    // Saklar Kipas Terlaris: 5x bought, 18 units
    ...[1, 2, 4, 6, 8].map((d, idx) => ({ id: `h0-${idx}`, storeId: 's1', productId: 'hot-empty', barcode: 'H0', tanggal: dayAgo(d), namaBarang: 'Saklar Kipas Terlaris', brand: 'Miyako', kategori: 'keluar' as const, jumlah: 4, harga: 10000 })),
    // Kapasitor 4uF Laris: 4x bought, 12 units
    ...[1, 3, 5, 7].map((d, idx) => ({ id: `h1-${idx}`, storeId: 's1', productId: 'hot-low', barcode: 'H1', tanggal: dayAgo(d), namaBarang: 'Kapasitor 4uF Laris', brand: 'San-Ei', kategori: 'keluar' as const, jumlah: 3, harga: 12000 })),
    // Kabel Power Fast: 5x bought, 20 units (stok 8 -> ~3 days left!)
    ...[1, 2, 3, 5, 6].map((d, idx) => ({ id: `f8-${idx}`, storeId: 's1', productId: 'fast-8', barcode: 'F8', tanggal: dayAgo(d), namaBarang: 'Kabel Power Fast', brand: 'Eterna', kategori: 'keluar' as const, jumlah: 4, harga: 18000 })),
  ]

  const ranked = buildRestockRecommendations(products, history, 's1', now)
  expect(ranked[0].id).toBe('hot-empty')
  expect(ranked[ranked.length - 1].id).toBe('dead-0')
  expect(ranked.map(r => r.id).slice(1, 3).sort()).toEqual(['fast-8', 'hot-low'])
  expect(ranked[0].txCount30).toBe(5)
  expect(ranked[0].priorityScore).toBeGreaterThan(ranked[3].priorityScore)
  expect(ranked.find(r => r.id === 'fast-8')?.status).toBe('laris')
})

test('V3.2 Revenue UI 4 filters, 5-week December 2026 calendar charts, and Smart Shopping Page work cleanly', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', err => errors.push(err.message))
  await page.clock.setFixedTime(new Date('2026-12-31T05:00:00Z'))
  await page.setViewportSize({ width: 390, height: 844 })

  // 1. Revenue Weekly defaults to Minggu ke-5 (27–31) in Dec 2026 and shows all 5 calendar weeks
  await page.goto('/pendapatanmingguan.html')
  await expect(page.getByRole('tab', { name: 'Mingguan' })).toHaveAttribute('data-state', 'active')
  const weeklyChart = page.getByRole('group', { name: 'Grafik pendapatan mingguan sesuai kalender' })
  await expect(weeklyChart).toBeVisible()
  for (const range of ['1–5', '6–12', '13–19', '20–26', '27–31']) {
    await expect(weeklyChart).toContainText(range)
  }
  await expect(page.getByRole('heading', { name: /Minggu ke-5/ })).toBeVisible()

  // Tap Mg 1 bar -> switches directly to Minggu ke-1 (1–5)
  await weeklyChart.getByRole('button', { name: /Minggu ke-1 tanggal 1–5/ }).click()
  await expect(page.getByRole('heading', { name: /Minggu ke-1/ })).toBeVisible()

  // 2. Revenue Monthly also displays the same 5 calendar weeks for December 2026
  await page.getByRole('tab', { name: 'Bulanan' }).click()
  const monthlyChart = page.getByRole('group', { name: 'Grafik mingguan laporan bulanan' })
  await expect(monthlyChart).toBeVisible()
  for (const range of ['1–5', '6–12', '13–19', '20–26', '27–31']) {
    await expect(monthlyChart).toContainText(range)
  }

  // 3. Switch to Tahunan & Harian and verify no horizontal overflow even at 320px
  await page.getByRole('tab', { name: 'Tahunan' }).click()
  await expect(page.getByRole('group', { name: 'Grafik pendapatan 12 bulan' })).toBeVisible()
  await page.getByRole('tab', { name: 'Harian' }).click()
  await expect(page.getByRole('group', { name: 'Grafik pendapatan per waktu' })).toBeVisible()

  await page.setViewportSize({ width: 320, height: 800 })
  for (const route of ['/pendapatanharian.html', '/pendapatanmingguan.html', '/pendapatanbulanan.html', '/laporanpendapatan.html', '/belanja.html']) {
    await page.goto(route)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true)
  }

  // 4. Smart Shopping page shows priority score, frequency, quick filter, and preset qty chips
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/belanja.html')
  await expect(page.getByRole('button', { name: 'Hanya yang pernah laku (90 hr)' })).toBeVisible()
  await expect(page.locator('section[aria-label="Daftar barang yang perlu dibeli"] article').first()).toContainText(/Skor \d+/)
  await expect(page.locator('section[aria-label="Daftar barang yang perlu dibeli"] article').first()).toContainText(/#1/)

  expect(errors).toEqual([])
})
