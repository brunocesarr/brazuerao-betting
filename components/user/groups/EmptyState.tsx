import { type LucideIcon } from 'lucide-react'

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  action?: React.ReactNode
}

export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: EmptyStateProps) {
  return (
    <div className="border-primary-500/20 from-primary-700/20 rounded-3xl border border-dashed bg-gradient-to-b to-transparent px-6 py-12 text-center">
      <span className="bg-primary-500/15 text-primary-300 mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl">
        <Icon className="h-8 w-8" />
      </span>
      <h3 className="text-lg font-bold text-white">{title}</h3>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm text-gray-400">
          {description}
        </p>
      )}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  )
}
