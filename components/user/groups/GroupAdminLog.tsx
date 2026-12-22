'use client'

import RetryError from '@/components/shared/RetryError'
import { cn } from '@/lib/utils'
import { getGroupAdminActions } from '@/services/user.service'
import { type AdminActionEntryAPIResponse } from '@/types/api'
import { describeAdminAction } from '@/utils/admin-log.utils'
import { ChevronDown, History, Loader2 } from 'lucide-react'
import { useState } from 'react'

const PAGE = 50

const formatWhen = (value: string) =>
  new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

/**
 * "Histórico de ações": who approved or removed members, denied a pick,
 * changed settings or rules, closed or finalized. Loaded when opened.
 */
export default function GroupAdminLog({ groupId }: { groupId: string }) {
  const [open, setOpen] = useState(false)
  const [entries, setEntries] = useState<AdminActionEntryAPIResponse[] | null>(
    null
  )
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [hasMore, setHasMore] = useState(false)

  const load = async (before?: string) => {
    setLoading(true)
    setFailed(false)
    try {
      const page = await getGroupAdminActions(groupId, before)
      setEntries((previous) =>
        before && previous ? [...previous, ...page] : page
      )
      setHasMore(page.length >= PAGE)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const toggle = () => {
    const next = !open
    setOpen(next)
    if (next && entries === null && !loading) void load()
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03]">
      <h3>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={`admin-log-${groupId}`}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-white">
            <History className="text-primary-300 h-4 w-4" aria-hidden />
            Histórico de ações dos administradores
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 shrink-0 text-gray-400 transition-transform',
              open && 'rotate-180'
            )}
            aria-hidden
          />
        </button>
      </h3>

      <div
        id={`admin-log-${groupId}`}
        hidden={!open}
        className="border-t border-white/10 px-4 py-3"
      >
        {failed && (
          <RetryError
            title="Não foi possível carregar o histórico"
            onRetry={() =>
              void load(entries?.[entries.length - 1]?.createdAt ?? undefined)
            }
          />
        )}

        {entries !== null && entries.length === 0 && !failed && (
          <p className="text-sm text-gray-400">
            Nenhuma ação registrada ainda.
          </p>
        )}

        {entries !== null && entries.length > 0 && (
          <ol className="space-y-3">
            {entries.map((entry) => {
              const { sentence, details } = describeAdminAction(entry)
              return (
                <li key={entry.id} className="text-sm">
                  <p className="text-gray-100">{sentence}</p>
                  {details.length > 0 && (
                    <ul className="mt-0.5 space-y-0.5 text-xs text-gray-400">
                      {details.map((line) => (
                        <li key={line} className="break-words">
                          {line}
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-0.5 text-[11px] text-gray-500">
                    <time dateTime={entry.createdAt}>
                      {formatWhen(entry.createdAt)}
                    </time>
                    {entry.season !== null && ` · temporada ${entry.season}`}
                  </p>
                </li>
              )
            })}
          </ol>
        )}

        {loading && (
          <p className="flex items-center gap-2 py-2 text-sm text-gray-400">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Carregando…
          </p>
        )}

        {hasMore && !loading && entries && (
          <button
            type="button"
            onClick={() => void load(entries[entries.length - 1]?.createdAt)}
            className="mt-3 min-h-11 w-full rounded-xl border border-white/10 text-sm font-semibold text-gray-200 hover:bg-white/5"
          >
            Ver mais antigas
          </button>
        )}
      </div>
    </section>
  )
}
