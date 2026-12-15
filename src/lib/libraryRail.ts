export interface LibraryRailInput {
  /** Whether the viewport is wide enough (`>= 1024px`, `WIDE`) to dock the Library as a column. */
  wide: boolean
  /** Whether IndexedDB has finished loading the local worlds list. */
  worldsLoaded: boolean
  /** How many local worlds currently exist. */
  worldCount: number
  /** Persisted user preference: `null` until the user explicitly opens or closes the rail. */
  preference: boolean | null
}

/**
 * Whether the docked desktop Library column should be shown on the world selector.
 *
 * - Below desktop width (`!wide`), the Library opens as a modal dialog instead.
 * - Before IndexedDB resolves (`!worldsLoaded`), stay closed so a returning user
 *   who already has worlds never sees the column flash open and collapse.
 * - Once the user has explicitly toggled the column (`preference !== null`),
 *   honour their remembered choice.
 * - Before they have made a choice (`preference === null`), open the column
 *   automatically when the page has no worlds yet so newcomers meet the Library
 *   immediately without hunting for the header button.
 */
export function resolveLibraryRailOpen({
  wide,
  worldsLoaded,
  worldCount,
  preference,
}: LibraryRailInput): boolean {
  if (!wide || !worldsLoaded) return false
  if (preference !== null) return preference
  return worldCount === 0
}
