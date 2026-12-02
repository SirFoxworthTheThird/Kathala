import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Minimize2 } from 'lucide-react'
import { setSceneText } from '@/db/hooks/useManuscript'
import { wordCount } from '@/lib/manuscript'
import { focusStats, sessionGoalPercent } from '@/lib/focusSession'
import { plural } from '@/lib/plural'
import { sceneShortcut } from '@/lib/sceneStep'
import { useSaveNow } from '@/lib/saveNow'
import { SprintControl } from '@/features/sprints'
import { useOverlayFocus } from '@/lib/useOverlayFocus'
import {
  findMentionToken, mentionKey, mentionSuggestions,
  type MentionCandidate, type MentionIntent, type MentionSuggestion, type MentionToken,
} from '@/lib/mentionPicker'
import { mentionInsert, punctuate } from '@/lib/mentionInsert'
import { caretPoint } from '@/lib/caretPoint'
import { MentionMenu } from './MentionMenu'

const IS_MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)
const MOD = IS_MAC ? '⌘' : 'Ctrl+'
const ALT = IS_MAC ? '⌥' : 'Alt+'
const SHIFT = IS_MAC ? '⇧' : 'Shift+'

/** The "@" and "@@" picker inside Focus mode, matching Page and scene cards. */
export interface FocusMentions {
  candidates: MentionCandidate[]
  canCreateLocation: boolean
  /** Off-stage characters excluded from `@@` presence suggestions. */
  excludePresent?: ReadonlySet<string>
  onPick: (suggestion: MentionSuggestion, intent: MentionIntent) => void
}

interface FocusModeProps {
  worldId: string
  eventId: string
  /** Scene / event title shown in the slim header. */
  title: string
  /**
   * The scene's header line — `[#The Salt Court @@Teodora Vance]` — shown in the
   * chrome, read-only.
   *
   * Focus mode is handed the prose by definition, so the surface this app calls
   * its best writing surface said nothing at all about who was in the room or
   * where the scene was. Read-only because editing it is the one direction that
   * writes records, and the point of this screen is that nothing here does
   * anything but take words. Empty string for a scene with no cast and no place.
   */
  header: string
  /** The scene's prose when focus mode opens. */
  initialText: string
  onExit: () => void
  /** The scene keys, where the scene has somewhere to go — see `FocusKeys`. */
  keys?: FocusKeys
  /** Mention autocomplete (`@` / `@@`), when the host supplies world candidates. */
  mentions?: FocusMentions
}

/**
 * The scene keys in Focus mode, so the best writing surface in the app is not
 * one scene deep. Stepping and making both land in the other scene *in Focus
 * mode*; the Timeline behind does the going.
 */
export interface FocusKeys {
  /** The next or previous scene. Returns whether there was one. */
  step: (dir: 'next' | 'previous') => boolean
  /** A new scene after this one, or this one split at `at`, titled `title`. Absent where scenes cannot be made. */
  make?: (kind: 'new' | 'split', title: string, at: number) => void
}

const AUTOSAVE_MS = 1000

/**
 * Distraction-free full-screen writing surface for a single scene. Hides the app
 * chrome, keeps the caret line vertically centred (typewriter scrolling), shows a
 * live word + session count and ambient progress toward the daily session goal,
 * and autosaves through setSceneText (so revisions and the writing log still fire).
 * Esc exits.
 */
