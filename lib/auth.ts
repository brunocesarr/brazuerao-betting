import {
  INVALID_CREDENTIALS,
  TOO_MANY_ATTEMPTS,
} from '@/constants/auth.constants'
import { prisma } from '@/lib/prisma'
import {
  consumeRateLimit,
  getClientIp,
  RATE_LIMITS,
  resetRateLimit,
} from '@/lib/rate-limit'
import {
  checkSession,
  type SessionToken,
  startSession,
} from '@/lib/session-revocation'
import { getUserById } from '@/repositories/brazuerao.repository'
import { compare, hash } from 'bcryptjs'
import { randomUUID } from 'crypto'
import { type NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'

export { INVALID_CREDENTIALS, TOO_MANY_ATTEMPTS }

/** Same cost as registration (repositories/user.repository.ts). */
const BCRYPT_COST = 12

let dummyHash: Promise<string> | undefined

/**
 * Hash compared when the email does not exist, so an unknown email takes as
 * long as a wrong password (no timing-based account enumeration). Built once
 * per server instance.
 */
const getDummyHash = () => (dummyHash ??= hash(randomUUID(), BCRYPT_COST))

export const authOptions: NextAuthOptions = {
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV === 'development',
  pages: {
    signIn: '/login',
    signOut: '/',
    error: '/login',
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Senha', type: 'password' },
      },
      async authorize(credentials, req) {
        // 1) Every attempt counts against the client IP.
        const ip = getClientIp(req?.headers)
        const byIp = await consumeRateLimit(
          'login:ip',
          ip,
          RATE_LIMITS.loginPerIp
        )
        if (!byIp.allowed) {
          console.warn('[auth] login rate limited by IP', {
            retryAfterSeconds: byIp.retryAfterSeconds,
          })
          throw new Error(TOO_MANY_ATTEMPTS)
        }

        const email = credentials?.email?.trim()
        const password = credentials?.password
        if (!email || !password) throw new Error(INVALID_CREDENTIALS)

        // 2) Attempts on one email from this IP: the tight brute-force
        //    limit. Keyed by email AND IP, so someone else typing wrong
        //    passwords cannot lock the real owner out of their account.
        const emailFromIp = `${email}|${ip}`
        const byEmailAndIp = await consumeRateLimit(
          'login:email-ip',
          emailFromIp,
          RATE_LIMITS.loginPerEmailAndIp
        )
        if (!byEmailAndIp.allowed) {
          console.warn('[auth] login rate limited by email and IP', {
            retryAfterSeconds: byEmailAndIp.retryAfterSeconds,
          })
          throw new Error(TOO_MANY_ATTEMPTS)
        }

        // 3) Attempts on one email from any IP: a looser cap against
        //    distributed guessing. Applies the same way to existing and
        //    unknown emails.
        const byEmail = await consumeRateLimit(
          'login:email',
          email,
          RATE_LIMITS.loginPerEmail
        )
        if (!byEmail.allowed) {
          console.warn('[auth] login rate limited by email', {
            retryAfterSeconds: byEmail.retryAfterSeconds,
          })
          throw new Error(TOO_MANY_ATTEMPTS)
        }

        // Case-insensitive: accounts created before emails were lowercased
        // keep working.
        const user = await prisma.user.findFirst({
          where: { email: { equals: email, mode: 'insensitive' } },
        })

        // Always run bcrypt, even for unknown emails (constant time).
        const isPasswordValid = await compare(
          password,
          user?.password ?? (await getDummyHash())
        )

        if (!user || !isPasswordValid) throw new Error(INVALID_CREDENTIALS)

        // A successful login clears the email counters.
        await Promise.all([
          resetRateLimit('login:email-ip', emailFromIp),
          resetRateLimit('login:email', email),
        ])

        return {
          id: user.id,
          email: user.email,
          name: user.name,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const dbUser = await getUserById(user.id as string)
        token.id = dbUser.id
        token.email = dbUser.email
        token.name = dbUser.name
        return startSession(token)
      }

      // Ends sessions opened before a password change (or of a deleted
      // account). Throttled: one read every few minutes per session.
      return checkSession(token, (id) =>
        prisma.user.findUnique({
          where: { id },
          select: { passwordChangedAt: true },
        })
      )
    },

    async session({ session, token }) {
      // An empty object is "no session" for getServerSession and
      // useSession: APIs answer 401 and the client signs out.
      if ((token as SessionToken).revoked) return {} as typeof session

      if (token && session.user) {
        session.user.id = token.id as string
        session.user.email = token.email as string
        session.user.name = token.name as string
      }

      return session
    },
  },
}
