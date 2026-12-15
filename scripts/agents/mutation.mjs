/*
  The pure half of the mutation runner (`mutate.mjs`): applying a mutant's
  edits to a file's text, and reading what a run means. Kept apart from the
  half that touches the disk and spawns processes, so it can be tested without
  either (`mutation.test.mjs`).

  Why a mutant needs this much care is in CLAUDE.md, under "A mutation run that
  fails to build proves nothing, and it fails in the shape of success".
*/

/**
 * @typedef {{ old: string, new: string, all?: boolean }} Edit
 * @typedef {{ name: string, file: string, edits: Edit[], kind: 'unit' | 'e2e', tests: string[], grep?: string }} Mutant
 */

/**
 * Apply `edits` to `source`, in order. Each `old` must occur exactly once in
 * the text as it stands after the edits before it — a target that has drifted
 * would otherwise change nothing, and the run would read as a surviving mutant.
 * `all: true` replaces every occurrence, and still needs at least one.
 *
 * @param {string} source
 * @param {Edit[]} edits
 * @returns {{ ok: true, out: string } | { ok: false, error: string }}
 */
export function applyEdits(source, edits) {
  let out = source
  for (const [i, edit] of edits.entries()) {
    if (!edit.old) return { ok: false, error: `edit ${i + 1}: empty target` }
    const count = out.split(edit.old).length - 1
    if (count === 0) return { ok: false, error: `edit ${i + 1}: target not found: ${JSON.stringify(edit.old.slice(0, 60))}` }
    if (count > 1 && !edit.all) return { ok: false, error: `edit ${i + 1}: target found ${count} times; pass "all": true or widen it` }
    out = edit.all ? out.split(edit.old).join(edit.new) : out.replace(edit.old, () => edit.new)
  }
  if (out === source) return { ok: false, error: 'the edits change nothing' }
  return { ok: true, out }
}

/**
 * Whether the mutation is really in the file: the first non-blank line of each
 * edit's replacement. An edit that only deletes has nothing to look for.
 *
 * @param {string} text
 * @param {Edit[]} edits
 */
export function landed(text, edits) {
  return edits.every((edit) => {
    const line = edit.new.split('\n').map((l) => l.trim()).find(Boolean)
    return line === undefined || text.includes(line)
  })
}

/**
 * What a run means.
 *
 * - `NO-TARGET`: the edits could not be applied, or did not land. Proves nothing.
 * - `BUILD-FAIL`: the gate (type check and lint) failed, or, for a browser run,
 *   Playwright's web server could not start. The tests never ran, so this
 *   proves nothing either. Only Playwright's own `Error:` line counts: a unit
 *   test's failure can quote the words — one failing on `CLAUDE.md` printed
 *   the paragraph that warns about them, and was read as a build failure.
 * - `KILLED`: the tests failed with the mutant in place. The tests guard it.
 * - `SURVIVED`: the tests passed with the mutant in place. Nothing guards it.
 *
 * @param {{ kind: 'unit' | 'e2e', applied: boolean, gateOk: boolean, landed: boolean, testExit: number | null, testOutput: string }} run
 * @returns {'NO-TARGET' | 'BUILD-FAIL' | 'KILLED' | 'SURVIVED'}
 */
export function verdict(run) {
  if (!run.applied || !run.landed) return 'NO-TARGET'
  if (!run.gateOk) return 'BUILD-FAIL'
  if (run.kind === 'e2e' && /Error: Process from config\.webServer was not able to start/.test(run.testOutput)) return 'BUILD-FAIL'
  return run.testExit === 0 ? 'SURVIVED' : 'KILLED'
}

/**
 * Read and check a mutants file: a JSON array of mutants, each named once.
 *
 * @param {unknown} data
 * @returns {Mutant[]}
 */
export function readMutants(data) {
  if (!Array.isArray(data)) throw new Error('A mutants file is a JSON array of mutants.')
  const names = new Set()
  return data.map((m, i) => {
    const where = `mutant ${i + 1}`
    if (!m || typeof m !== 'object') throw new Error(`${where} is not an object`)
    if (typeof m.name !== 'string' || !m.name) throw new Error(`${where} has no name`)
    if (names.has(m.name)) throw new Error(`${where}: the name "${m.name}" is used twice`)
    names.add(m.name)
    if (typeof m.file !== 'string' || !m.file) throw new Error(`${m.name}: no file`)
    if (!Array.isArray(m.edits) || m.edits.length === 0) throw new Error(`${m.name}: no edits`)
    for (const e of m.edits) {
      if (typeof e?.old !== 'string' || typeof e?.new !== 'string') throw new Error(`${m.name}: each edit needs "old" and "new" strings`)
    }
    if (m.kind !== 'unit' && m.kind !== 'e2e') throw new Error(`${m.name}: kind is "unit" or "e2e"`)
    if (!Array.isArray(m.tests) || m.tests.length === 0) throw new Error(`${m.name}: name the tests that should kill it`)
    return /** @type {Mutant} */ (m)
  })
}

/**
 * The files a run would mutate that already differ from git, from
 * `git status --porcelain -- <files>`: refused before the first mutant.
 *
 * A run restores each file in a `finally`, which a run killed outright —
 * a session restart, a SIGKILL — never reaches, so it leaves its mutant in the
 * file. The next run reads that mutant as the original and restores it after
 * every mutant, so the tree keeps it; it happened in the #795 review. A file
 * with changes of its own is refused for the same reason: the run could not
 * tell them from a mutant.
 *
 * @param {string} porcelain
 * @returns {string[]} the paths that are not as git has them
 */
export function dirtyTargets(porcelain) {
  return porcelain.split('\n').map((l) => l.trimEnd()).filter(Boolean).map((l) => l.slice(3))
}

