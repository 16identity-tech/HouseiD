import * as React from 'react'
import { Package } from 'lucide-react'
import { BUCKETS, signedUrl } from '@/lib/storage'
import type { Item } from '@/lib/queries'

/**
 * Photographs are private, so each one needs a signed URL. They are minted
 * on demand and cached for the session rather than stored on the row.
 */
const cache = new Map<string, string>()

export function ItemThumb({ item, className }: { item: Item; className?: string }) {
  const path = item.item_images[0]?.storage_path
  const [url, setUrl] = React.useState<string | null>(path ? cache.get(path) ?? null : null)

  React.useEffect(() => {
    let live = true
    if (!path || cache.has(path)) return
    signedUrl(BUCKETS.items, path, 3600)
      .then(u => { cache.set(path, u); if (live) setUrl(u) })
      .catch(() => {})
    return () => { live = false }
  }, [path])

  if (path && url) {
    return <img src={url} alt="" className={className ?? 'absolute inset-0 w-full h-full object-cover'} />
  }
  return (
    <div className={className ?? 'absolute inset-0'}
         style={{ background: 'linear-gradient(150deg,#262A2B,#1B1E1F)' }}>
      <div className="w-full h-full grid place-items-center">
        <Package size={34} strokeWidth={1.1} className="text-[#5E6563]" />
      </div>
    </div>
  )
}
