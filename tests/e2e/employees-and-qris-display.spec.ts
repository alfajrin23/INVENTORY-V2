import { expect, test, type Page } from '@playwright/test'
import packageInfo from '../../package.json' with { type: 'json' }

test.use({ baseURL: 'http://127.0.0.1:5174' })

const ids = {
  owner: '00000000-0000-4000-8000-000000000001',
  manager: '00000000-0000-4000-8000-000000000002',
  cashier: '00000000-0000-4000-8000-000000000003',
  store: '00000000-0000-4000-8000-000000000010',
  product: '00000000-0000-4000-8000-000000000020',
}

async function resetSignIn(page: Page) {
  await page.context().clearCookies()
  await page.evaluate(version => {
    localStorage.clear()
    localStorage.setItem('ab:last-seen-release-notes-version:v1', version)
  }, packageInfo.version)
  await page.reload()
}

test('QRIS revenue uses the WIB payment month and includes payments beyond the history limit', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.clock.setFixedTime(new Date('2026-11-30T17:01:00Z'))
  const mock = await mockSignedInSupabase(page, 'owner')
  const start = '2026-11-30T17:00:00.000Z'
  const end = '2026-12-31T17:00:00.000Z'
  const confirmed = Array.from({ length: 501 }, (_, index) => ({
    id: String(index).padStart(4, '0'),
    gross_amount: '1000',
  }))
  const pending = {
    id: 'pending',
    order_id: 'ABE-BELUM-BAYAR',
    gross_amount: '25000',
    status: 'pending',
    created_at: '2026-11-30T16:50:00Z',
    expires_at: '2026-11-30T17:05:00Z',
    paid_at: null as string | null,
  }
  let summaryRequests = 0
  let fails = false
  await page.route('**/rest/v1/qris_payments?*', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })
      return
    }
    const params = new URL(route.request().url()).searchParams
    if (params.get('select') !== 'id,gross_amount') {
      await route.fulfill({ headers, json: [pending] })
      return
    }
    expect(params.get('store_id')).toBe(`eq.${ids.store}`)
    expect(params.getAll('paid_at')).toEqual([`gte.${start}`, `lt.${end}`])
    expect(params.get('status')).toBe('in.(paid,inventory_error)')
    expect(params.get('order')).toBe('id.asc')
    summaryRequests += 1
    if (fails) {
      await route.fulfill({ headers, status: 500, json: { message: 'Unavailable' } })
      return
    }
    const cursor = params.get('id')?.slice(3) ?? ''
    await route.fulfill({ headers, json: confirmed.filter(payment => payment.id > cursor).slice(0, 200) })
  })
  await page.route('**/rest/v1/rpc/confirm_qris_payment', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST,OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers })
      return
    }
    pending.status = 'paid'
    pending.paid_at = start
    confirmed.push({ id: pending.id, gross_amount: pending.gross_amount })
    await route.fulfill({ headers, json: { status: 'paid' } })
  })

  await mock.signIn()
  await page.goto('/qris.html')
  const summary = page.getByRole('region', { name: 'Total pendapatan QRIS' })
  await expect(summary).toContainText('Desember 2026 · WIB')
  await expect(summary).toContainText('Rp 501.000')
  await expect(summary).toContainText('501 pembayaran terkonfirmasi')
  expect(summaryRequests).toBeGreaterThanOrEqual(3)
  const refresh = page.getByRole('button', { name: 'Muat ulang' })
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect((await refresh.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    if (width === 390) await page.screenshot({ path: testInfo.outputPath('qris-mobile.png') })
  }
  await page.setViewportSize({ width: 320, height: 800 })
  const filterButton = page.getByRole('button', { name: 'Filter', exact: true })
  await expect(page.getByLabel('Dari tanggal')).toBeHidden()
  await filterButton.click()
  await page.getByLabel('Dari tanggal').fill('2027-01-01')
  await expect(page.getByRole('button', { name: 'Filter aktif' })).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText('Tidak ada transaksi QRIS yang cocok dengan pencarian atau filter tanggal.')).toBeVisible()
  await expect(summary).toContainText('Rp 501.000')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Hapus filter' }).click()
  await filterButton.click()

  const search = page.getByRole('textbox', { name: 'Cari transaksi' })
  await search.fill('tidak ditemukan')
  await expect(page.getByText('Tidak ada transaksi QRIS yang cocok dengan pencarian atau filter tanggal.')).toBeVisible()
  await expect(summary).toContainText('Rp 501.000')
  await search.clear()
  await page.getByRole('button', { name: /Konfirmasi manual/ }).click()
  await expect(page.getByRole('dialog', { name: 'Transaksi selesai' })).toBeVisible()
  await page.getByRole('button', { name: 'Oke' }).click()
  await expect(summary).toContainText('Rp 526.000')

  fails = true
  await refresh.click()
  await expect(summary).toContainText('Total gagal dimuat.')
  await expect(page.getByText('ABE-BELUM-BAYAR')).toBeVisible()
  fails = false
  confirmed.length = 0
  await refresh.click()
  await expect(summary).toContainText('Rp 0')
})

