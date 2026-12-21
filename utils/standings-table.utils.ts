import { type TeamPositionAPIResponse } from '@/types/api'

/**
 * True when the league has not started: every team on 0 games. The source
 * publishes the next season's table like this (everybody tied in 1st)
 * right after the previous season ends, so positions mean nothing yet.
 */
export const isPreseasonTable = (
  table: Pick<TeamPositionAPIResponse, 'played'>[]
): boolean => table.length > 0 && table.every((team) => team.played === 0)
