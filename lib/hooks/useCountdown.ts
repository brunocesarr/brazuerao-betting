import { useEffect, useState } from 'react'

const URGENT_MS = 48 * 60 * 60 * 1000

export interface Countdown {
  label: string
  urgent: boolean
}

/** Pure part of the hook: "3d 4h", "5h 10min", "12min" (null once passed). */
export function formatCountdown(diffMs: number): Countdown | null {
  if (diffMs <= 0) return null

  const days = Math.floor(diffMs / 86_400_000)
  const hours = Math.floor((diffMs % 86_400_000) / 3_600_000)
  const minutes = Math.floor((diffMs % 3_600_000) / 60_000)

  const label =
    days > 0
      ? `${days}d ${hours}h`
      : hours > 0
        ? `${hours}h ${minutes}min`
        : `${Math.max(minutes, 1)}min`

  return { label, urgent: diffMs < URGENT_MS }
}

/** Time left until `target`, refreshed every 30 s. */
export function useCountdown(target: Date | null): Countdown | null {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!target) return
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [target])

  if (!target) return null
  return formatCountdown(target.getTime() - now)
}
