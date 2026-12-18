import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { type UserBetGroup } from '@/types/domain'
import { Search } from 'lucide-react'
import EmptyState from './EmptyState'
import GroupCard from './GroupCard'
import SearchBar from './SearchBar'

interface FindGroupsTabProps {
  groups: UserBetGroup[]
  totalCount: number
  searchQuery: string
  seasonYear: number
  onSearchChange: (query: string) => void
  onJoinRequest: (groupId: string) => void
}

export default function FindGroupsTab({
  groups,
  totalCount,
  searchQuery,
  seasonYear,
  onSearchChange,
  onJoinRequest,
}: FindGroupsTabProps) {
  const { confirm } = useConfirmDialog()

  const handleJoinGroup = async (groupId: string) => {
    const result = await confirm({
      title: `Grupo: ${groups.find((group) => group.groupId === groupId)?.name}`,
      message: 'Deseja enviar uma solicitação para entrar?',
      confirmText: 'Sim',
      cancelText: 'Não',
      variant: 'info',
    })

    if (result) {
      onJoinRequest(groupId)
    }
  }

  return (
    <div className="min-w-0 p-3 sm:p-6">
      <div className="mb-5 min-w-0 space-y-2 sm:mb-6">
        <SearchBar
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Procure grupos pelo nome ou desafio"
        />
        <p className="px-1 text-xs text-gray-500" aria-live="polite">
          {searchQuery
            ? `${groups.length} de ${totalCount} ${totalCount === 1 ? 'grupo' : 'grupos'}`
            : `${totalCount} ${totalCount === 1 ? 'grupo disponível' : 'grupos disponíveis'}`}
        </p>
      </div>

      {groups.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...groups]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((group) => (
              <GroupCard
                key={group.groupId}
                group={group}
                variant="available"
                seasonYear={seasonYear}
                onJoinRequest={handleJoinGroup}
              />
            ))}
        </div>
      ) : (
        <EmptyState
          icon={Search}
          title="Nenhum grupo encontrado."
          description="Tente ajustar sua pesquisa."
        />
      )}
    </div>
  )
}
