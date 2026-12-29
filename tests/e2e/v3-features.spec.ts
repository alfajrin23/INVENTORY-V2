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
  await expect(page.getByText('Estimasi profit per unit')).toBeVisible()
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

  // 4. Verify Reports Hub displays internal Profit & Modal card + Stock Health + MoM comparison
  await page.goto('/laporan.html')
  await expect(page.getByRole('region', { name: 'Visualisasi profit dan modal bulan ini' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Kondisi stok barang' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pendapatan bulan ini' }).getByText(/vs [A-Z][a-z]{2}/)).toBeVisible()

  // 5. Verify Instant Store Switcher from mobile header
  await page.goto('/')
  await page.getByRole('button', { name: 'Pilih toko cabang' }).click()
  await expect(page.getByRole('heading', { name: 'Pilih Toko / Cabang' })).toBeVisible()
  await page.getByRole('button', { name: /ABElektronik Service/ }).click()
  await expect(page.getByRole('button', { name: 'Pilih toko cabang' })).toContainText('ABElektronik Service')

  expect(errors).toEqual([])
})
