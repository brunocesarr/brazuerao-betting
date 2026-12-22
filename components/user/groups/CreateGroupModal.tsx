'use client'

import { formatPoints, getRuleMeta } from '@/components/rules/rules.utils'
import DatePickerButton from '@/components/shared/DatePickerButton'
import { Switch } from '@/components/ui/switch'
import { useSeason } from '@/lib/contexts/SeasonContext'
import {
  KAMIKAZE_MULTIPLIER_MAX,
  KAMIKAZE_MULTIPLIER_MIN,
  SPECIAL_POINTS_MAX,
} from '@/lib/rule-schemas'
import { cn } from '@/lib/utils'
import { getAllBetRules } from '@/services/brazuerao.service'
import {
  getGroupRuleSettings,
  type GroupRuleSettings,
} from '@/services/rules-admin.service'
import { type RuleBet, type UserBetGroup } from '@/types/domain'
import {
  CalendarClock,
  Check,
  Eye,
  Gift,
  Globe,
  Heart,
  History,
  Lightbulb,
  Loader2,
  Lock,
  Repeat2,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

// ============================================================================
// TYPES
// ============================================================================

interface GroupFormData {
  name: string
  challenge: string
  isPrivate: boolean
  deadlineAt: Date
  allowPublicViewing: boolean
  bonusRuleEnabled: boolean
  kamikazeRuleEnabled: boolean
  /** null = automatic (highest rule value + 1). */
  bonusPoints: number | null
  kamikazeMultiplier: number
  kamikazePenalty: number | null
  /** Second-half mini-bolão (edit only). */
  secondHalfEnabled: boolean
  secondHalfDeadlineAt: Date | null
  selectedRules: string[]
}

interface CreateEditGroupModalProps {
  /** Rule catalog; when empty (edit mode) the modal loads it itself. */
  rules: RuleBet[]
  isOpen: boolean
  mode: 'create' | 'edit'
  existingGroup?: UserBetGroup
  onClose: () => void
  /**
   * `rules` holds the selected rule ids. In edit mode an empty list means
   * "rules could not be loaded, leave them as they are".
   * Resolve `false` when nothing was saved (cancelled or failed): the
   * modal then stays open with what was typed.
   */
  onSubmit: (
    group: Omit<
      UserBetGroup,
      'groupId' | 'userId' | 'roleGroupId' | 'requestStatusId'
    >,
    rules: string[]
  ) => Promise<boolean> | boolean
}

const NAME_MAX = 100
const CHALLENGE_MAX = 500

const formatDeadline = (date: Date) =>
  date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

// ============================================================================
// COMPONENT
// ============================================================================

export default function CreateEditGroupModal({
  rules,
  isOpen,
  mode = 'create',
  existingGroup,
  onClose,
  onSubmit,
}: CreateEditGroupModalProps) {
  const { year: seasonYear } = useSeason()
  const [errors, setErrors] = useState<
    Partial<Record<keyof GroupFormData, string>>
  >({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const nameInputRef = useRef<HTMLInputElement>(null)

  const isEditMode = mode === 'edit'

  // ============================================================================
  // RULE CATALOG + GROUP RULES
  // ============================================================================

  const [catalog, setCatalog] = useState<RuleBet[]>(rules)
  const [ruleSettings, setRuleSettings] = useState<GroupRuleSettings | null>(
    null
  )
  const [rulesLoading, setRulesLoading] = useState(false)
  const [rulesFailed, setRulesFailed] = useState(false)

  useEffect(() => {
    if (rules.length > 0) setCatalog(rules)
  }, [rules])

  // The edit flow passes rules={[]}: load the catalog here.
  useEffect(() => {
    if (!isOpen || rules.length > 0) return
    let cancelled = false
    getAllBetRules()
      .then((list) => {
        if (!cancelled) setCatalog(list)
      })
      .catch(() => {
        if (!cancelled) setRulesFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, rules.length])

  // Rules currently linked to the group + whether a change applies now.
  useEffect(() => {
    if (!isOpen || !isEditMode || !existingGroup) {
      setRuleSettings(null)
      return
    }
    let cancelled = false
    setRulesLoading(true)
    setRulesFailed(false)

    getGroupRuleSettings(existingGroup.groupId)
      .then((settings) => {
        if (cancelled) return
        setRuleSettings(settings)
        setFormData((prev) => ({ ...prev, selectedRules: settings.ruleIds }))
      })
      .catch(() => {
        if (!cancelled) setRulesFailed(true)
      })
      .finally(() => {
        if (!cancelled) setRulesLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [isOpen, isEditMode, existingGroup?.groupId])

  // ============================================================================
  // MEMOIZED VALUES
  // ============================================================================

  const defaultRules = useMemo(
    () => catalog.filter((rule) => rule.isDefault).map((rule) => rule.id),
    [catalog]
  )

  const sortedRules = useMemo(
    () => [...catalog].sort((a, b) => a.priority - b.priority),
    [catalog]
  )

  const initialFormData = useMemo((): GroupFormData => {
    if (isEditMode && existingGroup) {
      return {
        name: existingGroup.name,
        challenge: existingGroup.challenge ?? '',
        isPrivate: existingGroup.isPrivate,
        deadlineAt: new Date(existingGroup.deadlineAt),
        allowPublicViewing: existingGroup.allowPublicViewing,
        bonusRuleEnabled: existingGroup.bonusRuleEnabled ?? false,
        kamikazeRuleEnabled: existingGroup.kamikazeRuleEnabled ?? false,
        bonusPoints: existingGroup.bonusPoints ?? null,
        kamikazeMultiplier: existingGroup.kamikazeMultiplier ?? 3,
        kamikazePenalty: existingGroup.kamikazePenalty ?? null,
        secondHalfEnabled: existingGroup.secondHalfEnabled ?? false,
        secondHalfDeadlineAt: existingGroup.secondHalfDeadlineAt
          ? new Date(existingGroup.secondHalfDeadlineAt)
          : null,
        selectedRules: ruleSettings?.ruleIds ?? defaultRules,
      }
    }

    return {
      name: '',
      challenge: '',
      isPrivate: false,
      deadlineAt: new Date(),
      allowPublicViewing: true,
      bonusRuleEnabled: false,
      kamikazeRuleEnabled: false,
      bonusPoints: null,
      kamikazeMultiplier: 3,
      kamikazePenalty: null,
      secondHalfEnabled: false,
      secondHalfDeadlineAt: null,
      selectedRules: defaultRules,
    }
  }, [isEditMode, existingGroup, defaultRules, ruleSettings])

  const [formData, setFormData] = useState<GroupFormData>(initialFormData)

  /**
   * The mini-bolão is set up after the main deadline, so it has its own
   * lock: its saved deadline (then its bets are revealed) or the season
   * being frozen.
   */
  const savedSecondHalfDeadline = existingGroup?.secondHalfDeadlineAt
    ? new Date(existingGroup.secondHalfDeadlineAt)
    : null
  const secondHalfLocked =
    isEditMode &&
    !!existingGroup &&
    (!!existingGroup.seasonClosedAt ||
      (!!existingGroup.secondHalfEnabled &&
        !!savedSecondHalfDeadline &&
        savedSecondHalfDeadline.getTime() <= Date.now()))
  const secondHalfDirty =
    formData.secondHalfEnabled !==
      (existingGroup?.secondHalfEnabled ?? false) ||
    formData.secondHalfDeadlineAt?.getTime() !==
      savedSecondHalfDeadline?.getTime()

  /** Last minute of the season year, local time. */
  const maxDeadline = useMemo(
    () => new Date(seasonYear, 11, 31, 23, 59, 0, 0),
    [seasonYear]
  )

  const deadlinePresets = useMemo(() => {
    const now = new Date()
    const inDays = (days: number) => {
      const date = new Date(now)
      date.setDate(date.getDate() + days)
      date.setHours(23, 59, 0, 0)
      return date
    }
    return [
      { label: 'Em 7 dias', date: inDays(7) },
      { label: 'Em 30 dias', date: inDays(30) },
      { label: '28/01 17:59', date: new Date(seasonYear, 0, 28, 17, 59, 0, 0) },
      {
        label: 'Antes da 1ª rodada',
        date: new Date(seasonYear, 2, 31, 23, 59, 0, 0),
      },
    ].filter(
      (preset) =>
        preset.date.getTime() > now.getTime() &&
        preset.date.getTime() <= maxDeadline.getTime()
    )
  }, [seasonYear, maxDeadline])

  // ============================================================================
  // EFFECTS
  // ============================================================================

  /** Reset only when the modal opens (not when async data arrives). */
  const wasOpen = useRef(false)
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      requestAnimationFrame(() => {
        setFormData(initialFormData)
        setErrors({})
        setIsSubmitting(false)
        nameInputRef.current?.focus()
      })
    }
    wasOpen.current = isOpen
  }, [isOpen, initialFormData])

  useEffect(() => {
    if (!isOpen) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previous
    }
  }, [isOpen])

  // ============================================================================
  // HANDLERS
  // ============================================================================

  const validateForm = useCallback((): boolean => {
    const newErrors: Partial<Record<keyof GroupFormData, string>> = {}

    if (!formData.name.trim()) {
      newErrors.name = 'Nome do grupo é obrigatório'
    } else if (formData.name.trim().length < 3) {
      newErrors.name = 'Nome deve ter no mínimo 3 caracteres'
    } else if (formData.name.trim().length > NAME_MAX) {
      newErrors.name = `Nome deve ter no máximo ${NAME_MAX} caracteres`
    }

    if (mode === 'create' && formData.deadlineAt <= new Date()) {
      newErrors.deadlineAt = 'Data de encerramento deve ser no futuro'
    }

    // Checked only while it can still change (the server checks it too).
    if (
      isEditMode &&
      formData.secondHalfEnabled &&
      !secondHalfLocked &&
      secondHalfDirty
    ) {
      const deadline = formData.secondHalfDeadlineAt
      if (!deadline) {
        newErrors.secondHalfDeadlineAt = 'Escolha o prazo do mini-bolão'
      } else if (deadline <= new Date()) {
        newErrors.secondHalfDeadlineAt =
          'O prazo do mini-bolão deve ser no futuro'
      } else if (deadline <= formData.deadlineAt) {
        newErrors.secondHalfDeadlineAt =
          'O prazo do mini-bolão deve ser depois do prazo das apostas'
      }
    }

    if (formData.challenge && formData.challenge.length > CHALLENGE_MAX) {
      newErrors.challenge = `Desafio deve ter no máximo ${CHALLENGE_MAX} caracteres`
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }, [formData, mode, isEditMode, secondHalfLocked, secondHalfDirty])

  const handleClose = useCallback(() => {
    setErrors({})
    onClose()
  }, [onClose])

  /** Esc closes, unless the date picker dialog (Radix) is open on top. */
  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (document.querySelector('[role="dialog"][data-state="open"]')) return
      handleClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, handleClose])

  const isRuleChecked = (rule: RuleBet) =>
    rule.isDefault || formData.selectedRules.includes(rule.id)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return

    if (!validateForm()) {
      if (!formData.name.trim() || formData.name.trim().length < 3) {
        nameInputRef.current?.focus()
      }
      return
    }

    setIsSubmitting(true)
    const groupData = {
      name: formData.name.trim(),
      challenge: formData.challenge.trim() || null,
      isPrivate: formData.isPrivate,
      deadlineAt: formData.deadlineAt,
      allowPublicViewing: formData.allowPublicViewing,
      bonusRuleEnabled: formData.bonusRuleEnabled,
      kamikazeRuleEnabled: formData.kamikazeRuleEnabled,
      bonusPoints: formData.bonusPoints,
      kamikazeMultiplier: formData.kamikazeMultiplier,
      kamikazePenalty: formData.kamikazePenalty,
      // Edit only: a new group configures it after creation.
      ...(isEditMode
        ? {
            secondHalfEnabled: formData.secondHalfEnabled,
            secondHalfDeadlineAt: formData.secondHalfDeadlineAt,
          }
        : {}),
    }

    // Defaults are always on; in edit mode skip rules if they never loaded.
    const selected = Array.from(
      new Set([...formData.selectedRules, ...defaultRules])
    )
    const rulesToSend =
      isEditMode && (!ruleSettings || rulesFailed) ? [] : selected

    try {
      // Closes only once the server confirmed; on failure the form keeps
      // what was typed (the error is shown by the caller).
      if (await onSubmit(groupData, rulesToSend)) handleClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  const setPrivacy = (isPrivate: boolean) => {
    setFormData((prev) =>
      prev.isPrivate === isPrivate
        ? prev
        : {
            ...prev,
            isPrivate,
            allowPublicViewing: isPrivate ? true : prev.allowPublicViewing,
          }
    )
  }

  const handleRuleToggle = (ruleId: string) => {
    setFormData((prev) => ({
      ...prev,
      selectedRules: prev.selectedRules.includes(ruleId)
        ? prev.selectedRules.filter((id) => id !== ruleId)
        : [...prev.selectedRules, ruleId],
    }))
  }

  const updateField = <K extends keyof GroupFormData>(
    field: K,
    value: GroupFormData[K]
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }))
    }
  }

  // ============================================================================
  // RENDER
  // ============================================================================

  if (!isOpen) return null

  const modalTitle = isEditMode ? 'Editar grupo' : 'Criar novo grupo'
  const submitButtonText = isEditMode ? 'Salvar alterações' : 'Criar grupo'
  const deadlineInFuture = formData.deadlineAt.getTime() > Date.now()
  const checkedCount = sortedRules.filter(isRuleChecked).length
  /** Highest rule value + 1: what the extra rules pay or cost. */
  const extraPoints =
    Math.max(0, ...sortedRules.filter(isRuleChecked).map((r) => r.points)) + 1
  /**
   * Extra rules are per season and lock at the deadline already saved (an
   * edit of the deadline in this same form does not reopen them).
   */
  const bonusShown = formData.bonusPoints ?? extraPoints
  const penaltyShown = formData.kamikazePenalty ?? extraPoints
  const extrasLocked =
    isEditMode &&
    !!existingGroup &&
    (!!existingGroup.seasonClosedAt ||
      new Date(existingGroup.deadlineAt).getTime() <= Date.now())
  /** Bets are revealed at the deadline, so it can no longer move. */
  const deadlineLocked = extrasLocked
  const rulesChanged =
    isEditMode &&
    !!ruleSettings &&
    (() => {
      const before = new Set(ruleSettings.ruleIds)
      const after = sortedRules.filter(isRuleChecked).map((rule) => rule.id)
      return after.length !== before.size || after.some((id) => !before.has(id))
    })()

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-modal-title"
        className="animate-slide-in-up border-primary-500/20 flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border bg-[#141414] shadow-2xl sm:max-h-[90dvh] sm:rounded-3xl"
      >
        {/* Header */}
        <div className="from-primary-800 relative overflow-hidden border-b border-white/10 bg-gradient-to-br via-[#0f1c1d] to-[#141414] px-5 py-5 sm:px-6">
          <div
            aria-hidden
            className="bg-primary-500/20 pointer-events-none absolute -top-16 -right-10 h-40 w-40 rounded-full blur-3xl"
          />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="bg-primary-500/20 text-primary-200 grid h-11 w-11 place-items-center rounded-2xl">
                {isEditMode ? (
                  <Sparkles className="h-5 w-5" />
                ) : (
                  <Trophy className="h-5 w-5" />
                )}
              </span>
              <div>
                <p className="text-primary-300 text-[11px] font-semibold tracking-[0.2em] uppercase">
                  Temporada {seasonYear}
                </p>
                <h2
                  id="group-modal-title"
                  className="text-xl font-black text-white"
                >
                  {modalTitle}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="grid h-9 w-9 place-items-center rounded-xl text-gray-300 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-6 sm:px-6">
            {/* 1. Identity */}
            <FormSection step={1} title="Identidade do grupo">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="groupName"
                    className="text-sm font-semibold text-gray-200"
                  >
                    Nome do grupo <span className="text-primary-300">*</span>
                  </label>
                  <span className="text-[11px] text-gray-500 tabular-nums">
                    {formData.name.length}/{NAME_MAX}
                  </span>
                </div>
                <input
                  ref={nameInputRef}
                  id="groupName"
                  type="text"
                  value={formData.name}
                  onChange={(e) => updateField('name', e.target.value)}
                  placeholder={`Ex: Liga dos Amigos ${seasonYear}`}
                  maxLength={NAME_MAX}
                  aria-invalid={!!errors.name}
                  aria-describedby="groupName-help"
                  className={cn(
                    'h-12 w-full rounded-xl border bg-white/5 px-4 text-base text-white placeholder:text-gray-500 transition-colors outline-none focus:ring-2 sm:text-sm',
                    errors.name
                      ? 'border-red-500/60 focus:ring-red-500/60'
                      : 'focus:ring-primary-400 border-white/15 hover:border-white/25 focus:border-transparent'
                  )}
                />
                <p
                  id="groupName-help"
                  className={cn(
                    'mt-1.5 text-xs',
                    errors.name ? 'text-red-300' : 'text-gray-500'
                  )}
                >
                  {errors.name ||
                    'Este nome será exibido nas classificações e apostas.'}
                </p>
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <label
                    htmlFor="challenge"
                    className="flex items-center gap-1.5 text-sm font-semibold text-gray-200"
                  >
                    <Gift className="h-4 w-4 text-yellow-300" />
                    Prenda / desafio
                  </label>
                  <span
                    className={cn(
                      'text-[11px] tabular-nums',
                      formData.challenge.length > CHALLENGE_MAX * 0.9
                        ? 'text-yellow-300'
                        : 'text-gray-500'
                    )}
                  >
                    {formData.challenge.length}/{CHALLENGE_MAX}
                  </span>
                </div>
                <textarea
                  id="challenge"
                  value={formData.challenge}
                  onChange={(e) => updateField('challenge', e.target.value)}
                  placeholder="Ex: o lanterna paga o churrasco da galera 🍖"
                  rows={3}
                  maxLength={CHALLENGE_MAX}
                  aria-invalid={!!errors.challenge}
                  className={cn(
                    'w-full resize-none rounded-xl border bg-white/5 px-4 py-3 text-base text-white placeholder:text-gray-500 transition-colors outline-none focus:ring-2 sm:text-sm',
                    errors.challenge
                      ? 'border-red-500/60 focus:ring-red-500/60'
                      : 'focus:ring-primary-400 border-white/15 hover:border-white/25 focus:border-transparent'
                  )}
                />
                {errors.challenge && (
                  <p className="mt-1.5 text-xs text-red-300">
                    {errors.challenge}
                  </p>
                )}
              </div>
            </FormSection>

            {/* 2. Deadline */}
            <FormSection step={2} title="Prazo das apostas">
              <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <CalendarClock className="text-primary-300 h-5 w-5 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-white">
                        {formatDeadline(formData.deadlineAt)}
                      </p>
                      <p className="text-xs text-gray-400">
                        {deadlineLocked
                          ? 'O prazo já passou e as apostas foram reveladas: ele não pode mais ser alterado.'
                          : 'Depois disso, ninguém envia ou edita apostas.'}
                      </p>
                    </div>
                  </div>
                  <DatePickerButton
                    value={formData.deadlineAt}
                    onChange={(date) => updateField('deadlineAt', date)}
                    placeholder="Prazo das apostas"
                    disabled={deadlineLocked}
                    minDate={
                      mode === 'create'
                        ? new Date()
                        : new Date(
                            Math.min(
                              Date.now(),
                              new Date(
                                existingGroup?.deadlineAt ?? Date.now()
                              ).getTime()
                            )
                          )
                    }
                    maxDate={maxDeadline}
                  />
                </div>

                {!isEditMode && deadlinePresets.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {deadlinePresets.map((preset) => {
                      const active =
                        preset.date.getTime() === formData.deadlineAt.getTime()
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => updateField('deadlineAt', preset.date)}
                          aria-pressed={active}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                            active
                              ? 'border-primary-400/50 bg-primary-500/20 text-primary-100'
                              : 'border-white/10 bg-white/5 text-gray-300 hover:text-white'
                          )}
                        >
                          {preset.label}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              {errors.deadlineAt ? (
                <p className="text-xs text-red-300">{errors.deadlineAt}</p>
              ) : (
                !deadlineInFuture &&
                !isEditMode && (
                  <p className="text-xs text-yellow-200">
                    Escolha uma data futura para o prazo.
                  </p>
                )
              )}
            </FormSection>

            {/* 3. Privacy */}
            <FormSection step={3} title="Privacidade">
              <div
                role="radiogroup"
                aria-label="Privacidade do grupo"
                className="grid gap-3 sm:grid-cols-2"
              >
                <PrivacyOption
                  active={!formData.isPrivate}
                  icon={Globe}
                  title="Público"
                  description="Qualquer usuário encontra o grupo e pode pedir para entrar."
                  onSelect={() => setPrivacy(false)}
                />
                <PrivacyOption
                  active={formData.isPrivate}
                  icon={Lock}
                  title="Privado"
                  description="Só participam membros aceitos por um administrador."
                  onSelect={() => setPrivacy(true)}
                />
              </div>

              {!formData.isPrivate && (
                <label
                  htmlFor="allow-public-viewing"
                  className="animate-fade-in flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/20 p-4"
                >
                  <span className="flex items-start gap-3">
                    <Eye className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
                    <span>
                      <span className="block text-sm font-semibold text-white">
                        Classificação visível para visitantes
                      </span>
                      <span className="block text-xs text-gray-400">
                        Pessoas sem conta podem ver o ranking do grupo.
                      </span>
                    </span>
                  </span>
                  <Switch
                    id="allow-public-viewing"
                    checked={formData.allowPublicViewing}
                    onCheckedChange={(checked) =>
                      updateField('allowPublicViewing', checked)
                    }
                    className="data-[state=checked]:bg-primary-500 data-[state=unchecked]:bg-white/20"
                  />
                </label>
              )}
            </FormSection>

            {/* 4. Rules */}
            <FormSection
              step={4}
              title="Regras de pontuação"
              hint={
                sortedRules.length > 0
                  ? `${checkedCount} de ${sortedRules.length} selecionadas`
                  : undefined
              }
            >
              {isEditMode && ruleSettings && (
                <div
                  className={cn(
                    'flex gap-3 rounded-2xl border p-3 text-sm',
                    ruleSettings.appliesNow
                      ? 'border-primary-400/30 bg-primary-500/[0.08] text-primary-50'
                      : 'border-yellow-300/25 bg-yellow-300/[0.06] text-yellow-100'
                  )}
                >
                  <History className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    {ruleSettings.appliesNow
                      ? `Ninguém apostou ainda em ${ruleSettings.activeYear}: as mudanças já valem para esta temporada.`
                      : `Já existem apostas em ${ruleSettings.activeYear}: elas continuam com as regras atuais. As mudanças valem a partir de ${ruleSettings.activeYear + 1}.`}
                  </p>
                </div>
              )}

              {rulesFailed ? (
                <p className="rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-3 text-sm text-red-200">
                  Não foi possível carregar as regras. As outras alterações
                  serão salvas normalmente e as regras ficam como estão.
                </p>
              ) : (isEditMode && rulesLoading) || sortedRules.length === 0 ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="h-16 animate-pulse rounded-2xl bg-white/5"
                    />
                  ))}
                </div>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2">
                  {sortedRules.map((rule) => {
                    const meta = getRuleMeta(rule.ruleType)
                    const Icon = meta.icon
                    const checked = isRuleChecked(rule)
                    const locked = rule.isDefault
                    return (
                      <li key={rule.id}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          aria-disabled={locked}
                          onClick={() => !locked && handleRuleToggle(rule.id)}
                          className={cn(
                            'flex h-full w-full items-start gap-3 rounded-2xl border p-3 text-left transition-all',
                            checked
                              ? 'border-primary-400/40 bg-primary-500/10'
                              : 'border-white/10 bg-black/20 hover:border-white/20',
                            locked && 'cursor-default'
                          )}
                        >
                          <span
                            className={cn(
                              'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
                              meta.accent
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm leading-snug font-semibold text-white">
                              {rule.description}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-gray-400">
                              {meta.label} · {formatPoints(rule.points)}
                              {locked && (
                                <span className="text-primary-300">
                                  {' '}
                                  · Sempre ativa
                                </span>
                              )}
                            </span>
                          </span>
                          <span
                            aria-hidden
                            className={cn(
                              'grid h-5 w-5 shrink-0 place-items-center rounded-md border transition-colors',
                              checked
                                ? 'bg-primary-500 border-primary-400 text-white'
                                : 'border-white/20'
                            )}
                          >
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </FormSection>

            {/* 5. Extra rules (per season) */}
            <FormSection
              step={5}
              title={`Regras extras · temporada ${seasonYear}`}
              hint="Opcionais"
            >
              <ExtraRuleSwitch
                id="bonus-rule"
                icon={Heart}
                title="Bônus: time do coração"
                description={`Cada apostador escolhe seu time do coração e a posição final dele. Acertou: +${bonusShown} pontos. O grupo pode contestar e os administradores podem negar escolhas que não sejam de boa-fé.`}
                checked={formData.bonusRuleEnabled}
                disabled={extrasLocked}
                onChange={(checked) => updateField('bonusRuleEnabled', checked)}
              >
                <PointsField
                  id="bonus-points"
                  label="Pontos do bônus"
                  value={formData.bonusPoints}
                  automatic={extraPoints}
                  disabled={extrasLocked}
                  onChange={(value) => updateField('bonusPoints', value)}
                />
              </ExtraRuleSwitch>
              <ExtraRuleSwitch
                id="kamikaze-rule"
                icon={Zap}
                title="Kamikaze"
                description={`Opcional para cada apostador: escolhe um time e a posição final. Acertou: a pontuação dessa posição vale ${formData.kamikazeMultiplier}×. Errou: perde ${penaltyShown} pontos. Somado à pontuação normal.`}
                checked={formData.kamikazeRuleEnabled}
                disabled={extrasLocked}
                onChange={(checked) =>
                  updateField('kamikazeRuleEnabled', checked)
                }
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label
                    htmlFor="kamikaze-multiplier"
                    className="block text-xs text-gray-400"
                  >
                    Multiplicador ao acertar
                    <select
                      id="kamikaze-multiplier"
                      value={formData.kamikazeMultiplier}
                      disabled={extrasLocked}
                      onChange={(event) =>
                        updateField(
                          'kamikazeMultiplier',
                          Number(event.target.value)
                        )
                      }
                      className="focus:ring-primary-400 mt-1 h-10 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {Array.from(
                        {
                          length:
                            KAMIKAZE_MULTIPLIER_MAX -
                            KAMIKAZE_MULTIPLIER_MIN +
                            1,
                        },
                        (_, index) => KAMIKAZE_MULTIPLIER_MIN + index
                      ).map((multiplier) => (
                        <option key={multiplier} value={multiplier}>
                          {multiplier}×
                          {multiplier === 3 ? ' (triplicada, padrão)' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <PointsField
                    id="kamikaze-penalty"
                    label="Pontos perdidos ao errar"
                    value={formData.kamikazePenalty}
                    automatic={extraPoints}
                    disabled={extrasLocked}
                    onChange={(value) => updateField('kamikazePenalty', value)}
                  />
                </div>
              </ExtraRuleSwitch>
              {isEditMode && (
                <ExtraRuleSwitch
                  id="second-half"
                  icon={Repeat2}
                  title="Mini-bolão do 2º turno"
                  description="Uma segunda chance para quem ficou para trás: depois do prazo principal, cada um faz um novo palpite da tabela final, com ranking próprio. Usa a pontuação padrão do grupo e não muda o ranking principal."
                  checked={formData.secondHalfEnabled}
                  disabled={secondHalfLocked}
                  onChange={(checked) => {
                    updateField('secondHalfEnabled', checked)
                    if (checked && !formData.secondHalfDeadlineAt) {
                      updateField(
                        'secondHalfDeadlineAt',
                        defaultSecondHalfDeadline(
                          formData.deadlineAt,
                          seasonYear,
                          maxDeadline
                        )
                      )
                    }
                  }}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <CalendarClock className="text-primary-300 h-5 w-5 shrink-0" />
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {formData.secondHalfDeadlineAt
                            ? formatDeadline(formData.secondHalfDeadlineAt)
                            : 'Sem prazo'}
                        </p>
                        <p className="text-xs text-gray-400">
                          {secondHalfLocked
                            ? 'O prazo do mini-bolão já passou: ele não pode mais ser alterado.'
                            : 'Prazo dos palpites do 2º turno. Deve ser depois do prazo principal.'}
                        </p>
                      </div>
                    </div>
                    <DatePickerButton
                      value={
                        formData.secondHalfDeadlineAt ?? formData.deadlineAt
                      }
                      onChange={(date) =>
                        updateField('secondHalfDeadlineAt', date)
                      }
                      placeholder="Prazo do mini-bolão"
                      disabled={secondHalfLocked}
                      minDate={
                        new Date(
                          Math.max(Date.now(), formData.deadlineAt.getTime())
                        )
                      }
                      maxDate={maxDeadline}
                    />
                  </div>
                  {errors.secondHalfDeadlineAt && (
                    <p role="alert" className="mt-2 text-xs text-red-300">
                      {errors.secondHalfDeadlineAt}
                    </p>
                  )}
                </ExtraRuleSwitch>
              )}
              <p className="text-xs text-gray-400">
                {extrasLocked
                  ? 'O prazo desta temporada já passou: as regras extras só podem mudar na próxima temporada.'
                  : 'Valem só para esta temporada e podem ser alteradas até o prazo das apostas. Em uma nova temporada, você escolhe de novo.'}
              </p>
            </FormSection>

            {/* Tip */}
            <div className="border-primary-400/20 bg-primary-500/[0.07] text-primary-50 flex gap-3 rounded-2xl border p-4 text-sm">
              <Lightbulb className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
              <p>
                {isEditMode
                  ? 'Nome, desafio, prazo e privacidade mudam na hora. Apostas já feitas nunca mudam de regra.'
                  : 'Você pode editar essas configurações depois de criar o grupo.'}
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="flex flex-col gap-3 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="hidden min-w-0 truncate text-xs text-gray-400 sm:block">
              {formData.isPrivate ? 'Privado' : 'Público'}
              {sortedRules.length > 0 && ` · ${checkedCount} regra(s)`}
              {rulesChanged && (
                <span className="text-yellow-200"> (alteradas)</span>
              )}
              {` · fecha ${formData.deadlineAt.toLocaleDateString('pt-BR')}`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="btn-ghost flex-1 rounded-xl border border-white/10 text-gray-200 hover:bg-white/10 sm:flex-none"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="btn-primary flex-[2] rounded-xl px-6 py-3 sm:flex-none"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    {submitButtonText}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}

// ============================================================================
// SUB-COMPONENTS
// ============================================================================

function FormSection({
  step,
  title,
  hint,
  children,
}: {
  step: number
  title: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-white">
          <span className="bg-primary-500/15 text-primary-200 grid h-6 w-6 place-items-center rounded-lg text-xs font-black">
            {step}
          </span>
          {title}
        </h3>
        {hint && <span className="text-[11px] text-gray-500">{hint}</span>}
      </div>
      {children}
    </section>
  )
}

/**
 * First suggestion for the mini-bolão deadline: end of July (around the
 * turn of the Brasileirão), or a week from the later of now and the main
 * deadline, within the season year.
 */
function defaultSecondHalfDeadline(
  mainDeadline: Date,
  seasonYear: number,
  maxDeadline: Date
): Date {
  const earliest = Math.max(Date.now(), mainDeadline.getTime())
  const midSeason = new Date(seasonYear, 6, 31, 23, 59, 0, 0)
  if (midSeason.getTime() > earliest) return midSeason

  const nextWeek = new Date(earliest)
  nextWeek.setDate(nextWeek.getDate() + 7)
  nextWeek.setHours(23, 59, 0, 0)
  return nextWeek.getTime() <= maxDeadline.getTime() ? nextWeek : maxDeadline
}

function ExtraRuleSwitch({
  id,
  icon: Icon,
  title,
  description,
  checked,
  disabled,
  onChange,
  children,
}: {
  id: string
  icon: typeof Heart
  title: string
  description: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
  /** Customization fields, shown while the rule is on. */
  children?: React.ReactNode
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
      <label
        htmlFor={id}
        className={cn(
          'flex items-start justify-between gap-4',
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
        )}
      >
        <span className="flex items-start gap-3">
          <Icon className="text-primary-300 mt-0.5 h-5 w-5 shrink-0" />
          <span>
            <span className="block text-sm font-semibold text-white">
              {title}
            </span>
            <span className="block text-xs text-gray-400">{description}</span>
          </span>
        </span>
        <Switch
          id={id}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onChange}
          className="data-[state=checked]:bg-primary-500 data-[state=unchecked]:bg-white/20"
        />
      </label>
      {checked && children && (
        <div className="mt-4 border-t border-white/10 pt-4">{children}</div>
      )}
    </div>
  )
}

/** Whole points 0 to 100; empty = automatic (highest rule value + 1). */
function PointsField({
  id,
  label,
  value,
  automatic,
  disabled,
  onChange,
}: {
  id: string
  label: string
  value: number | null
  automatic: number
  disabled: boolean
  onChange: (value: number | null) => void
}) {
  return (
    <label htmlFor={id} className="block text-xs text-gray-400">
      {label}
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={SPECIAL_POINTS_MAX}
        step={1}
        value={value ?? ''}
        placeholder={`Automático (${automatic})`}
        disabled={disabled}
        onChange={(event) => {
          const raw = event.target.value
          if (raw === '') return onChange(null)
          const parsed = Math.trunc(Number(raw))
          onChange(
            Number.isFinite(parsed)
              ? Math.min(SPECIAL_POINTS_MAX, Math.max(0, parsed))
              : null
          )
        }}
        className="focus:ring-primary-400 mt-1 h-10 w-full rounded-xl border border-white/15 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-gray-500 focus:ring-2 disabled:cursor-not-allowed disabled:opacity-60"
      />
    </label>
  )
}

function PrivacyOption({
  active,
  icon: Icon,
  title,
  description,
  onSelect,
}: {
  active: boolean
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        'flex items-start gap-3 rounded-2xl border p-4 text-left transition-all',
        active
          ? 'border-primary-400/50 bg-primary-500/10 ring-primary-400/30 ring-1'
          : 'border-white/10 bg-black/20 hover:border-white/20'
      )}
    >
      <span
        className={cn(
          'grid h-9 w-9 shrink-0 place-items-center rounded-xl',
          active ? 'bg-primary-500 text-white' : 'bg-white/10 text-gray-300'
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span>
        <span className="block text-sm font-semibold text-white">{title}</span>
        <span className="mt-0.5 block text-xs text-gray-400">
          {description}
        </span>
      </span>
    </button>
  )
}
