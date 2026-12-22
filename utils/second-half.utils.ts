/**
 * Second-half mini-bolão: an optional new bet a group opens mid-season,
 * after the main deadline, with its own ranking. Pure helpers shared by the
 * API and the UI.
 */

/**
 * - disabled: the group does not run it this season.
 * - upcoming: on, but the main deadline has not passed yet.
 * - open: accepting bets until its own deadline.
 * - locked: bets closed and revealed; live ranking.
 * - closed: the group's season is frozen; final ranking.
 */
export type SecondHalfStatus =
  'disabled' | 'upcoming' | 'open' | 'locked' | 'closed'

type DateLike = Date | string

export interface SecondHalfState {
  enabled: boolean
  deadlineAt: DateLike | null
  /** The group's main deadline for the season. */
  mainDeadlineAt: DateLike
  /** When the group's season was frozen (null while open). */
  closedAt: DateLike | null
}

const time = (value: DateLike) => new Date(value).getTime()

export function secondHalfStatus(
  state: SecondHalfState,
  now: Date = new Date()
): SecondHalfStatus {
  if (!state.enabled || !state.deadlineAt) return 'disabled'
  if (state.closedAt) return 'closed'
  if (now.getTime() < time(state.mainDeadlineAt)) return 'upcoming'
  if (now.getTime() < time(state.deadlineAt)) return 'open'
  return 'locked'
}

/** Everybody's second-half bet is public once its deadline passed. */
export const isSecondHalfRevealed = (status: SecondHalfStatus) =>
  status === 'locked' || status === 'closed'

export interface SecondHalfSettings {
  enabled: boolean
  deadlineAt: Date | null
}

export type SecondHalfSettingsIssue =
  | 'LOCKED'
  | 'DEADLINE_REQUIRED'
  | 'DEADLINE_PAST'
  | 'DEADLINE_BEFORE_MAIN'
  | 'DEADLINE_AFTER_SEASON'

export const SECOND_HALF_ISSUE_MESSAGES: Record<
  SecondHalfSettingsIssue,
  string
> = {
  LOCKED:
    'O prazo do mini-bolão do 2º turno já passou: ele não pode mais ser alterado',
  DEADLINE_REQUIRED: 'Escolha o prazo do mini-bolão do 2º turno',
  DEADLINE_PAST: 'O prazo do mini-bolão do 2º turno precisa ser no futuro',
  DEADLINE_BEFORE_MAIN:
    'O prazo do mini-bolão do 2º turno precisa ser depois do prazo principal',
  DEADLINE_AFTER_SEASON:
    'O prazo do mini-bolão do 2º turno precisa ser dentro do ano da temporada',
}

/** Below this difference two deadlines are the same (form round-trips). */
const TOLERANCE_MS = 1000

export const secondHalfSettingsChanged = (
  a: SecondHalfSettings,
  b: SecondHalfSettings
) =>
  a.enabled !== b.enabled ||
  (a.deadlineAt === null) !== (b.deadlineAt === null) ||
  (a.deadlineAt !== null &&
    b.deadlineAt !== null &&
    Math.abs(a.deadlineAt.getTime() - b.deadlineAt.getTime()) > TOLERANCE_MS)

/**
 * Checks a change of the settings. They stay editable until the mini-bolão
 * deadline (then bets are revealed) or the season is frozen. Turning it off
 * needs no date; turning it on needs a deadline in the future, after the
 * main deadline and within the season's year.
 */
export function checkSecondHalfSettings(
  current: SecondHalfSettings & {
    mainDeadlineAt: Date
    closedAt: Date | null
  },
  wanted: SecondHalfSettings,
  seasonYear: number,
  now: Date = new Date()
): SecondHalfSettingsIssue | null {
  if (!secondHalfSettingsChanged(current, wanted)) return null

  const lockedByDeadline =
    current.enabled &&
    current.deadlineAt !== null &&
    current.deadlineAt.getTime() <= now.getTime()
  if (current.closedAt || lockedByDeadline) return 'LOCKED'

  if (!wanted.enabled) return null
  return checkSecondHalfDeadline(
    wanted.deadlineAt,
    current.mainDeadlineAt,
    seasonYear,
    now
  )
}

/** The deadline rules alone (also used when the main deadline moves). */
export function checkSecondHalfDeadline(
  deadlineAt: Date | null,
  mainDeadlineAt: Date,
  seasonYear: number,
  now: Date = new Date()
): SecondHalfSettingsIssue | null {
  if (!deadlineAt) return 'DEADLINE_REQUIRED'
  if (deadlineAt.getTime() <= now.getTime()) return 'DEADLINE_PAST'
  if (deadlineAt.getTime() <= mainDeadlineAt.getTime()) {
    return 'DEADLINE_BEFORE_MAIN'
  }
  if (deadlineAt.getTime() >= Date.UTC(seasonYear + 1, 0, 1)) {
    return 'DEADLINE_AFTER_SEASON'
  }
  return null
}