test('QRIS history lets user mark a mistaken pending transaction as failed without affecting QRIS revenue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.setFixedTime(new Date('2026-11-30T17:05:00Z'))
  const mock = await mockSignedInSupabase(page, 'owner')
  const mistaken = {
    id: 'mistaken-qris',
    order_id: 'ABE-SALAH-BUAT',
    gross_amount: '75000',
    status: 'pending',
    provider_status: null as string | null,
    confirmation_source: null as string | null,
    failure_reason: null as string | null,
    created_at: '2026-11-30T17:02:00Z',
    expires_at: '2026-11-30T17:17:00Z',
    paid_at: null as string | null,
  }
  const confirmed = [{ id: 'paid-1', gross_amount: '100000' }]
  let failRpcBody: Record<string, unknown> | null = null

  await page.route('**/rest/v1/qris_payments?*', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return }
    const params = new URL(route.request().url()).searchParams
    if (params.get('select') === 'id,gross_amount') {
      const cursor = params.get('id')?.slice(3) ?? ''
      await route.fulfill({ headers, json: confirmed.filter(p => p.id > cursor) })
      return
    }
    await route.fulfill({ headers, json: [mistaken] })
  })
  await page.route('**/rest/v1/rpc/fail_qris_payment', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST,OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return }
    failRpcBody = route.request().postDataJSON() as Record<string, unknown>
    mistaken.status = 'failed'
    mistaken.provider_status = 'manual_failed'
    mistaken.confirmation_source = 'manual'
    mistaken.failure_reason = String(failRpcBody.p_reason ?? '')
    await route.fulfill({ headers, json: { status: 'failed', duplicate: false, failure_reason: mistaken.failure_reason } })
  })

  await mock.signIn()
  await page.goto('/qris.html')
  const summary = page.getByRole('region', { name: 'Total pendapatan QRIS' })
  await expect(summary).toContainText('Rp 100.000')
  await expect(page.getByText('ABE-SALAH-BUAT')).toBeVisible()

  await page.getByRole('button', { name: 'Tandai Gagal' }).click()
  const failDialog = page.getByRole('dialog', { name: /Tandai Transaksi QRIS Gagal/i })
  await expect(failDialog).toBeVisible()
  await failDialog.getByRole('button', { name: 'Pembeli bayar tunai' }).click()
  await failDialog.getByRole('button', { name: 'Ya, Tandai Gagal' }).click()

  await expect(failDialog).toBeHidden()
  expect(failRpcBody).toEqual({ p_payment_id: 'mistaken-qris', p_reason: 'Pembeli bayar tunai' })
  await expect(page.getByText('Transaksi gagal / batal')).toBeVisible()
  await expect(page.getByText('Tidak dihitung ke Total Pendapatan QRIS')).toBeVisible()
  await expect(summary).toContainText('Rp 100.000')
})

