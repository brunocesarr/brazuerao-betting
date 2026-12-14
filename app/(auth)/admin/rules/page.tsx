'use client'

import RuleFormDialog from '@/components/admin/RuleFormDialog'
import {
  formatPoints,
  formatRange,
  getRuleMeta,
} from '@/components/rules/rules.utils'
import { LoadingState } from '@/components/shared/LoadingState'
import { useConfirmDialog } from '@/lib/contexts/DialogContext'
import { useToast } from '@/lib/contexts/ToastContext'
import { cn } from '@/lib/utils'
import {
  type AdminRule,
  ApiRequestError,
  createRule,
  deleteRule,
  listAdminRules,
  type RuleInput,
  type RuleMutationResult,
  updateRule,
} from '@/services/rules-admin.service'
import {
  BookOpen,
  History,
  Pencil,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'

type Editor = { mode: 'create' } | { mode: 'edit'; rule: AdminRule } | null
type Status = 'loading' | 'ready' | 'forbidden' | 'error'

const refreshedCount = (result: RuleMutationResult) =>
  result.refreshed.reduce((sum, entry) => sum + entry.groupIds.length, 0)

export default function AdminRulesPage() {
  const { showToast } = useToast()
  const { confirm } = useConfirmDialog()
  const [rules, setRules] = useState<AdminRule[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [editor, setEditor] = useState<Editor>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRules(await listAdminRules())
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
    load()
  }, [load])

  const active = useMemo(
    () =>
      rules
        .filter((rule) => rule.isActive)
        .sort((a, b) => a.priority - b.priority),
    [rules]
  )
  const history = useMemo(() => rules.filter((rule) => !rule.isActive), [rules])
  const nextPriority = active.length
    ? Math.max(...active.map((rule) => rule.priority)) + 1
    : 0

  const impact = (verb: string, result: RuleMutationResult) => {
    const now = refreshedCount(result)
    return (
      `${verb}. ${result.groupsAffected} grupo(s) usam esta regra` +
      (now > 0 ? `; ${now} ainda sem apostas já usam a nova versão` : '') +
      '. Apostas já feitas não mudam.'
    )
  }

  const handleSubmit = async (
    input: RuleInput,
    options: { linkToAllGroups: boolean }
  ) => {
    if (!editor) return false
    try {
      if (editor.mode === 'create') {
        const result = await createRule(input, options)
        showToast({ type: 'success', message: impact('Regra criada', result) })
      } else {
        const result = await updateRule(editor.rule.id, input)
        showToast({
          type: 'success',
          message: result.unchanged
            ? 'Nada mudou nesta regra.'
            : impact('Nova versão salva', result),
        })
      }
      setEditor(null)
      await load()
      return true
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Falha ao salvar a regra',
      })
      return false
    }
  }

  const handleDelete = async (rule: AdminRule) => {
    const ok = await confirm({
      title: `Excluir "${rule.description}"?`,
      message:
        `${rule.groupsCount} grupo(s) deixarão de usar esta regra a partir de agora. ` +
        'Temporadas encerradas e apostas já feitas continuam pontuando com ela.',
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    })
    if (!ok) return

    setBusyId(rule.id)
    try {
      const result = await deleteRule(rule.id)
      showToast({ type: 'success', message: impact('Regra excluída', result) })
      await load()
    } catch (error) {
      showToast({
        type: 'error',
        message:
          error instanceof Error ? error.message : 'Falha ao excluir a regra',
      })
    } finally {
      setBusyId(null)
    }
  }

  if (status === 'loading') {
    return <LoadingState message="Carregando regras..." />
  }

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
              ? 'Apenas administradores do site podem gerenciar o catálogo de regras.'
              : 'Tente novamente em instantes.'}
          </p>
          <Link href="/rules" className="btn-primary mt-2 rounded-xl">
            Ver regras
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#1a1a1a] pt-6 pb-16 sm:pt-10">
      <div className="mx-auto max-w-5xl space-y-6 px-3 sm:px-4">
        <header className="border-primary-500/20 from-primary-800 relative overflow-hidden rounded-3xl border bg-gradient-to-br via-[#0f1c1d] to-[#161616] p-5 shadow-2xl sm:p-8">
          <div
            aria-hidden
            className="bg-primary-500/20 pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full blur-3xl"
          />
          <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-primary-300 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] uppercase">
                <ShieldCheck className="h-4 w-4" />
                Administração
              </p>
              <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
                Catálogo de regras
              </h1>
              <p className="mt-2 max-w-xl text-sm text-gray-300">
                Editar cria uma nova versão e excluir só desativa a regra.
                Apostas já feitas e temporadas encerradas mantêm a versão com
                que foram pontuadas.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditor({ mode: 'create' })}
              className="btn-primary rounded-xl px-5 py-3"
            >
              <Plus className="h-5 w-5" />
              Nova regra
            </button>
          </div>
        </header>

        <section className="rounded-3xl border border-white/10 bg-[#141414] p-4 shadow-xl sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white">
              Regras ativas{' '}
              <span className="text-sm font-normal text-gray-500">
                ({active.length})
              </span>
            </h2>
            <Link
              href="/rules"
              className="text-primary-200 inline-flex items-center gap-1 text-sm font-semibold"
            >
              <BookOpen className="h-4 w-4" />
              Página pública
            </Link>
          </div>

          {active.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-gray-400">
              Nenhuma regra ativa. Crie a primeira.
            </p>
          ) : (
            <ul className="space-y-2">
              {active.map((rule) => {
                const meta = getRuleMeta(rule.ruleType)
                const Icon = meta.icon
                return (
                  <li
                    key={rule.id}
                    className={cn(
                      'flex flex-col gap-3 rounded-2xl border border-white/10 bg-black/20 p-4 transition-opacity sm:flex-row sm:items-center',
                      busyId === rule.id && 'opacity-50'
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/10 text-xs font-black text-white tabular-nums">
                        {rule.priority}
                      </span>
                      <span
                        className={cn(
                          'grid h-10 w-10 shrink-0 place-items-center rounded-xl border',
                          meta.accent
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-white">
                            {rule.description}
                          </p>
                          {rule.isDefault && (
                            <span className="bg-primary-500/20 text-primary-100 rounded-full px-2 py-0.5 text-[10px] font-bold">
                              Padrão
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-gray-400">
                          <span>{meta.label}</span>·
                          <span className="text-primary-200 font-semibold">
                            {formatPoints(rule.points)}
                          </span>
                          {rule.ranges?.length ? (
                            <>
                              ·
                              <span>
                                {rule.ranges.map(formatRange).join(', ')}
                              </span>
                            </>
                          ) : null}
                          ·
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" />
                            {rule.groupsCount} grupo(s)
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditor({ mode: 'edit', rule })}
                        disabled={busyId !== null}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-semibold text-gray-200 hover:bg-white/10 sm:flex-none"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(rule)}
                        disabled={busyId !== null}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20 sm:flex-none"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Excluir
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {history.length > 0 && (
          <details className="group rounded-3xl border border-white/10 bg-[#141414] p-4 sm:p-6">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-gray-300">
              <History className="h-4 w-4" />
              Versões antigas e regras excluídas ({history.length})
              <span className="ml-auto text-xs font-normal text-gray-500 group-open:hidden">
                mostrar
              </span>
            </summary>
            <ul className="mt-4 space-y-1.5">
              {history.map((rule) => (
                <li
                  key={rule.id}
                  className="flex flex-wrap items-center gap-x-2 rounded-xl bg-black/20 px-3 py-2 text-xs text-gray-500"
                >
                  <span className="font-medium text-gray-400">
                    {rule.description}
                  </span>
                  · {getRuleMeta(rule.ruleType).label} ·{' '}
                  {formatPoints(rule.points)} · criada em{' '}
                  {new Date(rule.createdAt).toLocaleDateString('pt-BR')}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-gray-600">
              Mantidas para o histórico: temporadas e apostas antigas continuam
              usando essas versões.
            </p>
          </details>
        )}
      </div>

      <RuleFormDialog
        isOpen={editor !== null}
        mode={editor?.mode ?? 'create'}
        initial={editor?.mode === 'edit' ? editor.rule : undefined}
        nextPriority={nextPriority}
        onClose={() => setEditor(null)}
        onSubmit={handleSubmit}
      />
    </div>
  )
}
