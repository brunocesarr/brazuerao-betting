import { GroupForbiddenError } from '@/lib/group-roles'
import { SeasonClosedError } from '@/lib/season'
import {
  SpecialPickAuditError,
  SpecialPickDeadlineError,
  SpecialPickNotFoundError,
  SpecialRuleDisabledError,
} from '@/repositories/special-pick.repository'
import { NextResponse } from 'next/server'

/** Maps domain errors to HTTP responses; null means "unexpected". */
export const specialPickErrorResponse = (error: unknown) => {
  if (error instanceof GroupForbiddenError) {
    return NextResponse.json(
      { error: 'Você não tem permissão para esta ação neste grupo' },
      { status: 403 }
    )
  }
  if (error instanceof SpecialRuleDisabledError) {
    return NextResponse.json(
      { error: 'Esta regra extra não está ativa neste grupo e temporada' },
      { status: 409 }
    )
  }
  if (error instanceof SpecialPickDeadlineError) {
    return NextResponse.json(
      { error: 'O prazo de apostas deste grupo foi encerrado' },
      { status: 409 }
    )
  }
  if (error instanceof SeasonClosedError) {
    return NextResponse.json(
      { error: 'A temporada está encerrada para apostas' },
      { status: 409 }
    )
  }
  if (error instanceof SpecialPickNotFoundError) {
    return NextResponse.json(
      { error: 'Aposta extra não encontrada' },
      { status: 404 }
    )
  }
  if (error instanceof SpecialPickAuditError) {
    return NextResponse.json({ error: error.message }, { status: 409 })
  }
  return null
}