export function FocusMode({ worldId, eventId, title, header, initialText, onExit, keys, mentions }: FocusModeProps) {
  const [text, setText] = useState(initialText)
  const startWords = useMemo(() => wordCount(initialText), [initialText])
  const stats = focusStats(startWords, wordCount(text))

  const scrollerRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  // A modal: Tab walked out of it into the hidden app under it, and a screen reader read the app as if Focus mode
  // were not over it (UX-2-12). The caret stays where the effect below puts it; closing gives focus back.
  const rootRef = useRef<HTMLDivElement>(null)
  useOverlayFocus(rootRef, true, taRef)
  const mirrorRef = useRef<HTMLDivElement>(null)
  const saveTimer = useRef<number | null>(null)
  const latest = useRef(initialText)
  latest.current = text
  // Hold `onExit` in a ref: hosts pass inline arrows, so an effect depending on
  // `onExit` re-ran on every autosave or mention pick and jumped the caret to the end.
  const onExitRef = useRef(onExit)
  onExitRef.current = onExit

  const [mention, setMention] = useState<MentionToken | null>(null)
  const [highlight, setHighlight] = useState(0)
  const pendingCaret = useRef<number | null>(null)
  const spaceAfterPick = useRef<number | null>(null)

  const matches = mention && mentions
    ? mentionSuggestions(mention.query, mentions.candidates, {
        canCreateLocation: mentions.canCreateLocation,
        ...(mention.intent === 'present' ? { kinds: ['character'] as const, allowCreate: false } : {}),
        ...(mention.intent === 'present' && mentions.excludePresent ? { exclude: mentions.excludePresent } : {}),
      })
    : []
  const showsNotice = !!mention && !!mentions && matches.length === 0 && mention.query.trim() !== ''

  const sessionGoal = Number(localStorage.getItem(`kathala-session-goal-${worldId}`)) || 0

  // Debounced autosave; flush on unmount.
  function scheduleSave(next: string) {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => { setSceneText(worldId, eventId, next) }, AUTOSAVE_MS)
  }
  /*
    Set once the prose has been written for good before a restructuring. A
    split reads the scene's prose from the store and then writes the first half
    back; the flush on the way out writes the whole text. Today the flush starts
    first and the split's write lands after it — a mutant dropping this guard
    passed — so this is not fixing an overwrite seen, it is taking away the one
    ordering it would depend on: nothing is written on the way out that a split
    might have to land after.
  */
  const flushed = useRef(false)
  useEffect(() => () => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    if (!flushed.current) setSceneText(worldId, eventId, latest.current) // flush on exit
  }, [worldId, eventId])
  // A sprint ending, pausing or stopping: what is typed and not saved, saved now (issue #706, D-5).
  useSaveNow(() => {
    if (!saveTimer.current) return
    window.clearTimeout(saveTimer.current)
    saveTimer.current = null
    return setSceneText(worldId, eventId, latest.current)
  })
  async function flushNow() {
    if (saveTimer.current) { window.clearTimeout(saveTimer.current); saveTimer.current = null }
    flushed.current = true
    await setSceneText(worldId, eventId, latest.current)
  }

  function selectMention(suggestion: MentionSuggestion) {
    if (!mention || !mentions) return
    const name = suggestion.type === 'existing' ? suggestion.insert : suggestion.name
    const lineEnd = text.indexOf('\n', mention.end)
    const { insert, caret, autoSpace } = mentionInsert(name, {
      inHeader: false,
      before: text.slice(text.lastIndexOf('\n', mention.start - 1) + 1, mention.start),
      after: text.slice(mention.end, lineEnd < 0 ? text.length : lineEnd),
    })
    const next = text.slice(0, mention.start) + insert + text.slice(mention.end)
    pendingCaret.current = mention.start + caret
    spaceAfterPick.current = autoSpace === null ? null : mention.start + autoSpace
    setText(next)
    scheduleSave(next)
    mentions.onPick(suggestion, mention.intent)
    setMention(null)
  }

  /** A new scene or a split, waiting for its title in the header. */
  const [prompt, setPrompt] = useState<{ kind: 'new' | 'split'; at: number } | null>(null)
  const [promptTitle, setPromptTitle] = useState('')
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const space = spaceAfterPick.current
    if (e.key !== 'Shift') spaceAfterPick.current = null
    const ta = e.currentTarget
    const punctuated = ta.selectionStart === ta.selectionEnd && !e.ctrlKey && !e.metaKey && !e.altKey
      ? punctuate(text, space, ta.selectionStart ?? 0, e.key)
      : null
    if (punctuated) {
      e.preventDefault()
      pendingCaret.current = punctuated.caret
      setText(punctuated.text)
      scheduleSave(punctuated.text)
      return
    }
    const shortcut = keys ? sceneShortcut(e) : null
    if (shortcut && keys) {
      if (shortcut === 'next' || shortcut === 'previous') {
        if (keys.step(shortcut)) { e.preventDefault(); setMention(null) }
        return
      }
      if (!keys.make) return
      e.preventDefault()
      setMention(null)
      setPromptTitle('')
      setPrompt({ kind: shortcut, at: e.currentTarget.selectionStart ?? 0 })
      return
    }
    if (mention && mentions && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const action = mentionKey(e.key, matches, highlight)
      if (action) {
        if (action.kind === 'highlight') { e.preventDefault(); setHighlight(action.index) }
        else if (action.kind === 'select') { e.preventDefault(); selectMention(action.suggestion) }
        else {
          if (!action.passThrough) e.preventDefault()
          if (e.key === 'Escape') e.stopPropagation()
          setMention(null)
        }
        return
      }
    }
  }
  async function commitPrompt() {
    const p = prompt
    const t = promptTitle.trim()
    if (!p || !t || !keys?.make) return
    setPrompt(null)
    await flushNow()
    keys.make(p.kind, t, p.at)
    // The scene made opens in Focus mode itself; this one steps aside.
    onExit()
  }
  function cancelPrompt() {
    const at = prompt?.at ?? 0
    setPrompt(null)
    const ta = taRef.current
    if (ta) { ta.focus(); ta.setSelectionRange(at, at) }
  }

  // Esc exits (an open mention menu stops propagation on its first Esc); lock body scroll while open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onExitRef.current() }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    /*
      Caret to the end, not index 0. A programmatic `focus()` on a textarea that
      already has content leaves the caret at the start, so the first thing a
      writer typed in Focus mode was prepended to their own draft — measured at
      `selectionStart 0` against a 1,602-character scene. You enter Focus mode
      to carry on writing, so the caret belongs where the writing stopped.
    */
    const ta = taRef.current
    if (ta) {
      ta.focus()
      const end = ta.value.length
      ta.setSelectionRange(end, end)
    }
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [])

  // Typewriter scroll: keep the caret line centred in the scroller.
  function centreCaret() {
    const ta = taRef.current, scroller = scrollerRef.current, mirror = mirrorRef.current
    if (!ta || !scroller || !mirror) return
    const caret = ta.selectionStart
    mirror.textContent = text.slice(0, caret)
    const marker = document.createElement('span')
    marker.textContent = '​'
    mirror.appendChild(marker)
    const caretY = marker.offsetTop
    mirror.removeChild(marker)
    // Mirror sits at the same offset as the textarea inside the scroller.
    const target = ta.offsetTop + caretY - scroller.clientHeight / 2
    scroller.scrollTo({ top: Math.max(0, target), behavior: 'auto' })
  }

  // Auto-grow the textarea so the scroller (not the textarea) owns scrolling.
  useLayoutEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${ta.scrollHeight}px`
    if (pendingCaret.current != null) {
      ta.setSelectionRange(pendingCaret.current, pendingCaret.current)
      pendingCaret.current = null
    }
    centreCaret()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const next = e.target.value
    const caret = e.target.selectionStart ?? next.length
    setText(next)
    scheduleSave(next)
    if (mentions) {
      setMention(findMentionToken(next, caret, mentions.candidates))
      setHighlight(0)
    }
  }

  const goalPct = sessionGoalPercent(stats.added, sessionGoal)

  return createPortal(
    <div ref={rootRef} data-focus-mode role="dialog" aria-modal="true" aria-label="Focus mode" className="fixed inset-0 z-[4000] flex flex-col bg-[hsl(var(--background))]">
      {/* Slim header */}
      <div className="flex shrink-0 items-center gap-3 px-4 py-2 text-xs text-[hsl(var(--muted-foreground))]">
        <span className="truncate">{title || 'Untitled scene'}</span>
        <span className="ml-auto tabular-nums">
          {plural(stats.current, 'word')}
          {stats.sessionDelta !== 0 && (
            <span className={stats.sessionDelta > 0 ? 'text-emerald-400' : 'text-[hsl(var(--muted-foreground))]'}>
              {' '}({stats.sessionDelta > 0 ? '+' : ''}{stats.sessionDelta.toLocaleString()} this session)
            </span>
          )}
        </span>
        {keys && (
          <span className="hidden md:inline">
            {MOD}{ALT}↓ ↑ scenes{keys.make && <> · {MOD}Enter new · {MOD}{SHIFT}Enter split</>}
          </span>
        )}
        <SprintControl worldId={worldId} />
        <span className="hidden sm:inline">Esc to exit</span>
        <button
          onClick={onExit}
          aria-label="Exit focus mode"
          title="Exit focus mode (Esc)"
          className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {/*
        Set apart from the prose rather than sitting at the top of it, which is
        the one thing the draft box cannot do: there, header and prose share a
        textarea and therefore one text style, and nothing distinguishes the
        line. Here it is plainly chrome.

        The label is a prefix rather than an `aria-label`, which would replace
        the line with a description of it and take the names off the screen for
        anybody listening.
      */}
      {header && (
        <p className="shrink-0 px-4 pb-2 text-xs text-[hsl(var(--muted-foreground))]">
          <span className="sr-only">Where and who: </span>
          {header}
        </p>
      )}

      {/* Writing surface */}
      <div ref={scrollerRef} className="relative flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-6" style={{ paddingTop: '42vh', paddingBottom: '42vh' }}>
          {prompt && (
            <div className="mb-6 flex flex-col gap-1">
              <input
                autoFocus
                aria-label="Title for the new scene"
                placeholder={prompt.kind === 'split' ? 'Title for the scene from here on' : 'Title for the new scene'}
                value={promptTitle}
                onChange={(e) => setPromptTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); void commitPrompt() }
                  else if (e.key === 'Escape') {
                    // Only the prompt: the window's Escape would leave Focus mode.
                    e.preventDefault(); e.stopPropagation(); cancelPrompt()
                  }
                }}
                className="w-full border-b border-[hsl(var(--ring))] bg-transparent py-1 text-base text-[hsl(var(--foreground))] outline-none"
              />
              <p className="text-xs text-[hsl(var(--muted-foreground))]">
                {prompt.kind === 'split'
                  ? 'The prose after the caret becomes this scene · Enter to split · Escape to go back'
                  : 'Enter to make it and write in it · Escape to go back'}
              </p>
            </div>
          )}
          <textarea
            ref={taRef}
            value={text}
            onKeyDown={handleKeyDown}
            onChange={handleChange}
            onBlur={() => setMention(null)}
            onClick={() => { setMention(null); centreCaret() }}
            onKeyUp={centreCaret}
            placeholder="Write…"
            spellCheck
            className="w-full resize-none overflow-hidden bg-transparent text-lg leading-loose text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground)/0.5)] focus:outline-none"
            style={{ fontFamily: 'var(--font-prose)' }}
          />
          {mention && mentions && (
            <MentionMenu
              matches={matches}
              highlight={highlight}
              onHighlight={setHighlight}
              onSelect={selectMention}
              nobody={showsNotice ? mention.query.trim() : null}
              caret={() => (taRef.current ? caretPoint(taRef.current) : null)}
              placeKey={`${mention.start}:${mention.end}:${text}`}
            />
          )}
        </div>
        {/* Hidden mirror for caret measurement (matches the textarea's box). */}
        <div
          ref={mirrorRef}
          aria-hidden="true"
          className="pointer-events-none invisible absolute left-1/2 top-0 w-full max-w-2xl -translate-x-1/2 whitespace-pre-wrap break-words px-6 text-lg leading-loose"
          style={{ fontFamily: 'var(--font-prose)', paddingTop: '42vh' }}
        />
      </div>

      {/* Ambient session-goal progress */}
      {sessionGoal > 0 && (
        <div className="shrink-0" title={`${stats.added} of ${sessionGoal} words toward today's goal`}>
          <div className="h-1 w-full bg-[hsl(var(--muted))]">
            <div className="h-full bg-emerald-500 transition-[width]" style={{ width: `${goalPct}%` }} />
          </div>
        </div>
      )}

      {/* Exit affordance for touch */}
      <button
        onClick={onExit}
        aria-label="Exit focus mode"
        className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-full border border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] shadow-lg hover:text-[hsl(var(--foreground))] sm:hidden"
      >
        <Minimize2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>,
    document.body
  )
}
