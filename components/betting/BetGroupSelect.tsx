'use client'

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { type UserBetGroup } from '@/types/domain'
import { Users } from 'lucide-react'

interface BetGroupSelectSimpleProps {
  groups: UserBetGroup[]
  value?: string
  onValueChange: (groupId: string) => void
  placeholder?: string
  disabled?: boolean
}

const formatShortDate = (value: Date | string) =>
  new Date(value).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  })

export function BetGroupSelectSimple({
  groups,
  value,
  onValueChange,
  placeholder = 'Clique e selecione um grupo',
  disabled = false,
}: BetGroupSelectSimpleProps) {
  const now = Date.now()

  return (
    <div className="w-full">
      <label
        htmlFor="bet-group-select"
        className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wider text-gray-400 uppercase"
      >
        <Users className="text-primary-300 h-4 w-4" />
        Apostar no grupo
      </label>
      {/*
        Always controlled: '' means "nothing selected" (shows the placeholder).
        Passing undefined and later a string made the Select switch from
        uncontrolled to controlled, which React warns about.
      */}
      <Select
        value={value ?? ''}
        onValueChange={onValueChange}
        disabled={disabled}
      >
        <SelectTrigger
          id="bet-group-select"
          className="focus-visible:ring-primary-400 h-11 w-full rounded-xl border-white/15 bg-white/5 px-4 text-left text-white hover:cursor-pointer hover:border-white/25 disabled:opacity-50"
        >
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {groups.map((group) => {
            const expired = new Date(group.deadlineAt).getTime() <= now
            return (
              <SelectItem
                key={group.groupId}
                value={group.groupId}
                className="hover:cursor-pointer"
              >
                <span className="font-medium">
                  {group.name}
                  {group.isPrivate && ' 🔒'}
                </span>
                <span
                  className={`ml-2 text-xs ${expired ? 'text-red-500' : 'text-gray-500'}`}
                >
                  {expired
                    ? '· encerrado'
                    : `· até ${formatShortDate(group.deadlineAt)}`}
                </span>
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>
    </div>
  )
}
