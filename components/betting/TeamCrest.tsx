'use client'

import { cn } from '@/lib/utils'
import Image from 'next/image'
import { useEffect, useState } from 'react'

interface TeamCrestProps {
  src?: string
  name: string
  size?: number
  className?: string
}

/** Team shield with an initials fallback when the image is missing or fails. */
export default function TeamCrest({
  src,
  name,
  size = 32,
  className,
}: TeamCrestProps) {
  const [failed, setFailed] = useState(false)

  useEffect(() => setFailed(false), [src])

  if (!src || failed) {
    return (
      <span
        aria-hidden
        style={{ width: size, height: size }}
        className={cn(
          'bg-primary-700 text-primary-100 grid shrink-0 place-items-center rounded-full text-[10px] font-bold uppercase',
          className
        )}
      >
        {name.slice(0, 3)}
      </span>
    )
  }

  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      className={cn('shrink-0 object-contain drop-shadow', className)}
      onError={() => setFailed(true)}
    />
  )
}
