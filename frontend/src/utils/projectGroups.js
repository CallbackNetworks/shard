/**
 * Whose a project is, as one name (ADR-0094).
 *
 * The nearest thing that contains it, or, when nothing does, the identity that `owns` it.
 * Those are two different relations on purpose (ADR-0078) and this is the one place that
 * decides which of them names the project, so it can never appear under two. A goal
 * contains the work it keeps score from (ADR-0041) and is nobody's owner.
 */
export function ownerOf(entry) {
  for (const trail of entry?.trails || []) {
    const nearest = trail[trail.length - 1]
    if (nearest && nearest.type !== 'goal') return nearest
  }
  return entry?.owners?.[0] || null
}
