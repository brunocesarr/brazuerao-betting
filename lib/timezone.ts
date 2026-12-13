/**
 * Time zone helpers without extra dependencies. Deadlines are defined in
 * Brasília wall-clock time; converting through Intl keeps them right even if
 * Brazil brings back daylight saving time.
 */
export const BRAZIL_TIME_ZONE = 'America/Sao_Paulo'

const formatterCache = new Map<string, Intl.DateTimeFormat>()

const getFormatter = (timeZone: string) => {
  let formatter = formatterCache.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formatterCache.set(timeZone, formatter)
  }
  return formatter
}

/** Offset in minutes between `timeZone` and UTC at `instant` (-180 for BRT). */
export function timeZoneOffsetMinutes(
  instant: Date,
  timeZone: string = BRAZIL_TIME_ZONE
): number {
  const parts = getFormatter(timeZone).formatToParts(instant)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value)

  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') % 24,
    get('minute'),
    get('second')
  )
  const truncated = Math.floor(instant.getTime() / 1000) * 1000
  return Math.round((asUtc - truncated) / 60_000)
}

export interface LocalDateTime {
  year: number
  /** 1-12 */
  month: number
  day: number
  hour?: number
  minute?: number
  second?: number
}

/** Converts a wall-clock time in `timeZone` to the matching UTC instant. */
export function zonedDateTimeToUtc(
  { year, month, day, hour = 0, minute = 0, second = 0 }: LocalDateTime,
  timeZone: string = BRAZIL_TIME_ZONE
): Date {
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute, second)
  const firstPass =
    wallClockAsUtc -
    timeZoneOffsetMinutes(new Date(wallClockAsUtc), timeZone) * 60_000
  // Second pass settles instants that sit next to a DST transition.
  const offset = timeZoneOffsetMinutes(new Date(firstPass), timeZone)
  return new Date(wallClockAsUtc - offset * 60_000)
}
