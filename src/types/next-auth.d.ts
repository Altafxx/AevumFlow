import "next-auth"
import type { Role } from "@/lib/permission-map"

declare module "next-auth" {
  interface Session {
    sessionId?: string
    user: {
      id: string
      name?: string | null
      username?: string | null
      email?: string | null
      image?: string | null
      role?: Role
    }
  }

  interface User {
    role?: Role
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: Role
    username?: string | null
    sessionId?: string
    refreshedAt?: number
  }
}