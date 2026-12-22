'use client'

import { LoadingState } from '@/components/shared/LoadingState'
import CreateGroupModal from '@/components/user/groups/CreateGroupModal'
import EmptyState from '@/components/user/groups/EmptyState'
import FindGroupsTab from '@/components/user/groups/FindGroupsTab'
import MyGroupRequestCards from '@/components/user/groups/MyGroupRequests'
import MyGroupsTab from '@/components/user/groups/MyGroupsTab'
import TabNavigation from '@/components/user/groups/TabNavigation'
import { DefaultValues } from '@/constants/constants'
import { useAuth } from '@/lib/contexts/AuthContext'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { useSeason } from '@/lib/contexts/SeasonContext'
import { useToast } from '@/lib/contexts/ToastContext'
import {
  getAllBetGroups,
  getAllBetRules,
  getAllGroupRoles,
  getAllRequestStatus,
} from '@/services/brazuerao.service'
import { updateGroupRules } from '@/services/rules-admin.service'
import {
  type GroupTabType,
  type RuleBet,
  type UserBetGroup,
} from '@/types/domain'
import { Clock, Search, ShieldCheck, Users } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useRef, useState } from 'react'

/**
 * useSearchParams() must sit under a <Suspense> boundary, otherwise the
 * static prerender of this route fails at build time
 * (missing-suspense-with-csr-bailout).
 */
export default function GroupManagementPage() {
  return (
    <Suspense fallback={<LoadingState message="Carregando..." />}>
      <GroupManagementContent />
    </Suspense>
  )
}

