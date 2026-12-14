import type { LeaderboardEntry, RuleBet } from '@/types'
import type { LeaderboardColumnRule } from '@/types/leaderboard.types'
import { SearchX } from 'lucide-react'
import { EmptyState } from './EmptyState'
import { LeaderboardTableHeader } from './LeaderboardTableHeader'
import { LeaderboardTableRow } from './LeaderboardTableRow'

interface LeaderboardTableProps {
  /** Rows to show (may be filtered by search). */
  leaderboard: LeaderboardEntry[]
  /** Players in the group (before filtering). */
  totalPlayers?: number
  leaderScore?: number
  columns: LeaderboardColumnRule[]
  expandedRows: Set<string>
  selectedGroup: string
  currentUsername?: string | null
  isExpired: boolean
  onToggleRow: (userId: string) => void
  getRuleByRuleId: (ruleId: string) => RuleBet | undefined
}

export const LeaderboardTable = ({
  leaderboard,
  totalPlayers,
  leaderScore,
  columns,
  expandedRows,
  selectedGroup,
  currentUsername,
  isExpired,
  onToggleRow,
  getRuleByRuleId,
}: LeaderboardTableProps) => {
  const total = totalPlayers ?? leaderboard.length
  const leader = leaderScore ?? leaderboard[0]?.totalScore ?? 0
  const gridTemplate = `minmax(0,2.4fr) repeat(${columns.length}, minmax(0,1fr)) minmax(0,1fr) 124px`

  return (
    <section
      aria-labelledby="ranking-title"
      className="rounded-3xl border border-white/10 bg-[#141414] p-3 shadow-xl sm:p-5"
    >
      <div className="mb-4 flex items-end justify-between gap-3 px-1">
        <div>
          <h2
            id="ranking-title"
            className="text-lg font-bold text-white sm:text-xl"
          >
            Classificação
          </h2>
          <p className="text-xs text-gray-400">
            {leaderboard.length === total
              ? `${total} ${total === 1 ? 'jogador' : 'jogadores'}`
              : `${leaderboard.length} de ${total} jogadores`}
          </p>
        </div>
      </div>

      {total === 0 ? (
        <EmptyState />
      ) : leaderboard.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-white/10 py-10 text-center">
          <SearchX className="h-8 w-8 text-gray-600" />
          <p className="text-sm text-gray-400">Nenhum jogador encontrado.</p>
        </div>
      ) : (
        <>
          <LeaderboardTableHeader
            columns={columns}
            gridTemplate={gridTemplate}
          />
          <ol className="space-y-2">
            {leaderboard.map((entry, index) => (
              <LeaderboardTableRow
                key={`${entry.userId}-${entry.groupId}`}
                entry={entry}
                index={index}
                columns={columns}
                gridTemplate={gridTemplate}
                leaderScore={leader}
                isExpanded={expandedRows.has(entry.userId)}
                isCurrentUser={currentUsername === entry.username}
                selectedGroup={selectedGroup}
                isExpired={isExpired}
                onToggle={onToggleRow}
                getRuleByRuleId={getRuleByRuleId}
              />
            ))}
          </ol>
        </>
      )}
    </section>
  )
}
