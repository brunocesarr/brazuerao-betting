'use client'

import { useEffect, useRef, useState } from 'react'

export interface CountdownTimerProps {
  targetDate: Date
  /** Text above the timer. */
  label?: string
  /** Called once when the countdown reaches zero. */
  onComplete?: () => void
}

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

const splitTime = (ms: number) => [
  { label: 'dias', value: Math.floor(ms / DAY) },
  { label: 'horas', value: Math.floor((ms % DAY) / HOUR) },
  { label: 'min', value: Math.floor((ms % HOUR) / MINUTE) },
  { label: 'seg', value: Math.floor((ms % MINUTE) / SECOND) },
]

/**
 * Live countdown. Only rendered client-side (after the season loads), so the
 * lazy initial state never causes a hydration mismatch.
 */
export default function CountdownTimer({
  targetDate,
  label = 'As apostas fecham em',
  onComplete,
}: CountdownTimerProps) {
  const target = targetDate.getTime()
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, target - Date.now())
  )

  const onCompleteRef = useRef(onComplete)
  useEffect(() => {
    onCompleteRef.current = onComplete
  })

  useEffect(() => {
    const timer = setInterval(() => {
      const diff = target - Date.now()
      if (diff <= 0) {
        setRemaining(0)
        clearInterval(timer)
        onCompleteRef.current?.()
        return
      }
      setRemaining(diff)
    }, SECOND)

    return () => clearInterval(timer)
  }, [target])

  const parts = splitTime(remaining)
  const isLastDay = remaining > 0 && remaining < DAY

  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-4 shadow-2xl backdrop-blur-sm sm:p-5">
      <p className="mb-3 text-center text-[11px] font-semibold tracking-[0.18em] text-primary-100 uppercase sm:mb-4 sm:text-xs sm:tracking-[0.2em]">
        {label}
      </p>

      <div
        role="timer"
        aria-label={`${label}: ${parts
          .map((part) => `${part.value} ${part.label}`)
          .join(', ')}`}
        className="grid grid-cols-4 gap-1.5 sm:gap-3"
      >
        {parts.map((part) => (
          <div
            key={part.label}
            className={`min-w-0 rounded-xl px-1 py-2.5 text-center sm:px-2 sm:py-3 ${
              isLastDay ? 'bg-yellow-400/15' : 'bg-white/10'
            }`}
          >
            <div className="text-2xl font-extrabold text-white tabular-nums min-[360px]:text-3xl sm:text-4xl">
              {String(part.value).padStart(2, '0')}
            </div>
            <div className="mt-1 text-[10px] tracking-wide text-primary-100 uppercase sm:text-[11px]">
              {part.label}
            </div>
          </div>
        ))}
      </div>

      {isLastDay && (
        <p className="animate-pulse-subtle mt-4 text-center text-sm font-bold text-yellow-300">
          ⏰ Últimas horas! Corra para fechar sua aposta.
        </p>
      )}
    </div>
  )
}
