'use client'

import { endOfDay, format, startOfDay } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarIcon, ChevronDown, ChevronUp, Clock } from 'lucide-react'
import { useState } from 'react'

import { Calendar } from '@/components/ui/calendar'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

interface DatePickerButtonProps {
  value: Date
  onChange: (date: Date) => void
  placeholder?: string
  minDate?: Date
  maxDate?: Date
  disabled?: boolean
  className?: string
}

const TIME_PRESETS = [
  { label: '12:00', hours: 12, minutes: 0 },
  { label: '18:00', hours: 18, minutes: 0 },
  { label: '21:00', hours: 21, minutes: 0 },
  { label: '23:59', hours: 23, minutes: 59 },
]

const formatFull = (date: Date) =>
  date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

export default function DatePickerButton({
  value,
  onChange,
  placeholder = 'Selecione data e hora',
  minDate,
  maxDate,
  disabled = false,
  className,
}: DatePickerButtonProps) {
  const [open, setOpen] = useState(false)
  const [tempDate, setTempDate] = useState<Date>(value)

  /** Always start from the current value (it may have changed outside). */
  const handleOpenChange = (next: boolean) => {
    if (next) setTempDate(new Date(value))
    setOpen(next)
  }

  const handleDateSelect = (selectedDate: Date | undefined) => {
    if (!selectedDate) return
    const newDate = new Date(selectedDate)
    newDate.setHours(tempDate.getHours(), tempDate.getMinutes(), 0, 0)
    setTempDate(newDate)
  }

  const setTime = (hours: number, minutes: number) => {
    const newDate = new Date(tempDate)
    newDate.setHours(hours, minutes, 0, 0)
    setTempDate(newDate)
  }

  const adjustTime = (type: 'hour' | 'minute', direction: 'up' | 'down') => {
    const step = direction === 'up' ? 1 : -1
    if (type === 'hour') {
      setTime((tempDate.getHours() + step + 24) % 24, tempDate.getMinutes())
    } else {
      setTime(tempDate.getHours(), (tempDate.getMinutes() + step + 60) % 60)
    }
  }

  const handleTimeInput = (type: 'hour' | 'minute', raw: string) => {
    const numValue = Number.parseInt(raw, 10)
    if (Number.isNaN(numValue)) return
    if (type === 'hour') {
      setTime(Math.min(23, Math.max(0, numValue)), tempDate.getMinutes())
    } else {
      setTime(tempDate.getHours(), Math.min(59, Math.max(0, numValue)))
    }
  }

  const isBeforeMin = !!minDate && tempDate.getTime() < minDate.getTime()
  const isAfterMax = !!maxDate && tempDate.getTime() > maxDate.getTime()
  const isInvalid = isBeforeMin || isAfterMax

  const handleConfirm = () => {
    if (isInvalid) return
    onChange(tempDate)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            'inline-flex h-12 w-full items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-left text-white transition-colors sm:w-auto',
            'hover:border-primary-400/40 hover:bg-white/10',
            'focus-visible:ring-primary-400 focus-visible:ring-2 focus-visible:outline-none',
            'disabled:cursor-not-allowed disabled:opacity-50',
            className
          )}
        >
          <CalendarIcon className="text-primary-300 h-5 w-5 shrink-0" />
          <span className="text-base sm:text-sm">
            {value
              ? format(value, 'dd/MM/yyyy HH:mm', { locale: ptBR })
              : placeholder}
          </span>
        </button>
      </DialogTrigger>

      <DialogContent className="border-primary-500/20 max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-sm overflow-y-auto rounded-3xl bg-[#141414] p-3 text-white shadow-2xl sm:p-5 [&>button:last-child]:text-gray-300 [&>button:last-child]:hover:text-white">
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg font-black text-white">
            {placeholder}
          </DialogTitle>
          <DialogDescription className="text-xs text-gray-400">
            Escolha o dia e o horário (horário de Brasília).
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-2xl border border-white/10 bg-black/20">
          <Calendar
            mode="single"
            selected={tempDate}
            onSelect={handleDateSelect}
            defaultMonth={tempDate}
            disabled={(date) => {
              // Compare whole days: "today" stays selectable when minDate is now.
              if (minDate && date < startOfDay(minDate)) return true
              if (maxDate && date > endOfDay(maxDate)) return true
              return false
            }}
            locale={ptBR}
            autoFocus
          />
        </div>

        {/* Time */}
        <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-gray-400 uppercase">
            <Clock className="text-primary-300 h-3.5 w-3.5" />
            Horário
          </p>
          <div className="flex items-center justify-center gap-3">
            <TimeUnit
              label="hora"
              value={tempDate.getHours()}
              max={23}
              onUp={() => adjustTime('hour', 'up')}
              onDown={() => adjustTime('hour', 'down')}
              onInput={(raw) => handleTimeInput('hour', raw)}
            />
            <span className="text-3xl font-black text-gray-500">:</span>
            <TimeUnit
              label="minuto"
              value={tempDate.getMinutes()}
              max={59}
              onUp={() => adjustTime('minute', 'up')}
              onDown={() => adjustTime('minute', 'down')}
              onInput={(raw) => handleTimeInput('minute', raw)}
            />
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {TIME_PRESETS.map((preset) => {
              const active =
                tempDate.getHours() === preset.hours &&
                tempDate.getMinutes() === preset.minutes
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setTime(preset.hours, preset.minutes)}
                  aria-pressed={active}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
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
        </div>

        {/* Footer */}
        <div className="space-y-2">
          <p className="text-center text-sm text-gray-300">
            {format(tempDate, "EEE, dd 'de' MMM yyyy · HH:mm", {
              locale: ptBR,
            })}
          </p>
          {isInvalid && (
            <p className="text-center text-xs text-red-300" role="alert">
              {isBeforeMin
                ? `Escolha a partir de ${formatFull(minDate!)}.`
                : `Escolha até ${formatFull(maxDate!)}.`}
            </p>
          )}
          <DialogClose asChild disabled={isInvalid}>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isInvalid}
              className="btn-primary w-full rounded-xl py-3"
            >
              Confirmar
            </button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function TimeUnit({
  label,
  value,
  max,
  onUp,
  onDown,
  onInput,
}: {
  label: string
  value: number
  max: number
  onUp: () => void
  onDown: () => void
  onInput: (raw: string) => void
}) {
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        type="button"
        onClick={onUp}
        aria-label={`Aumentar ${label}`}
        className="grid h-9 w-12 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
      >
        <ChevronUp className="h-5 w-5" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        aria-label={label}
        value={value.toString().padStart(2, '0')}
        onChange={(e) => onInput(e.target.value)}
        className="focus:ring-primary-400 h-14 w-16 rounded-xl border border-white/10 bg-white/5 text-center text-3xl font-black text-white tabular-nums outline-none focus:ring-2"
      />
      <button
        type="button"
        onClick={onDown}
        aria-label={`Diminuir ${label}`}
        className="grid h-9 w-12 place-items-center rounded-lg text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
      >
        <ChevronDown className="h-5 w-5" />
      </button>
    </div>
  )
}
