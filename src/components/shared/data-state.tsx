import { AlertCircle, PackageSearch, RefreshCcw } from 'lucide-react'
import type { ReactNode } from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function LoadingGrid({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('grid gap-3 md:grid-cols-2 xl:grid-cols-3', className)} aria-label="Memuat data">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="space-y-3 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 rounded-xl bg-slate-300/50 dark:bg-white/10" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-2/3 rounded-md bg-slate-300/55 dark:bg-white/10" />
              <Skeleton className="h-3 w-1/3 rounded-md bg-slate-300/40 dark:bg-white/8" />
            </div>
          </div>
          <Skeleton className="h-7 w-1/2 rounded-lg bg-slate-300/55 dark:bg-white/10" />
        </div>
      ))}
    </div>
  )
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" aria-label="Memuat daftar">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-2xl border border-[var(--mobile-border)] bg-[var(--mobile-surface)] p-3.5">
          <Skeleton className="size-10 shrink-0 rounded-xl bg-slate-300/55 dark:bg-white/10" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-3/5 rounded-md bg-slate-300/55 dark:bg-white/10" />
            <Skeleton className="h-3 w-2/5 rounded-md bg-slate-300/40 dark:bg-white/8" />
          </div>
          <Skeleton className="h-6 w-16 shrink-0 rounded-full bg-slate-300/50 dark:bg-white/10" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-60 flex-col items-center justify-center rounded-xl border border-dashed border-white/14 bg-white/[0.045] p-8 text-center">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-cyan-400/12 text-cyan-200">
        <PackageSearch className="size-7" />
      </div>
      <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
      <p className="mt-2 max-w-md text-sm text-white/58">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert className="border-rose-300/25 bg-rose-500/10 text-rose-50">
      <AlertCircle className="size-4" />
      <AlertTitle>Data gagal dimuat</AlertTitle>
      <AlertDescription className="mt-2 flex flex-col gap-3 text-rose-100/80 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="w-fit border-rose-200/30">
          <RefreshCcw className="size-4" />
          Coba lagi
        </Button>
      </AlertDescription>
    </Alert>
  )
}
