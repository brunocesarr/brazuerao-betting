import { type Modifier } from '@dnd-kit/core'

/** Sortable lists only move up and down. Shared by /betting and the simulator. */
export const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
})
