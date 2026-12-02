import { Map as MapIcon } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'

/**
 * The empty Maps screen's header: the icon, heading and count every other
 * screen has, where it was the bare word *Maps* (UX-3-23). It carries no
 * actions: *Upload Map* and *Generate with AI* here opened the same dialogs as
 * the body's *Add Map* and *Generate locations with AI*, two names for each
 * door. The body offers each once.
 */
export function EmptyMapHeader() {
  return <PageHeader icon={MapIcon} title="Maps" count={0} description="Pictures of your world, with its places on them." />
}
