import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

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
      version: '3.2.0',
      title: 'ABElektronik Inventory 3.2.0',
      body: '- Pembaruan otomatis saat buka APK.',
      apkUrl: 'https://github.com/alfajrin23/INVENTORY-V2/releases/download/v3.2.0/ABElektronik-Inventory.apk',
      releaseUrl: 'https://github.com/alfajrin23/INVENTORY-V2/releases/tag/v3.2.0',
      publishedAt: '2026-12-30T02:00:00Z',
    }),
  }))
  await page.addInitScript(() => {
    localStorage.setItem('ab:last-update-check-at', String(Date.now() - 60_000))
    localStorage.setItem('ab:last-seen-release-notes-version:v1', '3.1.0')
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
        if (plugin === 'ABAppUpdate' && method === 'getAppInfo') return Promise.resolve({ versionName: '3.1.0', versionCode: 31 })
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
  await expect(page.getByRole('dialog')).toContainText('versi 3.2.0')

  expect(errors).toEqual([])
})
