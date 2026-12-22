import { updateProfileSchema } from '@/helpers/schemas'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getServerSession } from 'next-auth'
import { NextResponse } from 'next/server'

const PUBLIC_USER_FIELDS = {
  id: true,
  name: true,
  email: true,
  photoUrl: true,
  createdAt: true,
} as const

/**
 * GET /api/user
 * Retrieves the current user's profile
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Não autorizado' },
        { status: 401 }
      )
    }

    // Explicit select: the password hash (and other internal columns) must
    // never leave the server.
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: PUBLIC_USER_FIELDS,
    })

    if (!user) {
      return NextResponse.json(
        { success: false, message: 'Usuário não encontrado' },
        { status: 404 }
      )
    }

    return NextResponse.json(user)
  } catch (error) {
    console.error('Erro ao buscar perfil do usuário:', error)
    return NextResponse.json(
      { success: false, message: 'Erro interno do servidor' },
      { status: 500 }
    )
  }
}

/**
 * PATCH /api/user/profile
 * Updates the current user's profile
 */
export async function PATCH(request: Request) {
  try {
    const session = await getServerSession(authOptions)

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, message: 'Não autorizado' },
        { status: 401 }
      )
    }

    const body = await request.json()

    // Validate input
    const validation = updateProfileSchema.safeParse(body)
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          message: 'Erro de validação',
          errors: validation.error.format(),
        },
        { status: 400 }
      )
    }

    const { name } = validation.data

    // Update user
    const updatedUser = await prisma.user.update({
      where: { id: session.user.id },
      data: {
        name,
      },
      select: PUBLIC_USER_FIELDS,
    })

    return NextResponse.json({
      user: updatedUser,
    })
  } catch (error) {
    console.error('Erro ao atualizar perfil do usuário:', error)
    return NextResponse.json(
      { success: false, message: 'Erro interno do servidor' },
      { status: 500 }
    )
  }
}
