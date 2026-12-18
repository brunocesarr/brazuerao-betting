import { cn } from '@/lib/utils'
import { type LucideIcon } from 'lucide-react'

interface BettingEmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  tone?: 'neutral' | 'danger'
}

/** Dark empty state matching the betting page (the shared one is for light backgrounds). */
export default function BettingEmptyState({
  icon: Icon,
  title,
  description,
  tone = 'neutral',
}: BettingEmptyStateProps) {
  return (
    <div
      className={cn(
        'rounded-3xl border px-6 py-12 text-center',
        tone === 'danger'
          ? 'border-red-500/20 bg-gradient-to-b from-red-500/[0.07] to-transparent'
          : 'border-primary-500/20 from-primary-700/30 bg-gradient-to-b to-transparent'
      )}
    >
      <span
        className={cn(
          'mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl',
          tone === 'danger'
            ? 'bg-red-500/15 text-red-300'
            : 'bg-primary-500/15 text-primary-300'
        )}
      >
        <Icon className="h-8 w-8" />
      </span>
      <h3 className="text-lg font-bold text-white">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-gray-400">
        {description}
      </p>
    </div>
  )
}
