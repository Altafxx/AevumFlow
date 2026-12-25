"use client"

import { SessionProvider } from "next-auth/react"
import { z } from "zod"

// Zod v4 probes for JIT via `new Function`, which trips strict `script-src` without `unsafe-eval`.
z.config({ jitless: true })

const SESSION_REFETCH_INTERVAL_SECONDS = 15 * 60 // 15 minutes

/** Client wrapper around NextAuth's `SessionProvider` with periodic and window-focus session refetching. */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider
      refetchInterval={SESSION_REFETCH_INTERVAL_SECONDS}
      refetchOnWindowFocus
      refetchWhenOffline={false}
    >
      {children}
    </SessionProvider>
  )
}