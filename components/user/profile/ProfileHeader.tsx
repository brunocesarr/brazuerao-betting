'use client'

import { type UserProfile as User } from '@/types'
import { CalendarDays, Mail } from 'lucide-react'
import Image from 'next/image'
import { useState } from 'react'

interface ProfileHeaderProps {
  user: User
  stats?: { label: string; value: number }[]
}

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase()

export function ProfileHeader({ user, stats = [] }: ProfileHeaderProps) {
  const [photoFailed, setPhotoFailed] = useState(false)
  const showPhoto = !!user.photoUrl && !photoFailed

  return (
    <header className="border-primary-500/20 from-primary-800 relative overflow-hidden rounded-3xl border bg-gradient-to-br via-[#0f1c1d] to-[#161616] p-5 shadow-2xl sm:p-8">
      <div
        aria-hidden
        className="bg-primary-500/20 pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-purple-600/10 blur-3xl"
      />

      <div className="relative flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="from-primary-300 to-primary-600 relative shrink-0 rounded-full bg-gradient-to-br p-[3px] shadow-[0_0_30px_rgba(56,203,211,0.25)]">
            {showPhoto ? (
              <Image
                src={user.photoUrl!}
                alt={user.name}
                width={88}
                height={88}
                unoptimized
                onError={() => setPhotoFailed(true)}
                className="h-[72px] w-[72px] rounded-full object-cover sm:h-[88px] sm:w-[88px]"
              />
            ) : (
              <span className="text-primary-100 grid h-[72px] w-[72px] place-items-center rounded-full bg-[#0f1c1d] text-2xl font-black sm:h-[88px] sm:w-[88px] sm:text-3xl">
                {initialsOf(user.name) || '?'}
              </span>
            )}
          </div>

          <div className="min-w-0">
            <p className="text-primary-300 text-[11px] font-semibold tracking-[0.2em] uppercase">
              Minha conta
            </p>
            <h1 className="truncate text-2xl font-black tracking-tight text-white sm:text-3xl">
              {user.name}
            </h1>
            <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-gray-300">
              <Mail className="h-3.5 w-3.5 shrink-0" />
              {user.email}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-400">
              <CalendarDays className="h-3.5 w-3.5 shrink-0" />
              Membro desde{' '}
              {new Date(user.createdAt).toLocaleDateString('pt-BR', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
        </div>

        {stats.length > 0 && (
          <dl className="grid grid-cols-3 gap-2 md:w-auto md:min-w-[320px]">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-white/10 bg-black/20 px-3 py-2.5"
              >
                <dt className="truncate text-[10px] tracking-wider text-gray-400 uppercase">
                  {stat.label}
                </dt>
                <dd className="text-xl font-black text-white tabular-nums">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </header>
  )
}
