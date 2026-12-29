import {
  ArrowLeft,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Minus,
  Plus,
  Printer,
  QrCode,
  Receipt,
  ScanLine,
  ShoppingCart,
  Trash2,
} from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { useNavigate } from 'react-router-dom'

import { ScannerDialog } from '@/components/inventory/scanner-dialog'
import { ProductCategoryBadge } from '@/components/shared/product-category-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { prepareInventoryNotification, showQrisPaymentNotification } from '@/lib/android-notifications'
import { dateTimeLabel, formatCurrency } from '@/lib/format'
import { speakQrisPaymentReceived } from '@/lib/qris-speech'
import { demoEnabled, supabase } from '@/lib/supabase'
import { maximizeQrBrightness, restoreQrBrightness } from '@/lib/screen-brightness'
import { routes } from '@/lib/navigation'
import { downloadReceiptPdf, printReceiptWindow } from '@/lib/pdf'
import { MAX_QRIS_AMOUNT } from '@/lib/qris-payload'
import { isValidMerchantPaymentNotification, QrisNotificationAccess, type MerchantPaymentNotification } from '@/lib/qris-notification'
import type { CartItem, Product, ProductInput, TransactionCategory } from '@/lib/types'

const VoiceDialog = lazy(() => import('./voice-dialog').then(m => ({ default: m.VoiceDialog })))

type TransactionWorkflowProps = {
  voiceOpen: boolean
  onVoiceOpenChange: (open: boolean) => void
  scannerOpen: boolean
  onScannerOpenChange: (open: boolean) => void
}

type QrisPaymentDisplay = {
  id: string
  orderId: string
  amount: number
  merchantName: string
  qrString: string
  createdAt: string
  expiresAt: string
}

type QrisPaymentStatus = 'creating' | 'pending' | 'paid' | 'expired' | 'failed' | 'inventory_error'

function clampQuantity(value: number, max: number, category: TransactionCategory) {
  if (!Number.isFinite(value) || value < 1) {
    return 1
  }

  if (category === 'keluar') {
    return Math.min(Math.floor(value), Math.max(max, 1))
  }

  return Math.floor(value)
}

async function qrisFunctionErrorMessage(error: unknown) {
  const failure = error as { message?: unknown; context?: unknown } | null
  const response = failure?.context
  if (response instanceof Response) {
    const body = await response.clone().json().catch(() => null) as { error?: unknown; message?: unknown } | null
    if (typeof body?.error === 'string') return body.error
    if (typeof body?.message === 'string') return body.message
    return `Layanan QRIS merespons HTTP ${response.status}.`
  }

  const message = typeof failure?.message === 'string' ? failure.message : ''
  if (/failed to send a request to the edge function/i.test(message)) {
    return 'Layanan QRIS tidak dapat dihubungi. Periksa koneksi internet dan pastikan Edge Function create-qris-payment sudah di-deploy pada project Supabase aplikasi.'
  }
  return message || 'QRIS gagal dibuat. Periksa koneksi dan konfigurasi pembayaran.'
}

