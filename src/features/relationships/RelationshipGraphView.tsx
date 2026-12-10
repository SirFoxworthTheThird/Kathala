import { QUIET_DANGER } from '@/components/quietDanger'
import { useState, useEffect, useRef, useMemo } from 'react'
import { BlockingReason } from '@/components/BlockingReason'
import { useParams } from 'react-router-dom'
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Panel,
  ConnectionMode,
  type NodeTypes,
  type EdgeTypes,
  Handle,
  Position,
  BaseEdge,
  EdgeLabelRenderer,
  getStraightPath,
  useNodesState,
  useEdgesState,
  useStore,
  useReactFlow,
  useNodesInitialized,
  getNodesBounds,
} from 'reactflow'
import { fitBelow } from '@/lib/graphFit'
import 'reactflow/dist/style.css'
import { X, Trash2, Network, Plus, Check, Shield, Sparkles, LayoutGrid, Focus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useCharacters } from '@/db/hooks/useCharacters'
import { useRelationships, createRelationship, deleteRelationship, updateRelationship } from '@/db/hooks/useRelationships'
import { useBestRelationshipSnapshots, useWorldRelationshipSnapshots, upsertRelationshipSnapshot } from '@/db/hooks/useRelationshipSnapshots'
import { computeRelationshipTimeline } from '@/lib/relationshipTimeline'
import { useWorldChapters, useWorldEvents } from '@/db/hooks/useTimeline'
import { useActiveEventId } from '@/store'
import { PortraitImage } from '@/components/PortraitImage'
import { charColor } from '@/lib/characterColor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { GenerateRelationshipsDialog } from './GenerateRelationshipsDialog'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { EmptyState } from '@/components/EmptyState'
import { ScreenMiniPreview } from '@/components/ScreenMiniPreview'
import { useFactions, useFactionMemberships } from '@/db/hooks/useFactions'
import { cn } from '@/lib/utils'
import type { Character, Relationship, RelationshipSentiment, RelationshipStrength, RelationshipSnapshot } from '@/types'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { layoutRelationshipGraph, neighbourhood } from './graphLayout'
import { RelationsViewTabs } from '@/components/RelationsViewTabs'
import { bookPosition } from '@/lib/bookOrder'

// ─── Custom Node ────────────────────────────────────────────────────────────

// Invisible connection strips hugging each edge of a character card. Together
// they let a drag start or end anywhere along the card's border (in any
// direction, thanks to ConnectionMode.Loose), while the centre stays free to
// drag the node itself.
const CONNECT_EDGE_BASE: React.CSSProperties = {
  background: 'transparent', border: 'none', borderRadius: 0, transform: 'none', minWidth: 0, minHeight: 0,
}
const CONNECT_EDGE_STYLE: Record<'left' | 'right' | 'top' | 'bottom', React.CSSProperties> = {
  left:   { ...CONNECT_EDGE_BASE, top: 0, left: 0, width: 10, height: '100%' },
  right:  { ...CONNECT_EDGE_BASE, top: 0, right: 0, left: 'auto', width: 10, height: '100%' },
  top:    { ...CONNECT_EDGE_BASE, top: 0, left: 0, width: '100%', height: 10 },
  bottom: { ...CONNECT_EDGE_BASE, bottom: 0, top: 'auto', left: 0, width: '100%', height: 10 },
}

function CharacterNode({ data }: { data: { name: string; portraitImageId: string | null; factionColor?: string | null; factionName?: string | null } }) {
  return (
    <div
      className="relative flex flex-col items-center gap-1 rounded-lg border-2 bg-[hsl(var(--card))] px-3 py-2 shadow-lg min-w-20 overflow-hidden"
      style={{ borderColor: data.factionColor ?? 'hsl(var(--border))' }}
    >
      {/* Perimeter connection zones — drag from any edge of one character to
          any edge of another to link them (undirected). The centre stays free
          for dragging the node to rearrange the graph. */}
      <Handle id="l" type="source" position={Position.Left}   style={CONNECT_EDGE_STYLE.left} />
      <Handle id="r" type="source" position={Position.Right}  style={CONNECT_EDGE_STYLE.right} />
      <Handle id="t" type="source" position={Position.Top}    style={CONNECT_EDGE_STYLE.top} />
      <Handle id="b" type="source" position={Position.Bottom} style={CONNECT_EDGE_STYLE.bottom} />
      <PortraitImage
        imageId={data.portraitImageId}
        alt={data.name}
        className="pointer-events-none h-10 w-10 rounded-full object-cover"
        fallbackClassName="h-10 w-10 rounded-full"
      />
      <span className="pointer-events-none text-xs font-medium text-[hsl(var(--foreground))] max-w-24 text-center leading-tight">
        {data.name}
      </span>
      {data.factionColor && data.factionName && (
        <span className="pointer-events-none text-[9px] font-semibold px-1.5 py-0.5 rounded-full" style={{ background: data.factionColor + '33', color: 'hsl(var(--foreground))', boxShadow: `inset 0 0 0 1px ${data.factionColor}` }}>
          {data.factionName}
        </span>
      )}
    </div>
  )
}

// ─── Custom Edge ────────────────────────────────────────────────────────────

/* The theme's, not fixed: on Paper's cream the 400s were 1.8:1 (UX-3-6). */
const SENTIMENT_COLORS: Record<RelationshipSentiment, string> = {
  positive: 'hsl(var(--rel-positive))',
  neutral: 'hsl(var(--rel-neutral))',
  negative: 'hsl(var(--rel-negative))',
  complex: 'hsl(var(--rel-complex))',
}

