export interface ProsePassRollup {
  /** Active findings in scenes other than the current one. */
  otherFindings: number
  /** How many other scenes carry at least one active finding. */
  otherScenes: number
  /** Next scene in reading order (wrapping to the top) with a finding, or null if none. */
  nextSceneId: string | null
}

/**
 * Summarise active Prose pass findings outside `currentId`, and pick the next
 * scene in reading order that has something to look at.
 */
export function prosePassRollup(
  sceneOrder: readonly string[],
  countOf: (eventId: string) => number,
  currentId: string | null,
): ProsePassRollup {
  let otherFindings = 0
  let otherScenes = 0
  for (const id of sceneOrder) {
    if (id === currentId) continue
    const n = countOf(id)
    if (n > 0) {
      otherFindings += n
      otherScenes += 1
    }
  }
  if (otherScenes === 0 || sceneOrder.length === 0) {
    return { otherFindings: 0, otherScenes: 0, nextSceneId: null }
  }
  const curIdx = currentId ? sceneOrder.indexOf(currentId) : -1
  const start = curIdx >= 0 ? curIdx + 1 : 0
  for (let step = 0; step < sceneOrder.length; step++) {
    const id = sceneOrder[(start + step) % sceneOrder.length]
    if (id !== currentId && countOf(id) > 0) {
      return { otherFindings, otherScenes, nextSceneId: id }
    }
  }
  return { otherFindings, otherScenes, nextSceneId: null }
}
