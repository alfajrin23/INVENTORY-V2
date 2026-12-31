import {
  Bell,
  ChevronRight,
  Download,
  History,
  Info,
  LogOut,
  MessageCircle,
  Moon,
  Printer,
  QrCode,
  Save,
  ScrollText,
  ShieldCheck,
  Store,
  Sun,
  UserCog,
  Volume2,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'

import { GlassPanel } from '@/components/shared/glass-panel'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
import { useBrandingPhoto } from '@/hooks/use-branding-photo'
import { useThemeMode } from '@/hooks/use-theme-mode'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { routes } from '@/lib/navigation'
import { demoEnabled, supabase } from '@/lib/supabase'

function getAccountErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) {
    return error.message
  }

  if (typeof error === 'object' && error && 'message' in error) {
    return String((error as { message?: unknown }).message)
  }

  return 'Periksa koneksi atau sesi login Anda.'
}

function roleLabel(role: string | null) {
  if (role === 'owner') return 'Pemilik Toko'
  if (role === 'manager') return 'Manager'
  if (role === 'cashier') return 'Kasir'
  return 'Admin Toko'
}

export function SettingsPage() {
  const { activeStore, stores, storeRole, mode } = useInventory()
  const { photo: profilePhoto } = useBrandingPhoto()
  const { openWhatsApp } = useOutletContext<{ openWhatsApp: () => void }>()
  const [aboutOpen, setAboutOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [accountEmail, setAccountEmail] = useState('')
  const [currentEmail, setCurrentEmail] = useState('')
  const [signedInEmail, setSignedInEmail] = useState(demoEnabled ? 'demo@abelektronik.local' : '')
  const [accountPassword, setAccountPassword] = useState('')
  const [accountConfirm, setAccountConfirm] = useState('')
  const [accountLoading, setAccountLoading] = useState(false)
  const [accountSaving, setAccountSaving] = useState(false)
  const [accountError, setAccountError] = useState('')
  const [accountNotice, setAccountNotice] = useState('')
  const { theme, toggleTheme } = useThemeMode()
  const { showToast } = useToast()

  useEffect(() => {
    if (!supabase || demoEnabled) return
    let alive = true
    void supabase.auth.getUser().then(({ data }) => {
      if (alive && data.user?.email) setSignedInEmail(data.user.email)
    }).catch(() => undefined)
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!accountOpen || !supabase || demoEnabled) return

    let alive = true
    void supabase.auth.getUser()
      .then(({ data, error }) => {
        if (!alive) return
        if (error) throw error
        const email = data.user?.email ?? ''
        setAccountEmail(email)
        setCurrentEmail(email)
        setSignedInEmail(email)
      })
      .catch(() => {
        if (alive) setAccountError('Data akun gagal dimuat. Coba masuk ulang jika sesi sudah habis.')
      })
      .finally(() => {
        if (alive) setAccountLoading(false)
      })

    return () => {
      alive = false
    }
  }, [accountOpen])

  const handleExit = async () => {
    if (supabase && !demoEnabled) {
      try { const { error } = await supabase.auth.signOut(); if (error) throw error } catch { showToast('Gagal keluar. Coba lagi.', 'error') }
      return
    }
    const confirmed = window.confirm('Keluar dari aplikasi?')
    if (!confirmed) {
      return
    }

    showToast('Sesi ditutup', 'info')
    window.setTimeout(() => {
      window.close()
      window.location.href = 'about:blank'
    }, 350)
  }

  const openAccountSettings = () => {
    setAccountError('')
    setAccountNotice('')
    setAccountPassword('')
    setAccountConfirm('')
    if (!supabase || demoEnabled) {
      setAccountEmail('demo@abelektronik.local')
      setCurrentEmail('demo@abelektronik.local')
      setAccountLoading(false)
    } else {
      setAccountEmail(signedInEmail)
      setCurrentEmail(signedInEmail)
      setAccountLoading(true)
    }
    setAccountOpen(true)
  }

  const handleAccountSave = async () => {
    setAccountError('')
    setAccountNotice('')

    if (!supabase || demoEnabled) {
      setAccountNotice('Mode demo tidak mengubah akun Supabase.')
      return
    }

    const nextEmail = accountEmail.trim()
    if (!nextEmail) {
      setAccountError('Email wajib diisi.')
      return
    }

    if (accountPassword && accountPassword.length < 8) {
      setAccountError('Password minimal 8 karakter.')
      return
    }

    if (accountPassword && accountPassword !== accountConfirm) {
      setAccountError('Konfirmasi password belum sama.')
      return
    }

    setAccountSaving(true)
    try {
      await supabase.auth.refreshSession().catch(() => null)
      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError

      const latestEmail = userData.user?.email ?? currentEmail
      if (latestEmail && latestEmail !== currentEmail) {
        setCurrentEmail(latestEmail)
      }

      const updates: { email?: string; password?: string } = {}
      if (nextEmail !== latestEmail) updates.email = nextEmail
      if (accountPassword) updates.password = accountPassword

      if (!Object.keys(updates).length) {
        setAccountNotice('Tidak ada perubahan akun yang perlu disimpan.')
        return
      }

      const { data, error } = await supabase.auth.updateUser(updates, {
        emailRedirectTo: `${window.location.origin}${routes.settings}`,
      })
      if (error) throw error

      const savedEmail = data.user?.email ?? nextEmail
      setCurrentEmail(savedEmail)
      setAccountEmail(savedEmail)
      setSignedInEmail(savedEmail)
      setAccountPassword('')
      setAccountConfirm('')
      setAccountNotice(updates.email ? 'Akun diperbarui. Jika Supabase meminta konfirmasi email, cek inbox email lama dan baru.' : 'Password berhasil diperbarui.')
      showToast('Pengaturan akun diperbarui', 'success')
    } catch (error) {
      setAccountError(`Pengaturan akun gagal disimpan. ${getAccountErrorMessage(error)}`)
    } finally {
      setAccountSaving(false)
    }
  }

  const initials = (activeStore?.name ?? 'AB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'AB'

  return (
    <div className="space-y-5">
      <div className="mobile-settings lg:hidden">
        <div className="mobile-page-heading">
          <div>
            <h1>Pengaturan</h1>
            <p>Profil akun, toko cabang, dan perangkat.</p>
          </div>
        </div>

        {/* Codex-inspired clear User & Active Store Profile Card */}
        <div className="rounded-[22px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm">
          <div className="flex items-center gap-3.5">
            <Avatar className="size-14 rounded-2xl border border-[var(--mobile-border)]">
              <AvatarImage src={profilePhoto || activeStore?.photo || undefined} />
              <AvatarFallback className="rounded-2xl bg-blue-600 text-base font-bold text-white">{initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="truncate text-base font-bold text-[var(--mobile-text)]">{activeStore?.name ?? 'ABElektronik'}</strong>
                <span className="rounded-full bg-blue-500/12 px-2 py-0.5 text-[11px] font-bold text-blue-600 dark:text-blue-300">
                  {roleLabel(storeRole)}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[var(--mobile-muted)]">
                {signedInEmail || (mode === 'supabase' ? 'Terhubung ke Supabase' : 'Mode demo lokal')}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
                {mode === 'supabase' ? '● Sinkronisasi Supabase aktif' : '● Mode demo'} · {stores.length} cabang
              </p>
            </div>
          </div>
          <div className="mt-3.5 grid grid-cols-2 gap-2">
            <Link
              to={routes.profile}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-[var(--mobile-elevated)] px-3 text-xs font-bold text-[var(--mobile-primary)]"
            >
              <Store className="size-4" /> Profil &amp; Cabang
            </Link>
            <button
              type="button"
              onClick={openAccountSettings}
              className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3 text-xs font-bold text-[var(--mobile-text)]"
            >
              <UserCog className="size-4" /> Pengaturan Akun
            </button>
          </div>
        </div>

        <p className="mobile-section-eyebrow">TAMPILAN</p>
        <div className="mobile-filter-row theme-segment" role="group" aria-label="Tampilan">
          <button aria-pressed={theme === 'light'} className={theme === 'light' ? 'selected' : ''} onClick={() => { if (theme !== 'light') toggleTheme() }}><Sun size={15} /> Terang</button>
          <button aria-pressed={theme === 'dark'} className={theme === 'dark' ? 'selected' : ''} onClick={() => { if (theme !== 'dark') toggleTheme() }}><Moon size={15} /> Gelap</button>
        </div>

        <p className="mobile-section-eyebrow">PERANGKAT &amp; QRIS</p>
        <div className="settings-group">
          <Link to={routes.settingsPrinter} className="settings-row">
            <span className="settings-icon incoming"><Printer /></span>
            <span><strong>Printer thermal</strong><small>Hubungkan printer struk 58 mm</small></span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.settingsQrisVoice} className="settings-row">
            <span className="settings-icon info"><Volume2 /></span>
            <span><strong>Suara konfirmasi QRIS</strong><small>Pilih dan coba suara pembayaran</small></span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.settingsQris} className="settings-row">
            <span className="settings-icon info"><QrCode /></span>
            <span><strong>Pengaturan QRIS</strong><small>Kelola QRIS dasar untuk transaksi</small></span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.settingsAppUpdate} className="settings-row">
            <span className="settings-icon accent"><Download /></span>
            <span><strong>Update aplikasi</strong><small>Periksa dan pasang APK terbaru tanpa uninstall</small></span>
            <ChevronRight size={17} />
          </Link>
        </div>

        <p className="mobile-section-eyebrow">DATA &amp; NOTIFIKASI</p>
        <div className="settings-group">
          <button className="settings-row" onClick={() => showToast('Notifikasi stok tersedia melalui ikon lonceng di atas.', 'info')}>
            <span className="settings-icon incoming"><Bell /></span>
            <span>
              <strong>Notifikasi Android</strong>
              <small>Ringkasan stok di panel notifikasi</small>
            </span>
            <ChevronRight size={17} />
          </button>
          <button className="settings-row" onClick={openWhatsApp}>
            <span className="settings-icon incoming"><MessageCircle /></span>
            <span>
              <strong>Ringkasan WhatsApp</strong>
              <small>Siapkan laporan untuk dibagikan</small>
            </span>
            <ChevronRight size={17} />
          </button>
          <Link to={routes.history} className="settings-row">
            <span className="settings-icon info"><History /></span>
            <span>
              <strong>History barang</strong>
              <small>Riwayat seluruh transaksi</small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.qrisHistory} className="settings-row">
            <span className="settings-icon info"><QrCode /></span>
            <span>
              <strong>Riwayat QRIS</strong>
              <small>Rekap bulanan &amp; konfirmasi pembayaran QRIS</small>
            </span>
            <ChevronRight size={17} />
          </Link>
          <Link to={routes.logsInput} className="settings-row">
            <span className="settings-icon accent"><ScrollText /></span>
            <span>
              <strong>Logs Input</strong>
              <small>Jejak perubahan data &amp; audit toko</small>
            </span>
            <ChevronRight size={17} />
          </Link>
        </div>

        <p className="mobile-section-eyebrow">APLIKASI</p>
        <div className="settings-group">
          <button className="settings-row" onClick={() => setAboutOpen(true)}>
            <span className="settings-icon info"><Info /></span>
            <span>
              <strong>Tentang aplikasi</strong>
              <small>ABElektronik Inventory V3 · v{__APP_VERSION__}</small>
            </span>
            <ChevronRight size={17} />
          </button>
          <button className="settings-row" onClick={() => void handleExit()}>
            <span className="settings-icon outgoing"><LogOut /></span>
            <span>
              <strong>Keluar akun</strong>
              <small>Akhiri sesi di perangkat ini</small>
            </span>
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      {/* Desktop Settings */}
      <div className="hidden space-y-5 lg:block">
        <div>
          <p className="text-sm text-blue-400">Preference · V3</p>
          <h1 className="mt-1 text-3xl font-bold text-white lg:text-4xl">Pengaturan</h1>
        </div>

        <div className="grid max-w-5xl gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.profile}>
              <Store className="size-4" />
              Profil &amp; Toko
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.history}>
              <History className="size-4" />
              History Barang
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.qrisHistory}>
              <QrCode className="size-4" />
              Riwayat QRIS
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.logsInput}>
              <ScrollText className="size-4" />
              Logs Input
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={openAccountSettings} className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <UserCog className="size-4" />
            Pengaturan Akun
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.settingsAppUpdate}>
              <Download className="size-4" />
              Update Aplikasi
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.settingsQrisVoice}>
              <Volume2 className="size-4" />
              Suara Konfirmasi QRIS
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.settingsQris}>
              <QrCode className="size-4" />
              Pengaturan QRIS
            </Link>
          </Button>
          <Button asChild variant="outline" className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12">
            <Link to={routes.settingsPrinter}>
              <Printer className="size-4" />
              Printer Thermal
            </Link>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={toggleTheme}
            className="h-11 justify-start border-white/12 bg-white/[0.07] text-white hover:bg-white/12"
          >
            {theme === 'light' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            {theme === 'light' ? 'Mode Light' : 'Mode Dark'}
          </Button>
        </div>

        <GlassPanel className="max-w-2xl divide-y divide-white/10 p-2" glow="cyan">
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="flex w-full items-center justify-between rounded-xl px-4 py-4 text-left transition hover:bg-white/[0.07]"
          >
            <span className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400">
                <Info className="size-5" />
              </span>
              <span>
                <span className="block font-semibold text-white">Tentang</span>
                <span className="text-sm text-white/52">ABElektronik Inventory V3</span>
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={handleExit}
            className="flex w-full items-center justify-between rounded-xl px-4 py-4 text-left transition hover:bg-rose-400/10"
          >
            <span className="flex items-center gap-3">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-rose-400/15 text-rose-400">
                <LogOut className="size-5" />
              </span>
              <span>
                <span className="block font-semibold text-white">Keluar</span>
                <span className="text-sm text-white/52">Tutup sesi aplikasi</span>
              </span>
            </span>
          </button>
        </GlassPanel>
      </div>

      <Dialog open={aboutOpen} onOpenChange={setAboutOpen}>
        <DialogContent className="border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-lg">
          <DialogHeader>
            <div className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-blue-500/15 text-blue-400">
              <ShieldCheck className="size-6" />
            </div>
            <DialogTitle className="text-white">Tentang ABElektronik Inventory V3</DialogTitle>
            <DialogDescription className="text-white/62">
              ABElektronik Inventory V3.2 menghadirkan tampilan baru Laporan Pendapatan (Harian, Mingguan, Bulanan,
              Tahunan), filter &amp; visualisasi mingguan sesuai kalender asli, algoritma rekomendasi Belanja cerdas
              berbasis database, Smart Search Spotlight, Tambah Stok Cepat, Harga Modal opsional &amp; analitik profit
              pribadi, rekap QRIS bulanan, scanner + senter, serta auto-update tanpa uninstall.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="opacity-70">Versi Aplikasi</span>
              <Badge className="bg-blue-500/20 text-blue-300">v{__APP_VERSION__}</Badge>
            </div>
            <p className="text-xs opacity-65">ABElektronik Inventory V3 · (c) Al Fajrin A Alamsyah</p>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => setAboutOpen(false)}>
              <X className="size-4" />
              Tutup
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={accountOpen} onOpenChange={setAccountOpen}>
        <DialogContent className="border-white/12 bg-[#131c31]/98 text-white shadow-2xl sm:max-w-lg">
          <DialogHeader>
            <div className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <UserCog className="size-6" />
            </div>
            <DialogTitle className="text-white">Pengaturan Akun</DialogTitle>
            <DialogDescription className="text-white/62">
              Role akun: {roleLabel(storeRole)}. Ubah email atau password login dari sini.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="space-y-2">
              <Label htmlFor="account-email">Email Login</Label>
              <Input
                id="account-email"
                type="email"
                value={accountEmail}
                disabled={accountLoading || accountSaving}
                onChange={(event) => setAccountEmail(event.target.value)}
                className="border-white/12 bg-white/8 text-white"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-password">Password Baru Akun</Label>
              <Input
                id="account-password"
                type="password"
                value={accountPassword}
                disabled={accountLoading || accountSaving}
                onChange={(event) => setAccountPassword(event.target.value)}
                placeholder="Kosongkan jika tidak diganti"
                className="border-white/12 bg-white/8 text-white placeholder:text-white/38"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="account-confirm">Konfirmasi Password Akun</Label>
              <Input
                id="account-confirm"
                type="password"
                value={accountConfirm}
                disabled={accountLoading || accountSaving || !accountPassword}
                onChange={(event) => setAccountConfirm(event.target.value)}
                placeholder="Ulangi password baru"
                className="border-white/12 bg-white/8 text-white placeholder:text-white/38"
              />
            </div>
            {accountError ? <p role="alert" className="rounded-xl border border-rose-300/20 bg-rose-400/12 p-3 text-sm text-rose-100">{accountError}</p> : null}
            {accountNotice ? <p role="status" className="rounded-xl border border-emerald-300/20 bg-emerald-300/12 p-3 text-sm text-emerald-100">{accountNotice}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAccountOpen(false)}>
              <X className="size-4" />
              Batal
            </Button>
            <Button type="button" disabled={accountLoading || accountSaving} onClick={() => void handleAccountSave()} className="v3-btn-primary bg-blue-600 text-white hover:bg-blue-500">
              <Save className="size-4" />
              {accountSaving ? 'Menyimpan...' : 'Simpan Akun'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
