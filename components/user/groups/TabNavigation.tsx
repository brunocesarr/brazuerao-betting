import { cn } from '@/lib/utils'
import { type GroupTabType } from '@/types/domain'
import { Search, Users } from 'lucide-react'

interface TabNavigationProps {
  activeTab: GroupTabType
  onTabChange: (tab: GroupTabType) => void
  myGroupsCount: number
}

const TABS: {
  id: GroupTabType
  label: string
  /** Rótulo curto para telas < 640px. */
  shortLabel: string
  icon: React.ComponentType<{ className?: string }>
}[] = [
  { id: 'my-groups', label: 'Meus grupos', shortLabel: 'Meus', icon: Users },
  {
    id: 'find-groups',
    label: 'Procurar grupos',
    shortLabel: 'Procurar',
    icon: Search,
  },
]

export default function TabNavigation({
  activeTab,
  onTabChange,
  myGroupsCount,
}: TabNavigationProps) {
  return (
    <div className="border-b border-white/10 p-3 sm:p-4">
      <div
        role="tablist"
        aria-label="Seções de grupos"
        className="grid grid-cols-2 gap-1 rounded-2xl bg-black/30 p-1 sm:inline-grid sm:w-auto"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={tab.label}
              onClick={() => onTabChange(tab.id)}
              className={cn(
                'flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-sm font-semibold whitespace-nowrap transition-all sm:gap-2 sm:px-4',
                active
                  ? 'bg-primary-600 text-white shadow-md'
                  : 'text-gray-400 hover:bg-white/5 hover:text-white'
              )}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
              {tab.id === 'my-groups' && (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] tabular-nums',
                    active ? 'bg-white/20' : 'bg-white/10'
                  )}
                >
                  {myGroupsCount}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
