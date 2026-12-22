'use client'

import { LoadingState } from '@/components/shared/LoadingState'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { useToast } from '@/lib/contexts/ToastContext'
import { cn } from '@/lib/utils'
import { ApiRequestError } from '@/services/rules-admin.service'
import {
  type AdminTeam,
  createTeam,
  deleteTeam,
  listAdminTeams,
  type TeamInput,
  updateTeam,
} from '@/services/teams-admin.service'
import { registerTeamAliases } from '@/utils/team-name.utils'
import {
  ChevronDown,
  Loader2,
  Pencil,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

type Status = 'loading' | 'ready' | 'forbidden' | 'error'
type Editing = { mode: 'create' } | { mode: 'edit'; team: AdminTeam } | null

const searchKey = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/**
 * Site admins: the spellings of each club. Bets keep team names; an alias
 * makes "Athletico Paranaense" and "Athletico-PR" count as the same team in
 * scoring, the season close guard and the betting page, without a deploy.
 */
export default function AdminTeamsPage() {
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const [teams, setTeams] = useState<AdminTeam[]>([])
  const [builtIn, setBuiltIn] = useState<Record<string, string>>({})
  const [status, setStatus] = useState<Status>('loading')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Editing>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const data = await listAdminTeams()
      setTeams(data.teams)
      setBuiltIn(data.builtIn)
      // This browser compares with the new spellings right away.
      registerTeamAliases(
        data.teams.flatMap((team) =>
          team.aliases.map((alias): [string, string] => [alias, team.name])
        )
      )
      setStatus('ready')
    } catch (error) {
      setStatus(
        error instanceof ApiRequestError &&
          (error.status === 401 || error.status === 403)
          ? 'forbidden'
          : 'error'
      )
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const visible = useMemo(() => {
    const key = searchKey(query.trim())
    if (!key) return teams
    return teams.filter((team) =>
      [team.name, team.slug, ...team.aliases].some((value) =>
        searchKey(value).includes(key)
      )
    )
  }, [teams, query])

  const save = async (input: TeamInput) => {
    if (!editing) return false
    try {
      if (editing.mode === 'create') await createTeam(input)
      else await updateTeam(editing.team.id, input)
      showToast({
        type: 'success',
        message: 'Time salvo. Os apelidos já valem para todos.',
      })
      setEditing(null)
      await load()
      return true
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Falha ao salvar o time',
      })
      return false
    }
  }

  const remove = async (team: AdminTeam) => {
    const ok = await confirm({
      title: `Excluir ${team.name}?`,
      message:
        'As apostas não mudam. Só os apelidos cadastrados aqui deixam de valer (a lista embutida continua).',
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    })
    if (!ok) return
    setBusyId(team.id)
    try {
      await deleteTeam(team.id)
      showToast({ type: 'success', message: `${team.name} excluído.` })
      await load()
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Falha ao excluir o time',
      })
    } finally {
      setBusyId(null)
    }
  }

  if (status === 'loading')
    return <LoadingState message="Carregando times..." />

  if (status === 'forbidden' || status === 'error') {
    return (
      <div className="min-h-screen bg-[#1a1a1a] px-3 pt-10">
        <div className="mx-auto flex max-w-md flex-col items-center gap-3 rounded-3xl border border-red-500/20 bg-red-500/[0.07] p-8 text-center">
          <ShieldAlert className="h-10 w-10 text-red-300" />
          <p className="text-lg font-bold text-white">
            {status === 'forbidden'
              ? 'Acesso restrito'
              : 'Não foi possível carregar'}
          </p>
          <p className="text-sm text-gray-400">
            {status === 'forbidden'
              ? 'Apenas administradores do site podem gerenciar os times.'
              : 'Tente novamente em instantes.'}
          </p>
          <Link href="/profile" className="btn-primary mt-2 rounded-xl">
            Voltar ao perfil
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-28 sm:pt-10">
      <div className="mx-auto max-w-3xl space-y-5 px-3 sm:px-4">
        <header className="border-primary-500/20 from-primary-800 relative overflow-hidden rounded-3xl border bg-gradient-to-br via-[#0f1c1d] to-[#161616] p-5 shadow-2xl sm:p-8">
          <p className="text-primary-300 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] uppercase">
            <ShieldCheck className="h-4 w-4" />
            Administração
          </p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-4xl">
            Times e apelidos
          </h1>
          <p className="mt-2 text-sm text-gray-300">
            As apostas guardam o nome do time. Cada apelido faz outra grafia
            contar como o mesmo time na pontuação, na trava do fechamento e na
            tela de apostas. Vale na hora, sem deploy.
          </p>
          <button
            type="button"
            onClick={() => setEditing({ mode: 'create' })}
            className="btn-primary mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-5 sm:w-auto"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Novo time
          </button>
        </header>

        {editing?.mode === 'create' && (
          <TeamForm onSubmit={save} onCancel={() => setEditing(null)} />
        )}

        <label className="relative block">
          <span className="sr-only">Buscar time</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-500"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nome ou apelido"
            className="focus:ring-primary-400 h-11 w-full rounded-xl border border-white/10 bg-white/5 pr-3 pl-9 text-sm text-white outline-none placeholder:text-gray-500 focus:ring-2"
          />
        </label>

        {teams.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-sm text-gray-300">
            <Shield className="mx-auto mb-2 h-8 w-8 text-gray-600" />
            Nenhum time cadastrado ainda. Rode{' '}
            <code className="rounded bg-white/10 px-1">
              npm run teams:seed
            </code>{' '}
            para importar os times das temporadas e a lista embutida, ou
            cadastre um por um.
          </div>
        ) : (
          <ul className="space-y-2">
            {visible.map((team) =>
              editing?.mode === 'edit' && editing.team.id === team.id ? (
                <li key={team.id}>
                  <TeamForm
                    team={team}
                    onSubmit={save}
                    onCancel={() => setEditing(null)}
                  />
                </li>
              ) : (
                <li
                  key={team.id}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-3"
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-white">{team.name}</p>
                      <p className="text-xs text-gray-500">
                        {team.slug}
                        {team.sofascoreId !== null &&
                          ` · SofaScore ${team.sofascoreId}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditing({ mode: 'edit', team })}
                      aria-label={`Editar ${team.name}`}
                      className="grid h-11 w-11 place-items-center rounded-xl text-gray-300 hover:bg-white/10"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void remove(team)}
                      disabled={busyId === team.id}
                      aria-label={`Excluir ${team.name}`}
                      className="grid h-11 w-11 place-items-center rounded-xl text-red-300 hover:bg-red-500/10 disabled:opacity-40"
                    >
                      {busyId === team.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {team.aliases.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {team.aliases.map((alias) => (
                        <li
                          key={alias}
                          className="rounded-lg border border-white/10 bg-black/30 px-2 py-0.5 text-xs text-gray-200"
                        >
                          {alias}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-gray-500">Sem apelidos</p>
                  )}
                </li>
              )
            )}
            {visible.length === 0 && (
              <li className="p-4 text-center text-sm text-gray-400">
                Nenhum time encontrado.
              </li>
            )}
          </ul>
        )}

        <details className="group rounded-2xl border border-white/10 bg-white/[0.03]">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 px-4 text-sm font-semibold text-gray-200">
            Lista embutida no código ({Object.keys(builtIn).length})
            <ChevronDown className="h-4 w-4 text-gray-400 transition-transform group-open:rotate-180" />
          </summary>
          <div className="border-t border-white/10 px-4 py-3">
            <p className="mb-2 text-xs text-gray-400">
              Continua valendo como base. Um apelido cadastrado aqui tem
              prioridade sobre ela.
            </p>
            <ul className="grid gap-1 text-xs text-gray-300 sm:grid-cols-2">
              {Object.entries(builtIn).map(([alias, canonical]) => (
                <li key={alias} className="truncate">
                  {alias} → <span className="text-white">{canonical}</span>
                </li>
              ))}
            </ul>
          </div>
        </details>
      </div>
    </div>
  )
}

function TeamForm({
  team,
  onSubmit,
  onCancel,
}: {
  team?: AdminTeam
  onSubmit: (input: TeamInput) => Promise<boolean>
  onCancel: () => void
}) {
  const [name, setName] = useState(team?.name ?? '')
  const [sofascoreId, setSofascoreId] = useState(
    team?.sofascoreId != null ? String(team.sofascoreId) : ''
  )
  const [aliases, setAliases] = useState<string[]>(team?.aliases ?? [])
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)

  const addDraft = () => {
    const value = draft.trim()
    if (value.length < 2) return
    if (!aliases.some((alias) => searchKey(alias) === searchKey(value))) {
      setAliases([...aliases, value])
    }
    setDraft('')
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving || name.trim().length < 2) return
    const pending = draft.trim()
    const all =
      pending.length >= 2 && !aliases.includes(pending)
        ? [...aliases, pending]
        : aliases
    setSaving(true)
    const ok = await onSubmit({
      name: name.trim(),
      slug: team?.slug,
      sofascoreId: sofascoreId ? Number(sofascoreId) : null,
      aliases: all,
    })
    setSaving(false)
    if (ok) setDraft('')
  }

  return (
    <form
      onSubmit={submit}
      className="border-primary-400/30 space-y-3 rounded-2xl border bg-[#141414] p-4"
    >
      <p className="text-sm font-bold text-white">
        {team ? `Editar ${team.name}` : 'Novo time'}
      </p>
      <label className="block text-xs text-gray-400">
        Nome (como na tabela do Globo Esporte)
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          minLength={2}
          maxLength={60}
          className="focus:ring-primary-400 mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:ring-2"
        />
      </label>

      <div className="text-xs text-gray-400">
        <label htmlFor={`alias-${team?.id ?? 'new'}`}>
          Apelidos (outras grafias). Enter ou vírgula para adicionar.
        </label>
        {aliases.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {aliases.map((alias) => (
              <li
                key={alias}
                className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 py-0.5 pr-0.5 pl-2 text-xs text-gray-100"
              >
                {alias}
                <button
                  type="button"
                  onClick={() =>
                    setAliases(aliases.filter((value) => value !== alias))
                  }
                  aria-label={`Remover ${alias}`}
                  className="grid h-7 w-7 place-items-center rounded-md hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 flex gap-2">
          <input
            id={`alias-${team?.id ?? 'new'}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ',') {
                event.preventDefault()
                addDraft()
              }
            }}
            maxLength={60}
            placeholder="Ex.: Athletico Paranaense"
            className="focus:ring-primary-400 h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:ring-2"
          />
          <button
            type="button"
            onClick={addDraft}
            className="min-h-11 shrink-0 rounded-xl border border-white/10 px-3 text-sm font-semibold text-gray-200 hover:bg-white/10"
          >
            Adicionar
          </button>
        </div>
      </div>

      <label className="block text-xs text-gray-400">
        ID no SofaScore (opcional)
        <input
          inputMode="numeric"
          value={sofascoreId}
          onChange={(event) =>
            setSofascoreId(event.target.value.replace(/\D/g, ''))
          }
          className="focus:ring-primary-400 mt-1 h-11 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:ring-2 sm:w-48"
        />
      </label>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="min-h-11 flex-1 rounded-xl border border-white/10 text-sm font-semibold text-gray-200 hover:bg-white/10 sm:flex-none sm:px-5"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={saving || name.trim().length < 2}
          className={cn(
            'btn-primary inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl sm:flex-none sm:px-6',
            saving && 'opacity-70'
          )}
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Salvar
        </button>
      </div>
    </form>
  )
}
