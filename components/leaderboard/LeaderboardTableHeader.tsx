import type { LeaderboardColumnRule } from '@/types/leaderboard.types'

interface LeaderboardTableHeaderProps {
  columns: LeaderboardColumnRule[]
  gridTemplate: string
}

/** Desktop only: one column per rule of the group in the season. */
export const LeaderboardTableHeader = ({
  columns,
  gridTemplate,
}: LeaderboardTableHeaderProps) => (
  <div
    aria-hidden
    className="mb-2 hidden items-end gap-3 px-4 text-[11px] font-semibold tracking-wider text-gray-500 uppercase lg:grid"
    style={{ gridTemplateColumns: gridTemplate }}
  >
    <div>Jogador</div>
    {columns.map((rule) => (
      <div
        key={rule.id}
        className="truncate text-center"
        title={rule.description}
      >
        {rule.description}
      </div>
    ))}
    <div className="text-right">Pontos</div>
    <div className="text-right">Ações</div>
  </div>
)
