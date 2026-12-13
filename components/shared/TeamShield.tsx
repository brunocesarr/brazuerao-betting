'use client'

import Image from 'next/image'
import { useState } from 'react'

interface TeamShieldProps {
  src?: string
  size?: number
}

/**
 * Team shield. The name is shown next to it, so the image is decorative.
 * A missing or broken shield keeps its space, so names stay aligned.
 */
export function TeamShield({ src, size = 20 }: TeamShieldProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  if (!src || failedSrc === src) {
    return (
      <span
        aria-hidden
        className="inline-block shrink-0"
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <Image
      src={src}
      alt=""
      width={size}
      height={size}
      className="shrink-0 object-contain"
      onError={() => setFailedSrc(src)}
    />
  )
}
