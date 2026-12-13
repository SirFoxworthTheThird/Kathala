import { describe, it, expect } from 'vitest'

/*
  The shared agent workflow (AGENTS.md) holds together.

  Three agents read the same workflow from different places: Codex and
  Antigravity read `AGENTS.md` and `.agents/skills/`, Claude Code reads
  `CLAUDE.md` and `.claude/skills/`. A skill's text lives once, in
  `.agents/skills/`, and Claude's copy is a pointer to it — so the failure this
  guards against is the quiet one, where a skill is added or renamed on one side
  and one of the agents simply never sees it.

  Read through `import.meta.glob`, as `docLinks.test.ts` does, so `tsc -b` needs
  no node types. A dot-folder is matched only when the pattern names it.
*/

const raw = (files: Record<string, unknown>) => files as Record<string, string>
const shared = raw(import.meta.glob('../../../.agents/skills/*/SKILL.md', { eager: true, query: '?raw', import: 'default' }))
const claude = raw(import.meta.glob('../../../.claude/skills/*/SKILL.md', { eager: true, query: '?raw', import: 'default' }))
const lessons = raw(import.meta.glob('../../../docs/solutions/*.md', { eager: true, query: '?raw', import: 'default' }))
const top = raw(import.meta.glob('../../../{AGENTS.md,CLAUDE.md,.github/PULL_REQUEST_TEMPLATE.md}', { eager: true, query: '?raw', import: 'default' }))

const REPO = '../../../'
const rel = (p: string) => (p.startsWith(REPO) ? p.slice(REPO.length) : p)
const folderOf = (p: string) => rel(p).split('/').slice(-2, -1)[0]

/** The `key: value` lines of a file's front matter. */
function frontMatter(text: string): Record<string, string> {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) return {}
  return Object.fromEntries(m[1].split('\n').map((line) => {
    const at = line.indexOf(':')
    return [line.slice(0, at).trim(), line.slice(at + 1).trim()]
  }))
}

const repoFiles = new Set([
  ...Object.keys(import.meta.glob('../../../{docs,scripts,src,e2e}/**/*', { eager: false })),
  ...Object.keys(import.meta.glob('../../../{.agents,.claude,.github}/**/*', { eager: false })),
  ...Object.keys(import.meta.glob('../../../*', { eager: false })),
].map(rel))

function resolve(fromDoc: string, target: string): string {
  const out: string[] = []
  for (const part of `${rel(fromDoc).split('/').slice(0, -1).join('/')}/${target}`.split('/')) {
    if (part === '.' || part === '') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

describe('the shared agent workflow', () => {
  it('has skills, a pointer for each, and the files that name them', () => {
    // Without this every rule below passes on an empty glob.
    expect(Object.keys(shared).length).toBeGreaterThanOrEqual(3)
    expect(Object.keys(lessons).length).toBeGreaterThanOrEqual(2)
    expect(Object.keys(top).map(rel).sort()).toEqual(['.github/PULL_REQUEST_TEMPLATE.md', 'AGENTS.md', 'CLAUDE.md'])
  })

  it('names each skill after its folder and says when to use it', () => {
    for (const [path, text] of Object.entries(shared)) {
      const fm = frontMatter(text)
      expect(fm.name, `${rel(path)} names itself`).toBe(folderOf(path))
      expect(fm.description?.length ?? 0, `${rel(path)} says when to use it`).toBeGreaterThan(80)
    }
  })

  it('gives Claude Code a pointer to every shared skill, and no other', () => {
    const names = (files: Record<string, string>) => Object.keys(files).map(folderOf).sort()
    expect(names(claude)).toEqual(names(shared))
    for (const [path, text] of Object.entries(claude)) {
      const name = folderOf(path)
      const own = Object.entries(shared).find(([p]) => folderOf(p) === name)![1]
      // The same name and description, so Claude chooses the skill when the others would.
      expect(frontMatter(text), `${rel(path)} matches the shared skill`).toEqual(frontMatter(own))
      // A pointer, not a copy: a second copy of the text is the one that goes stale.
      expect(text, `${rel(path)} points at the shared text`).toContain(`.agents/skills/${name}/SKILL.md`)
      expect(text.length, `${rel(path)} is a pointer, not a copy`).toBeLessThan(own.length / 2)
    }
  })

  it('lists every skill in AGENTS.md, which sends every agent to CLAUDE.md', () => {
    const agents = Object.entries(top).find(([p]) => rel(p) === 'AGENTS.md')![1]
    expect(agents).toContain('](CLAUDE.md)')
    for (const path of Object.keys(shared)) {
      expect(agents, `AGENTS.md lists ${folderOf(path)}`).toContain(`.agents/skills/${folderOf(path)}/SKILL.md`)
    }
    const claudeMd = Object.entries(top).find(([p]) => rel(p) === 'CLAUDE.md')![1]
    expect(claudeMd).toContain('AGENTS.md')
  })

  it('indexes every lesson, and gives each its title, tags and where it was learned', () => {
    const index = Object.entries(lessons).find(([p]) => rel(p) === 'docs/solutions/README.md')?.[1] ?? ''
    expect(index.length).toBeGreaterThan(0)
    for (const [path, text] of Object.entries(lessons)) {
      const file = rel(path).split('/').pop()!
      if (file === 'README.md') continue
      expect(index, `the index lists ${file}`).toContain(`](${file})`)
      const fm = frontMatter(text)
      expect(fm.title, `${file} has a title`).toBeTruthy()
      expect(fm.tags, `${file} has tags`).toMatch(/^\[.+\]$/)
      expect(fm['learned-in'], `${file} says where it was learned`).toBeTruthy()
    }
  })

  it('never points at a file that is not here', () => {
    const dead: string[] = []
    let checked = 0
    for (const [path, text] of Object.entries({ ...shared, ...claude, ...lessons, ...top })) {
      for (const [, target] of text.matchAll(/\]\(([^)\s]+)/g)) {
        if (/^(https?:|mailto:|#)/.test(target)) continue
        checked += 1
        const resolved = resolve(path, target.split('#')[0]).replace(/\/$/, '')
        const isFolder = [...repoFiles].some((f) => f.startsWith(`${resolved}/`))
        if (!repoFiles.has(resolved) && !isFolder) dead.push(`${rel(path)} → ${target}`)
      }
    }
    expect(checked).toBeGreaterThan(15)
    expect(dead, `these name a file the repository does not have:\n${dead.join('\n')}`).toEqual([])
  })
})
