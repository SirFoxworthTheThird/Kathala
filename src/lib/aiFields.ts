import type { CustomFieldDef, FieldLinkKind } from '@/types'

/**
 * A custom field's value as an AI writes it, in the shape `checkValue` takes.
 *
 * An AI names things: a choice by its label ("Fire"), a link by the record's
 * name ("Gandalf"), yes or no as a word. The store holds option ids, record
 * ids and booleans, so each is turned into those here, and anything that
 * cannot be is passed on unchanged for `checkValue` to refuse with its reason.
 */
export function fromAiValue(
  def: Pick<CustomFieldDef, 'type' | 'options' | 'linkKind'>,
  raw: unknown,
  resolveLink?: (kind: FieldLinkKind, name: string) => string | null,
): unknown {
  const fold = (s: string) => s.trim().toLowerCase()
  const option = (label: unknown): unknown => {
    if (typeof label !== 'string') return label
    return (def.options ?? []).find((o) => fold(o.label) === fold(label) || o.id === label)?.id ?? label
  }
  switch (def.type) {
    case 'choice':
      return option(raw)
    case 'choices':
      return Array.isArray(raw) ? raw.map(option) : typeof raw === 'string' ? [option(raw)] : raw
    case 'yesNo':
      if (typeof raw === 'string') {
        if (/^(yes|true|y)$/i.test(raw.trim())) return true
        if (/^(no|false|n)$/i.test(raw.trim())) return false
      }
      return raw
    case 'number':
      if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) return Number(raw)
      return raw
    case 'link':
      if (typeof raw === 'string' && def.linkKind && resolveLink) return resolveLink(def.linkKind, raw) ?? raw
      return raw
    default:
      return raw
  }
}

const TYPE_WORDS: Record<CustomFieldDef['type'], string> = {
  text: 'text (one line)',
  longText: 'text',
  number: 'a number',
  choice: 'one of',
  choices: 'a list of any of',
  yesNo: 'true or false',
  link: 'the name of a',
  date: 'a date, as YYYY-MM-DD',
}

/**
 * The guidance a prompt gives for the world's own custom fields, or '' where it
 * has none: each field by name with what it takes, and how a field over time is
 * written, so the AI fills only fields that exist, in values they accept.
 */
export function fieldsGuidance(
  all: ReadonlyArray<Pick<CustomFieldDef, 'name' | 'type' | 'options' | 'overTime' | 'linkKind'>>,
  opts: { calendar?: boolean } = {},
): string {
  // A world with its own calendar dates in it, not as YYYY-MM-DD: left to the writer.
  const defs = opts.calendar ? all.filter((d) => d.type !== 'date') : all
  if (defs.length === 0) return ''
  const lines = defs.map((d) => {
    const takes = d.type === 'choice' || d.type === 'choices'
      ? `${TYPE_WORDS[d.type]}: ${(d.options ?? []).map((o) => o.label).join(', ')}`
      : d.type === 'link' ? `${TYPE_WORDS.link} ${d.linkKind ?? 'record'}` : TYPE_WORDS[d.type]
    return `  - "${d.name}": ${takes}${d.overTime ? ' — OVER TIME' : ''}`
  })
  const overTime = defs.some((d) => d.overTime)
    ? '\n  A field marked OVER TIME changes during the story: give it as a list of [{ "at": "<scene title>", "value": … }], one entry per scene where it changes.'
    : ''
  return `- "fields" fills this world's own custom fields, by their exact name. Only these exist — leave out any other:\n${lines.join('\n')}${overTime}`
}