test('QRIS weekly visualization maps December 2026 into 5 exact calendar weeks (1–5 through 27–31) and Shopping uses DB RPC', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.clock.setFixedTime(new Date('2026-12-30T10:00:00Z'))
  const mock = await mockSignedInSupabase(page, 'owner')
  const payments = [
    {
      id: 'w1',
      order_id: 'ABE-DEC-W1',
      gross_amount: '50000',
      status: 'paid',
      provider_status: 'settlement',
      confirmation_source: 'notification',
      failure_reason: null,
      created_at: '2026-12-03T04:00:00Z',
      expires_at: '2026-12-03T04:15:00Z',
      paid_at: '2026-12-03T04:01:00Z', // Dec 3 WIB -> Minggu ke-1 (1–5)
    },
    {
      id: 'w2',
      order_id: 'ABE-DEC-W2',
      gross_amount: '75000',
      status: 'paid',
      provider_status: 'settlement',
      confirmation_source: 'manual',
      failure_reason: null,
      created_at: '2026-12-06T03:00:00Z',
      expires_at: '2026-12-06T03:15:00Z',
      paid_at: '2026-12-06T03:01:00Z', // Dec 6 WIB (Sunday) -> Minggu ke-2 (6–12)
    },
    {
      id: 'w5',
      order_id: 'ABE-DEC-W5',
      gross_amount: '120000',
      status: 'paid',
      provider_status: 'settlement',
      confirmation_source: 'notification',
      failure_reason: null,
      created_at: '2026-12-29T05:00:00Z',
      expires_at: '2026-12-29T05:15:00Z',
      paid_at: '2026-12-29T05:01:00Z', // Dec 29 WIB -> Minggu ke-5 (27–31)
    },
  ]

  await page.route('**/rest/v1/qris_payments?*', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return }
    const params = new URL(route.request().url()).searchParams
    if (params.get('select') === 'id,gross_amount') {
      const cursor = params.get('id')?.slice(3) ?? ''
      await route.fulfill({
        headers,
        json: payments
          .map(p => ({ id: p.id, gross_amount: p.gross_amount }))
          .filter(p => p.id > cursor),
      })
      return
    }
    await route.fulfill({ headers, json: payments })
  })

  await page.route('**/rest/v1/rpc/get_smart_restock_recommendations', async route => {
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'POST,OPTIONS',
    }
    if (route.request().method() === 'OPTIONS') { await route.fulfill({ status: 204, headers }); return }
    await route.fulfill({
      headers,
      json: [
        {
          id: ids.product,
          name: 'Lampu QRIS',
          brand: 'Philips',
          barcode: '987',
          stock: 5,
          sold7: 14,
          sold30: 36,
          sold90: 80,
          txCount7: 6,
          txCount30: 19,
          txCount90: 42,
          activeDays30: 12,
          dailyVelocity: 2,
          daysUntilEmpty: 2.5,
          isBestSeller: true,
          lastSoldAt: '2026-12-30T08:00:00Z',
          targetStock: 53,
          suggestedQty: 48,
          status: 'kritis',
          priority: 2,
          priorityScore: 95,
          priorityTier: 'sangat_prioritas',
          reason: 'Laris, habis ~3 hr · 19× dibeli (30 hr)',
        },
      ],
    })
  })

  await mock.signIn()
  await page.goto('/qris.html')

  const chart = page.getByRole('group', { name: 'Grafik mingguan QRIS' })
  await expect(chart).toBeVisible()
  await expect(chart.getByRole('button')).toHaveCount(5)
  for (const range of ['1–5', '6–12', '13–19', '20–26', '27–31']) {
    await expect(chart).toContainText(range)
  }
  await chart.getByRole('button', { name: /Minggu ke-5 tanggal 27–31/ }).click()
  await expect(page.getByText(/Minggu ke-5 \(tgl 27–31 Desember 2026\)/)).toBeVisible()
  await expect(page.getByText('Rp 120.000').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)

  // Verify Belanja uses live PostgreSQL RPC and shows Algoritma Database badge
  await page.goto('/belanja.html')
  await expect(page.getByText('Algoritma Database')).toBeVisible()
  const shoppingList = page.getByRole('region', { name: 'Daftar barang yang perlu dibeli' })
  await expect(shoppingList.getByText('19× dibeli', { exact: true })).toBeVisible()
  await expect(shoppingList.getByText('Skor 95', { exact: true })).toBeVisible()
  await expect(shoppingList.getByText('+48', { exact: true })).toBeVisible()
})

