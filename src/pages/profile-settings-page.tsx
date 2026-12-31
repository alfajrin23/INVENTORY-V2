import {
  ArrowLeft,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  LogOut,
  MapPin,
  Package,
  Plus,
  ReceiptText,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { EmployeeManager } from '@/components/profile/employee-manager'
import { ErrorState } from '@/components/shared/data-state'
import { BottomSheetDragHandle } from '@/components/shared/mobile-gestures'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
import { Textarea } from '@/components/ui/textarea'
import { useBrandingPhoto } from '@/hooks/use-branding-photo'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { formatNumber } from '@/lib/format'
import { uploadStorePhoto, validateImageFile } from '@/lib/media-storage'
import { routes } from '@/lib/navigation'
import { demoEnabled, supabase } from '@/lib/supabase'
import type { StoreInput, StoreRecord } from '@/lib/types'
import { cn } from '@/lib/utils'

type StoreFormState = StoreInput

const emptyStoreForm: StoreFormState = {
  name: '',
  address: '',
  addressLink: '',
  photo: '',
}

function fileToDataUrl(file: File, onLoaded: (value: string) => void) {
  const reader = new FileReader()
  reader.onload = () => {
    if (typeof reader.result === 'string') onLoaded(reader.result)
  }
  reader.readAsDataURL(file)
}

function storeInitials(name?: string | null) {
  return (name ?? 'AB')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('') || 'AB'
}

export function ProfileSettingsPage() {
  const navigate = useNavigate()
  const {
    activeStore,
    stores,
    products,
    history,
    storeRole,
    mode,
    error,
    refresh,
    setActiveStore,
    addStore,
    updateStore,
    deleteStore,
  } = useInventory()
  const { showToast } = useToast()
  const { photo: profilePhoto, updatePhoto: updateProfilePhoto } = useBrandingPhoto()
  const [storeDialogOpen, setStoreDialogOpen] = useState(false)
  const [editingStore, setEditingStore] = useState<StoreRecord | null>(null)
  const [storeForm, setStoreForm] = useState<StoreFormState>(emptyStoreForm)
  const [storePhotoFile, setStorePhotoFile] = useState<File | null>(null)
  const [storePhotoPreview, setStorePhotoPreview] = useState('')
  const [saving, setSaving] = useState(false)
  const [copiedAddress, setCopiedAddress] = useState(false)

  const canManageStores = storeRole === 'owner' || storeRole === 'manager'
  const isOwner = storeRole === 'owner'
  const roleText = storeRole === 'owner'
    ? 'Pemilik'
    : storeRole === 'manager'
      ? 'Manager'
      : storeRole === 'cashier'
        ? 'Kasir'
        : 'Admin'

  const handleProfilePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    try {
      validateImageFile(file)
      await updateProfilePhoto(file)
      showToast('Foto profil tersimpan dan tersinkron ke semua user', 'success')
    } catch (photoError) {
      showToast(photoError instanceof Error ? photoError.message : 'Foto profil gagal disimpan', 'error')
    }
  }

  const handleStorePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    try {
      validateImageFile(file)
      setStorePhotoFile(file)
      fileToDataUrl(file, setStorePhotoPreview)
    } catch (photoError) {
      showToast(photoError instanceof Error ? photoError.message : 'Foto toko tidak valid', 'error')
    }
  }

  const openAddStore = () => {
    setEditingStore(null)
    setStoreForm(emptyStoreForm)
    setStorePhotoFile(null)
    setStorePhotoPreview('')
    setStoreDialogOpen(true)
  }

  const openEditStore = (store: StoreRecord) => {
    setEditingStore(store)
    setStoreForm({
      name: store.name,
      address: store.address,
      addressLink: store.addressLink,
      photo: store.photo ?? '',
    })
    setStorePhotoFile(null)
    setStorePhotoPreview(store.photo ?? '')
    setStoreDialogOpen(true)
  }

  const validateStore = () => {
    if (!storeForm.name.trim()) return 'Nama toko wajib diisi'
    if (!storeForm.address.trim()) return 'Alamat toko wajib diisi'
    if (!/^https?:\/\/.+/.test(storeForm.addressLink.trim())) return 'Link lokasi harus diawali http:// atau https://'
    return ''
  }

  const saveStore = async () => {
    if (saving) return
    if (!editingStore && !isOwner) {
      showToast('Hanya pemilik toko yang dapat menambahkan cabang.', 'error')
      return
    }
    const validation = validateStore()
    if (validation) {
      showToast(validation, 'error')
      return
    }

    setSaving(true)
    try {
      const basePayload: StoreInput = {
        name: storeForm.name.trim(),
        address: storeForm.address.trim(),
        addressLink: storeForm.addressLink.trim(),
        photo: storeForm.photo,
      }

      if (editingStore) {
        const photo = storePhotoFile
          ? await uploadStorePhoto(editingStore.id, storePhotoFile)
          : basePayload.photo
        await updateStore(editingStore.id, { ...basePayload, photo })
        showToast('Toko diperbarui', 'success')
      } else {
        const created = await addStore({ ...basePayload, photo: '' })
        if (storePhotoFile) {
          const photo = await uploadStorePhoto(created.id, storePhotoFile)
          await updateStore(created.id, { ...basePayload, photo })
        }
        showToast('Toko baru dibuat', 'success')
      }

      setStorePhotoFile(null)
      setStoreDialogOpen(false)
    } catch (storeError) {
      const message = storeError instanceof Error ? storeError.message : 'Toko gagal disimpan'
      showToast(message, 'error')
    } finally {
      setSaving(false)
    }
  }

  const activateStore = async (store: StoreRecord) => {
    try {
      await setActiveStore(store.id)
      showToast(`${store.name} aktif`, 'success')
      navigate(routes.dashboard)
    } catch (e) { showToast(e instanceof Error ? e.message : 'Toko gagal dipilih', 'error') }
  }

  const removeStore = async (store: StoreRecord) => {
    const confirmed = window.confirm(`Hapus toko ${store.name}?`)
    if (!confirmed) return

    try { await deleteStore(store.id); showToast('Toko dihapus', 'success') }
    catch (e) { showToast(e instanceof Error ? e.message : 'Toko gagal dihapus', 'error') }
  }

  const copyAddress = async () => {
    if (!activeStore?.address) return
    try {
      await navigator.clipboard.writeText(activeStore.address)
      setCopiedAddress(true)
      showToast('Alamat toko disalin', 'success')
      window.setTimeout(() => setCopiedAddress(false), 2000)
    } catch {
      showToast('Gagal menyalin alamat', 'error')
    }
  }

  const signOut = async () => {
    if (!supabase || demoEnabled) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) showToast('Gagal keluar. Periksa koneksi lalu coba lagi.', 'error')
    else navigate(routes.dashboard)
  }

  if (error) return <ErrorState message={error} onRetry={() => void refresh()} />

  const hasValidMapLink = Boolean(activeStore?.addressLink && /^https?:\/\/.+/.test(activeStore.addressLink.trim()))

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-8">
      {/* Page Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link
            to={routes.settings}
            aria-label="Kembali ke Pengaturan"
            className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)] shadow-sm transition hover:border-[var(--mobile-primary)] lg:hidden"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-blue-600 dark:text-blue-300">Profil &amp; Cabang</p>
            <h1 className="mt-0.5 text-2xl font-bold text-[var(--mobile-text)] dark:text-white lg:text-4xl">Profil &amp; Multi-Store</h1>
            <p className="mt-0.5 text-xs text-[var(--mobile-muted)] sm:text-sm">Kelola identitas toko aktif, cabang, dan tim Anda.</p>
          </div>
        </div>
        {!demoEnabled ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void signOut()}
            className="h-10 shrink-0 rounded-xl border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-600 hover:bg-rose-500/18 dark:text-rose-300"
          >
            <LogOut className="size-4" />
            Keluar
          </Button>
        ) : null}
      </div>

      {/* Main 2-Column Responsive Layout */}
      <section className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
        {/* Left Column: V3 Electric Blue Store Hero + Quick Info Card */}
        <div className="min-w-0 space-y-4">
          <section
            aria-label="Profil toko aktif"
            className="revenue-hero relative overflow-hidden"
          >
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <Avatar className="size-20 rounded-2xl border-2 border-white/30 shadow-lg">
                  <AvatarImage src={profilePhoto || activeStore?.photo} />
                  <AvatarFallback className="rounded-2xl bg-white/20 text-xl font-extrabold text-white">
                    {storeInitials(activeStore?.name)}
                  </AvatarFallback>
                </Avatar>
                {canManageStores ? (
                  <label
                    aria-label="Ganti foto profil toko"
                    className="v3-preserve-color absolute -bottom-1.5 -right-1.5 flex size-9 cursor-pointer items-center justify-center rounded-xl border-2 border-[#1d5eff] bg-white text-[#1d4ed8] shadow-md transition active:scale-95"
                  >
                    <Camera className="size-4" />
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={event => void handleProfilePhoto(event)} />
                  </label>
                ) : null}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="v3-preserve-color inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                    <ShieldCheck className="size-3" /> {roleText}
                  </span>
                  <span className="v3-preserve-color rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                    {mode === 'supabase' ? '● Cloud Aktif' : '● Demo'}
                  </span>
                </div>
                <h2 className="v3-preserve-color mt-1.5 truncate text-xl font-extrabold tracking-tight text-white">
                  {activeStore?.name ?? 'ABElektronik'}
                </h2>
                <p className="v3-preserve-color mt-0.5 line-clamp-2 text-xs text-blue-100/90">
                  {activeStore?.address || 'Alamat toko belum dilengkapi'}
                </p>
              </div>
            </div>

            {/* Store KPI Strip */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-black/18 px-3 py-2.5">
                <span className="v3-preserve-color flex items-center gap-1 text-[11px] text-blue-100/85">
                  <Building2 className="size-3" /> Cabang
                </span>
                <strong className="v3-preserve-color mt-0.5 block font-mono text-base font-extrabold text-white">
                  {formatNumber(stores.length)}
                </strong>
              </div>
              <div className="rounded-2xl bg-black/18 px-3 py-2.5">
                <span className="v3-preserve-color flex items-center gap-1 text-[11px] text-blue-100/85">
                  <Package className="size-3" /> Produk
                </span>
                <strong className="v3-preserve-color mt-0.5 block font-mono text-base font-extrabold text-white">
                  {formatNumber(products.length)}
                </strong>
              </div>
              <div className="rounded-2xl bg-black/18 px-3 py-2.5">
                <span className="v3-preserve-color flex items-center gap-1 text-[11px] text-blue-100/85">
                  <ReceiptText className="size-3" /> Riwayat
                </span>
                <strong className="v3-preserve-color mt-0.5 block font-mono text-base font-extrabold text-white">
                  {formatNumber(history.length)}
                </strong>
              </div>
            </div>
          </section>

          {/* Active Store Info & Quick Actions Card */}
          <section className="rounded-[22px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--mobile-text)]">Detail Lokasi &amp; Informasi</h3>
              {canManageStores && activeStore ? (
                <button
                  type="button"
                  onClick={() => openEditStore(activeStore)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-500/12 px-3 py-1.5 text-xs font-bold text-blue-600 transition hover:bg-blue-500/18 dark:text-blue-300"
                >
                  <Edit3 className="size-3.5" /> Edit Profil
                </button>
              ) : null}
            </div>

            <div className="mt-3.5 space-y-3">
              <div className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-3.5">
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--mobile-muted)]">
                  <MapPin className="size-3.5 text-[var(--mobile-primary)]" /> Alamat Toko Aktif
                </span>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--mobile-text)]">
                  {activeStore?.address || 'Belum ada alamat tersimpan.'}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeStore?.address && (
                    <button
                      type="button"
                      onClick={() => void copyAddress()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--mobile-text)] transition hover:border-[var(--mobile-primary)]"
                    >
                      {copiedAddress ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                      {copiedAddress ? 'Tersalin' : 'Salin Alamat'}
                    </button>
                  )}
                  {hasValidMapLink && activeStore?.addressLink && (
                    <a
                      href={activeStore.addressLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-500"
                    >
                      <ExternalLink className="size-3.5" /> Buka Google Maps
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Modern Branch List */}
        <section
          aria-label="Daftar toko dan cabang"
          className="min-w-0 rounded-[22px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm sm:p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--mobile-text)] sm:text-lg">Daftar Toko &amp; Cabang</h2>
              <p className="text-xs text-[var(--mobile-muted)]">
                {stores.length} cabang tersimpan · ketuk cabang untuk berpindah instan.
              </p>
            </div>
            {isOwner ? (
              <Button
                type="button"
                onClick={openAddStore}
                className="v3-btn-primary h-10 rounded-xl bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-500"
              >
                <Plus className="size-4" />
                Tambah Toko
              </Button>
            ) : null}
          </div>

          <div className="space-y-3">
            {stores.map((store) => {
              const active = store.id === activeStore?.id
              return (
                <div
                  key={store.id}
                  className={cn(
                    'rounded-2xl border p-3.5 transition',
                    active
                      ? 'border-blue-500/50 bg-blue-500/[0.08] shadow-[0_6px_20px_rgba(29,94,255,0.10)]'
                      : 'border-[var(--mobile-border)] bg-[var(--mobile-elevated)] hover:border-blue-400/40',
                  )}
                >
                  <div className="flex flex-wrap items-start gap-2.5 sm:flex-nowrap sm:gap-3">
                    <Avatar className={cn('size-11 shrink-0 rounded-xl border sm:size-12', active ? 'border-blue-500/40' : 'border-[var(--mobile-border)]')}>
                      <AvatarImage src={store.photo} />
                      <AvatarFallback className={cn('rounded-xl font-bold', active ? 'bg-blue-600 text-white' : 'bg-blue-500/12 text-blue-600 dark:text-blue-300')}>
                        <Store className="size-5" />
                      </AvatarFallback>
                    </Avatar>

                    <button type="button" onClick={() => void activateStore(store)} className="min-w-0 flex-1 text-left">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-[var(--mobile-text)]">{store.name}</p>
                        {active ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            <Check className="size-3" /> Aktif
                          </span>
                        ) : (
                          <span className="rounded-full border border-[var(--mobile-border)] bg-[var(--mobile-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--mobile-muted)]">
                            Ketuk untuk pindah
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--mobile-muted)]">
                        <MapPin className="mr-1 inline size-3 text-[var(--mobile-primary)]" />
                        {store.address || 'Alamat belum diisi'}
                      </p>
                    </button>

                    {canManageStores ? (
                      <div className="ml-auto flex shrink-0 items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label={`Edit toko ${store.name}`}
                          onClick={() => openEditStore(store)}
                          className="size-9 rounded-xl border-amber-500/30 bg-amber-500/12 text-amber-600 hover:bg-amber-500/22 dark:text-amber-300"
                        >
                          <Edit3 className="size-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label={`Hapus toko ${store.name}`}
                          onClick={() => void removeStore(store)}
                          className="size-9 rounded-xl border-rose-500/30 bg-rose-500/12 text-rose-600 hover:bg-rose-500/22 dark:text-rose-300"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </section>

      <EmployeeManager />

      {/* 3-Zone Swipe-to-Dismiss Tambah / Edit Toko Bottom Sheet */}
      <Dialog open={storeDialogOpen} onOpenChange={setStoreDialogOpen}>
        <DialogContent
          onOpenAutoFocus={(event) => event.preventDefault()}
          className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden border-white/12 bg-[#131c31]/98 p-0 text-white shadow-2xl sm:max-w-xl max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:rounded-b-none max-lg:rounded-t-3xl"
        >
          <BottomSheetDragHandle onDismiss={() => setStoreDialogOpen(false)} />

          <DialogHeader className="shrink-0 border-b border-[var(--mobile-border)] px-5 pb-3.5 pt-2 text-left sm:pt-5">
            <div className="flex items-center gap-3 pr-8">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/18 text-blue-500 dark:text-blue-300">
                <Store className="size-5" />
              </span>
              <div>
                <DialogTitle className="text-white">{editingStore ? 'Edit Toko' : 'Tambah Toko Baru'}</DialogTitle>
                <DialogDescription className="text-xs text-white/58">
                  Toko aktif dipakai untuk inventory, history, dan laporan.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
            <div className="flex items-center gap-4 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-3.5">
              <Avatar className="size-16 rounded-2xl border border-[var(--mobile-border)]">
                <AvatarImage src={storePhotoPreview || storeForm.photo} />
                <AvatarFallback className="rounded-2xl bg-blue-500/15 text-blue-600 dark:text-blue-300">
                  <Store className="size-6" />
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-blue-500/35 bg-blue-500/12 px-3.5 py-2 text-xs font-bold text-blue-600 transition hover:bg-blue-500/20 dark:text-blue-300">
                  <Upload className="size-4" />
                  Upload Avatar
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={handleStorePhoto} />
                </label>
                <p className="text-[11px] text-[var(--mobile-muted)]">JPG, PNG, atau WEBP.</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="storeName">Nama Toko</Label>
              <Input
                id="storeName"
                value={storeForm.name}
                onChange={(event) => setStoreForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="Contoh: ABElektronik Cabang Pusat"
                className="h-11 border-white/12 bg-white/8 text-white"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="storeAddress">Alamat Toko</Label>
              <Textarea
                id="storeAddress"
                value={storeForm.address}
                onChange={(event) => setStoreForm((current) => ({ ...current, address: event.target.value }))}
                placeholder="Jl. Raya ..."
                className="min-h-24 border-white/12 bg-white/8 text-white"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="storeMap">Link Lokasi URL</Label>
              <Input
                id="storeMap"
                value={storeForm.addressLink}
                onChange={(event) => setStoreForm((current) => ({ ...current, addressLink: event.target.value }))}
                className="h-11 border-white/12 bg-white/8 text-white"
                placeholder="https://maps.google.com/..."
              />
            </div>
          </div>

          <DialogFooter className="shrink-0 flex-row gap-2 border-t border-[var(--mobile-border)] px-5 py-3.5 sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setStoreDialogOpen(false)} className="flex-1 sm:flex-none">
              <X className="size-4" />
              Batal
            </Button>
            <Button type="button" onClick={() => void saveStore()} disabled={saving} className="v3-btn-primary flex-1 bg-blue-600 text-white hover:bg-blue-500 sm:flex-none">
              <CheckCircle2 className="size-4" />
              {saving ? 'Menyimpan' : editingStore ? 'Update' : 'Simpan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
