"use client"

import { SessionProvider } from "next-auth/react"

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