async function mockSignedInSupabase(page: Page, role: 'owner' | 'manager' | 'cashier', options: { qris?: boolean | 'legacy' | 'mismatched'; employeeInvite?: boolean; autoConfirmNotification?: boolean } = {}) {
  const userId = role === 'owner' ? ids.owner : role === 'manager' ? ids.manager : ids.cashier
  const email = role === 'owner' ? 'owner@example.test' : role === 'manager' ? 'manager@example.test' : 'cashier@example.test'
  const user = { id: userId, aud: 'authenticated', role: 'authenticated', email, created_at: new Date().toISOString(), app_metadata: {}, user_metadata: {} }
  const token = [{ alg: 'HS256', typ: 'JWT' }, { sub: userId, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 }, 'signature']
    .map(value => Buffer.from(JSON.stringify(value)).toString('base64url')).join('.')
  const headers = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'content-type': 'application/json',
  }
  let qrisConfirmCalls = 0
  let inventoryTransactionCalls = 0
  let employeeInviteCalls = 0
  let createStorePayload: Record<string, unknown> | null = null

  await page.route('http://127.0.0.1:54321/**', async route => {
    const url = new URL(route.request().url())
    const method = route.request().method()
    if (method === 'OPTIONS') { await route.fulfill({ status: 200, headers, body: '' }); return }
    if (url.pathname === '/auth/v1/token') {
      await route.fulfill({ headers, json: { access_token: token, refresh_token: 'test-refresh', expires_in: 3600, token_type: 'bearer', user } })
      return
    }
    if (url.pathname === '/auth/v1/user') { await route.fulfill({ headers, json: user }); return }
    if (url.pathname === '/rest/v1/rpc/current_store_role') { await route.fulfill({ headers, json: role }); return }
    if (url.pathname === '/rest/v1/rpc/create_owned_store') {
      createStorePayload = route.request().postDataJSON()
      await route.fulfill({ headers, json: {
        id: '00000000-0000-4000-8000-000000000012',
        owner_id: ids.owner,
        name: createStorePayload.p_name,
        address: createStorePayload.p_address,
        address_link: createStorePayload.p_address_link,
        photo: createStorePayload.p_photo,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } })
      return
    }
    if (url.pathname === '/rest/v1/stores') {
      await route.fulfill({ headers, json: [{ id: ids.store, owner_id: ids.owner, name: 'Cabang QRIS', address: 'Majalengka', address_link: '', created_at: new Date().toISOString() }] })
      return
    }
    if (url.pathname === '/rest/v1/products') {
      await route.fulfill({ headers, json: [{ id: ids.product, store_id: ids.store, nama_barang: 'Lampu QRIS', brand: 'Philips', harga: 15000, stok: 5, barcode: '987', created_at: new Date().toISOString() }] })
      return
    }
    if (['/rest/v1/history', '/rest/v1/audit_logs', '/rest/v1/store_memberships'].includes(url.pathname)) {
      await route.fulfill({ headers, json: [] })
      return
    }
    if (url.pathname === '/rest/v1/app_branding') {
      await route.fulfill({ headers, json: [{ profile_photo_url: null }] })
      return
    }
    if (url.pathname === '/functions/v1/create-qris-payment' && options.qris) {
      const now = Date.now()
      const response = {
        id: '00000000-0000-4000-8000-000000000030',
        orderId: 'ABE-TEST-QRIS',
        amount: options.qris === 'mismatched' ? 10000 : 15000,
        qrString: 'TEST-QR-PAYLOAD',
        expiresAt: new Date(now + 15 * 60 * 1000).toISOString(),
        ...(options.qris === 'legacy' ? {} : {
          merchantName: 'ABElektronik',
          createdAt: new Date(now - 1000).toISOString(),
        }),
      }
      await route.fulfill({ headers, json: response })
      return
    }
    if (url.pathname === '/functions/v1/manage-store-member' && options.employeeInvite) {
      employeeInviteCalls += 1
      await route.fulfill({ headers, json: { ok: true } })
      return
    }
    if (url.pathname === '/rest/v1/qris_payments' && options.autoConfirmNotification) {
      const select = url.searchParams.get('select')
      if (select === 'id') {
        await route.fulfill({ headers, json: [{ id: '00000000-0000-4000-8000-000000000030' }] })
        return
      }
    }
    if (url.pathname === '/rest/v1/rpc/confirm_qris_payment') {
      qrisConfirmCalls += 1
      if (options.autoConfirmNotification) {
        await route.fulfill({ headers, json: { status: 'paid' } })
        return
      }
    }
    if (url.pathname === '/rest/v1/rpc/process_inventory_transaction') inventoryTransactionCalls += 1
    await route.fulfill({ status: 400, headers, json: { message: `Unexpected request: ${method} ${url.pathname}` } })
  })

  return {
    qrisConfirmCalls: () => qrisConfirmCalls,
    inventoryTransactionCalls: () => inventoryTransactionCalls,
    employeeInviteCalls: () => employeeInviteCalls,
    createStorePayload: () => createStorePayload,
    signIn: async () => {
      await page.goto('/')
      await page.getByLabel('Email', { exact: true }).fill(email)
      await page.getByLabel('Password', { exact: true }).fill('test-password')
      await page.getByRole('button', { name: 'Masuk', exact: true }).click()
      await expect(page.getByRole('button', { name: 'Profil toko' })).toBeVisible()
    },
  }
}

