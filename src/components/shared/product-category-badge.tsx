import { getProductCategoryMeta } from '@/lib/product-category-icon'
import { cn } from '@/lib/utils'

export function ProductCategoryBadge({
  namaBarang,
  brand,
  size = 'md',
  className,
}: {
  namaBarang?: string | null
  brand?: string | null
  size?: 'sm' | 'md' | 'lg'
  className?: string
}) {
  const { Icon, label, toneClass } = getProductCategoryMeta(namaBarang, brand)
  const sizeClass =
    size === 'sm'
      ? 'size-9 rounded-xl [&_svg]:size-4'
      : size === 'lg'
        ? 'size-12 rounded-2xl [&_svg]:size-6'
        : 'size-11 rounded-2xl [&_svg]:size-5'

  return (
    <span
      className={cn(
        'product-category-badge inline-flex shrink-0 items-center justify-center border',
        sizeClass,
        toneClass,
        className,
      )}
      title={label}
      aria-hidden="true"
    >
      <Icon />
    </span>
  )
}
