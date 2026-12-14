'use client'

import TableZonesPreview from '@/components/rules/TableZonesPreview'
import {
  DEFAULT_TABLE_SIZE,
  type DisplayRule,
  explainRule,
  getRuleMeta,
} from '@/components/rules/rules.utils'
import { Switch } from '@/components/ui/switch'
import { RULE_TYPES, ruleInputSchema } from '@/lib/rule-schemas'
import { cn } from '@/lib/utils'
import type {
  AdminRule,
  RuleInput,
  RuleTypeValue,
} from '@/services/rules-admin.service'
import { Check, History, Loader2, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

type RangeDraft = { rangeStart: string; rangeEnd: string }

interface Draft {
  ruleType: RuleTypeValue
  description: string
  points: string
  priority: string
  ranges: RangeDraft[]
  isDefault: boolean
  linkToAllGroups: boolean
}

interface RuleFormDialogProps {
  isOpen: boolean
  mode: 'create' | 'edit'
  initial?: AdminRule
  nextPriority: number
  onClose: () => void
  onSubmit: (
    input: RuleInput,
    options: { linkToAllGroups: boolean }
  ) => Promise<boolean>
}

const TYPE_HINTS: Record<RuleTypeValue, string> = {
  EXACT_CHAMPION: 'Acertar o campeão.',
  EXACT_POSITION: 'Acertar a posição exata (em toda a tabela ou em faixas).',
  ZONE_MATCH: 'Acertar quais times terminam em cada faixa.',
}

const toDraft = (rule: AdminRule | undefined, nextPriority: number): Draft =>
  rule
    ? {
        ruleType: rule.ruleType,
        description: rule.description,
        points: String(rule.points),
        priority: String(rule.priority),
        ranges: (rule.ranges ?? []).map((range) => ({
          rangeStart: String(range.rangeStart),
          rangeEnd: String(range.rangeEnd),
        })),
        isDefault: rule.isDefault,
        linkToAllGroups: false,
      }
    : {
        ruleType: 'EXACT_POSITION',
        description: '',
        points: '1',
        priority: String(nextPriority),
        ranges: [],
        isDefault: false,
        linkToAllGroups: false,
      }

const num = (value: string) => (value.trim() === '' ? NaN : Number(value))

const toInput = (draft: Draft) => ({
  ruleType: draft.ruleType,
  description: draft.description.trim(),
  points: num(draft.points),
  priority: num(draft.priority),
  ranges:
    draft.ruleType === 'EXACT_CHAMPION' || draft.ranges.length === 0
      ? null
      : draft.ranges.map((range) => ({
          rangeStart: num(range.rangeStart),
          rangeEnd: num(range.rangeEnd),
        })),
  isDefault: draft.isDefault,
})

const fieldClass = (hasError: boolean) =>
  cn(
    'h-11 w-full rounded-xl border bg-white/5 px-3 text-base text-white placeholder:text-gray-500 outline-none transition-colors focus:ring-2 sm:text-sm',
    hasError
      ? 'border-red-500/60 focus:ring-red-500/60'
      : 'border-white/15 hover:border-white/25 focus:border-transparent focus:ring-primary-400'
  )

export default function RuleFormDialog({
  isOpen,
  mode,
  initial,
  nextPriority,
  onClose,
  onSubmit,
}: RuleFormDialogProps) {
  const [draft, setDraft] = useState<Draft>(() =>
    toDraft(initial, nextPriority)
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setDraft(toDraft(initial, nextPriority))
    setErrors({})
    setSaving(false)
  }, [isOpen, initial, nextPriority])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isOpen, onClose, saving])

  const preview: DisplayRule = useMemo(() => {
    const input = toInput(draft)
    return {
      id: 'preview',
      ruleType: input.ruleType,
      description: input.description || 'Nova regra',
      points: Number.isFinite(input.points) ? input.points : 0,
      priority: Number.isFinite(input.priority) ? input.priority : 0,
      ranges: (input.ranges ?? []).filter(
        (range) =>
          Number.isFinite(range.rangeStart) && Number.isFinite(range.rangeEnd)
      ),
    }
  }, [draft])

  if (!isOpen) return null

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: '' }))
  }

  const updateRange = (index: number, key: keyof RangeDraft, value: string) => {
    setDraft((prev) => ({
      ...prev,
      ranges: prev.ranges.map((range, i) =>
        i === index ? { ...range, [key]: value } : range
      ),
    }))
    setErrors((prev) => ({ ...prev, ranges: '' }))
  }

  const addRange = () => {
    const last = draft.ranges[draft.ranges.length - 1]
    const start = last ? Number(last.rangeEnd) + 1 || 1 : 1
    update('ranges', [
      ...draft.ranges,
      { rangeStart: String(start), rangeEnd: String(start) },
    ])
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    const parsed = ruleInputSchema.safeParse(toInput(draft))
    if (!parsed.success) {
      const next: Record<string, string> = {}
      parsed.error.issues.forEach((issue) => {
        const key = String(issue.path[0] ?? 'form')
        if (!next[key]) next[key] = issue.message
      })
      setErrors(next)
      return
    }

    setSaving(true)
    const ok = await onSubmit(parsed.data as RuleInput, {
      linkToAllGroups: draft.linkToAllGroups,
    })
    if (!ok) setSaving(false)
  }

  const isEdit = mode === 'edit'
  const showRanges = draft.ruleType !== 'EXACT_CHAMPION'

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rule-dialog-title"
        className="animate-slide-in-up border-primary-500/20 flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border bg-[#141414] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4 sm:px-6">
          <h2 id="rule-dialog-title" className="text-lg font-black text-white">
            {isEdit ? 'Editar regra' : 'Nova regra'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar"
            className="grid h-9 w-9 place-items-center rounded-xl text-gray-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {isEdit && (
              <div className="flex gap-3 rounded-2xl border border-yellow-300/20 bg-yellow-300/[0.06] p-3 text-sm text-yellow-100">
                <History className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Salvar cria uma <strong>nova versão</strong>. Grupos que ainda
                  não têm apostas já passam a usá-la; quem já apostou segue com
                  a versão atual até o fim da temporada.
                </p>
              </div>
            )}

            {/* Type */}
            <div
              role="radiogroup"
              aria-label="Tipo de regra"
              className="grid gap-2 sm:grid-cols-3"
            >
              {RULE_TYPES.map((type) => {
                const meta = getRuleMeta(type)
                const Icon = meta.icon
                const active = draft.ruleType === type
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => update('ruleType', type)}
                    className={cn(
                      'flex flex-col items-start gap-2 rounded-2xl border p-3 text-left transition-all',
                      active
                        ? 'border-primary-400/50 bg-primary-500/10 ring-primary-400/30 ring-1'
                        : 'border-white/10 bg-black/20 hover:border-white/20'
                    )}
                  >
                    <span
                      className={cn(
                        'grid h-8 w-8 place-items-center rounded-lg border',
                        meta.accent
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-semibold text-white">
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-gray-400">
                      {TYPE_HINTS[type]}
                    </span>
                  </button>
                )
              })}
            </div>

            {/* Description */}
            <div>
              <label
                htmlFor="rule-description"
                className="mb-2 block text-sm font-semibold text-gray-200"
              >
                Descrição
              </label>
              <input
                id="rule-description"
                value={draft.description}
                onChange={(e) => update('description', e.target.value)}
                maxLength={120}
                placeholder="Ex: Acertar o G4"
                className={fieldClass(!!errors.description)}
              />
              {errors.description && (
                <p className="mt-1.5 text-xs text-red-300">
                  {errors.description}
                </p>
              )}
            </div>

            {/* Points + priority */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="rule-points"
                  className="mb-2 block text-sm font-semibold text-gray-200"
                >
                  Pontos {draft.ruleType !== 'EXACT_CHAMPION' && '(por time)'}
                </label>
                <input
                  id="rule-points"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={draft.points}
                  onChange={(e) => update('points', e.target.value)}
                  className={fieldClass(!!errors.points)}
                />
                {errors.points && (
                  <p className="mt-1.5 text-xs text-red-300">{errors.points}</p>
                )}
              </div>
              <div>
                <label
                  htmlFor="rule-priority"
                  className="mb-2 block text-sm font-semibold text-gray-200"
                >
                  Ordem de avaliação
                </label>
                <input
                  id="rule-priority"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={draft.priority}
                  onChange={(e) => update('priority', e.target.value)}
                  className={fieldClass(!!errors.priority)}
                />
                <p
                  className={cn(
                    'mt-1.5 text-xs',
                    errors.priority ? 'text-red-300' : 'text-gray-500'
                  )}
                >
                  {errors.priority ||
                    'Menor primeiro. Também é o critério de desempate.'}
                </p>
              </div>
            </div>

            {/* Ranges */}
            {showRanges && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-semibold text-gray-200">
                    Faixas da tabela{' '}
                    {draft.ruleType === 'EXACT_POSITION' && (
                      <span className="font-normal text-gray-500">
                        (vazio = tabela toda)
                      </span>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={addRange}
                    disabled={draft.ranges.length >= 10}
                    className="text-primary-200 inline-flex items-center gap-1 text-xs font-semibold disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Adicionar faixa
                  </button>
                </div>
                <ul className="space-y-2">
                  {draft.ranges.map((range, index) => (
                    <li key={index} className="flex items-center gap-2">
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        aria-label={`Início da faixa ${index + 1}`}
                        value={range.rangeStart}
                        onChange={(e) =>
                          updateRange(index, 'rangeStart', e.target.value)
                        }
                        className={cn(fieldClass(false), 'min-w-0 flex-1')}
                      />
                      <span className="text-sm text-gray-500">até</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        aria-label={`Fim da faixa ${index + 1}`}
                        value={range.rangeEnd}
                        onChange={(e) =>
                          updateRange(index, 'rangeEnd', e.target.value)
                        }
                        className={cn(fieldClass(false), 'min-w-0 flex-1')}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          update(
                            'ranges',
                            draft.ranges.filter((_, i) => i !== index)
                          )
                        }
                        aria-label={`Remover faixa ${index + 1}`}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-red-300 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
                {errors.ranges && (
                  <p className="mt-1.5 text-xs text-red-300">{errors.ranges}</p>
                )}
              </div>
            )}

            {/* Flags */}
            <label
              htmlFor="rule-default"
              className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4"
            >
              <span>
                <span className="block text-sm font-semibold text-white">
                  Regra padrão
                </span>
                <span className="block text-xs text-gray-400">
                  Sempre ativa nos grupos novos e exibida em /rules.
                </span>
              </span>
              <Switch
                id="rule-default"
                checked={draft.isDefault}
                onCheckedChange={(checked) => update('isDefault', checked)}
                className="data-[state=checked]:bg-primary-500 data-[state=unchecked]:bg-white/20"
              />
            </label>

            {!isEdit && (
              <label
                htmlFor="rule-link-all"
                className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4"
              >
                <span>
                  <span className="block text-sm font-semibold text-white">
                    Adicionar a todos os grupos
                  </span>
                  <span className="block text-xs text-gray-400">
                    Vale já para grupos sem apostas; os demais a partir da
                    próxima temporada.
                  </span>
                </span>
                <Switch
                  id="rule-link-all"
                  checked={draft.linkToAllGroups}
                  onCheckedChange={(checked) =>
                    update('linkToAllGroups', checked)
                  }
                  className="data-[state=checked]:bg-primary-500 data-[state=unchecked]:bg-white/20"
                />
              </label>
            )}

            {/* Preview */}
            <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
              <p className="text-primary-300 mb-2 text-[11px] font-semibold tracking-[0.18em] uppercase">
                Prévia
              </p>
              <p className="mb-3 text-sm text-gray-300">
                {explainRule(preview, DEFAULT_TABLE_SIZE)}
              </p>
              <TableZonesPreview
                rules={[preview]}
                tableSize={DEFAULT_TABLE_SIZE}
              />
            </div>
          </div>

          <div className="flex gap-2 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="btn-ghost flex-1 rounded-xl border border-white/10 text-gray-200 hover:bg-white/10 sm:flex-none"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex-[2] rounded-xl px-6 py-3 sm:flex-none"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  {isEdit ? 'Salvar nova versão' : 'Criar regra'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
