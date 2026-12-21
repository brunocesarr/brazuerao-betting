'use client'

import Footer from '@/components/Footer'
import MobileTabBar from '@/components/MobileTabBar'
import Navbar from '@/components/Navbar'
import ServiceWorkerRegister from '@/components/shared/ServiceWorkerRegister'
import { ConfirmDialogProvider } from '@/lib/contexts/DialogContext'
import { SeasonProvider } from '@/lib/contexts/SeasonContext'
import { ToastProvider } from '@/lib/contexts/ToastContext'
import { Analytics } from '@vercel/analytics/next'
import { SessionProvider } from 'next-auth/react'

/**
 * SessionProvider fetches the session itself (once). No manual getSession()
 * and no full-tree loading gate, so the app is not mounted twice.
 *
 * The flex column keeps the footer at the bottom on short pages; the
 * content wrapper is the target of the navbar's "skip to content" link.
 * On phones the MobileTabBar adds its own spacer after the footer.
 */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ConfirmDialogProvider>
        <ToastProvider>
          <SessionProvider refetchOnWindowFocus={false}>
            <SeasonProvider>
              <div className="flex min-h-dvh flex-col">
                <Navbar />
                <div
                  id="conteudo"
                  tabIndex={-1}
                  className="flex-1 outline-none"
                >
                  {children}
                </div>
                <Footer />
                <MobileTabBar />
              </div>
            </SeasonProvider>
          </SessionProvider>
        </ToastProvider>
      </ConfirmDialogProvider>
      <ServiceWorkerRegister />
      <Analytics />
    </>
  )
}
