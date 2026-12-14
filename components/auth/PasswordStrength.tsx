import { cn } from '@/lib/utils'
import { Check, Circle } from 'lucide-react'

/** Same rules as registerSchema (lib/validations/auth.schema.ts). */
export const PASSWORD_REQUIREMENTS = [
  { id: 'length', label: '6+ caracteres', test: (v: string) => v.length >= 6 },
  {
    id: 'upper',
    label: 'Letra maiúscula',
    test: (v: string) => /[A-Z]/.test(v),
  },
  {
    id: 'lower',
    label: 'Letra minúscula',
    test: (v: string) => /[a-z]/.test(v),
  },
  { id: 'number', label: 'Número', test: (v: string) => /\d/.test(v) },
] as const

const LEVELS = [
  { label: 'Muito fraca', bar: 'bg-red-500', text: 'text-red-300' },
  { label: 'Fraca', bar: 'bg-orange-500', text: 'text-orange-300' },
  { label: 'Razoável', bar: 'bg-yellow-400', text: 'text-yellow-200' },
  { label: 'Boa', bar: 'bg-primary-400', text: 'text-primary-200' },
  { label: 'Forte', bar: 'bg-primary-300', text: 'text-primary-100' },
]

/** 0..4. Required rules count most; length and symbols add extra. */
export function passwordScore(value: string): number {
  if (!value) return 0
  const met = PASSWORD_REQUIREMENTS.filter((r) => r.test(value)).length
  let score = Math.max(0, met - 1) // 0..3
  if (met === PASSWORD_REQUIREMENTS.length) {
    if (value.length >= 10) score++
    if (/[^A-Za-z0-9]/.test(value)) score++
  }
  return Math.min(4, score)
}

export default function PasswordStrength({ value }: { value: string }) {
  const score = passwordScore(value)
  const level = LEVELS[score]

  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="grid flex-1 grid-cols-4 gap-1">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={cn(
                'h-1.5 rounded-full transition-colors',
                value && i < Math.max(1, score) ? level.bar : 'bg-white/10'
              )}
            />
          ))}
        </div>
        {value && (
          <span
            className={cn('w-20 text-right text-xs font-semibold', level.text)}
          >
            {level.label}
          </span>
        )}
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
        {PASSWORD_REQUIREMENTS.map((rule) => {
          const ok = rule.test(value)
          return (
            <li
              key={rule.id}
              className={cn(
                'flex items-center gap-1.5 text-xs transition-colors',
                ok ? 'text-primary-200' : 'text-gray-500'
              )}
            >
              {ok ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Circle className="h-3 w-3" />
              )}
              {rule.label}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
