'use client'

import Footer from '@/components/Footer'
import Navbar from '@/components/Navbar'
import { ConfirmDialogProvider } from '@/lib/contexts/DialogContext'
import { SeasonProvider } from '@/lib/contexts/SeasonContext'
import { ToastProvider } from '@/lib/contexts/ToastContext'
import { Analytics } from '@vercel/analytics/next'
import { SessionProvider } from 'next-auth/react'

/**
 * SessionProvider fetches the session itself (once). No manual getSession()
 * and no full-tree loading gate, so the app is not mounted twice.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ConfirmDialogProvider>
        <ToastProvider>
          <SessionProvider refetchOnWindowFocus={false}>
            <SeasonProvider>
              <Navbar />
              {children}
              <Footer />
            </SeasonProvider>
          </SessionProvider>
        </ToastProvider>
      </ConfirmDialogProvider>
      <Analytics />
    </>
  )
}
