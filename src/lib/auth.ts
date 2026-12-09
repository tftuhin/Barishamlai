import { NextAuthOptions } from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import GoogleProvider from 'next-auth/providers/google'
import bcrypt from 'bcryptjs'
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'

// Extend the built-in JWT type with our custom fields
declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: string
    buildingId: string | null
    buildingName: string | null
  }
}

/** Google sign-in is offered only when both keys are set. */
export const googleEnabled = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

const findByEmail = (email: string) =>
  prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } }, include: { building: { select: { id: true, name: true } } } })

/**
 * Google sign-in never creates a stranger's account. It signs in an existing user with the same email,
 * or accepts a pending invitation sent to that email. Anyone else goes back to the login page.
 */
async function googleUser(email: string, name: string, picture?: string | null) {
  const existing = await findByEmail(email)
  if (existing) {
    if (!existing.emailVerifiedAt) await prisma.user.update({ where: { id: existing.id }, data: { emailVerifiedAt: new Date(), emailVerifyToken: null, emailVerifyExpiry: null } }) // Google confirmed the address
    return existing
  }
  const match = { email: { equals: email.trim(), mode: 'insensitive' as const }, status: 'PENDING' as const }
  const invitation = await prisma.invitation.findFirst({ where: { ...match, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
  if (!invitation) return null
  // Google users have no password; store an unguessable hash so the password form can never match it.
  const password = await bcrypt.hash(randomBytes(32).toString('hex'), 10)
  await prisma.$transaction([
    prisma.user.create({ data: { name: name || email.split('@')[0], email: email.trim().toLowerCase(), password, role: invitation.role, buildingId: invitation.buildingId, profileImage: picture ?? null, emailVerifiedAt: new Date() } }),
    prisma.invitation.updateMany({ where: match, data: { status: 'ACCEPTED' } }),
  ])
  return findByEmail(email)
}

export const authOptions: NextAuthOptions = {
  session: { strategy: 'jwt', maxAge: 30 * 24 * 60 * 60 }, // 30 days
  pages: {
    signIn: '/login',
    error: '/login',
  },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email:    { label: 'Email',    type: 'email'    },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null



        const user = await prisma.user.findUnique({
          where: { email: credentials.email },
          include: { building: { select: { id: true, name: true } } },
        })
        if (!user) return null

        const isValid = await bcrypt.compare(credentials.password, user.password)
        if (!isValid) return null
        // Checked only after the password is right, so this can't be used to find out who has an account.
        if (!user.emailVerifiedAt) throw new Error('EmailNotVerified')

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          buildingId: user.buildingId ?? null,
          buildingName: user.building?.name ?? null,
        }
      },
    }),
    ...(googleEnabled ? [GoogleProvider({ clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! })] : []),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== 'google') return true
      const p = profile as { email?: string; email_verified?: boolean; name?: string; picture?: string } | undefined
      if (!p?.email || p.email_verified !== true) return '/login?error=GoogleUnverified'
      const u = await googleUser(p.email, p.name ?? '', p.picture)
      return u ? true : '/login?error=NoAccount'
    },
    async redirect({ url, baseUrl }) {
      // Allow redirects to both app.barishamlai.com and barishamlai.com
      if (url.startsWith('https://app.barishamlai.com') || url.startsWith('https://barishamlai.com')) {
        return url
      }
      // Allow redirects to relative paths
      if (url.startsWith('/')) {
        return `${baseUrl}${url}`
      }
      return baseUrl
    },
    async jwt({ token, user, account, trigger, session }) {
      if (account?.provider === 'google' && user?.email) {
        // `user` is the Google profile here; swap in our own account.
        const u = await findByEmail(user.email)
        token.id           = u?.id ?? ''
        token.role         = u?.role ?? ''
        token.buildingId   = u?.buildingId ?? null
        token.buildingName = u?.building?.name ?? null
        token.name         = u?.name ?? token.name
      } else if (user) {
        // user is the object returned from authorize() — cast via unknown is safe here
        const u = user as typeof user & {
          role: string
          buildingId: string | null
          buildingName: string | null
        }
        token.id          = u.id
        token.role        = u.role
        token.buildingId  = u.buildingId
        token.buildingName = u.buildingName
      } else if (token.id) {
        // Re-sync role from DB on every token refresh so admin role changes
        // take effect without re-login, and deleted users are immediately
        // kicked out on their next request.
        const dbUser = await prisma.user.findUnique({
          where: { id: token.id as string },
          select: { role: true },
        })
        if (dbUser) {
          token.role = dbUser.role
        } else {
          // User was deleted — clear identity so middleware denies dashboard access
          token.id          = ''
          token.role        = ''
          token.buildingId  = null
          token.buildingName = null
        }
      }

      // Handle property switching: client calls useSession().update({ switchBuildingId })
      if (trigger === 'update' && (session as Record<string, unknown>)?.switchBuildingId) {
        const newBuildingId = (session as Record<string, unknown>).switchBuildingId as string

        // Verify admin owns primary building or has UserBuilding access
        const hasPrimary = token.id && await prisma.user.findFirst({
          where: { id: token.id, buildingId: newBuildingId },
        })
        const hasAccess = hasPrimary ?? await prisma.userBuilding.findUnique({
          where: { userId_buildingId: { userId: token.id, buildingId: newBuildingId } },
        })

        if (hasAccess) {
          const building = await prisma.building.findUnique({
            where: { id: newBuildingId },
            select: { name: true },
          })
          token.buildingId   = newBuildingId
          token.buildingName = building?.name ?? null
        }
      }

      return token
    },
    async session({ session, token }) {
      session.user.id          = token.id
      session.user.role        = token.role
      session.user.buildingId  = token.buildingId
      session.user.buildingName = token.buildingName
      return session
    },
  },
}
