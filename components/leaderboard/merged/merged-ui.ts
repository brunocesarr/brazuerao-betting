/**
 * Identity color of each group in the merged ranking, by its order in the
 * selection (fixed order, never cycled: at most MAX_MERGED_GROUPS groups).
 * Always shown next to the group's name, never as the only cue.
 */
export const GROUP_DOT_CLASSES = [
  'bg-sky-400',
  'bg-amber-400',
  'bg-fuchsia-400',
  'bg-emerald-400',
  'bg-rose-400',
  'bg-violet-400',
  'bg-lime-400',
  'bg-orange-400',
  'bg-cyan-400',
  'bg-pink-400',
] as const

export const groupDotClass = (index: number) =>
  GROUP_DOT_CLASSES[index] ?? 'bg-gray-400'

/** Query string of the merged page (the view lives only in the URL). */
export const mergedHref = ({
  groups,
  season,
  rules,
}: {
  groups: string[]
  season?: number | null
  rules?: string | null
}) => {
  const params = new URLSearchParams()
  if (groups.length > 0) params.set('groups', groups.join(','))
  if (season) params.set('season', String(season))
  if (rules && rules !== 'own') params.set('rules', rules)
  const query = params.toString()
  return query ? `/leaderboard/merged?${query}` : '/leaderboard/merged'
}