/**
 * Below this zoom the labels are too small to read anyway, and on a large cast
 * they pile into an unreadable mat that hides the graph underneath. The lines
 * and their colours stay; clicking one still opens the relationship.
 */
const LABEL_MIN_ZOOM = 0.55

function RelationshipEdge({
  id, source, target, sourceX, sourceY, targetX, targetY, data, markerEnd,
}: {
  id: string
  source: string; target: string
  sourceX: number; sourceY: number; targetX: number; targetY: number
  data?: { label: string; sentiment: RelationshipSentiment; isInherited: boolean; onSelect: (id: string) => void }
  markerEnd?: string
}) {
  const zoom = useStore((s) => s.transform[2])
  const sourceNode = useStore((s) => s.nodeInternals.get(source))
  const targetNode = useStore((s) => s.nodeInternals.get(target))
  let sx = sourceX
  let sy = sourceY
  let tx = targetX
  let ty = targetY
  if (sourceNode && targetNode) {
    const aw = sourceNode.width ?? 120
    const ah = sourceNode.height ?? 90
    const bw = targetNode.width ?? 120
    const bh = targetNode.height ?? 90
    const posA = sourceNode.positionAbsolute ?? sourceNode.position
    const posB = targetNode.positionAbsolute ?? targetNode.position
    const ax = posA.x + aw / 2
    const ay = posA.y + ah / 2
    const bx = posB.x + bw / 2
    const by = posB.y + bh / 2
    const dx = bx - ax
    const dy = by - ay
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
      // Connect facing card borders so edges do not cut across cards and midpoint labels sit in the open gap.
      const tA = Math.min(Math.abs(dx) > 0.01 ? (aw / 2) / Math.abs(dx) : Infinity, Math.abs(dy) > 0.01 ? (ah / 2) / Math.abs(dy) : Infinity)
      const tB = Math.min(Math.abs(dx) > 0.01 ? (bw / 2) / Math.abs(dx) : Infinity, Math.abs(dy) > 0.01 ? (bh / 2) / Math.abs(dy) : Infinity)
      if (tA + tB < 1) {
        sx = ax + dx * tA
        sy = ay + dy * tA
        tx = bx - dx * tB
        ty = by - dy * tB
      }
    }
  }
  const [edgePath, labelX, labelY] = getStraightPath({ sourceX: sx, sourceY: sy, targetX: tx, targetY: ty })
  const color = SENTIMENT_COLORS[data!.sentiment] ?? SENTIMENT_COLORS.neutral
  // Inherited edges are dashed to signal "carrying forward from a previous chapter"
  const strokeDasharray = data!.isInherited ? '6 3' : undefined

  return (
    <>
      <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} style={{ stroke: color, strokeWidth: 2, strokeDasharray }} />
      {zoom >= LABEL_MIN_ZOOM && (
        <EdgeLabelRenderer>
          <button
            data-edge-label={id}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`, pointerEvents: 'all' }}
            className="absolute cursor-pointer rounded border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-1.5 py-0.5 text-xs hover:bg-[hsl(var(--accent))] nodrag nopan"
            onClick={() => data!.onSelect(id)}
          >
            {data!.label}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

/** Says why the labels are gone. Must live inside ReactFlow to read its zoom. */
function ZoomHint({ edgeCount }: { edgeCount: number }) {
  const zoom = useStore((s) => s.transform[2])
  // No edges drawn, no labels to read: at Ch. 1 it said to zoom in to labels that do not exist (UX-3-19).
  if (zoom >= LABEL_MIN_ZOOM || edgeCount === 0) return null
  return (
    <span className="rounded-md bg-[hsl(var(--card))] px-2 py-1 text-[11px] text-[hsl(var(--muted-foreground))] shadow-md">
      Zoom in to read the relationship labels
    </span>
  )
}

/**
 * Fit the graph once its nodes actually exist, and once its gate has spoken.
 *
 * `fitView` on `<ReactFlow>` fits at init, and neither of the two things it
 * needs is ready then. Both were measured in an e2e run rather than reasoned
 * about:
 *
 * - **The nodes have no size yet.** `fitView()` returned `false` — v11 refuses
 *   when nothing has been measured — and nothing ever tried again, so the pane
 *   sat at `scale(0.302913)` with three nodes on screen and was still at
 *   `scale(0.302913)` after the cursor moved and forty-two arrived.
 * - **The reading gate is still open.** The gate answers `OPEN_GATE` while it
 *   loads, so at that instant the graph had all fifty characters and no
 *   `minZoom`. A zoom floor conditioned on a gate that has not resolved is a
 *   floor on nothing.
 *
 * So: wait for `useNodesInitialized`, and fit again if the floor itself
 * changes — undefined to `LABEL_MIN_ZOOM` is the gate arriving. At most two
 * fits, and the second only where reading mode is on.
 *
 * Not on every change: the layout is deliberately computed from *every*
 * relationship rather than the visible ones, so that stepping through the story
 * does not rearrange the graph under the reader. Refitting as the cast grew
 * would undo that by moving the camera instead of the nodes.
 *
 * Must live inside `ReactFlow`, like `ZoomHint`, to reach its instance.
 */
/*
 * And fitted below the toolbar floating over the pane's top, `top` pixels of
 * it, not under it (`fitBelow`); and again when the set drawn is chosen anew —
 * Focus on one character — since that is the writer asking to see those few
 * (`refitKey`, with the count drawn: the nodes arrive a render after the choice). Lucy's six-person corner stayed at the whole cast's zoom and
 * its labels unreadable (UX-3-19).
 */
function FitWhenNodesArrive({ count, minZoom, top, refitKey }: { count: number; minZoom?: number; top: number; refitKey: string }) {
  const { getNodes, setViewport } = useReactFlow()
  const initialized = useNodesInitialized()
  const width = useStore((s) => s.width)
  const height = useStore((s) => s.height)
  const fittedWith = useRef<string | null>(null)
  useEffect(() => {
    if (!initialized || count === 0 || !width || !height) return
    const key = `${minZoom ?? 'open'}|${refitKey}|${Math.round(top)}`
    if (fittedWith.current === key) return
    fittedWith.current = key
    const bounds = getNodesBounds(getNodes())
    setViewport(fitBelow(bounds, { width, height }, top, { padding: 0.15, minZoom: minZoom ?? 0.1, maxZoom: 2 }))
  }, [initialized, count, minZoom, top, refitKey, width, height, getNodes, setViewport])
  return null
}

const nodeTypes: NodeTypes = { character: CharacterNode }
const edgeTypes: EdgeTypes = { relationship: RelationshipEdge }

// ─── Snapshot Editor ─────────────────────────────────────────────────────────

function SnapshotEditor({
  worldId, relationshipId, eventId, base, existing,
  onSaved,
}: {
  worldId: string
  relationshipId: string
  eventId: string
  base: { label: string; strength: RelationshipStrength; sentiment: RelationshipSentiment; description: string }
  existing: RelationshipSnapshot | undefined
  onSaved: () => void
}) {
  const [label, setLabel]               = useState(existing?.label       ?? base.label)
  const [strength, setStrength]         = useState<RelationshipStrength>(existing?.strength   ?? base.strength)
  const [sentiment, setSentiment]       = useState<RelationshipSentiment>(existing?.sentiment ?? base.sentiment)
  const [description, setDescription]   = useState(existing?.description ?? base.description)
  const [saving, setSaving]             = useState(false)

  async function save() {
    setSaving(true)
    await upsertRelationshipSnapshot({ worldId, relationshipId, eventId, label, strength, sentiment, description, isActive: true })
    setSaving(false)
    onSaved()
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label="Label" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Input className="h-7 text-xs" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field label="Strength" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Select value={strength} onValueChange={(v) => setStrength(v as RelationshipStrength)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(['weak', 'moderate', 'strong', 'bond'] as RelationshipStrength[]).map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Sentiment" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Select value={sentiment} onValueChange={(v) => setSentiment(v as RelationshipSentiment)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(['positive', 'neutral', 'negative', 'complex'] as RelationshipSentiment[]).map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Description" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Textarea className="text-xs resize-none" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Button size="sm" disabled={!label.trim() || saving} onClick={save}>
        <Check className="h-3.5 w-3.5" /> Save
      </Button>
    </div>
  )
}

// ─── Base relationship editor (default label/strength/sentiment) ─────────────

function BaseEditor({ relationship, onSaved }: { relationship: Relationship; onSaved: () => void }) {
  const [label, setLabel]             = useState(relationship.label)
  const [strength, setStrength]       = useState<RelationshipStrength>(relationship.strength)
  const [sentiment, setSentiment]     = useState<RelationshipSentiment>(relationship.sentiment)
  const [description, setDescription] = useState(relationship.description)
  const [saving, setSaving]           = useState(false)

  async function save() {
    setSaving(true)
    await updateRelationship(relationship.id, { label: label.trim(), strength, sentiment, description })
    setSaving(false)
    onSaved()
  }

  return (
    <div className="flex flex-col gap-3">
      <Field label="Label" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Input className="h-7 text-xs" value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      <Field label="Strength" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Select value={strength} onValueChange={(v) => setStrength(v as RelationshipStrength)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(['weak', 'moderate', 'strong', 'bond'] as RelationshipStrength[]).map((s) => (
              <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Sentiment" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Select value={sentiment} onValueChange={(v) => setSentiment(v as RelationshipSentiment)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            {(['positive', 'neutral', 'negative', 'complex'] as RelationshipSentiment[]).map((s) => (
              <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Description" className="flex flex-col gap-1.5" labelClassName="text-xs">
        <Textarea className="text-xs resize-none" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Button size="sm" disabled={!label.trim() || saving} onClick={save}>
        <Check className="h-3.5 w-3.5" /> Save relationship
      </Button>
    </div>
  )
}

// ─── Create relationship dialog ──────────────────────────────────────────────

function CreateRelationshipDialog({ open, onOpenChange, worldId, characters, startEventId, startChapterLabel, initialA = '', initialB = '' }: {
  open: boolean
  onOpenChange: (o: boolean) => void
  worldId: string
  characters: Character[]
  startEventId: string | null
  startChapterLabel: string | null
  initialA?: string
  initialB?: string
}) {
  const [aId, setAId]                 = useState(initialA)
  const [bId, setBId]                 = useState(initialB)
  const [label, setLabel]             = useState('')
  const [strength, setStrength]       = useState<RelationshipStrength>('moderate')
  const [sentiment, setSentiment]     = useState<RelationshipSentiment>('neutral')
  const [description, setDescription] = useState('')
  const [saving, setSaving]           = useState(false)

  function reset() {
    setAId(''); setBId(''); setLabel(''); setStrength('moderate'); setSentiment('neutral'); setDescription('')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!aId || !bId || aId === bId || !label.trim()) return
    setSaving(true)
    await createRelationship({
      worldId, characterAId: aId, characterBId: bId,
      label: label.trim(), strength, sentiment, description,
      isBidirectional: true, startEventId,
    })
    setSaving(false)
    reset()
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) reset(); onOpenChange(o) }}>
      <DialogContent>
        <DialogHeader><DialogTitle>New Relationship</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Character A" className="flex flex-col gap-1.5">
              <Select value={aId} onValueChange={setAId}>
                {/*
                  Named, because these two sit side by side and a screen reader
                  read both as "Select…, button" — indistinguishable, with no way
                  to tell which half of the relationship you were filling in.
                */}
                <SelectTrigger aria-label="Character A"><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  {characters.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Character B" className="flex flex-col gap-1.5">
              <Select value={bId} onValueChange={setBId}>
                <SelectTrigger aria-label="Character B"><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  {characters.filter((c) => c.id !== aId).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Relationship Label" className="flex flex-col gap-1.5">
            <Input placeholder="e.g. mentor, rival, sibling" value={label} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Strength" className="flex flex-col gap-1.5">
              <Select value={strength} onValueChange={(v) => setStrength(v as RelationshipStrength)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['weak', 'moderate', 'strong', 'bond'] as RelationshipStrength[]).map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Sentiment" className="flex flex-col gap-1.5">
              <Select value={sentiment} onValueChange={(v) => setSentiment(v as RelationshipSentiment)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['positive', 'neutral', 'negative', 'complex'] as RelationshipSentiment[]).map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Description" className="flex flex-col gap-1.5">
            <Input placeholder="Optional description…" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {startChapterLabel && (
            <p className="text-xs text-[hsl(var(--muted-foreground))]">
              Starts at <span className="font-medium text-[hsl(var(--foreground))]">{startChapterLabel}</span> and won't appear in earlier chapters.
            </p>
          )}
          {/* X-9: four conditions behind one dead button. */}
          <DialogFooter className="items-center">
            <BlockingReason
              className="mr-auto"
              checks={[
                { met: !!aId, need: 'a first character' },
                { met: !!bId, need: 'a second character' },
                { met: !aId || !bId || aId !== bId, need: 'two different characters' },
                { met: !!label.trim(), need: 'a label' },
              ]}
            />
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!aId || !bId || aId === bId || !label.trim() || saving}>
              {saving ? 'Saving…' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Main View ──────────────────────────────────────────────────────────────

export default function RelationshipGraphView() {
  const gate = useGate()
  const { worldId } = useParams<{ worldId: string }>()
  const navigate = useNavigate()
  const activeEventId = useActiveEventId()
  const allChapters = useWorldChapters(worldId ?? null)
  const allEvents = useWorldEvents(worldId ?? null)
  const characters = useCharacters(worldId ?? null)
  const relationships = useRelationships(worldId ?? null)
  const snapshots = useBestRelationshipSnapshots(worldId ?? null, activeEventId)
  const allRelSnapshots = useWorldRelationshipSnapshots(worldId ?? null)
  const [selectedRelId, setSelectedRelId] = useState<string | null>(null)
  const [editingSnapshot, setEditingSnapshot] = useState(false)
  const [editingBase, setEditingBase] = useState(false)
  const [creating, setCreating] = useState(false)
  const [aiOpen, setAiOpen] = useState(false)
  const [pendingConn, setPendingConn] = useState<{ a: string; b: string } | null>(null)
  const [showFactionOverlay, setShowFactionOverlay] = useState(false)
  const [nodes, setNodes, onNodesChange] = useNodesState([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])

  const allFactions    = useFactions(worldId ?? null)
  const allMemberships = useFactionMemberships(worldId ?? null)

  // Map characterId → active faction (first found, ordered by faction creation)
  const charFactionMap = new Map<string, { color: string; name: string }>()
  if (showFactionOverlay) {
    for (const m of allMemberships) {
      if (!charFactionMap.has(m.characterId)) {
        const f = allFactions.find((f) => f.id === m.factionId)
        if (f) charFactionMap.set(m.characterId, { color: f.color, name: f.name })
      }
    }
  }

  const posKey = `wb-rel-pos-${worldId ?? ''}`
  const [persistedPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    try { return JSON.parse(localStorage.getItem(posKey) ?? '{}') } catch { return {} }
  })
  const posRef = useRef(persistedPositions)
  // Bumped by "Tidy up" to throw away hand-placed positions and start again.
  const [layoutGeneration, setLayoutGeneration] = useState(0)

  // Where each character goes before anyone drags them. Computed from every
  // relationship rather than the ones visible at the cursor, so stepping through
  // the story does not rearrange the graph under the writer.
  const computedLayout = useMemo(
    () => layoutRelationshipGraph(
      characters.map((c) => c.id),
      relationships.map((r) => ({ a: r.characterAId, b: r.characterBId })),
    ),
    [characters, relationships],
  )

  // Show only one character's corner of the graph.
  const [focusId, setFocusId] = useState<string | null>(null)
  const hasCast = characters.length > 0
  // Where the floating toolbar ends, from the pane's top: the graph is fitted below it (UX-3-19).
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [toolbarFoot, setToolbarFoot] = useState(0)
  useEffect(() => {
    const el = toolbarRef.current
    if (!el) return
    const measure = () => {
      const pane = el.closest('.react-flow')
      if (!pane) return
      setToolbarFoot(Math.max(0, el.getBoundingClientRect().bottom - pane.getBoundingClientRect().top + 8))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  // The toolbar is drawn once there is a cast; until then the screen is its empty state.
  }, [hasCast])
  const [focusDepth, setFocusDepth] = useState(1)
  const visibleIds = useMemo(() => {
    if (!focusId) return null
    return neighbourhood(
      characters.map((c) => c.id),
      relationships.map((r) => ({ a: r.characterAId, b: r.characterBId })),
      focusId,
      focusDepth,
    )
  }, [focusId, focusDepth, characters, relationships])

  // A character deleted while focused would otherwise empty the canvas with no
  // way back, since the picker no longer offers them.
  useEffect(() => {
    if (focusId && !characters.some((c) => c.id === focusId)) setFocusId(null)
  }, [characters, focusId])

  // Sync nodes — preserve positions across renders and navigation
  useEffect(() => {
    setNodes((prev) => {
      const livePos = new Map(prev.map((n) => [n.id, n.position]))
      return characters
        .filter((c) => !visibleIds || visibleIds.has(c.id))
        .map((c) => {
          const faction = showFactionOverlay ? charFactionMap.get(c.id) : undefined
          return {
            id: c.id,
            type: 'character',
            position: livePos.get(c.id) ?? posRef.current[c.id] ?? computedLayout[c.id] ?? { x: 0, y: 0 },
            data: {
              name: c.name,
              portraitImageId: c.portraitImageId,
              factionColor: faction?.color ?? null,
              factionName: faction?.name ?? null,
              // REL-2: what this character is drawn as, so the minimap can use
              // the same answer instead of one flat near-background grey.
              // Faction first when the overlay is on, which is what the node's
              // own border does.
              miniColor: faction?.color ?? charColor(c),
            },
          }
        })
    })
  }, [characters, setNodes, showFactionOverlay, allMemberships, allFactions, computedLayout, visibleIds, layoutGeneration]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Throws away hand-placed positions and re-runs the layout. */
  function tidyUp() {
    posRef.current = {}
    localStorage.removeItem(posKey)
    setNodes((prev) => prev.map((n) => ({ ...n, position: computedLayout[n.id] ?? n.position })))
    setLayoutGeneration((g) => g + 1)
  }

  // Sync edges — filter by startEventId, hide inactive, use snapshot data when available
  useEffect(() => {
    const snapshotMap = new Map(snapshots.map((s) => [s.relationshipId, s]))
    const chapterNumberById = new Map(allChapters.map((c) => [c.id, c.number]))
    const eventById = new Map(allEvents.map((e) => [e.id, e]))

    function globalOrder(eventId: string) {
      const ev = eventById.get(eventId)
      if (!ev) return -1
      return bookPosition(chapterNumberById.get(ev.chapterId) ?? -1, ev.sortOrder)
    }

    const activeOrder = activeEventId ? globalOrder(activeEventId) : null

    const edges = relationships.flatMap((r) => {
      // Focused on one character: only links with both ends still on screen.
      if (visibleIds && (!visibleIds.has(r.characterAId) || !visibleIds.has(r.characterBId))) return []

      // Hide relationships that haven't started yet in the active event
      if (activeOrder !== null && r.startEventId) {
        const startOrder = globalOrder(r.startEventId)
        if (startOrder !== -1 && activeOrder < startOrder) return []
      }

      const snap = snapshotMap.get(r.id)
      const isActive = snap?.isActive ?? true
      // Hide relationships explicitly ended via a snapshot
      if (activeEventId && !isActive) return []

      const nameOf = (id: string) => characters.find((c) => c.id === id)?.name ?? 'Someone'
      return [{
        id: r.id,
        source: r.characterAId,
        target: r.characterBId,
        type: 'relationship',
        // Named by the people, not their ids: it read "Edge from dracula-char-jonathan to dracula-char-mina" (UX-3-8).
        ariaLabel: `${nameOf(r.characterAId)} and ${nameOf(r.characterBId)}: ${snap?.label ?? r.label}`,
        data: {
          label:       snap?.label     ?? r.label,
          sentiment:   snap?.sentiment ?? r.sentiment,
          isInherited: !!snap && !!activeEventId && snap.eventId !== activeEventId,
          onSelect:    (id: string) => {
            setSelectedRelId(id)
            setEditingSnapshot(!!activeEventId && !snapshotMap.has(id))
            setEditingBase(false)
          },
        },
      }]
    })
    setEdges(edges)
  }, [relationships, snapshots, setEdges, activeEventId, allChapters, allEvents, visibleIds, characters])

  const selectedRel      = relationships.find((r) => r.id === selectedRelId)
  const selectedSnap     = snapshots.find((s) => s.relationshipId === selectedRelId)
  const isSnapInherited  = !!selectedSnap && !!activeEventId && selectedSnap.eventId !== activeEventId
  const inheritedEvent   = isSnapInherited ? allEvents.find((e) => e.id === selectedSnap!.eventId) : undefined
  const charA            = characters.find((c) => c.id === selectedRel?.characterAId)
  const charB            = characters.find((c) => c.id === selectedRel?.characterBId)

  // Label for the chapter a newly-created relationship would start in (the cursor).
  const createStartEvent   = activeEventId ? allEvents.find((e) => e.id === activeEventId) : undefined
  const createStartChapter = createStartEvent ? allChapters.find((c) => c.id === createStartEvent.chapterId) : undefined
  const startChapterLabel  = createStartChapter
    ? `Ch. ${createStartChapter.number} — ${createStartChapter.title}${createStartEvent ? ` / ${createStartEvent.title}` : ''}`
    : null

  const topBar = (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[hsl(var(--border))] bg-[hsl(var(--card))] px-4 py-2">
      <div className="flex items-center gap-2">
        <Network className="h-4 w-4 shrink-0 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
        <h1 className="text-base font-semibold leading-tight text-[hsl(var(--foreground))]">Relations</h1>
        {relationships.length > 0 && (
          <span className="shrink-0 rounded-full bg-[hsl(var(--muted))] px-1.5 py-0.5 text-xs font-medium tabular-nums text-[hsl(var(--muted-foreground))]">
            {relationships.length}
          </span>
        )}
      </div>
      <RelationsViewTabs active="network" />
    </div>
  )

  if (characters.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {topBar}
        <EmptyState
          icon={Network}
          preview={<ScreenMiniPreview kind="relations" />}
          title="No relationships yet"
          description="Define how characters know and feel about each other."
          action={
            <Button onClick={() => navigate(`/worlds/${worldId}/characters`)}>
              <Plus className="h-4 w-4" /> Add Relationship
            </Button>
          }
          className="flex-1"
        />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      {topBar}
      <div className="relative flex min-h-0 flex-1">
        {/* The theme's own ground: it stayed navy under Paper's cream and Gothic's red-black (UX-3-6). */}
        <div className="flex-1 relative" style={{ background: 'hsl(var(--background))' }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          connectionMode={ConnectionMode.Loose}
          /*
            Out of the Tab order: X-7a gave the graph no keyboard navigation, and
            its nodes and edges did nothing on Enter, yet React Flow made each a
            Tab stop — 40 dead presses before New Relationship on Dracula at
            Ch. 20 (UX-3-9). The relationships have their keyboard home on each
            character's Relationships tab.
          */
          nodesFocusable={false}
          edgesFocusable={false}
          fitView
          /*
            R13: fitting everything is the right arrival for a writer surveying
            a cast, and the wrong one for a reader. At 14 nodes the fit landed
            under `LABEL_MIN_ZOOM`, so the graph opened in its own degraded mode
            — 7px names and a banner admitting it, *"Zoom in to read the
            relationship labels"* — and the reader's question ("how is Arthur
            connected to Lucy?") cost a zoom and a pan before it could even be
            asked.

            While reading, the fit is floored at the zoom the labels need, so
            the graph opens legible and cropped rather than complete and
            unreadable; panning is the cheaper of the two. Writing keeps the
            survey, because there the whole shape *is* the answer.
          */
          fitViewOptions={{ padding: 0.15, ...(gate.active && { minZoom: LABEL_MIN_ZOOM }) }}
          minZoom={0.1}
          style={{ background: 'hsl(var(--background))' }}
          onConnect={(c) => {
            // Drag between two characters → open the create dialog pre-filled.
            if (c.source && c.target && c.source !== c.target) {
              setPendingConn({ a: c.source, b: c.target })
              setCreating(true)
            }
          }}
          onEdgeClick={(_, edge) => {
            // Clicking anywhere on the connection selects the relationship.
            setSelectedRelId(edge.id)
            setEditingSnapshot(false)
            setEditingBase(false)
          }}
          onNodeDragStop={(_, node) => {
            posRef.current = { ...posRef.current, [node.id]: node.position }
            localStorage.setItem(posKey, JSON.stringify(posRef.current))
          }}
        >
          <FitWhenNodesArrive count={nodes.length} minZoom={gate.active ? LABEL_MIN_ZOOM : undefined} top={toolbarFoot} refitKey={focusId ? `${focusId}:${focusDepth}:${nodes.length}` : ''} />
          <Background color="hsl(var(--border))" gap={20} />
          {/*
            Kept clear of the Factions toggle across the top (UX-6-16): on a
            320 or 360 phone the toolbar ran under it, and the toggle covered
            the right of Generate with AI. Its buttons wrap instead.
          */}
          <Panel position="top-left" style={allFactions.length > 0 ? { maxWidth: 'calc(100% - 9rem)' } : undefined}>
            <div ref={toolbarRef} className="flex flex-col items-start gap-2">
              {!gate.active && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" className="gap-1.5 shadow-md" onClick={() => { setPendingConn(null); setCreating(true) }} disabled={characters.length < 2}>
                    <Plus className="h-4 w-4" /> New Relationship
                  </Button>
                  <Button size="sm" variant="outline" className="gap-1.5 shadow-md" onClick={() => setAiOpen(true)}>
                    <Sparkles className="h-4 w-4" /> Generate with AI
                  </Button>
                </div>
              )}

              {/* Two ways to make a large cast readable: rearrange it, or draw
                  less of it. Without either, forty-five characters is a knot. */}
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" className="gap-1.5 shadow-md" onClick={tidyUp} title="Rearrange the graph, discarding any cards you have moved by hand">
                  <LayoutGrid className="h-4 w-4" /> Tidy up
                </Button>

                <div className="flex items-center gap-1.5 rounded-md border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2 py-1 shadow-md">
                  <Focus className="h-3.5 w-3.5 text-[hsl(var(--muted-foreground))]" aria-hidden="true" />
                  <select
                    aria-label="Focus on one character"
                    value={focusId ?? ''}
                    onChange={(e) => setFocusId(e.target.value || null)}
                    className="h-6 max-w-[10rem] rounded bg-transparent text-xs text-[hsl(var(--foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
                  >
                    <option value="">Everyone</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  {focusId && (
                    <select
                      aria-label="How far from them to show"
                      value={focusDepth}
                      onChange={(e) => setFocusDepth(Number(e.target.value))}
                      className="h-6 rounded bg-transparent text-xs text-[hsl(var(--foreground))] focus:outline-none focus:ring-1 focus:ring-[hsl(var(--ring))]"
                    >
                      <option value={1}>who they know</option>
                      <option value={2}>and who those know</option>
                    </select>
                  )}
                </div>

                {focusId && (
                  <span className="rounded-md bg-[hsl(var(--card))] px-2 py-1 text-[11px] text-[hsl(var(--muted-foreground))] shadow-md">
                    {nodes.length} of {characters.length} shown
                  </span>
                )}

                {/* A big cast fits on screen only at a zoom where the labels are
                    illegible, so they are dropped — but silently dropping them
                    would leave a reader thinking the graph has none. */}
                <ZoomHint edgeCount={edges.length} />
              </div>
            </div>
          </Panel>
          <Controls />
          {/*
            REL-2: the minimap was a smear. Its nodes were `hsl(222,47%,20%)` on
            an `hsl(222,47%,11%)` background — the same hue nine points apart —
            and the only thing marking the viewport was a 40% mask with no edge,
            so there was no rectangle to find. It also hardcoded a slate palette
            that every other theme had to live with.

            Nodes now carry the colour the graph gives them, the viewport has an
            actual outline, and the mask is dark enough for inside and outside to
            read as different places. It is pannable and zoomable too: on a graph
            big enough to need a minimap, being able to steer from it is the
            point of having one.
          */}
          <MiniMap
            nodeColor={(n) => (n.data?.miniColor as string) ?? 'hsl(var(--muted-foreground))'}
            nodeStrokeColor="hsl(var(--background))"
            nodeStrokeWidth={2}
            nodeBorderRadius={3}
            maskColor="hsl(var(--background) / 0.72)"
            maskStrokeColor="hsl(var(--ring))"
            maskStrokeWidth={2}
            pannable
            zoomable
            ariaLabel="Relationship graph minimap"
            className="!hidden md:!block"
            style={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))' }}
          />
          {allFactions.length > 0 && (
            <Panel position="top-right">
              <div className="flex flex-col gap-1.5">
                <button
                  onClick={() => setShowFactionOverlay((v) => !v)}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium shadow-md transition-colors',
                    showFactionOverlay
                      ? 'border-indigo-400 bg-indigo-600 text-white'
                      : 'border-[hsl(var(--border))] bg-[hsl(var(--card))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--accent))]'
                  )}
                >
                  <Shield className="h-3.5 w-3.5" />
                  Factions
                </button>
                {showFactionOverlay && allFactions.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center gap-1.5 rounded border border-[hsl(var(--border))] bg-[hsl(var(--card))] px-2 py-1 text-[10px] text-[hsl(var(--muted-foreground))]"
                  >
                    <span className="h-3 w-3 rounded-full shrink-0" style={{ background: f.color }} />
                    {f.name}
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </ReactFlow>
      </div>

      {selectedRel && (
        <div className="flex w-64 shrink-0 flex-col border-l border-[hsl(var(--border))] bg-[hsl(var(--card))]">
          <div className="flex items-center justify-between border-b border-[hsl(var(--border))] px-4 py-3">
            <div>
              <span className="text-sm font-semibold">Relationship</span>
              {activeEventId && (
                <p className="text-[10px] text-[hsl(var(--muted-foreground))] leading-tight">
                  Scene active
                </p>
              )}
            </div>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setSelectedRelId(null); setEditingBase(false); setEditingSnapshot(false) }}>
              <X className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex-1 overflow-auto p-4 flex flex-col gap-3">
            {/* Characters */}
            <div className="text-center text-sm">
              <p className="font-semibold">{charA?.name}</p>
              <p className="text-xs text-[hsl(var(--muted-foreground))] my-1">
                {/* `||`: an ending recorded by the header before it kept its label was stored blank. */}
                ↕ {selectedSnap?.label || selectedRel.label}
              </p>
              <p className="font-semibold">{charB?.name}</p>
            </div>

            {/* Started-in event picker */}
            {worldId && (() => {
              const chapterNumberById = new Map(allChapters.map((c) => [c.id, c.number]))
              const sortedEvents = [...allEvents].sort((a, b) => {
                const cn = (chapterNumberById.get(a.chapterId) ?? 0) - (chapterNumberById.get(b.chapterId) ?? 0)
                return cn !== 0 ? cn : a.sortOrder - b.sortOrder
              })
              return (
                <Field label="Started in" className="flex flex-col gap-1.5" labelClassName="text-xs">
                  <Select
                    value={selectedRel.startEventId ?? '__beginning__'}
                    onValueChange={async (v) => {
                      await updateRelationship(selectedRel.id, { startEventId: v === '__beginning__' ? null : v })
                    }}
                  >
                    <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__beginning__">Beginning (always visible)</SelectItem>
                      {sortedEvents.map((ev) => {
                        const ch = allChapters.find((c) => c.id === ev.chapterId)
                        return (
                          <SelectItem key={ev.id} value={ev.id}>
                            Ch. {ch?.number ?? '?'} — {ev.title}
                          </SelectItem>
                        )
                      })}
                    </SelectContent>
                  </Select>
                </Field>
              )
            })()}

            {/* Inherited / base info */}
            {!editingSnapshot && (
              editingBase ? (
                <BaseEditor relationship={selectedRel} onSaved={() => setEditingBase(false)} />
              ) : (
                <>
                  {isSnapInherited && inheritedEvent && (
                    <p className="text-[10px] italic text-[hsl(var(--muted-foreground))] text-center">
                      Inherited from event: {inheritedEvent.title}
                    </p>
                  )}
                  <div className="text-xs text-[hsl(var(--muted-foreground))] space-y-1">
                    <p><span className="font-medium text-[hsl(var(--foreground))]">Strength:</span> {selectedSnap?.strength ?? selectedRel.strength}</p>
                    <p><span className="font-medium text-[hsl(var(--foreground))]">Sentiment:</span> {selectedSnap?.sentiment ?? selectedRel.sentiment}</p>
                    {(selectedSnap?.description || selectedRel.description) && (
                      <p className="pt-1 text-[hsl(var(--foreground))]">{selectedSnap?.description || selectedRel.description}</p>
                    )}
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setEditingBase(true)}>
                    Edit relationship
                  </Button>
                </>
              )
            )}

            {/* Event snapshot editor */}
            {activeEventId && editingSnapshot && worldId && (
              <SnapshotEditor
                worldId={worldId}
                relationshipId={selectedRel.id}
                eventId={activeEventId}
                base={selectedRel}
                existing={isSnapInherited ? undefined : selectedSnap}
                onSaved={() => setEditingSnapshot(false)}
              />
            )}

            {activeEventId && !editingSnapshot && (
              <Button size="sm" variant="outline" onClick={() => setEditingSnapshot(true)}>
                {!selectedSnap ? 'Set for this scene' : isSnapInherited ? 'Override for this scene' : 'Edit scene state'}
              </Button>
            )}

            {/* Evolution — how this relationship changes across the story */}
            {!editingSnapshot && (() => {
              const points = computeRelationshipTimeline({ relationship: selectedRel, snapshots: allRelSnapshots, events: allEvents, chapters: allChapters })
              if (points.length < 2) return null
              return (
                <div className="border-t border-[hsl(var(--border))] pt-3">
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[hsl(var(--muted-foreground))]">Evolution</p>
                  <div className="flex flex-col">
                    {points.map((p, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <div className="flex flex-col items-center self-stretch">
                          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SENTIMENT_COLORS[p.sentiment] ?? SENTIMENT_COLORS.neutral }} />
                          {i < points.length - 1 && <span className="w-px flex-1 bg-[hsl(var(--border))]" />}
                        </div>
                        <div className="min-w-0 flex-1 pb-2">
                          <p className={cn('truncate text-xs', p.isActive ? 'text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))] line-through')}>
                            {p.label}
                            <span className="ml-1 text-[10px] text-[hsl(var(--muted-foreground))]">· {p.sentiment}</span>
                          </p>
                          <p className="truncate text-[10px] text-[hsl(var(--muted-foreground))]">
                            {p.isBase ? 'from the start' : p.chapterNumber !== null ? `Ch. ${p.chapterNumber}${p.eventTitle ? ` — ${p.eventTitle}` : ''}` : p.eventTitle ?? ''}
                            {!p.isActive && ' · ended'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}
          </div>

          <div className="border-t border-[hsl(var(--border))] p-3 flex flex-col gap-2">
            {activeEventId && worldId && (
              <Button
                variant="outline"
                size="sm"
                className="w-full gap-1.5 text-[hsl(var(--danger-ink))] hover:bg-[hsl(var(--destructive))] hover:text-white border-[hsl(var(--destructive))]/40"
                onClick={async () => {
                  await upsertRelationshipSnapshot({
                    worldId,
                    relationshipId: selectedRel.id,
                    eventId: activeEventId,
                    label:       selectedSnap?.label       ?? selectedRel.label,
                    strength:    selectedSnap?.strength    ?? selectedRel.strength,
                    sentiment:   selectedSnap?.sentiment   ?? selectedRel.sentiment,
                    description: selectedSnap?.description ?? selectedRel.description,
                    isActive: false,
                  })
                  setSelectedRelId(null)
                  setEditingSnapshot(false)
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> End in this scene
              </Button>
            )}
            {/* Undoable, with the toast every delete gets, so it was never "permanently" (D-8). */}
            <Button
              variant="ghost"
              size="sm"
              className={QUIET_DANGER}
              onClick={async () => {
                await deleteRelationship(selectedRel.id)
                setSelectedRelId(null)
                setEditingBase(false)
                setEditingSnapshot(false)
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete relationship
            </Button>
          </div>
        </div>
      )}

      {worldId && (
        <CreateRelationshipDialog
          key={creating ? `${pendingConn?.a ?? ''}-${pendingConn?.b ?? ''}` : 'closed'}
          open={creating}
          onOpenChange={(o) => { setCreating(o); if (!o) setPendingConn(null) }}
          worldId={worldId}
          characters={characters}
          startEventId={activeEventId}
          startChapterLabel={startChapterLabel}
          initialA={pendingConn?.a ?? ''}
          initialB={pendingConn?.b ?? ''}
        />
      )}
        {worldId && (
          <GenerateRelationshipsDialog open={aiOpen} onOpenChange={setAiOpen} worldId={worldId} />
        )}
      </div>
    </div>
  )
}
