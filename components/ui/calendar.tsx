// components/ui/calendar.tsx
import { cn } from '@/lib/utils'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  DayPicker,
  type DayPickerProps,
  labelNext,
  labelPrevious,
  useDayPicker,
} from 'react-day-picker'

export type CalendarProps = DayPickerProps

const navButton =
  'grid h-8 w-8 place-items-center rounded-lg text-primary-300 transition-colors hover:bg-white/10 hover:text-white disabled:pointer-events-none disabled:opacity-30'

function CustomNav() {
  const { previousMonth, nextMonth, goToMonth } = useDayPicker()

  return (
    <nav className="absolute inset-x-3 top-3 z-10 flex items-center justify-between">
      <button
        type="button"
        className={navButton}
        disabled={!previousMonth}
        onClick={() => previousMonth && goToMonth(previousMonth)}
        aria-label={labelPrevious(previousMonth)}
      >
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        className={navButton}
        disabled={!nextMonth}
        onClick={() => nextMonth && goToMonth(nextMonth)}
        aria-label={labelNext(nextMonth)}
      >
        <ChevronRight className="size-4" />
      </button>
    </nav>
  )
}

/** Dark calendar matching the site (teal accents on #141414). */
function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('relative p-3', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'space-y-3 w-full',
        month_caption: 'flex justify-center items-center min-h-8',
        caption_label: 'text-sm font-bold capitalize tracking-tight text-white',
        month_grid: 'w-full border-collapse mt-2',
        weekdays: 'grid grid-cols-7',
        weekday:
          'text-gray-500 font-semibold text-[0.7rem] uppercase tracking-wide text-center py-2',
        week: 'grid grid-cols-7 mt-0.5',
        day: 'text-center p-0 relative flex items-center justify-center',
        day_button:
          'size-9 rounded-lg p-0 text-sm font-medium text-gray-200 transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:outline-none',
        selected:
          '[&>button]:bg-primary-500 [&>button]:text-white [&>button]:font-bold [&>button]:shadow-[0_0_14px_rgba(56,203,211,0.35)] [&>button:hover]:bg-primary-500',
        today:
          '[&>button]:ring-1 [&>button]:ring-primary-400/60 [&>button]:text-primary-100',
        outside: '[&>button]:text-gray-600',
        disabled:
          '[&>button]:text-gray-700 [&>button]:line-through [&>button]:pointer-events-none',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{
        Nav: CustomNav,
      }}
      {...props}
    />
  )
}
Calendar.displayName = 'Calendar'

export { Calendar }
