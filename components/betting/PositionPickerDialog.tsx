'use client'

import TeamCrest from '@/components/betting/TeamCrest'
import { getBetZone } from '@/components/betting/zones'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { type TeamPrediction } from '@/types'

interface PositionPickerDialogProps {
  /** Team being moved; null closes the dialog. */
  pred: TeamPrediction | null
  total: number
  onPick: (position: number) => void
  onClose: () => void
}

/** "Move to position…": tap a team, tap a number. Two taps, no dragging. */
export default function PositionPickerDialog({
  pred,
  total,
  onPick,
  onClose,
}: PositionPickerDialogProps) {
  return (
    <Dialog open={pred !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm">
        {pred && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center justify-center gap-2 sm:justify-start">
                <TeamCrest
                  src={pred.shieldUrl}
                  name={pred.teamName}
                  size={28}
                />
                {pred.teamName}
              </DialogTitle>
              <DialogDescription>
                Está em {pred.position}º. Escolha a nova posição.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-5 gap-2">
              {Array.from({ length: total }, (_, i) => i + 1).map((pos) => {
                const zone = getBetZone(pos, total)
                const current = pos === pred.position
                return (
                  <button
                    key={pos}
                    type="button"
                    disabled={current}
                    onClick={() => onPick(pos)}
                    aria-label={`Mover ${pred.teamName} para a posição ${pos}`}
                    aria-current={current || undefined}
                    className={cn(
                      'grid min-h-11 min-w-11 place-items-center rounded-lg text-sm font-black tabular-nums transition-transform active:scale-95',
                      zone.badge,
                      current && 'opacity-30 ring-2 ring-white'
                    )}
                  >
                    {pos}
                  </button>
                )
              })}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
