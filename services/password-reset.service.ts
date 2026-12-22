import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'

// ============================================================================
// CONSTANTS
// ============================================================================

const TOKEN_EXPIRY_HOURS = 1 // 1 hour
const TOKEN_LENGTH = 32
/** Same cost as registration and login (lib/auth.ts). */
const BCRYPT_COST = 12

// ============================================================================
// TOKEN GENERATION
// ============================================================================

/**
 * Generate secure random token (sent to the user, never stored).
 */
function generateToken(): string {
  return crypto.randomBytes(TOKEN_LENGTH).toString('hex')
}

/**
 * Only the SHA-256 of the token is stored, so a database leak does not
 * expose usable reset links.
 */
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

type VerifyResetTokenResult =
  | { valid: true; userId: string; email: string }
  | { valid: false; message: string }

/**
 * Create password reset token for user
 */
export async function createPasswordResetToken(email: string) {
  try {
    // Find user
    // Case-insensitive, like the login: accounts created before emails were
    // lowercased must be able to reset their password too.
    const user = await prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: 'insensitive' } },
      select: { id: true, email: true, name: true },
    })

    if (!user) {
      // Don't reveal if user exists (security)
      return {
        success: true,
        message:
          'Se o email existir, você receberá instruções para resetar sua senha.',
      }
    }

    // Invalidate any existing tokens
    await prisma.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        used: false,
      },
      data: {
        used: true,
      },
    })

    // Create new token
    const token = generateToken()
    const expiresAt = new Date()
    expiresAt.setHours(expiresAt.getHours() + TOKEN_EXPIRY_HOURS)

    await prisma.passwordResetToken.create({
      data: {
        token: hashToken(token),
        userId: user.id,
        expiresAt,
      },
    })

    return {
      success: true,
      // Raw token goes in the email link only.
      token,
      email: user.email,
      name: user.name,
      message: 'Email de recuperação enviado com sucesso.',
    }
  } catch (error) {
    console.error('[Password Reset] Create token error:', error)
    return {
      success: false,
      message: 'Erro ao processar solicitação.',
    }
  }
}

/**
 * Verify reset token
 */
export async function verifyResetToken(
  token: string
): Promise<VerifyResetTokenResult> {
  try {
    if (!token) {
      return { valid: false, message: 'Token inválido.' }
    }

    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { token: hashToken(token) },
      include: { user: true },
    })

    if (!resetToken) {
      return {
        valid: false,
        message: 'Token inválido.',
      }
    }

    if (resetToken.used) {
      return {
        valid: false,
        message: 'Este link já foi utilizado.',
      }
    }

    if (new Date() > resetToken.expiresAt) {
      return {
        valid: false,
        message: 'Este link expirou. Solicite um novo.',
      }
    }

    return {
      valid: true,
      userId: resetToken.userId,
      email: resetToken.user.email,
    }
  } catch (error) {
    console.error('[Password Reset] Verify token error:', error)
    return {
      valid: false,
      message: 'Erro ao verificar token.',
    }
  }
}

/**
 * Reset password with token. The token is consumed atomically, so the same
 * link can never be used twice, even by concurrent requests.
 */
export async function resetPassword(token: string, newPassword: string) {
  try {
    const verification = await verifyResetToken(token)

    if (!verification.valid) {
      return {
        success: false,
        message: verification.message,
      }
    }

    const hashedPassword = await bcrypt.hash(newPassword, BCRYPT_COST)
    const tokenHash = hashToken(token)

    const changed = await prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          token: tokenHash,
          used: false,
          expiresAt: { gt: new Date() },
        },
        data: { used: true },
      })
      if (consumed.count === 0) return false

      await tx.user.update({
        where: { id: verification.userId },
        // Revokes every session opened before this change.
        data: { password: hashedPassword, passwordChangedAt: new Date() },
      })

      // Any other pending link for this user is now meaningless.
      await tx.passwordResetToken.updateMany({
        where: { userId: verification.userId, used: false },
        data: { used: true },
      })
      return true
    })

    if (!changed) {
      return {
        success: false,
        message: 'Este link já foi utilizado ou expirou.',
      }
    }

    return {
      success: true,
      message: 'Senha alterada com sucesso!',
    }
  } catch (error) {
    console.error('[Password Reset] Reset password error:', error)
    return {
      success: false,
      message: 'Erro ao resetar senha.',
    }
  }
}

/**
 * Clean up expired tokens (run periodically)
 */
export async function cleanupExpiredTokens() {
  try {
    const result = await prisma.passwordResetToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          {
            used: true,
            createdAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
          },
        ],
      },
    })

    console.log(`[Password Reset] Cleaned up ${result.count} expired tokens`)
    return result.count
  } catch (error) {
    console.error('[Password Reset] Cleanup error:', error)
    return 0
  }
}