async function mockAndroidPaymentSpeech(page: Page) {
  await page.route('https://raw.githubusercontent.com/alfajrin23/INVENTORY-V2/feat/qris-dynamic-midtrans/public/app-update.json**', route => route.fulfill({
    status: 200,
    json: {
      version: '1.2.8',
      title: 'ABElektronik Inventory 1.2.8',
      apkUrl: 'https://github.com/alfajrin23/INVENTORY-V2/releases/download/v1.2.8/ABElektronik-Inventory.apk',
    },
  }))
  await page.addInitScript(() => {
    localStorage.setItem('ab:last-seen-release-notes-version:v1', '1.2.8')
    const paymentNotification = () => ({
      fingerprint: 'a'.repeat(64),
      amount: 15000,
      sourcePackage: 'com.gojek.gopaymerchant',
      notificationAt: Date.now(),
      paymentSuccess: true,
    })
    const deliveredNotifications: Array<{ id: number }> = []
    const pluginHeaders = ['ABAppUpdate', 'ABQrisNotification', 'ABScreenBrightness', 'ABPaymentSpeech', 'LocalNotifications']
      .map(name => ({ name, methods: [
        { name: 'addListener', rtype: 'callback' },
        { name: 'removeListener', rtype: 'promise' },
        ...({
          ABAppUpdate: ['getAppInfo', 'canInstallPackages', 'requestInstallPermission', 'downloadAndInstall', 'exitApp'],
          ABQrisNotification: ['checkAccess', 'openSettings', 'getPendingNotifications', 'consumeNotification'],
          ABScreenBrightness: ['maximize', 'restore'],
          ABPaymentSpeech: ['speak'],
          LocalNotifications: ['checkPermissions', 'requestPermissions', 'areEnabled', 'createChannel', 'registerActionTypes', 'listChannels', 'schedule', 'getDeliveredNotifications', 'cancel', 'removeDeliveredNotificationsById'],
        } as Record<string, string[]>)[name].map(method => ({ name: method, rtype: 'promise' })),
      ] }))

    const nativePromise = (plugin: string, method: string, options: { notifications?: Array<{ id: number }>; text?: string; url?: string } = {}) => {
      ;(window as Window & { nativeCalls: Array<{ plugin: string; method: string; options?: { text?: string; url?: string; profile?: string } }> }).nativeCalls.push({ plugin, method, options })
      if (plugin === 'ABAppUpdate' && method === 'getAppInfo') return Promise.resolve({ versionName: '1.2.8', versionCode: 12 })
      if (plugin === 'ABAppUpdate' && method === 'canInstallPackages') return Promise.resolve({ granted: true })
      if (plugin === 'ABQrisNotification' && method === 'checkAccess') return Promise.resolve({ enabled: true })
      if (plugin === 'ABQrisNotification' && method === 'getPendingNotifications') return Promise.resolve({ notifications: [paymentNotification()] })
      if (plugin === 'LocalNotifications' && method === 'checkPermissions') return Promise.resolve({ display: 'granted' })
      if (plugin === 'LocalNotifications' && method === 'requestPermissions') return Promise.resolve({ display: 'granted' })
      if (plugin === 'LocalNotifications' && method === 'areEnabled') return Promise.resolve({ value: true })
      if (plugin === 'LocalNotifications' && method === 'listChannels') return Promise.resolve({ channels: [] })
      if (plugin === 'LocalNotifications' && method === 'schedule') {
        deliveredNotifications.push(...(options.notifications ?? []))
        return Promise.resolve({ notifications: options.notifications ?? [] })
      }
      if (plugin === 'LocalNotifications' && method === 'getDeliveredNotifications') return Promise.resolve({ notifications: deliveredNotifications })
      return Promise.resolve({})
    }
    Object.assign(window, {
      nativeCalls: [] as Array<{ plugin: string; method: string; options?: { text?: string; url?: string; profile?: string } }>,
      androidBridge: {},
      Capacitor: {
        PluginHeaders: pluginHeaders,
        nativePromise,
        nativeCallback: (_plugin: string, _method: string, _options: unknown) => Promise.resolve(`listener-${Date.now()}`),
      },
    })
  })
}