export function TransactionWorkflow({ scannerOpen, onScannerOpenChange, voiceOpen, onVoiceOpenChange }: TransactionWorkflowProps) {
  const navigate = useNavigate()
  const { products, activeStore, storeRole, processTransaction, addProduct: createInventoryProduct, refresh } = useInventory()
  const isCashier = storeRole === 'cashier'
  const { showToast } = useToast()
  const [cartOpen, setCartOpen] = useState(false)
  const [resultOpen, setResultOpen] = useState(false)
  const [paymentChoiceOpen, setPaymentChoiceOpen] = useState(false)
  const [qrisOpen, setQrisOpen] = useState(false)
  const [qrisCreating, setQrisCreating] = useState(false)
  const [qrisPayment, setQrisPayment] = useState<QrisPaymentDisplay | null>(null)
  const [qrisPaymentStatus, setQrisPaymentStatus] = useState<QrisPaymentStatus>('creating')
  const [qrisConfirming, setQrisConfirming] = useState(false)
  const [qrisFailure, setQrisFailure] = useState('')
  const [qrisImage, setQrisImage] = useState<{ paymentId: string; dataUrl: string } | null>(null)
  const [qrisTime, setQrisTime] = useState(0)
  const [cashTendered, setCashTendered] = useState('')
  const [receiptOpen, setReceiptOpen] = useState(false)
  const [category, setCategory] = useState<TransactionCategory>('keluar')
  const [items, setItems] = useState<CartItem[]>([])
  const [lastItems, setLastItems] = useState<CartItem[]>([])
  const [lastCategory, setLastCategory] = useState<TransactionCategory>('keluar')
  const [qrisItems, setQrisItems] = useState<CartItem[]>([])
  const [processing, setProcessing] = useState(false)
  const submitLock = useRef(false)
  const completedPayment = useRef('')
  const notifiedPayment = useRef('')
  const spokenPayment = useRef('')
  const qrisConfirmationLock = useRef(false)
  const handledNotificationFingerprints = useRef(new Set<string>())
  const deferredNotificationPayments = useRef(new Map<string, string>())
  const notificationRetryAt = useRef(new Map<string, number>())
  const notificationRetryDelay = useRef(new Map<string, number>())
  const warnedNotificationFingerprints = useRef(new Set<string>())
  const [merchantNotificationAccess, setMerchantNotificationAccess] = useState(false)

	  const commitTransaction = async (cart: CartItem[], kind: TransactionCategory) => {
	    if (submitLock.current) throw new Error('Transaksi sedang diproses')
	    submitLock.current = true
	    try {
      await processTransaction({ category: kind, items: cart, operator: 'Kasir' })
	      setLastItems(cart); setLastCategory(kind)
	    } finally { submitLock.current = false }
	  }

  const prepareVoiceCart = async (cart: CartItem[], kind: TransactionCategory) => {
    setCategory(kind)
    setItems(cart)
    setCartOpen(true)
    showToast('Hasil Voice AI masuk keranjang. Periksa lalu tekan Proses.', 'success')
  }

  const total = useMemo(
    () => items.reduce((sum, item) => sum + item.product.harga * item.quantity, 0),
    [items],
  )

  const addProduct = (product: Product) => {
    setItems((current) => {
      const existing = current.find((item) => item.product.id === product.id)
      if (existing) {
        return current.map((item) =>
          item.product.id === product.id
            ? {
                ...item,
                quantity: clampQuantity(item.quantity + 1, item.product.stok, category),
              }
            : item,
        )
      }

      return [...current, { product, quantity: 1 }]
    })
    showToast(`${product.namaBarang} masuk keranjang`, 'success')
    onScannerOpenChange(false)
    setCartOpen(true)
  }

  const updateQuantity = (productId: string, quantity: number) => {
    setItems((current) =>
      current.map((item) =>
        item.product.id === productId
          ? { ...item, quantity: clampQuantity(quantity, item.product.stok, category) }
          : item,
      ),
    )
  }

  const removeItem = (productId: string) => {
    setItems((current) => current.filter((item) => item.product.id !== productId))
  }

  const finishCashTransaction = async () => {
    if (submitLock.current) return
    if (!items.length) {
      showToast('Keranjang masih kosong', 'error')
      return
    }

    setProcessing(true)
    try {
      await commitTransaction(items, category)
      setItems([])
      setCartOpen(false)
      setPaymentChoiceOpen(false)
      setResultOpen(true)
      showToast(category === 'keluar' ? 'Pembayaran tunai dan transaksi berhasil diproses.' : 'Transaksi barang masuk berhasil diproses.', 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Transaksi gagal diproses'
      showToast(message, 'error')
    } finally {
      setProcessing(false)
    }
  }

  const handleProcess = async () => {
    if (submitLock.current || processing || qrisCreating) return
    if (!items.length) {
      showToast('Keranjang masih kosong', 'error')
      return
    }
    if (qrisPayment && (qrisPaymentStatus === 'pending' || qrisPaymentStatus === 'creating')) {
      setQrisOpen(true)
      showToast('Selesaikan atau tunggu QRIS aktif sebelum membuat pembayaran baru.', 'info')
      return
    }
    if (category === 'masuk') {
      await finishCashTransaction()
      return
    }
    setCashTendered('')
    setPaymentChoiceOpen(true)
  }

  const handleCreateQrisPayment = async () => {
    if (qrisCreating || !items.length) return
    if (total > MAX_QRIS_AMOUNT) {
      showToast('QRIS lokal mendukung transaksi sampai Rp10.000.000.', 'error')
      return
    }
    const client = supabase
    if (!client || demoEnabled || !activeStore?.id) {
      showToast('QRIS dinamis memerlukan koneksi Supabase dan QRIS merchant di menu Pengaturan.', 'error')
      return
    }
    setQrisCreating(true)
    setProcessing(true)
    setQrisFailure('')
    setPaymentChoiceOpen(false)
    try {
      if (Capacitor.isNativePlatform()) {
        await prepareInventoryNotification(true).catch(error => {
          showToast(error instanceof Error ? error.message : 'Izin notifikasi pembayaran belum aktif.', 'info')
        })
      }
      const clientRequestId = crypto.randomUUID()
      const { data, error } = await client.functions.invoke('create-qris-payment', {
        body: {
          storeId: activeStore.id,
          clientRequestId,
          expectedAmount: total,
          items: items.map(item => ({ productId: item.product.id, quantity: item.quantity })),
        },
      })
      if (error) throw new Error(await qrisFunctionErrorMessage(error))
      const amount = Number(data?.amount)
      if (!data || typeof data.qrString !== 'string' || !data.qrString.trim()
          || typeof data.id !== 'string' || !data.id.trim()) {
        throw new Error('Layanan QRIS mengirim data pembayaran yang tidak lengkap. Transaksi belum dibuat.')
      }
      if (!Number.isSafeInteger(amount) || amount !== total) {
        throw new Error('QRIS dari server tidak sesuai dengan total keranjang. Transaksi belum dibuat.')
      }
      const responseTime = new Date()
      const createdAt = typeof data.createdAt === 'string' && Number.isFinite(Date.parse(data.createdAt))
        ? data.createdAt
        : responseTime.toISOString()
      const expiresAt = typeof data.expiresAt === 'string' && Number.isFinite(Date.parse(data.expiresAt))
        ? data.expiresAt
        : new Date(responseTime.getTime() + 15 * 60 * 1000).toISOString()
      const merchantName = typeof data.merchantName === 'string' && data.merchantName.trim()
        ? data.merchantName.trim()
        : 'ABElektronik'
      setQrisItems(items.map(item => ({ ...item })))
      setQrisPayment({
        id: data.id,
        orderId: typeof data.orderId === 'string' && data.orderId.trim() ? data.orderId : data.id,
        amount,
        merchantName,
        qrString: data.qrString,
        createdAt,
        expiresAt,
      })
      setQrisPaymentStatus('pending')
      setQrisOpen(true)
      setCartOpen(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'QRIS gagal dibuat.'
      setQrisFailure(message)
      showToast(message, 'error')
    } finally {
      setQrisCreating(false)
      setProcessing(false)
    }
  }

  const announceQrisPayment = useCallback((paymentId: string, amount: number) => {
    if (spokenPayment.current === paymentId || !Capacitor.isNativePlatform()) return
    spokenPayment.current = paymentId
    void speakQrisPaymentReceived(amount).catch(error => {
      console.error('Suara konfirmasi QRIS gagal diputar.', error)
      showToast('Pembayaran QRIS sudah dikonfirmasi, tetapi suara gagal diputar. Periksa volume media dan mesin Text-to-Speech Android.', 'error')
    })
  }, [showToast])

  const completeQrisPayment = useCallback(async (paymentId: string, receivedAmount?: number) => {
    if (completedPayment.current === paymentId || !activeStore) return
    completedPayment.current = paymentId
    setQrisPaymentStatus('paid')
    announceQrisPayment(paymentId, receivedAmount ?? qrisPayment?.amount ?? total)
    setLastItems(qrisItems)
    setLastCategory('keluar')
    setItems([])
    setCartOpen(false)
    setPaymentChoiceOpen(false)
    setQrisOpen(false)
    await refresh().catch(error => showToast(error instanceof Error ? error.message : 'Stok berhasil disimpan; tampilan perlu dimuat ulang.', 'info'))
    setResultOpen(true)
    showToast(`Pembayaran QRIS ${formatCurrency(qrisPayment?.amount ?? total)} berhasil diterima.`, 'success')
    if (notifiedPayment.current !== paymentId && Capacitor.isNativePlatform()) {
      notifiedPayment.current = paymentId
      void showQrisPaymentNotification(activeStore.name, formatCurrency(qrisPayment?.amount ?? total))
        .catch(() => showToast('Pembayaran tercatat. Izin notifikasi perangkat perlu diperiksa.', 'info'))
    }
  }, [activeStore, announceQrisPayment, qrisItems, qrisPayment?.amount, refresh, showToast, total])

  const confirmQrisPayment = useCallback(async (notification?: MerchantPaymentNotification) => {
    const client = supabase
    if (!client || !qrisPayment || qrisConfirmationLock.current) return false
    qrisConfirmationLock.current = true
    setQrisConfirming(true)
    try {
      const { data, error } = await client.rpc('confirm_qris_payment', notification ? {
        p_payment_id: qrisPayment.id,
        p_confirmation_method: 'notification',
        p_notification_amount: notification.amount,
        p_source_package: notification.sourcePackage,
        p_notification_at: new Date(notification.notificationAt).toISOString(),
        p_event_fingerprint: notification.fingerprint,
      } : { p_payment_id: qrisPayment.id })
      if (error) throw error
      const result = data as { status?: QrisPaymentStatus; message?: string } | null
      if (result?.status === 'paid') {
        setQrisPaymentStatus('paid')
        await completeQrisPayment(qrisPayment.id, notification?.amount ?? qrisPayment.amount)
        if (notification) showToast(`Notifikasi GoPay cocok dengan ${formatCurrency(notification.amount)} dan satu QRIS aktif. Pembayaran dikonfirmasi.`, 'success')
        return true
      } else if (result?.status === 'inventory_error') {
        setQrisPaymentStatus('inventory_error')
        announceQrisPayment(qrisPayment.id, notification?.amount ?? qrisPayment.amount)
        setQrisFailure(result.message ?? 'Dana diterima, tetapi stok perlu ditinjau admin.')
        showToast('Dana dikonfirmasi, tetapi stok perlu ditinjau admin.', 'error')
        if (notifiedPayment.current !== qrisPayment.id && activeStore && Capacitor.isNativePlatform()) {
          notifiedPayment.current = qrisPayment.id
          void showQrisPaymentNotification(activeStore.name, formatCurrency(qrisPayment.amount)).catch(() => {})
        }
        return true
      } else {
        throw new Error('Status konfirmasi QRIS tidak dikenali. Periksa Riwayat QRIS.')
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Konfirmasi pembayaran QRIS gagal.', 'error')
      return false
    } finally {
      qrisConfirmationLock.current = false
      setQrisConfirming(false)
    }
  }, [activeStore, announceQrisPayment, completeQrisPayment, qrisPayment, showToast])

  const handleConfirmQrisPayment = () => { void confirmQrisPayment() }

  const scheduleNotificationRetry = useCallback((fingerprint: string, minimumDelay = 5_000) => {
    const previousDelay = notificationRetryDelay.current.get(fingerprint) ?? minimumDelay
    const nextDelay = Math.min(Math.max(minimumDelay, previousDelay * 2), 5 * 60_000)
    notificationRetryDelay.current.set(fingerprint, nextDelay)
    notificationRetryAt.current.set(fingerprint, Date.now() + nextDelay)
  }, [])

  const handleMerchantNotification = useCallback(async (notification: MerchantPaymentNotification) => {
    if (!isValidMerchantPaymentNotification(notification) || !qrisPayment || !activeStore
        || qrisPaymentStatus !== 'pending' || handledNotificationFingerprints.current.has(notification.fingerprint)
        || deferredNotificationPayments.current.get(notification.fingerprint) === qrisPayment.id
        || (notificationRetryAt.current.get(notification.fingerprint) ?? 0) > Date.now()) return
    handledNotificationFingerprints.current.add(notification.fingerprint)

    const notificationAt = new Date(notification.notificationAt)
    const createdAt = new Date(qrisPayment.createdAt)
    const expiresAt = new Date(qrisPayment.expiresAt)
    if (notification.amount !== qrisPayment.amount || notificationAt < createdAt || notificationAt > expiresAt) {
      handledNotificationFingerprints.current.delete(notification.fingerprint)
      deferredNotificationPayments.current.set(notification.fingerprint, qrisPayment.id)
      return
    }

    const client = supabase
    if (!client) {
      handledNotificationFingerprints.current.delete(notification.fingerprint)
      scheduleNotificationRetry(notification.fingerprint)
      return
    }
    const notificationTime = notificationAt.toISOString()
    const { data, error } = await client.from('qris_payments').select('id')
      .eq('store_id', activeStore.id)
      .eq('gross_amount', notification.amount)
      .eq('status', 'pending')
      .lte('created_at', notificationTime)
      .gte('expires_at', notificationTime)
    if (error) {
      handledNotificationFingerprints.current.delete(notification.fingerprint)
      scheduleNotificationRetry(notification.fingerprint)
      if (!warnedNotificationFingerprints.current.has(notification.fingerprint)) {
        warnedNotificationFingerprints.current.add(notification.fingerprint)
        showToast('Notifikasi terbaca, tetapi daftar pembayaran belum dapat diperiksa. Sistem akan mencoba lagi otomatis.', 'info')
      }
      return
    }
    if (data?.length !== 1 || data[0]?.id !== qrisPayment.id) {
      handledNotificationFingerprints.current.delete(notification.fingerprint)
      scheduleNotificationRetry(notification.fingerprint, 30_000)
      if (!warnedNotificationFingerprints.current.has(notification.fingerprint)) {
        warnedNotificationFingerprints.current.add(notification.fingerprint)
        showToast('Notifikasi terbaca, tetapi pembayaran belum dapat dipasangkan secara unik. Sistem akan mencoba lagi otomatis.', 'info')
      }
      return
    }

    const confirmed = await confirmQrisPayment(notification)
    if (!confirmed) {
      handledNotificationFingerprints.current.delete(notification.fingerprint)
      scheduleNotificationRetry(notification.fingerprint)
      if (!warnedNotificationFingerprints.current.has(notification.fingerprint)) {
        warnedNotificationFingerprints.current.add(notification.fingerprint)
        showToast('Konfirmasi otomatis tertunda. Sistem akan mencoba lagi tanpa menghapus notifikasi.', 'info')
      }
      return
    }

    notificationRetryAt.current.delete(notification.fingerprint)
    notificationRetryDelay.current.delete(notification.fingerprint)
    deferredNotificationPayments.current.delete(notification.fingerprint)
    warnedNotificationFingerprints.current.delete(notification.fingerprint)
    await QrisNotificationAccess.consumeNotification({ fingerprint: notification.fingerprint }).catch(() => undefined)
  }, [activeStore, confirmQrisPayment, qrisPayment, qrisPaymentStatus, scheduleNotificationRetry, showToast])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let alive = true
    let removeListener: (() => Promise<void>) | null = null
    let retryTimer: number | undefined
    let readingPending = false
    const checkAccess = () => {
      void QrisNotificationAccess.checkAccess().then(result => { if (alive) setMerchantNotificationAccess(result.enabled) }).catch(() => { if (alive) setMerchantNotificationAccess(false) })
    }
    checkAccess()
    window.addEventListener('focus', checkAccess)
    document.addEventListener('visibilitychange', checkAccess)
    if (!qrisPayment || qrisPaymentStatus !== 'pending') {
      return () => {
        alive = false
        window.removeEventListener('focus', checkAccess)
        document.removeEventListener('visibilitychange', checkAccess)
      }
    }
    const setup = async () => {
      const access = await QrisNotificationAccess.checkAccess()
      if (!alive) return
      setMerchantNotificationAccess(access.enabled)
      if (!access.enabled) return
      const listener = await QrisNotificationAccess.addListener('paymentNotification', notification => {
        void handleMerchantNotification(notification)
      })
      removeListener = () => listener.remove()
      if (!alive) { await listener.remove(); return }
      const processPendingNotifications = async () => {
        if (readingPending || !alive) return
        readingPending = true
        try {
          const pending = await QrisNotificationAccess.getPendingNotifications()
          if (alive) pending.notifications.forEach(notification => { void handleMerchantNotification(notification) })
        } finally {
          readingPending = false
        }
      }
      await processPendingNotifications()
      retryTimer = window.setInterval(() => { void processPendingNotifications().catch(() => undefined) }, 5_000)
    }
    void setup().catch(() => showToast('Notifikasi pembayaran belum dapat dibaca. Konfirmasi manual setelah mengecek GoPay Merchant.', 'info'))
    return () => {
      alive = false
      window.removeEventListener('focus', checkAccess)
      document.removeEventListener('visibilitychange', checkAccess)
      if (retryTimer !== undefined) window.clearInterval(retryTimer)
      if (removeListener) void removeListener()
    }
  }, [handleMerchantNotification, merchantNotificationAccess, qrisPayment, qrisPaymentStatus, showToast])

  const openMerchantNotificationSettings = async () => {
    try {
      await QrisNotificationAccess.openSettings()
      showToast('Aktifkan akses notifikasi untuk Inventory, lalu kembali ke layar QRIS.', 'info')
    } catch { showToast('Pengaturan akses notifikasi Android tidak dapat dibuka.', 'error') }
  }

  useEffect(() => {
    if (!qrisOpen || !qrisPayment) return
    let alive = true
    void import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(qrisPayment.qrString, {
      errorCorrectionLevel: 'M', margin: 2, width: 360,
      color: { dark: '#000000', light: '#ffffff' },
    })).then(dataUrl => { if (alive) setQrisImage({ paymentId: qrisPayment.id, dataUrl }) }).catch(() => {
      if (alive) setQrisFailure('Gambar QRIS gagal dibuat di perangkat ini.')
    })
    void maximizeQrBrightness().catch(() => showToast('Kecerahan otomatis tidak tersedia di perangkat ini.', 'info'))
    const timer = window.setInterval(() => setQrisTime(Date.now()), 1000)
    return () => {
      alive = false
      window.clearInterval(timer)
      void restoreQrBrightness()
    }
  }, [qrisOpen, qrisPayment, showToast])

  useEffect(() => {
    const client = supabase
    if (!qrisPayment || !client || qrisPaymentStatus !== 'pending') return
    let alive = true
    const checkStatus = async () => {
      const { data, error } = await client.from('qris_payments')
        .select('status, failure_reason')
        .eq('id', qrisPayment.id)
        .maybeSingle()
      if (!alive || error || !data) return
      const status = data.status as QrisPaymentStatus
      setQrisPaymentStatus(status)
      setQrisFailure(data.failure_reason ?? '')
      if (status === 'paid') await completeQrisPayment(qrisPayment.id)
      if (status === 'inventory_error') {
        announceQrisPayment(qrisPayment.id, qrisPayment.amount)
        showToast('Dana QRIS dikonfirmasi, tetapi stok perlu ditinjau admin.', 'error')
        if (notifiedPayment.current !== qrisPayment.id && activeStore && Capacitor.isNativePlatform()) {
          notifiedPayment.current = qrisPayment.id
          void showQrisPaymentNotification(activeStore.name, formatCurrency(qrisPayment.amount)).catch(() => {})
        }
      }
    }
    const channel = client.channel(`qris-payment-${qrisPayment.id}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'qris_payments', filter: `id=eq.${qrisPayment.id}`,
      }, () => { void checkStatus() })
      .subscribe()
    void checkStatus()
    const poll = window.setInterval(() => { void checkStatus() }, 4000)
    return () => {
      alive = false
      window.clearInterval(poll)
      void client.removeChannel(channel)
    }
  }, [qrisPayment, qrisPaymentStatus, announceQrisPayment, completeQrisPayment, showToast, activeStore])

  const handleMissingBarcode = (barcode: string) => {
    sessionStorage.setItem('pendingBarcode', barcode)
    onScannerOpenChange(false)
    navigate(routes.products)
  }

  const handleVoiceCreateProduct = async (product: ProductInput) => {
    await createInventoryProduct(product)
    showToast('Barang baru berhasil ditambahkan', 'success')
  }

  return (
    <>
      {!isCashier && voiceOpen && <Suspense fallback={<p role="status" className="fixed bottom-28 left-4 z-[60] rounded-xl bg-slate-900 p-4 text-white">Menyiapkan Voice AI?</p>}>
        <VoiceDialog
          key={activeStore?.id}
          products={products}
	          activeStoreId={activeStore?.id}
	          onClose={() => onVoiceOpenChange(false)}
	          onConfirm={prepareVoiceCart}
	          onCreateProduct={handleVoiceCreateProduct}
	        />
      </Suspense>}
      <ScannerDialog
        open={scannerOpen}
        onOpenChange={onScannerOpenChange}
        products={products}
        onDetected={addProduct}
        onMissingBarcode={handleMissingBarcode}
      />

      <Dialog open={cartOpen} onOpenChange={open => { if (!submitLock.current && !qrisCreating) setCartOpen(open) }}>
        <DialogContent className="max-h-[92vh] overflow-hidden border-white/12 bg-[#131c31]/98 p-0 text-white shadow-2xl sm:max-w-3xl max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl">
          <DialogHeader className="px-5 pt-5">
            <DialogTitle className="flex items-center gap-2 text-xl text-white">
              <ShoppingCart className="size-5 text-blue-400" />
              Keranjang Transaksi
            </DialogTitle>
            <DialogDescription className="text-white/58">
              {items.length} item aktif - {activeStore?.name ?? 'Pilih toko'}
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[56vh] space-y-3 overflow-y-auto px-5 py-4">
            {items.map((item) => (
              <div
                key={item.product.id}
                className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-4 sm:grid-cols-[1fr_auto]"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <ProductCategoryBadge namaBarang={item.product.namaBarang} brand={item.product.brand} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate font-semibold text-white">{item.product.namaBarang}</h3>
                      <Badge className="bg-blue-400/18 text-blue-200">{item.product.brand}</Badge>
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-white/54">{item.product.barcode}</p>
                    <p className="mt-1.5 text-sm text-white/68">
                      Stok {item.product.stok} · {formatCurrency(item.product.harga)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:justify-between">
                  <span className="font-mono text-sm font-bold text-emerald-400">
                    {formatCurrency(item.product.harga * item.quantity)}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="border-white/12 bg-white/5"
                      onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                    >
                      <Minus className="size-4" />
                    </Button>
                    <Input
                      aria-label={`Jumlah ${item.product.namaBarang}`}
                      type="number"
                      min={1}
                      max={category === 'keluar' ? item.product.stok : undefined}
                      value={item.quantity}
                      onChange={(event) => updateQuantity(item.product.id, Number(event.target.value))}
                      className="h-9 w-20 border-white/12 bg-white/8 text-center font-mono text-white"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      className="border-white/12 bg-white/5"
                      onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                    >
                      <Plus className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-rose-400 hover:bg-rose-400/12"
                      onClick={() => removeItem(item.product.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            {!items.length ? (
              <div className="rounded-xl border border-dashed border-white/14 bg-white/[0.04] p-8 text-center text-white/60">
                Keranjang kosong
              </div>
            ) : null}
          </div>

          <div className="space-y-4 border-t border-white/10 bg-white/[0.045] p-5">
            <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
              <div className="space-y-2">
                <Label className="text-white/70">Jenis transaksi</Label>
                {isCashier ? <p className="h-11 rounded-xl border border-white/12 bg-white/8 px-3 py-2.5 text-sm text-white">Barang Keluar (Penjualan)</p> : <Select value={category} onValueChange={(value) => setCategory(value as TransactionCategory)}>
                  <SelectTrigger className="h-11 border-white/12 bg-white/8 text-white"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="keluar">Barang Keluar (Penjualan)</SelectItem>
                    <SelectItem value="masuk">Barang Masuk (Restock)</SelectItem>
                  </SelectContent>
                </Select>}
              </div>
              <div className="rounded-2xl border border-blue-400/25 bg-blue-500/12 px-4 py-3 text-right">
                <p className="text-xs opacity-75">Total</p>
                <p className="font-mono text-2xl font-bold">{formatCurrency(total)}</p>
              </div>
            </div>
            <DialogFooter className="mx-0 mb-0 gap-2 border-0 bg-transparent p-0">
              <Button type="button" variant="outline" onClick={() => onScannerOpenChange(true)}>
                <ScanLine className="size-4" />
                Tambah Transaksi
              </Button>
              <Button
                type="button"
                onClick={handleProcess}
                disabled={processing || !items.length}
                className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500"
              >
                <CreditCard className="size-4" />
                {processing ? 'Memproses' : 'Proses'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={paymentChoiceOpen} onOpenChange={open => { if (!processing) setPaymentChoiceOpen(open) }}>
        <DialogContent className="border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-lg">
          <DialogHeader>
            <div className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400"><CreditCard className="size-6" /></div>
            <DialogTitle className="text-white">Pilih pembayaran</DialogTitle>
            <DialogDescription className="text-white/62">Total penjualan {formatCurrency(total)}. Pilih cara pembayaran pelanggan.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button type="button" variant="outline" className="h-16 justify-start border-white/12 bg-white/[0.06] text-white" disabled={processing} onClick={() => void finishCashTransaction()}>
              <Banknote className="size-5 text-emerald-500 dark:text-emerald-300" /><span className="text-left"><strong className="block">Tunai</strong><small className="opacity-70">Konfirmasi uang diterima</small></span>
            </Button>
            <Button type="button" className="v3-btn-primary h-16 justify-start bg-blue-600 text-white hover:bg-blue-500" disabled={processing || qrisCreating || total > MAX_QRIS_AMOUNT} onClick={() => void handleCreateQrisPayment()}>
              <QrCode className="size-5" /><span className="text-left"><strong className="block">QRIS</strong><small className="text-blue-100">Nominal sesuai total · maks. Rp10 juta</small></span>
            </Button>
          </div>
          {(() => {
            const paidNum = Number(cashTendered.replace(/\D/g, '')) || 0
            const change = paidNum - total
            return (
              <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="cashTendered" className="text-xs opacity-75">Hitung kembalian tunai (opsional)</Label>
                  <div className="flex gap-1.5">
                    {[total, Math.ceil(total / 50000) * 50000, Math.ceil(total / 100000) * 100000]
                      .filter((v, i, arr) => v > 0 && arr.indexOf(v) === i)
                      .slice(0, 3)
                      .map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCashTendered(String(preset))}
                          className="rounded-lg border border-white/15 px-2 py-1 text-[11px] font-semibold hover:border-blue-400"
                        >
                          {preset === total ? 'Pas' : `${Math.round(preset / 1000)}rb`}
                        </button>
                      ))}
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <Input
                    id="cashTendered"
                    inputMode="numeric"
                    placeholder="Uang diterima..."
                    value={cashTendered}
                    onChange={(event) => setCashTendered(event.target.value.replace(/\D/g, ''))}
                    className="h-10 font-mono text-sm"
                  />
                  {paidNum > 0 && (
                    <span className={change >= 0 ? 'shrink-0 font-mono text-sm font-bold text-emerald-500 dark:text-emerald-300' : 'shrink-0 font-mono text-sm font-bold text-rose-500 dark:text-rose-300'}>
                      {change >= 0 ? `Kembali ${formatCurrency(change)}` : `Kurang ${formatCurrency(Math.abs(change))}`}
                    </span>
                  )}
                </div>
              </div>
            )
          })()}
          <p className="text-xs leading-relaxed text-white/48">Pembayaran dapat dikonfirmasi manual setelah kasir mengecek GoPay Merchant, atau otomatis dari notifikasi merchant Android yang cocok nominalnya dengan satu QRIS aktif.</p>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setPaymentChoiceOpen(false)}>Kembali ke keranjang</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={qrisOpen} onOpenChange={open => {
        if (open) setQrisOpen(true)
        else if (qrisPaymentStatus === 'pending' && qrisPayment && qrisTime >= new Date(qrisPayment.expiresAt).getTime()) {
          setQrisPaymentStatus('expired')
          setQrisOpen(false)
        } else if (qrisPaymentStatus !== 'pending' && qrisPaymentStatus !== 'creating') {
          setQrisOpen(false)
          setQrisPayment(null)
          setQrisPaymentStatus('creating')
        }
      }}>
        <DialogContent className="max-h-[94dvh] overflow-y-auto border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-md">
          <DialogHeader>
            <div className="mb-1 flex size-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400"><QrCode className="size-6" /></div>
            <DialogTitle className="text-white">QRIS pembayaran</DialogTitle>
            <DialogDescription className="text-white/62">Tunjukkan QR ini kepada pelanggan. Cek dana masuk di GoBiz sebelum menandai transaksi lunas.</DialogDescription>
          </DialogHeader>
          {qrisPayment ? (() => {
            const remainingMs = qrisTime > 0 ? Math.max(0, new Date(qrisPayment.expiresAt).getTime() - qrisTime) : 0
            const remainingMins = Math.floor(remainingMs / 60000)
            const remainingSecs = Math.floor((remainingMs % 60000) / 1000)
            return <div className="grid justify-items-center gap-3">
            <p className="font-mono text-2xl font-bold text-emerald-500 dark:text-emerald-200">{formatCurrency(qrisPayment.amount)}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              <p className="text-center text-sm text-white/75">Merchant: <strong className="text-white">{qrisPayment.merchantName}</strong></p>
              {qrisPaymentStatus === 'pending' && remainingMs > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/15 px-2.5 py-0.5 font-mono font-semibold text-blue-500 dark:text-blue-200">
                  <Clock className="size-3" /> {String(remainingMins).padStart(2, '0')}:{String(remainingSecs).padStart(2, '0')}
                </span>
              )}
            </div>
            <div className="flex min-h-64 w-full max-w-72 items-center justify-center rounded-2xl bg-white p-3">
              {qrisImage?.paymentId === qrisPayment.id ? <img src={qrisImage.dataUrl} alt={`QRIS dinamis ${formatCurrency(qrisPayment.amount)}`} className="aspect-square w-full" /> : <span role="status" className="text-sm text-slate-700">Menyiapkan QRIS…</span>}
            </div>
            <p className="text-center text-xs text-white/52">Order {qrisPayment.orderId} · berlaku sampai {dateTimeLabel(new Date(qrisPayment.expiresAt))}</p>
            {Capacitor.isNativePlatform() && qrisPaymentStatus === 'pending' ? merchantNotificationAccess
              ? <p className="text-center text-xs text-cyan-100/70">Deteksi GoPay Merchant aktif. Nominal harus cocok dan hanya boleh ada satu QRIS aktif dengan nominal tersebut.</p>
              : <Button type="button" variant="outline" onClick={() => void openMerchantNotificationSettings()}>Aktifkan konfirmasi otomatis Android</Button>
              : null}
            {qrisPaymentStatus === 'pending' ? <p role="status" className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1.5 text-sm text-amber-100">Menunggu pembayaran terkonfirmasi…</p> : null}
            {qrisPaymentStatus === 'paid' ? <p role="status" className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-sm text-emerald-100">Pembayaran terkonfirmasi.</p> : null}
            {qrisPaymentStatus === 'expired' ? <p role="status" className="rounded-xl border border-amber-300/20 bg-amber-300/10 p-3 text-sm text-amber-100">Masa reservasi stok aplikasi sudah lewat. QR mungkin masih bisa dibayar karena aplikasi tidak dapat membatalkan QRIS dari bank. Cek GoBiz sebelum membuat pembayaran pengganti.</p> : null}
            {qrisPaymentStatus === 'failed' ? <p role="alert" className="rounded-xl border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-100">Pembayaran QRIS gagal atau dibatalkan. {qrisFailure}</p> : null}
            {qrisPaymentStatus === 'inventory_error' ? <p role="alert" className="rounded-xl border border-orange-300/20 bg-orange-300/10 p-3 text-sm text-orange-100">Dana sudah dikonfirmasi di GoBiz, tetapi stok belum tersimpan. Hubungi admin untuk meninjau transaksi. {qrisFailure}</p> : null}
            {qrisFailure && qrisPaymentStatus === 'pending' ? <p role="alert" className="text-xs text-rose-100">{qrisFailure}</p> : null}
            {qrisPaymentStatus === 'pending' && qrisTime >= new Date(qrisPayment.expiresAt).getTime() ? <p className="text-xs text-amber-100/75">Batas reservasi stok aplikasi terlewati. QR ini mungkin masih bisa dibayar; pastikan GoBiz sebelum transaksi pengganti.</p> : null}
            {!Capacitor.isNativePlatform() ? <p className="text-center text-xs text-white/45">Kecerahan otomatis hanya tersedia di APK Android.</p> : null}
          </div> })() : null}
          <DialogFooter>
            {qrisPaymentStatus === 'pending' || qrisPaymentStatus === 'expired'
              ? <Button type="button" disabled={qrisConfirming} onClick={() => void handleConfirmQrisPayment()}>
                <CheckCircle2 className="size-4" />{qrisConfirming ? 'Menyimpan konfirmasi…' : 'Konfirmasi manual · sudah cek GoPay Merchant'}
              </Button>
              : null}
            {qrisPaymentStatus === 'pending' && qrisTime < (qrisPayment ? new Date(qrisPayment.expiresAt).getTime() : 0)
              ? <span className="w-full text-center text-xs text-white/45">Cek dana di GoBiz, lalu konfirmasi pembayaran di sini.</span>
              : qrisPaymentStatus === 'pending'
                ? <Button type="button" variant="outline" onClick={() => { setQrisPaymentStatus('expired'); setQrisOpen(false) }}>Kembali ke kasir</Button>
                : qrisPaymentStatus !== 'creating'
                  ? <Button type="button" variant="outline" onClick={() => { setQrisOpen(false); setQrisPayment(null); setQrisPaymentStatus('creating') }}>Tutup</Button>
                  : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resultOpen} onOpenChange={setResultOpen}>
        <DialogContent className="border-white/12 bg-[#121827]/96 text-white shadow-2xl sm:max-w-md">
          <DialogHeader>
            <div className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-emerald-300/12 text-emerald-200">
              <CheckCircle2 className="size-7" />
            </div>
            <DialogTitle className="text-white">Transaksi selesai</DialogTitle>
            <DialogDescription className="text-white/58">
              {lastItems.length} item tersimpan ke history dan stok sudah diperbarui.
            </DialogDescription>
          </DialogHeader>
	          <DialogFooter>
	            <Button type="button" variant="outline" className="receipt-action-pulse" onClick={() => setReceiptOpen(true)}>
	              <Receipt className="size-4" />
	              Lihat Resi
	            </Button>
            <Button type="button" variant="outline" onClick={() => printReceiptWindow(activeStore, lastItems, lastCategory)}>
              <Printer className="size-4" />
              Print
            </Button>
            <Button type="button" onClick={() => setResultOpen(false)}>
              <CheckCircle2 className="size-4" />
              Oke
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={receiptOpen} onOpenChange={setReceiptOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto border-white/12 bg-[#121827]/96 text-white shadow-2xl sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-white">
              <FileText className="size-5 text-cyan-200" />
              Resi Digital
            </DialogTitle>
            <DialogDescription className="text-white/58">{dateTimeLabel(new Date())}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-5 lg:grid-cols-[1fr_14rem]">
            <ReceiptPreview items={lastItems} category={lastCategory} />
            <div className="flex flex-col gap-3">
              <Button type="button" onClick={() => downloadReceiptPdf(activeStore, lastItems, lastCategory)}>
                <FileText className="size-4" />
                Save PDF
              </Button>
              <Button type="button" variant="outline" onClick={() => printReceiptWindow(activeStore, lastItems, lastCategory)}>
                <Printer className="size-4" />
                Print Resi
              </Button>
              <Button type="button" variant="outline" onClick={() => setReceiptOpen(false)}>
                <ArrowLeft className="size-4" />
                Kembali
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

function ReceiptPreview({ items, category }: { items: CartItem[]; category: TransactionCategory }) {
  const { activeStore } = useInventory()
  const total = items.reduce((sum, item) => sum + item.product.harga * item.quantity, 0)

	  return (
	    <div className="receipt-preview-animated mx-auto w-full max-w-md rounded-xl bg-white p-6 text-slate-950 shadow-2xl">
      <div className="text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-950 text-white">
          AB
        </div>
        <h3 className="mt-3 text-lg font-bold">{activeStore?.name ?? 'ABElektronik'}</h3>
        <p className="text-xs text-slate-500">{activeStore?.address ?? '-'}</p>
        <p className="mt-2 text-xs text-slate-500">{dateTimeLabel(new Date())}</p>
      </div>
      <Separator className="my-4 bg-slate-200" />
      <div className="space-y-3">
        {items.map((item) => {
          const brand = item.product.brand?.trim()

          return (
          <div key={item.product.id} className="grid grid-cols-[1fr_auto] gap-3 text-sm">
            <div>
              <p className="font-semibold">{item.product.namaBarang}</p>
              {brand ? <p className="text-xs text-slate-500">{brand}</p> : null}
              <p className="text-xs text-slate-500">
                {item.quantity} x {formatCurrency(item.product.harga)}
              </p>
            </div>
            <p className="font-mono font-semibold">{formatCurrency(item.product.harga * item.quantity)}</p>
          </div>
          )
        })}
      </div>
      <Separator className="my-4 bg-slate-200" />
      <div className="flex items-center justify-between font-bold">
        <span>Total</span>
        <span className="font-mono">{formatCurrency(total)}</span>
      </div>
      <div className="mt-5 rounded-lg border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
        Cap Tanda Terima
      </div>
      <p className="mt-4 text-center text-xs text-slate-500">
        {category === 'keluar' ? 'Barang keluar / penjualan' : 'Barang masuk / restock'}
      </p>
      <p className="mt-2 text-center text-[11px] text-slate-400">
        Barang yang sudah dibeli mengikuti kebijakan retur toko.
      </p>
    </div>
  )
}
