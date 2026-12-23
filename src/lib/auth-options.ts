import { ROUTES } from "@/lib/routes"
import { PrismaAdapter } from "@auth/prisma-adapter"
import { type NextAuthOptions } from "next-auth"
import GithubProvider from "next-auth/providers/github"
import CredentialsProvider from "next-auth/providers/credentials"
import { db } from "@/lib/db-client"
import { getSiteSettings } from "@/lib/site-settings"
import { compare } from "bcrypt"

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db),
  providers: [
    GithubProvider({
      clientId: process.env.GITHUB_ID!,
      clientSecret: process.env.GITHUB_SECRET!,
    }),
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email or username", type: "text" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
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

        if (!user || !user.hashedPassword) {
          throw new Error('Invalid credentials');
        }

        const isCorrectPassword = await compare(
          credentials.password,
          user.hashedPassword
        );

        if (!isCorrectPassword) {
          throw new Error('Invalid credentials');
        }

        const settings = await getSiteSettings()
        if (settings.requireEmailVerification && !user.emailVerified) {
          throw new Error('EMAIL_NOT_VERIFIED');
        }

        return user;
      }
    })
  ],
  pages: {
    signIn: ROUTES.login,
  },
  session: {
    strategy: "jwt"
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user && "id" in user && typeof user.id === "string") {
        token.sub = user.id
      }
      if (!token.sub) return token

      const row = await db.user.findUnique({
        where: { id: token.sub },
        select: { role: true, name: true, username: true, email: true, image: true },
      })
      // next-auth clears the session cookie when this callback throws, so a deleted account is signed out.
      if (!row) throw new Error("SESSION_USER_NOT_FOUND")
      token.role = row.role
      token.name = row.name ?? null
      token.username = row.username
      token.email = row.email ?? null
      token.picture = row.image ?? null
      return token
    },
    async session({ session, token }) {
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
}
