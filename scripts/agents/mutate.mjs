#!/usr/bin/env node
/*
  Run mutants, one at a time, each against only its own tests.

    node scripts/agents/mutate.mjs <mutants.json> [--root <dir>] [--only a,b] [--kind unit|e2e] [--log <file.jsonl>]

  For each mutant: apply its edits, gate on `tsc -b` and eslint of the file,
  confirm the edit landed, run its tests, then put the file back — always, in
  a `finally`, so no mutant outlives its run. At the end the touched files are
  checked against git: a live mutant in the tree is an error.

  Run it in a git worktree, not the checkout you are working in, and never
  while a browser suite is reading the same tree (CLAUDE.md, "Nothing the suite
  reads may change while it runs"). The format and the verdicts are in
  `.agents/skills/validate-pr/SKILL.md`.
*/
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { applyEdits, dirtyTargets, landed, readMutants, verdict } from './mutation.mjs'

function args(argv) {
  const out = { file: null, root: process.cwd(), only: null, kind: null, log: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--root') out.root = path.resolve(argv[++i])
    else if (a === '--only') out.only = new Set(argv[++i].split(','))
    else if (a === '--kind') out.kind = argv[++i]
    else if (a === '--log') out.log = path.resolve(argv[++i])
    else if (!out.file) out.file = path.resolve(a)
    else throw new Error(`Unexpected argument: ${a}`)
  }
  if (!out.file) throw new Error('Usage: node scripts/agents/mutate.mjs <mutants.json> [--root <dir>] [--only a,b] [--kind unit|e2e] [--log <file.jsonl>]')
  return out
}

function sh(cmd, cwd, timeoutMs) {
  const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, env: process.env })
  return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` }
}

const quote = (s) => JSON.stringify(s)

function runOne(m, root) {
  const target = path.join(root, m.file)
  const original = readFileSync(target, 'utf8')
  const applied = applyEdits(original, m.edits)
  if (!applied.ok) return { verdict: 'NO-TARGET', detail: applied.error }
  writeFileSync(target, applied.out)
  try {
    const gate = sh(`npx tsc -b && npx eslint ${quote(m.file)}`, root, 15 * 60_000)
    const isIn = landed(readFileSync(target, 'utf8'), m.edits)
    let test = { code: null, out: '' }
    if (gate.code === 0 && isIn) {
      test = m.kind === 'unit'
        ? sh(`npx vitest run ${m.tests.map(quote).join(' ')}`, root, 15 * 60_000)
        : sh(`npx playwright test ${m.tests.map(quote).join(' ')}${m.grep ? ` -g ${quote(m.grep)}` : ''} --trace off --retries=0 --reporter=line --workers=4`, root, 30 * 60_000)
    }
    const v = verdict({ kind: m.kind, applied: true, gateOk: gate.code === 0, landed: isIn, testExit: test.code, testOutput: test.out })
    const detail = v === 'BUILD-FAIL' ? (gate.code !== 0 ? gate.out : test.out).slice(-1500) : test.out.slice(-1500)
    return { verdict: v, detail }
  } finally {
    writeFileSync(target, original)
  }
}

function main() {
  const opts = args(process.argv.slice(2))
  const all = readMutants(JSON.parse(readFileSync(opts.file, 'utf8')))
  const todo = all.filter((m) => (!opts.only || opts.only.has(m.name)) && (!opts.kind || m.kind === opts.kind))
  const files = [...new Set(todo.map((m) => m.file))]
  const before = dirtyTargets(sh(`git status --porcelain -- ${files.map(quote).join(' ')}`, opts.root, 60_000).out)
  if (before.length) {
    console.error(`A file to mutate is not as git has it — a run killed part-way leaves its mutant behind:\n  ${before.join('\n  ')}\nCommit or restore it (git checkout -- <file>) first.`)
    process.exit(1)
  }
  const touched = new Set()
  const tally = {}
  for (const m of todo) {
    const started = Date.now()
    touched.add(m.file)
    const r = runOne(m, opts.root)
    const secs = Math.round((Date.now() - started) / 1000)
    tally[r.verdict] = (tally[r.verdict] ?? 0) + 1
    console.log(`${m.name.padEnd(32)} ${r.verdict.padEnd(10)} ${secs}s`)
    if (r.verdict === 'NO-TARGET' || r.verdict === 'BUILD-FAIL') console.log(`  ${r.detail.split('\n').slice(-6).join('\n  ')}`)
    if (opts.log) appendFileSync(opts.log, `${JSON.stringify({ name: m.name, verdict: r.verdict, secs, detail: r.detail })}\n`)
  }
  console.log(`\n${Object.entries(tally).map(([k, n]) => `${n} ${k}`).join(', ') || 'no mutants run'}`)
  const dirty = sh(`git status --porcelain -- ${[...touched].map(quote).join(' ')}`, opts.root, 60_000).out.trim()
  if (dirty) {
    console.error(`\nA file a mutant touched is not as git has it:\n${dirty}`)
    process.exit(1)
  }
}

main()