function GroupManagementContent() {
  const {
    userGroups: myGroups,
    createNewGroup,
    updateGroupInfo,
    deleteGroup,
    leaveGroup,
    joinGroup,
    isLoading: isLoadingAuth,
  } = useAuth()
  const { year: seasonYear, season, isLoading: seasonLoading } = useSeason()
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()

  const searchParams = useSearchParams()
  const activeTabParam: GroupTabType =
    (searchParams.get('activeTab') as GroupTabType) ?? 'my-groups'

  const [activeTab, setActiveTab] = useState<GroupTabType>(activeTabParam)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [rules, setRules] = useState<RuleBet[]>([])
  const [availableGroups, setAvailableGroups] = useState<UserBetGroup[]>([])
  const [selectedGroup, setSelectedGroup] = useState<UserBetGroup | null>()
  /** Bumped after a rules change so the management panel reloads them. */
  const [rulesVersion, setRulesVersion] = useState(0)
  const managementRef = useRef<HTMLElement>(null)

  useEffect(() => {
    fetchRules()
  }, [])

  useEffect(() => {
    if (activeTab === 'find-groups') {
      fetchAvailableGroups()
      setSelectedGroup(null)
    } else if (activeTab === 'my-groups') {
      const { pathname } = window.location
      window.history.replaceState({}, '', pathname)
    }
  }, [activeTab])

  useEffect(() => {
    const groups = availableGroups.filter(
      (group) => !myGroups.some((myGroup) => myGroup.groupId === group.groupId)
    )
    setAvailableGroups(groups)
  }, [myGroups])

  const fetchAvailableGroups = async () => {
    try {
      setIsLoading(true)
      const groups = await getAllBetGroups()
      setAvailableGroups(
        groups.filter(
          (group) =>
            !myGroups.some((myGroup) => myGroup.groupId === group.groupId)
        )
      )
    } catch (err) {
      const errorMessage =
        err instanceof Error
          ? err.message
          : 'Falha ao buscar grupos disponíveis'
      showToast({
        type: 'error',
        message: errorMessage,
      })
    } finally {
      setIsLoading(false)
    }
  }

  const fetchRules = async () => {
    try {
      const rules = await getAllBetRules()
      setRules(rules)
      await Promise.all([getAllGroupRoles(), getAllRequestStatus()])
    } catch (error) {
      console.error('Erro ao buscar regras:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleCreateGroup = async (
    groupData: Omit<
      UserBetGroup,
      'groupId' | 'userId' | 'roleGroupId' | 'requestStatusId'
    >,
    rules: string[]
  ) => {
    const result = await confirm({
      title: 'Atenção',
      message: `Prosseguir com a criação do novo Grupo ${groupData.name}?`,
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      variant: 'info',
    })

    if (!result) return false

    const newGroup = await createNewGroup({
      ...groupData,
      rules,
    })
    if (!newGroup) return false
    handleSelectGroup(newGroup)
    return true
  }

  const handleUpdateGroupInfo = async (
    groupData: Omit<
      UserBetGroup,
      'groupId' | 'userId' | 'roleGroupId' | 'requestStatusId'
    >,
    ruleIds: string[] = []
  ) => {
    const result = await confirm({
      title: 'Atenção',
      message: `Prosseguir com a atualização das informações do Grupo ${groupData.name}?`,
      confirmText: 'Confirmar',
      cancelText: 'Cancelar',
      variant: 'info',
    })

    if (!result) return false

    if (!selectedGroup) return false
    const groupId = selectedGroup.groupId
    const updatedGroup = await updateGroupInfo({
      ...groupData,
      groupId,
    })
    if (!updatedGroup) return false
    setSelectedGroup(updatedGroup)

    // The group itself is saved from here on: the modal may close even if
    // the rules below fail (that error is toasted).
    // Empty list = rules could not be loaded in the modal: leave them.
    if (ruleIds.length === 0) return true

    try {
      const rulesResult = await updateGroupRules(groupId, ruleIds)
      if (!rulesResult.changed) return true

      showToast({
        type: 'success',
        message: rulesResult.appliedNow
          ? `Regras atualizadas: já valem para ${rulesResult.activeYear}.`
          : `Regras salvas. Como já há apostas em ${rulesResult.activeYear}, elas valem a partir de ${rulesResult.activeYear + 1}.`,
      })
      setRulesVersion((version) => version + 1)
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Falha ao salvar as regras do grupo',
      })
    }
    return true
  }

  const handleJoinRequest = async (groupId: string) => {
    await joinGroup(groupId)
  }

  const handleDeleteGroup = async (groupId: string, confirmName: string) => {
    if (await deleteGroup(groupId, confirmName)) setSelectedGroup(null)
  }

  const handleLeaveGroup = async (groupId: string) => {
    if (await leaveGroup(groupId)) setSelectedGroup(null)
  }

  /** Opens the management panel and brings it into view. */
  const handleSelectGroup = (group: UserBetGroup) => {
    setSelectedGroup(group)
    requestAnimationFrame(() =>
      managementRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      })
    )
  }

  const query = searchQuery.trim().toLowerCase()
  const filteredGroups = availableGroups.filter(
    (group) =>
      group.name.toLowerCase().includes(query) ||
      group.challenge?.toLowerCase().includes(query)
  )

  const adminCount = myGroups.filter(
    (group) =>
      !!group.roleGroupId &&
      group.roleGroupId === DefaultValues.adminGroupRule?.id
  ).length
  const pendingCount = myGroups.filter(
    (group) =>
      !!group.requestStatusId &&
      group.requestStatusId === DefaultValues.pendingRequestStatus?.id
  ).length

  const contentTab = () => {
    if (isLoading || isLoadingAuth) {
      return (
        <div className="grid grid-cols-1 gap-3 p-3 sm:gap-4 sm:p-6 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-52 animate-pulse rounded-2xl bg-white/5"
            />
          ))}
        </div>
      )
    }

    return activeTab === 'my-groups' ? (
      <MyGroupsTab
        groups={myGroups}
        selectedGroupId={selectedGroup?.groupId}
        season={season}
        seasonYear={seasonYear}
        onCreateClick={() => setShowCreateModal(true)}
        onDeleteGroup={handleDeleteGroup}
        onLeaveGroup={handleLeaveGroup}
        onSelectGroup={handleSelectGroup}
      />
    ) : availableGroups.length > 0 ? (
      <FindGroupsTab
        groups={filteredGroups}
        totalCount={availableGroups.length}
        searchQuery={searchQuery}
        seasonYear={seasonYear}
        onSearchChange={setSearchQuery}
        onJoinRequest={handleJoinRequest}
      />
    ) : (
      <div className="p-4 sm:p-6">
        <EmptyState
          icon={Search}
          title="Nenhum grupo disponível."
          description="Você já participa de todos os grupos visíveis. Que tal criar um novo?"
        />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
      <div className="mx-auto max-w-7xl space-y-6 px-3 sm:px-6 lg:px-8">
        {/* Hero */}
        <header className="border-primary-500/20 from-primary-800 relative overflow-hidden rounded-3xl border bg-gradient-to-br via-[#0f1c1d] to-[#161616] p-4 shadow-2xl sm:p-8">
          <div
            aria-hidden
            className="bg-primary-500/20 pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-purple-600/10 blur-3xl"
          />

          <div className="relative min-w-0">
            <p className="text-primary-300 text-[11px] font-semibold tracking-[0.16em] uppercase sm:text-xs sm:tracking-[0.2em]">
              Brazuerão{seasonLoading ? '' : ` · Temporada ${seasonYear}`}
            </p>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-white min-[360px]:text-3xl sm:text-4xl">
              Seus grupos
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-gray-300 sm:text-base">
              Dispute com a galera: gerencie seus grupos, acompanhe os prazos da
              temporada e encontre novos rivais.
            </p>

            <dl className="mt-6 grid grid-cols-3 gap-2 sm:max-w-xl sm:gap-3">
              <HeroStat icon={Users} label="Grupos" value={myGroups.length} />
              <HeroStat
                icon={ShieldCheck}
                label="Administro"
                value={adminCount}
              />
              <HeroStat icon={Clock} label="Pendentes" value={pendingCount} />
            </dl>
          </div>
        </header>

        {/* Tabs + content */}
        <section className="min-w-0 overflow-hidden rounded-3xl border border-white/10 bg-[#141414] shadow-xl">
          <TabNavigation
            activeTab={activeTab}
            onTabChange={setActiveTab}
            myGroupsCount={myGroups.length}
          />
          {contentTab()}
        </section>

        {/* Create Group Modal */}
        <CreateGroupModal
          rules={rules}
          isOpen={showCreateModal}
          mode="create"
          onClose={() => setShowCreateModal(false)}
          onSubmit={handleCreateGroup}
        />

        {!(isLoading || isLoadingAuth) && selectedGroup && (
          <section
            ref={managementRef}
            aria-label={`Gerenciar ${selectedGroup.name}`}
            className="border-primary-500/20 scroll-mt-24 rounded-3xl border bg-[#141414] p-4 shadow-xl sm:p-6"
          >
            <MyGroupRequestCards
              key={`${selectedGroup.groupId}-${rulesVersion}`}
              userBetGroup={selectedGroup}
              onUpdateGroupInfo={handleUpdateGroupInfo}
              onGroupChange={setSelectedGroup}
              onClose={() => setSelectedGroup(null)}
            />
          </section>
        )}
      </div>
    </div>
  )
}

function HeroStat({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: number
}) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-2.5 py-2.5 sm:px-3">
      <dt className="flex min-w-0 items-center gap-1 text-[10px] tracking-wide text-gray-400 uppercase sm:gap-1.5 sm:text-[11px] sm:tracking-wider">
        <Icon className="text-primary-300 h-3.5 w-3.5 shrink-0" />
        <span className="truncate" title={label}>
          {label}
        </span>
      </dt>
      <dd className="text-lg font-black text-white tabular-nums sm:text-xl">
        {value}
      </dd>
    </div>
  )
}
