import { Button } from '@/components/shared/Button'
import { DefaultValues } from '@/constants/constants'
import { UserBetGroup } from '@/types/domain'
import { Globe, Lock, Send } from 'lucide-react'

interface GroupCardProps {
  group: UserBetGroup
  variant: 'my-group' | 'available'
  isSelected?: boolean
  onSelectGroup?: (groupId: string) => void
  onJoinRequest?: (groupId: string) => void
  onDeleteGroup?: (groupId: string) => void
  onExitGroup?: (groupId: string) => void
}

export default function GroupCard({
  onSelectGroup,
  onDeleteGroup,
  onExitGroup,
  group,
  variant,
  isSelected,
  onJoinRequest,
}: GroupCardProps) {
  const isMyGroup = variant === 'my-group'
  const isAdmin =
    !!group.roleGroupId &&
    group.roleGroupId === DefaultValues.adminGroupRule?.id
  // Only the owner deletes the group; promoted admins just leave it.
  // Without the flag (older cached data) keep the previous behavior.
  const isOwner = group.isOwner ?? isAdmin
  const isPending =
    group.requestStatusId &&
    group.requestStatusId === DefaultValues.pendingRequestStatus?.id
  const isApproved =
    group.requestStatusId &&
    group.requestStatusId === DefaultValues.approvedRequestStatus?.id

  return (
    <div
      className={`rounded-lg border border-gray-300/80 p-5 hover:shadow-md transition-shadow flex flex-col gap-4 ${
        isMyGroup ? 'bg-gradient-to-r from-white to-gray-100' : 'bg-white'
      } ${isAdmin ? 'hover:cursor-pointer hover:ring-1 hover:ring-primary-100' : ''} ${isSelected ? 'ring-1 ring-primary-100' : ''}`}
      onClick={() => onSelectGroup?.(group.groupId)}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2">
          {group.isPrivate ? (
            <Lock className="w-4 h-4 text-gray-500" />
          ) : (
            <Globe className="w-4 h-4 text-gray-500" />
          )}
          <h3 className="font-semibold text-gray-900">{group.name}</h3>
        </div>
        {isMyGroup && isAdmin && (
          <span className="px-2 py-1 text-xs font-medium bg-primary-300 text-white rounded">
            {isOwner ? 'Criador' : 'Admin'}
          </span>
        )}
      </div>

      {group.challenge && (
        <p className="text-sm text-gray-600">{group.challenge}</p>
      )}

      <div className="flex items-center justify-between text-xs">
        <span className="text-gray-500">
          {group.isPrivate ? 'Grupo Privado' : 'Grupo Público'}
        </span>

        {isMyGroup && (
          <>
            {isApproved && (
              <span className="text-green-600 font-medium">Ativo</span>
            )}
            {isPending && (
              <span className="px-3 py-1 font-medium bg-yellow-100 text-yellow-800 rounded">
                Pendente
              </span>
            )}
          </>
        )}
        {!isMyGroup && (
          <button
            onClick={() => onJoinRequest?.(group.groupId)}
            className="inline-flex items-center gap-1 px-3 py-1 bg-primary-600 text-white text-sm rounded hover:bg-primary-700 hover:cursor-pointer transition-colors"
          >
            <Send className="w-3 h-3" />
            Entrar
          </button>
        )}
      </div>

      {isMyGroup && (
        <Button
          className="w-full mt-auto"
          type="button"
          variant="danger"
          onClick={(event) => {
            // Do not also select the card (opens the admin panel).
            event?.stopPropagation?.()
            if (isOwner) {
              onDeleteGroup?.(group.groupId)
            } else {
              onExitGroup?.(group.groupId)
            }
          }}
        >
          {isOwner ? 'Apagar' : isPending ? 'Cancelar solicitação' : 'Sair'}
        </Button>
      )}
    </div>
  )
}