test('QRIS checkout shows the server-provided merchant name without confirming payment', async ({ page }) => {
  const mock = await mockSignedInSupabase(page, 'owner', { qris: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await mock.signIn()

  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  await page.getByLabel('Input barcode manual').fill('987')
  await page.getByRole('button', { name: 'Cari barcode' }).click()
  await page.getByRole('button', { name: 'Proses', exact: true }).click()
  await page.getByRole('button', { name: /^QRIS/ }).click()

  await expect(page.getByRole('heading', { name: 'QRIS pembayaran' })).toBeVisible()
  await expect(page.getByText(/Merchant: ABElektronik/)).toBeVisible()
  const qrisDialog = page.getByRole('dialog').filter({ hasText: 'Merchant: ABElektronik' })
  await expect(qrisDialog.getByText(/Rp\s*15\.000/).last()).toBeVisible()
  expect(mock.qrisConfirmCalls()).toBe(0)
  expect(mock.inventoryTransactionCalls()).toBe(0)
})

test('QRIS checkout accepts the existing server response shape and still checks the amount', async ({ page }) => {
  const legacyMock = await mockSignedInSupabase(page, 'owner', { qris: 'legacy' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await legacyMock.signIn()

  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  await page.getByLabel('Input barcode manual').fill('987')
  await page.getByRole('button', { name: 'Cari barcode' }).click()
  await page.getByRole('button', { name: 'Proses', exact: true }).click()
  await page.getByRole('button', { name: /^QRIS/ }).click()

  const qrisDialog = page.getByRole('dialog').filter({ hasText: 'Merchant: ABElektronik' })
  await expect(qrisDialog).toBeVisible()
  await expect(qrisDialog.getByText(/Rp\s*15\.000/).last()).toBeVisible()
  expect(legacyMock.qrisConfirmCalls()).toBe(0)
  expect(legacyMock.inventoryTransactionCalls()).toBe(0)

  await resetSignIn(page)
  const mismatchedMock = await mockSignedInSupabase(page, 'owner', { qris: 'mismatched' })
  await mismatchedMock.signIn()
  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  await page.getByLabel('Input barcode manual').fill('987')
  await page.getByRole('button', { name: 'Cari barcode' }).click()
  await page.getByRole('button', { name: 'Proses', exact: true }).click()
  await page.getByRole('button', { name: /^QRIS/ }).click()

  await expect(page.getByText('QRIS dari server tidak sesuai dengan total keranjang. Transaksi belum dibuat.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'QRIS pembayaran' })).toHaveCount(0)
  expect(mismatchedMock.qrisConfirmCalls()).toBe(0)
  expect(mismatchedMock.inventoryTransactionCalls()).toBe(0)
})

test('successful GoPay notification speaks the confirmed QRIS amount on Android', async ({ page }) => {
  await mockAndroidPaymentSpeech(page)
  const mock = await mockSignedInSupabase(page, 'owner', { qris: true, autoConfirmNotification: true })
  await page.setViewportSize({ width: 1440, height: 900 })
  await mock.signIn()

  await page.getByRole('button', { name: 'Scan', exact: true }).click()
  await page.getByLabel('Input barcode manual').fill('987')
  await page.getByRole('button', { name: 'Cari barcode' }).click()
  await page.getByRole('button', { name: 'Proses', exact: true }).click()
  await page.getByRole('button', { name: /^QRIS/ }).click()

  await expect.poll(async () => page.evaluate(() =>
    (window as Window & { nativeCalls: Array<{ plugin: string; method: string; options?: { text?: string } }> }).nativeCalls
      .find(call => call.plugin === 'ABPaymentSpeech' && call.method === 'speak')?.options?.text,
  )).toBe('Pembayaran Berhasil Melalui QRIS sebesar lima belas ribu rupiah.')
  expect(mock.qrisConfirmCalls()).toBe(1)
})

test('new GitHub APK triggers the update popup and can be downloaded from Settings', async ({ page }) => {
  await mockAndroidPaymentSpeech(page)
  await mockSignedInSupabase(page, 'owner')
  const apkUrl = 'https://github.com/alfajrin23/INVENTORY-V2/releases/download/v1.2.10/ABElektronik-Inventory.apk'
  await page.route('https://api.github.com/**', async route => {
    await route.fulfill({
      status: 403,
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      json: { message: 'API rate limit exceeded' },
    })
  })
  await page.route('https://raw.githubusercontent.com/alfajrin23/INVENTORY-V2/feat/qris-dynamic-midtrans/public/app-update.json**', route => route.fulfill({
    status: 200,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
    json: {
      version: '1.2.10',
      title: 'ABElektronik Inventory 1.2.10',
      body: 'Pemeriksaan update memakai manifest publik. Volume media QRIS dipulihkan setelah suara selesai.',
      apkUrl,
      releaseUrl: 'https://github.com/alfajrin23/INVENTORY-V2/releases/tag/v1.2.10',
      publishedAt: new Date().toISOString(),
    },
  }))
  await page.goto('/')
  await page.getByLabel('Email', { exact: true }).fill('owner@example.test')
  await page.getByLabel('Password', { exact: true }).fill('test-password')
  await page.getByRole('button', { name: 'Masuk', exact: true }).click()
  const updateDialog = page.getByRole('dialog').filter({ hasText: 'Update aplikasi tersedia' })
  await expect(updateDialog).toBeVisible()
  await updateDialog.getByRole('button', { name: 'Nanti' }).click()
  await expect(page.getByText('Cabang QRIS').first()).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/pengaturan.html')
  await page.getByRole('link', { name: /Update aplikasi/i }).click()
  await page.getByRole('button', { name: 'Cek versi terbaru' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Versi 1.2.10 tersedia' })).toBeVisible()
  await page.getByRole('button', { name: 'Download asset & update' }).click()

  await expect.poll(async () => page.evaluate(() =>
    (window as Window & { nativeCalls: Array<{ plugin: string; method: string; options?: { url?: string } }> }).nativeCalls
      .find(call => call.plugin === 'ABAppUpdate' && call.method === 'downloadAndInstall')?.options?.url,
  )).toBe(apkUrl)
})

test('QRIS voice profile can be selected and previewed from Settings', async ({ page }) => {
  await mockAndroidPaymentSpeech(page)
  const mock = await mockSignedInSupabase(page, 'owner')
  await mock.signIn()
  await page.goto('/pengaturan.html')

  await page.getByRole('link', { name: /Suara konfirmasi QRIS/i }).click()
  await page.getByRole('button', { name: /Perempuan formal/ }).click()
  await page.getByRole('button', { name: 'Putar contoh suara' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Terpilih: Perempuan formal' })).toBeVisible()
  await expect.poll(async () => page.evaluate(() =>
    (window as Window & { nativeCalls: Array<{ plugin: string; method: string; options?: { text?: string; profile?: string } }> }).nativeCalls
      .find(call => call.plugin === 'ABPaymentSpeech' && call.method === 'speak')?.options,
  )).toMatchObject({
    profile: 'female_formal',
    text: 'Pembayaran Berhasil Melalui QRIS sebesar seratus lima puluh ribu rupiah.',
  })
})

test('settings features open separate pages from the settings menu', async ({ page }) => {
  const mock = await mockSignedInSupabase(page, 'owner')
  await mock.signIn()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/pengaturan.html')

  await expect(page.getByRole('heading', { name: 'Update Aplikasi', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Suara Konfirmasi QRIS', exact: true })).toHaveCount(0)

  const backToSettings = () => page.getByRole('link', { name: 'Kembali ke Pengaturan' })
  await page.getByRole('link', { name: /Update aplikasi/i }).click()
  await expect(page.getByRole('heading', { name: 'Update Aplikasi', exact: true }).first()).toBeVisible()
  await backToSettings().click()

  await page.getByRole('link', { name: /Suara konfirmasi QRIS/i }).click()
  await expect(page.getByRole('heading', { name: 'Suara Konfirmasi QRIS', exact: true }).first()).toBeVisible()
  await backToSettings().click()

  await page.getByRole('link', { name: 'Pengaturan QRIS' }).click()
  await expect(page.getByRole('heading', { name: 'Pengaturan QRIS', exact: true }).first()).toBeVisible()
  await backToSettings().click()

  await page.getByRole('link', { name: 'Printer thermal' }).click()
  await expect(page.getByRole('heading', { name: 'Printer Thermal', exact: true }).first()).toBeVisible()
})

test('owner can invite a manager by email and cashier is limited to outgoing scanner and QRIS history', async ({ page }) => {
  const ownerMock = await mockSignedInSupabase(page, 'owner', { employeeInvite: true })
  await ownerMock.signIn()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profilsetting.html')
  await expect(page.getByRole('heading', { name: 'Cabang & Karyawan' })).toBeVisible()
  await page.getByLabel('Email karyawan').fill('manager@example.test')
  await page.getByLabel('Jabatan').click()
  await page.getByRole('option', { name: 'Manager' }).click()
  await page.getByRole('button', { name: 'Undang' }).click()
  await expect(page.getByText(/Karyawan menetapkan password melalui tautan undangan/)).toBeVisible()
  expect(ownerMock.employeeInviteCalls()).toBe(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  await resetSignIn(page)
  const cashierMock = await mockSignedInSupabase(page, 'cashier')
  await cashierMock.signIn()
  await expect(page.getByRole('heading', { name: 'Transaksi barang keluar' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Buka Voice AI' })).toHaveCount(0)
  await page.goto('/databarang.html')
  await expect(page.getByRole('alert')).toContainText('hanya dapat mencatat barang keluar')
  await page.goto('/profilsetting.html')
  await expect(page.getByRole('button', { name: 'Tambah Toko' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Cabang & Karyawan' })).toHaveCount(0)
})

test('owner can add a branch and manager cannot open the branch creation form', async ({ page }) => {
  const ownerMock = await mockSignedInSupabase(page, 'owner')
  await ownerMock.signIn()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/profilsetting.html')

  await page.getByRole('button', { name: 'Tambah Toko' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('heading', { name: 'Tambah Toko Baru' })).toBeVisible()
  await dialog.getByLabel('Nama Toko').fill('Cabang Cirebon')
  await dialog.getByLabel('Alamat Toko').fill('Jalan Cirebon')
  await dialog.getByLabel('Link Lokasi URL').fill('https://maps.google.com/?q=cirebon')
  await dialog.getByRole('button', { name: 'Simpan' }).click()

  await expect(page.getByText('Toko baru dibuat')).toBeVisible()
  expect(ownerMock.createStorePayload()).toMatchObject({
    p_name: 'Cabang Cirebon',
    p_address: 'Jalan Cirebon',
    p_address_link: 'https://maps.google.com/?q=cirebon',
    p_photo: null,
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

  await resetSignIn(page)
  const managerMock = await mockSignedInSupabase(page, 'manager')
  await managerMock.signIn()
  await page.goto('/profilsetting.html')
  await expect(page.getByRole('heading', { name: 'Cabang & Karyawan' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Tambah Toko' })).toHaveCount(0)
})
