import { ROUTES } from "@/lib/routes"
import { AuditScope, recordAuditLog } from "@/lib/audit-log"
import { PrismaAdapter } from "@auth/prisma-adapter"
import { type NextAuthOptions } from "next-auth"
import GithubProvider from "next-auth/providers/github"
import CredentialsProvider from "next-auth/providers/credentials"
import { db } from "@/lib/db-client"
import { getSiteSettings } from "@/lib/site-settings"
import { mailDeliveryAvailable } from "@/lib/smtp"
import { verifyTotpCode } from "@/lib/totp"
import { sendLoginTwoFactorEmail, verifyLoginTwoFactorEmail } from "@/lib/two-factor"
import { createUserSession, validateAndTouchUserSession } from "@/lib/user-sessions"
import { isUserBanned } from "@/lib/user-ban"
import { clearAccountLoginThrottle, isLoginLocked, loginThrottleKeys, recordLoginFailure } from "@/lib/login-throttle"
import { viewerIp } from "@/lib/viewer-ip"
import { compare } from "bcrypt"

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db),
  providers: [
    ...(process.env.GITHUB_ID && process.env.GITHUB_SECRET
      ? [
          GithubProvider({
            clientId: process.env.GITHUB_ID,
            clientSecret: process.env.GITHUB_SECRET,
          }),
        ]
      : []),
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email or username", type: "text" },
        password: { label: "Password", type: "password" },
        twoFactorCode: { label: "2FA code", type: "text" },
        twoFactorMethod: { label: "2FA method", type: "text" },
      },
      async authorize(credentials, req) {
        const rawIdentifier = credentials?.email?.trim()
        if (!rawIdentifier || !credentials?.password) {
          throw new Error('Invalid credentials');
        }

        const isUsername = rawIdentifier.startsWith("@") || !rawIdentifier.includes("@")
        const user = isUsername
          ? await db.user.findUnique({
              where: { username: rawIdentifier.replace(/^@/, "").toLowerCase() }
            })
          : await db.user.findUnique({
              where: { email: rawIdentifier.toLowerCase() }
            });

        const ip = req?.headers ? viewerIp(new Headers(req.headers as Record<string, string>)) : null
        const throttle = loginThrottleKeys(user?.id ?? null, rawIdentifier, ip)
        if (await isLoginLocked(throttle)) {
          throw new Error("TOO_MANY_ATTEMPTS")
        }

        if (!user || !user.hashedPassword) {
          await recordLoginFailure(throttle)
          throw new Error('Invalid credentials');
        }

        const isCorrectPassword = await compare(
          credentials.password,
          user.hashedPassword
        );

        if (!isCorrectPassword) {
          await recordLoginFailure(throttle)
          await recordAuditLog({
            scope: AuditScope.USER,
            action: "auth.login_failed",
            actorId: user.id,
            actorLabel: user.email ?? user.username,
            ip,
          })
          throw new Error('Invalid credentials');
        }

        if (isUserBanned(user)) {
          throw new Error('ACCOUNT_BANNED');
        }

        const settings = await getSiteSettings()
        if (settings.requireEmailVerification && !user.emailVerified) {
          throw new Error('EMAIL_NOT_VERIFIED');
        }

        const hasTotp = Boolean(user.totpEnabled && user.totpSecret)
        const hasEmail2fa = Boolean(user.emailTwoFactorEnabled && user.email && (await mailDeliveryAvailable()))

        if (hasTotp || hasEmail2fa) {
          const code = credentials.twoFactorCode?.trim()
          const method = credentials.twoFactorMethod?.trim().toUpperCase()

          if (!code) {
            if (hasTotp && hasEmail2fa) {
              throw new Error("TWO_FACTOR_REQUIRED:BOTH")
            }
            if (hasEmail2fa) {
              await sendLoginTwoFactorEmail(user.id)
              throw new Error("TWO_FACTOR_REQUIRED:EMAIL")
            }
            throw new Error("TWO_FACTOR_REQUIRED:TOTP")
          }

          const useEmail = method === "EMAIL" || (!hasTotp && hasEmail2fa)
          const codeValid = useEmail
            ? hasEmail2fa && (await verifyLoginTwoFactorEmail(user.id, code))
            : Boolean(user.totpSecret && verifyTotpCode(user.totpSecret, code))
          if (!codeValid) {
            await recordLoginFailure(throttle)
            throw new Error("INVALID_TWO_FACTOR_CODE")
          }
        }

        await clearAccountLoginThrottle(user.id)
        await recordAuditLog({
          scope: AuditScope.USER,
          action: "auth.login",
          actorId: user.id,
          actorLabel: user.email ?? user.username,
          ip,
        })
        return user;
      }
    })
  ],
  pages: {
    signIn: ROUTES.login,
    signOut: ROUTES.signOut,
  },
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 15 * 60, // 15 minutes
  },
  jwt: {
    maxAge: 30 * 24 * 60 * 60,
  },
  callbacks: {
    async signIn({ user }) {
      if (!user?.id) return true
      const row = await db.user.findUnique({
        where: { id: user.id },
        select: { bannedAt: true, banExpiresAt: true },
      })
      if (isUserBanned(row)) return false
      return true
    },
    async jwt({ token, user }) {
      const now = Date.now()
      if (user && "id" in user && typeof user.id === "string") {
        token.sub = user.id
        token.sessionId = await createUserSession(user.id)
        token.refreshedAt = now
      }
      if (!token.sub) return token

      if (token.sessionId) {
        const active = await validateAndTouchUserSession(token.sessionId, token.sub)
        if (!active) throw new Error("SESSION_REVOKED")
      }

      if (!token.refreshedAt || now - token.refreshedAt >= 15 * 60 * 1000) {
        token.refreshedAt = now
      }

      const row = await db.user.findUnique({
        where: { id: token.sub },
        select: { role: true, name: true, username: true, email: true, image: true, bannedAt: true, banExpiresAt: true },
      })
      // next-auth clears the session cookie when this callback throws, so a deleted or banned account is signed out.
      if (!row) throw new Error("SESSION_USER_NOT_FOUND")
      if (isUserBanned(row)) throw new Error("SESSION_USER_BANNED")
      token.role = row.role
      token.name = row.name ?? null
      token.username = row.username
      token.email = row.email ?? null
      token.picture = row.image ?? null
      return token
    },
    async session({ session, token }) {
      if (token.sessionId) {
        session.sessionId = token.sessionId
      }
      if (session.user) {
        if (token.sub) {
          session.user.id = token.sub;
        }
        if (token.role) {
          session.user.role = token.role
        }
        session.user.name = token.name ?? null
        session.user.username = token.username ?? null
        session.user.email = token.email ?? null
        session.user.image = token.picture ?? null
      }
      return session;
    },
  },
  events: {
    async signOut({ token }) {
      if (token?.sub) {
        await recordAuditLog({
          scope: AuditScope.USER,
          action: "auth.logout",
          actorId: token.sub,
          actorLabel: token.email ?? token.username ?? null,
        })
      }
    },
  },
}
