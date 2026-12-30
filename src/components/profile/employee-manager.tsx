import { useCallback, useEffect, useState } from 'react'
import { Building2, Mail, UserPlus, UserRoundMinus, Users } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useInventory } from '@/hooks/use-inventory'
import { useToast } from '@/hooks/use-toast'
import { databaseError, demoEnabled, requireSupabase, supabase } from '@/lib/supabase'
import type { StoreRole } from '@/lib/types'
import { cn } from '@/lib/utils'

type StoreMember = {
  store_id: string
  user_id: string
  email: string
  role: Exclude<StoreRole, 'owner'>
  active: boolean
  created_at: string
}

function roleLabel(role: StoreMember['role']) {
  return role === 'manager' ? 'Manager' : 'Kasir'
}

export function EmployeeManager() {
  const { activeStore, stores, storeRole } = useInventory()
  const { showToast } = useToast()
  const [members, setMembers] = useState<StoreMember[]>([])
  const [storeId, setStoreId] = useState(activeStore?.id ?? '')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<StoreMember['role']>('cashier')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  const manageableStores = stores
  const selectedStoreId = stores.some(store => store.id === storeId) ? storeId : activeStore?.id ?? ''
  const storeNames = new Map(stores.map(store => [store.id, store.name]))
  const canManage = storeRole === 'owner' || storeRole === 'manager'

  const loadMembers = useCallback(async () => {
    if (!supabase || demoEnabled || !canManage || !stores.length) {
      setMembers([])
      return
    }
    setLoading(true)
    try {
      const { data, error } = await requireSupabase().from('store_memberships')
        .select('store_id,user_id,email,role,active,created_at')
        .in('store_id', stores.map(store => store.id))
        .order('created_at', { ascending: false })
      if (error) throw databaseError(error)
      setMembers((data ?? []) as StoreMember[])
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Daftar karyawan gagal dimuat.', 'error')
    } finally {
      setLoading(false)
    }
  }, [canManage, showToast, stores])

  useEffect(() => { void loadMembers() }, [loadMembers])

  const invokeMemberAction = async (body: Record<string, unknown>) => {
    const { error } = await requireSupabase().functions.invoke('manage-store-member', { body })
    if (error) {
      const context = (error as { context?: unknown }).context
      if (context instanceof Response) {
        const response = await context.clone().json().catch(() => null) as { error?: unknown } | null
        if (typeof response?.error === 'string') throw new Error(response.error)
      }
      throw new Error(error.message || 'Permintaan karyawan gagal diproses.')
    }
  }

  const invite = async () => {
    if (saving || !email.trim() || !selectedStoreId) return
    setSaving(true)
    try {
      await invokeMemberAction({ action: 'invite', storeId: selectedStoreId, email: email.trim(), role })
      setEmail('')
      showToast('Undangan email dikirim. Karyawan menetapkan password melalui tautan undangan.', 'success')
      await loadMembers()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Undangan karyawan gagal dikirim.', 'error')
    } finally {
      setSaving(false)
    }
  }

  const updateMember = async (member: StoreMember, action: 'update' | 'remove', nextRole?: StoreMember['role']) => {
    if (saving) return
    if (action === 'remove' && !window.confirm(`Nonaktifkan akses ${member.email} ke ${storeNames.get(member.store_id) ?? 'cabang ini'}?`)) return
    setSaving(true)
    try {
      await invokeMemberAction({ action, storeId: member.store_id, userId: member.user_id, role: nextRole })
      showToast(action === 'remove' ? 'Akses karyawan dinonaktifkan.' : 'Role karyawan diperbarui.', 'success')
      await loadMembers()
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Perubahan karyawan gagal disimpan.', 'error')
    } finally {
      setSaving(false)
    }
  }

  if (!canManage) return null

  const activeMembersCount = members.filter(member => member.active).length

  return (
    <section
      aria-label="Manajemen cabang dan karyawan"
      className="space-y-5 rounded-[22px] border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4 shadow-sm sm:p-5"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-blue-500/14 text-blue-600 dark:text-blue-300">
            <Users className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold text-[var(--mobile-text)] sm:text-lg">Cabang &amp; Karyawan</h2>
            <p className="mt-0.5 text-xs text-[var(--mobile-muted)] sm:text-sm">Atur hak akses Manager dan Kasir per cabang.</p>
          </div>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3 py-2 sm:flex-none">
            <Building2 className="size-4 shrink-0 text-[var(--mobile-primary)]" />
            <span className="truncate text-xs font-semibold text-[var(--mobile-text)]">{stores.length} cabang</span>
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] px-3 py-2 sm:flex-none">
            <Users className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
            <span className="truncate text-xs font-semibold text-[var(--mobile-text)]">{activeMembersCount} akses aktif</span>
          </div>
        </div>
      </header>

      {demoEnabled ? (
        <p className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs font-medium text-amber-800 dark:text-amber-200 sm:text-sm">
          Manajemen karyawan tersedia setelah aplikasi terhubung ke Supabase.
        </p>
      ) : (
        <>
          <section
            aria-label="Undang karyawan"
            className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-4"
          >
            <div className="mb-3.5 flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/14 text-blue-600 dark:text-blue-300">
                <Mail className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[var(--mobile-text)]">Undang anggota tim</h3>
                <p className="mt-0.5 text-xs leading-5 text-[var(--mobile-muted)]">
                  Pilih cabang dan jabatan. Karyawan menerima tautan email untuk mengatur password sendiri.
                </p>
              </div>
            </div>

            <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="employee-email" className="text-xs font-semibold text-[var(--mobile-text)]">Email karyawan</Label>
                <Input
                  id="employee-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={event => setEmail(event.target.value)}
                  placeholder="nama@contoh.com"
                  className="h-11 w-full rounded-xl border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)]"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="employee-store" className="text-xs font-semibold text-[var(--mobile-text)]">Cabang</Label>
                <Select value={selectedStoreId} onValueChange={setStoreId}>
                  <SelectTrigger id="employee-store" className="h-11 w-full rounded-xl border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)]">
                    <SelectValue placeholder="Pilih cabang" />
                  </SelectTrigger>
                  <SelectContent position="popper" className="z-[100]">
                    {manageableStores.map(store => <SelectItem key={store.id} value={store.id}>{store.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="employee-role" className="text-xs font-semibold text-[var(--mobile-text)]">Jabatan</Label>
                <Select value={role} onValueChange={value => setRole(value as StoreMember['role'])}>
                  <SelectTrigger id="employee-role" className="h-11 w-full rounded-xl border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-[var(--mobile-text)]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper" className="z-[100]">
                    <SelectItem value="manager">Manager</SelectItem>
                    <SelectItem value="cashier">Kasir</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                onClick={() => void invite()}
                disabled={saving || !email.trim() || !selectedStoreId || !manageableStores.length}
                className="v3-btn-primary h-11 w-full rounded-xl bg-blue-600 px-5 font-bold text-white hover:bg-blue-500 lg:w-auto"
              >
                <UserPlus className="size-4" />
                {saving ? 'Mengirim…' : 'Undang'}
              </Button>
            </div>
          </section>

          <p className="-mt-2 text-xs leading-5 text-[var(--mobile-muted)]">
            Tautan undangan dikirim melalui email. Password dibuat sendiri oleh karyawan dan tidak dikirimkan melalui email.
          </p>

          <div className="space-y-2.5" aria-live="polite">
            {loading ? (
              <p className="rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-4 text-xs text-[var(--mobile-muted)]">
                Memuat daftar karyawan…
              </p>
            ) : null}

            {!loading && !members.length ? (
              <div className="flex items-center gap-3 rounded-2xl border border-dashed border-[var(--mobile-border)] bg-[var(--mobile-elevated)]/60 p-4">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-300">
                  <Users className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[var(--mobile-text)]">Belum ada karyawan</p>
                  <p className="mt-0.5 text-xs text-[var(--mobile-muted)]">Undang karyawan di atas untuk memberi mereka akses ke cabang.</p>
                </div>
              </div>
            ) : null}

            {members.map(member => (
              <div
                key={`${member.store_id}:${member.user_id}`}
                className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-elevated)] p-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              >
                <div className="flex size-10 items-center justify-center rounded-xl bg-blue-500/14 text-sm font-bold uppercase text-blue-600 dark:text-blue-300">
                  {member.email.slice(0, 1)}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[var(--mobile-text)]">{member.email}</p>
                  <p className="mt-0.5 truncate text-xs text-[var(--mobile-muted)]">
                    {storeNames.get(member.store_id) ?? 'Cabang'} · {new Date(member.created_at).toLocaleDateString('id-ID')}
                  </p>
                </div>
                <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-2 sm:col-auto">
                  <span className={cn(
                    'rounded-full px-2.5 py-1 text-xs font-bold',
                    member.active
                      ? 'bg-blue-500/14 text-blue-700 dark:text-blue-300'
                      : 'bg-slate-400/20 text-[var(--mobile-muted)]',
                  )}>
                    {member.active ? roleLabel(member.role) : 'Nonaktif'}
                  </span>
                  {member.active ? (
                    <>
                      <Select value={member.role} onValueChange={value => { if (value !== member.role) void updateMember(member, 'update', value as StoreMember['role']) }}>
                        <SelectTrigger aria-label={`Role ${member.email}`} className="h-9 w-28 rounded-xl border-[var(--mobile-border)] bg-[var(--mobile-surface)] text-xs font-semibold text-[var(--mobile-text)]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent position="popper" className="z-[100]">
                          <SelectItem value="manager">Manager</SelectItem>
                          <SelectItem value="cashier">Kasir</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={`Nonaktifkan ${member.email}`}
                        onClick={() => void updateMember(member, 'remove')}
                        disabled={saving}
                        className="size-9 rounded-xl border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 dark:text-rose-300"
                      >
                        <UserRoundMinus className="size-4" />
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
