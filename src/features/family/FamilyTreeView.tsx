import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ReactFlow, {
  Background, Controls, Handle, Position, useEdgesState, useNodesState, useReactFlow, useStore,
  type Edge, type Node, type NodeTypes,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { ChevronDown, ChevronRight, Crown, GitFork, Pencil, User, X } from 'lucide-react'
import { PageHeader } from '@/components/PageHeader'
import { EmptyState } from '@/components/EmptyState'
import { ScreenMiniPreview } from '@/components/ScreenMiniPreview'
import { PortraitImage } from '@/components/PortraitImage'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useGate } from '@/db/hooks/ReadingGateContext'
import { familyLayout } from '@/lib/family'
import { PARENT_WORDS, PARTNER_WORDS } from '@/lib/kinship'
import { cn } from '@/lib/utils'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { RelationsViewTabs } from '@/components/RelationsViewTabs'
import { FamilySection } from './FamilySection'
import { SuccessionPanel } from './SuccessionPanel'
import { useFamily } from './useFamily'

/*
  The Family tree (issue #702, D-7): around a person — ancestors above,
  descendants below, partners beside — or the whole family; at the cursor, so
  births, deaths and marriages follow the story (D-2, D-4); for a reader, only
  what they have reached (D-6). The layout is `familyLayout`, pure and tested;
  this only draws it.
*/

const NODE_W = 192
const GAP_W = 232
const ROW_H = 130

interface PersonData {
  name: string
  portraitImageId: string | null
  alive: boolean
  born: boolean
  offStage: boolean
  folded: number
  hasChildren: boolean
  isFolded: boolean
  focus: boolean
  onOpen: () => void
  onFold: () => void
  onEdit?: () => void
}

function PersonNode({ data }: { data: PersonData }) {
  const state = !data.born ? 'not born yet' : !data.alive ? 'dead' : null
  const avatarTone = !data.born ? 'opacity-50' : !data.alive ? 'grayscale opacity-75' : ''
  return (
    <div
      data-person={data.name}
      data-state={state ?? 'living'}
      className={cn(
        'flex items-center gap-2 rounded-md border bg-[hsl(var(--card))] px-2 py-1.5 shadow',
        data.focus ? 'border-[hsl(var(--ring))]' : 'border-[hsl(var(--border))]',
        /*
          Not born yet: a dashed outline and the name in the muted ink, rather
          than the card at half strength, which took "not born yet" itself to
          2.1:1 on Paper (UX-4-17).
        */
        !data.born && 'border-dashed text-[hsl(var(--muted-foreground))]',
      )}
      /*
        React Flow sets \`pointer-events: none\` on a node that is neither
        selectable, draggable nor connectable, as these are: the card takes
        them back, or Open, Fold and Edit could not be pressed.
      */
      style={{ width: NODE_W, pointerEvents: 'all' }}
    >
      <Handle id="t" type="target" position={Position.Top} isConnectable={false} style={{ opacity: 0 }} />
      <Handle id="ts" type="source" position={Position.Top} isConnectable={false} style={{ opacity: 0 }} />
      {/* Partners meet side to side: each side can start or end a partner's line. */}
      <Handle id="ls" type="source" position={Position.Left} isConnectable={false} style={{ opacity: 0 }} />
      <Handle id="lt" type="target" position={Position.Left} isConnectable={false} style={{ opacity: 0 }} />
      <Handle id="rs" type="source" position={Position.Right} isConnectable={false} style={{ opacity: 0 }} />
      <Handle id="rt" type="target" position={Position.Right} isConnectable={false} style={{ opacity: 0 }} />
      {data.portraitImageId ? (
        <PortraitImage
          imageId={data.portraitImageId}
          alt={data.name}
          className={cn('pointer-events-none h-8 w-8 shrink-0 rounded-full object-cover', avatarTone)}
          fallbackClassName={cn('h-8 w-8 shrink-0 rounded-full', avatarTone)}
        />
      ) : (
        <div
          aria-hidden="true"
          className={cn('pointer-events-none flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--muted))]', avatarTone)}
        >
          <User className="h-4 w-4 text-[hsl(var(--muted-foreground))]" />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center gap-1">
          <button type="button" className="nodrag min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline" onClick={data.onOpen} aria-label={`Open ${data.name}`}>
            {data.name}{!data.alive && data.born ? ' †' : ''}
          </button>
          {data.onEdit && (
            <button type="button" className="nodrag text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]" onClick={data.onEdit} aria-label={`Edit ${data.name}’s family`}>
              <Pencil className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-1 text-[10px] text-[hsl(var(--muted-foreground))]">
          {state && <span>{state}</span>}
          {data.offStage && <span>never on stage</span>}
          {data.hasChildren && (
            <button type="button" className="nodrag ml-auto flex items-center gap-0.5 hover:text-[hsl(var(--foreground))]" onClick={data.onFold}
              aria-label={data.isFolded ? `Unfold ${data.name}’s descendants` : `Fold ${data.name}’s descendants`} aria-expanded={!data.isFolded}>
              {data.isFolded ? <ChevronRight className="h-3 w-3" aria-hidden="true" /> : <ChevronDown className="h-3 w-3" aria-hidden="true" />}
              {data.isFolded && data.folded > 0 ? `+${data.folded}` : ''}
            </button>
          )}
        </div>
      </div>
      <Handle id="b" type="source" position={Position.Bottom} isConnectable={false} style={{ opacity: 0 }} />
    </div>
  )
}

const nodeTypes: NodeTypes = { person: PersonNode }

/**
 * Fits once the people have a size, and again whenever who is drawn changes.
 *
 * Keyed on the people React Flow itself holds, not on the \`nodes\` handed to
 * it: it takes those into its store in an effect of its own, and an effect
 * keyed on the prop could run first, fit the 200 people still held, and count
 * the fold as fitted — leaving the two people after it in a view zoomed out
 * to a speck, off the side of the screen.
 */
/**
 * The least zoom *Around them* opens at: a name, 14px on its card, is 8px here.
 * Three generations around someone came to about 40 cards none of which could be
 * read (UX-4-19). Below it the tree opens on the person it is around, at this
 * zoom, and the rest is a scroll or a zoom out away, as the Relationships graph
 * opens. *Whole family* is the overview asked for, and is fitted whatever its
 * size, as `familyTree.spec.ts` holds: it is the one view of everyone at once.
 */
const READABLE_ZOOM = 0.6

function Fit({ focusId, readable }: { focusId: string | null; readable: boolean }) {
  const { fitView, getZoom, getNode, setCenter } = useReactFlow()
  const held = useStore((s) => Array.from(s.nodeInternals.keys()).join(','))
  const canvasSize = useStore((s) => `${Math.round(s.width)}x${Math.round(s.height)}`)
  /*
    Every one of them measured: \`fitView\` refuses while any is not, and
    returns false. \`useNodesInitialized\` was not enough, since it stays true
    across a change of who is drawn, so the refit after a fold ran before the
    new people had a size, was refused, and was counted as done.
  */
  const measured = useStore((s) => s.nodeInternals.size > 0 && Array.from(s.nodeInternals.values()).every((n) => !!n.width && !!n.height))
  const fitted = useRef<string | null>(null)
  useEffect(() => {
    // Refit when the drawn set, view scope, or canvas dimensions change so resizing
    // the viewport or toggling the Succession panel never leaves cards clipped off-screen.
    const key = `${readable ? 'around' : 'whole'}|${held}|${canvasSize}`
    if (!measured || !held || canvasSize === '0x0' || fitted.current === key) return
    if (!fitView({ padding: 0.2, maxZoom: 1.2 })) return
    fitted.current = key
    const focus = focusId ? getNode(focusId) : undefined
    if (readable && getZoom() < READABLE_ZOOM && focus?.width && focus.height) {
      const at = focus.positionAbsolute ?? focus.position
      setCenter(at.x + focus.width / 2, at.y + focus.height / 2, { zoom: READABLE_ZOOM })
    }
  }, [measured, held, canvasSize, fitView, focusId, readable, getZoom, getNode, setCenter])
  return null
}

type Scope = 'around' | 'whole'

export default function FamilyTreeView() {
  const { worldId } = useParams<{ worldId: string }>()
  const bookId = worldId!
  const gate = useGate()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { family, status, people, relationships } = useFamily(bookId)
  const [scope, setScope] = useState<Scope>('around')
  const [generations, setGenerations] = useState(3)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<string | null>(null)
  const [asideOpen, setAsideOpen] = useState(true)
  // Beside the tree on wide laptops (>=1120px); stacked below on tablets (768/1024px) and phones so the canvas keeps full width.
  const wide = useMediaQuery('(min-width: 1120px)')
  const asideRef = useRef<HTMLElement>(null)
  // On narrow viewports the family editor opens below the tree: brought into view, or the pencil seems to do nothing.
  useEffect(() => {
    if (!wide && editing) asideRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [wide, editing])

  const inFamily = [...family.people.values()].sort((a, b) => a.name.localeCompare(b.name))
  const asked = params.get('focus')
  const focusId = asked && family.people.has(asked) ? asked : inFamily[0]?.id ?? null
  const setFocus = (id: string) => setParams((p) => { p.set('focus', id); return p }, { replace: true })

  const layout = useMemo(
    () => familyLayout(family, {
      focusId,
      ...(scope === 'around' ? { up: generations, down: generations } : {}),
      collapsed,
      width: GAP_W,
      height: ROW_H,
    }),
    [family, focusId, scope, generations, collapsed],
  )

  const portraitById = useMemo(
    () => new Map(people.map((c) => [c.id, c.portraitImageId ?? null])),
    [people],
  )

  const laidOut: Node<PersonData>[] = layout.nodes.map((n) => {
    const p = family.people.get(n.id)!
    return {
      id: n.id,
      type: 'person',
      position: { x: n.x, y: n.y },
      draggable: false,
      data: {
        name: p.name, portraitImageId: portraitById.get(n.id) ?? null, alive: p.alive, born: p.born, offStage: p.offStage,
        folded: n.folded, hasChildren: n.hasChildren, isFolded: collapsed.has(n.id), focus: n.id === focusId,
        onOpen: () => navigate(`/worlds/${bookId}/characters/${n.id}`),
        onFold: () => setCollapsed((c) => { const next = new Set(c); if (next.has(n.id)) next.delete(n.id); else next.add(n.id); return next }),
        ...(gate.active ? {} : { onEdit: () => { setEditing(n.id); setAsideOpen(true) } }),
      },
    }
  })
  const nodeById = new Map(layout.nodes.map((n) => [n.id, n]))
  const leftToRight = (a: string, b: string) => (nodeById.get(a)?.x ?? 0) <= (nodeById.get(b)?.x ?? 0)
  // A partner edge whose endpoints have another card between them in the same row arches over the top instead of cutting behind it.
  const hasInterveningNode = (a: string, b: string) => {
    const na = nodeById.get(a)
    const nb = nodeById.get(b)
    if (!na || !nb || na.generation !== nb.generation) return false
    const lo = Math.min(na.x, nb.x)
    const hi = Math.max(na.x, nb.x)
    return layout.nodes.some((n) => n.id !== a && n.id !== b && n.generation === na.generation && n.x > lo && n.x < hi)
  }
  // Named by the people, not their ids (UX-3-8).
  const said = (id: string) => people.find((p) => p.id === id)?.name || 'Someone'
  const drawnEdges: Edge[] = layout.edges.map((e) => e.kind === 'parent'
    ? {
        id: e.id, source: e.from, sourceHandle: 'b', target: e.to, targetHandle: 't', type: 'smoothstep',
        // PARENT_WORDS already says "parent": "adoptive parent parent of" was read out twice over (UX-4-16).
        ariaLabel: `${said(e.from)}, ${PARENT_WORDS[e.parent ?? 'birth'].toLowerCase()} of ${said(e.to)}`,
        label: e.parent !== 'birth' ? PARENT_WORDS[e.parent!].toLowerCase() : undefined,
        style: { stroke: 'hsl(var(--muted-foreground))', strokeDasharray: e.parent !== 'birth' ? '5 4' : undefined },
        labelStyle: { fontSize: 10, fill: 'hsl(var(--muted-foreground))' },
        labelBgStyle: { fill: 'hsl(var(--card))' },
      }
    : (() => {
        const arch = hasInterveningNode(e.from, e.to)
        return {
          id: e.id, source: e.from, target: e.to, type: arch ? 'smoothstep' : 'straight',
          ariaLabel: `${said(e.from)} and ${said(e.to)}, ${PARTNER_WORDS[e.partner!].toLowerCase()}${e.active ? '' : ', ended'}`,
          ...(arch
            ? { sourceHandle: 'ts', targetHandle: 't' }
            : leftToRight(e.from, e.to) ? { sourceHandle: 'rs', targetHandle: 'lt' } : { sourceHandle: 'ls', targetHandle: 'rt' }),
          label: `${PARTNER_WORDS[e.partner!].toLowerCase()}${e.active ? '' : ', ended'}`,
          style: { stroke: e.active ? 'hsl(var(--ring))' : 'hsl(var(--muted-foreground))', strokeDasharray: e.active ? undefined : '3 3' },
          labelStyle: { fontSize: 10, fill: 'hsl(var(--muted-foreground))' },
          labelBgStyle: { fill: 'hsl(var(--card))' },
        }
      })())
  /*
    Held by React Flow, not handed it afresh each render: it measures each
    person and keeps the size on the node, and a node it never sees measured
    stays \`visibility: hidden\` — in the page, and not on the screen.
  */
  const [nodes, setNodes, onNodesChange] = useNodesState<PersonData>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState([])
  const drawn = JSON.stringify([laidOut.map((n) => [n.id, n.position, { ...n.data, onOpen: 0, onFold: 0, onEdit: !!n.data.onEdit }]), drawnEdges])
  useEffect(() => {
    setNodes(laidOut)
    setEdges(drawnEdges)
    // \`drawn\` is what they are; the callbacks inside are made afresh each render and mean the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn, setNodes, setEdges])
  const editingPerson = editing ? people.find((p) => p.id === editing) : undefined

  const header = (
    <PageHeader icon={GitFork} title="Family tree" count={family.people.size}
      description={gate.active ? 'The family as far as you have read.' : 'Parents, partners and children, as of the scene under the cursor.'}
      tabs={<RelationsViewTabs active="family" />}>
      {inFamily.length > 0 && (
        <>
          <div className="w-52">
            <Select value={focusId ?? ''} onValueChange={setFocus}>
              <SelectTrigger className="h-8 text-xs" aria-label="Around"><SelectValue /></SelectTrigger>
              <SelectContent>{inFamily.map((p) => <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div role="group" aria-label="Show" className="flex overflow-hidden rounded-md border border-[hsl(var(--border))] text-xs">
            {(['around', 'whole'] as Scope[]).map((s) => (
              <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)}
                className={cn('px-3 py-1', scope === s ? 'bg-[hsl(var(--accent))] text-[hsl(var(--foreground))]' : 'text-[hsl(var(--muted-foreground))]')}>
                {s === 'around' ? 'Around them' : 'Whole family'}
              </button>
            ))}
          </div>
          {scope === 'around' && (
            <div className="w-44">
              <Select value={String(generations)} onValueChange={(v) => setGenerations(Number(v))}>
                {/* No label of its own: what it shows, "3 generations each way", is the whole name (UX-4-8). */}
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>{[1, 2, 3, 4, 5, 6].map((g) => <SelectItem key={g} value={String(g)} className="text-xs">{`${g} generation${g === 1 ? '' : 's'} each way`}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
          {wide && (
            <Button
              size="sm"
              variant={asideOpen ? 'secondary' : 'outline'}
              className="ml-auto h-8 gap-1.5 text-xs"
              aria-pressed={asideOpen}
              onClick={() => setAsideOpen((v) => { if (v) setEditing(null); return !v })}
            >
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              Succession
            </Button>
          )}
        </>
      )}
    </PageHeader>
  )

  if (inFamily.length === 0) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <EmptyState icon={GitFork} preview={<ScreenMiniPreview kind="family" />} title={gate.active ? 'No family yet' : 'No family recorded'}
          description={gate.active
            ? 'Nobody you have met has a parent, child or partner recorded yet.'
            : 'Say who is whose parent, child or partner on a character’s page, under Family, and the tree draws itself here.'}
          action={!gate.active && people[0] ? <Button asChild><Link to={`/worlds/${bookId}/characters/${people[0].id}`}>Open a character</Link></Button> : undefined}
          className="flex-1" />
        <div className="mx-auto w-full max-w-2xl p-4">
          <SuccessionPanel bookId={bookId} relationships={relationships} status={status} people={people} />
        </div>
      </div>
    )
  }

  /*
    Beside the tree on a wide laptop (>= 1120px) and collapsible, below it on
    tablets (768/1024px) and phones (UX-4-1). At 1024px and 768px a fixed 320px
    aside beside the tree cut off the right-hand spouses; stacking below gives
    the canvas full width, and `Fit` refits whenever the canvas changes size.
  */
  const showAside = !wide || asideOpen
  return (
    <div className="flex h-full flex-col">
      {header}
      <div className={wide ? 'flex min-h-0 flex-1' : 'flex min-h-0 flex-1 flex-col overflow-y-auto'}>
        <div className={wide ? 'relative min-w-0 flex-1' : 'relative h-[60vh] min-h-[18rem] w-full shrink-0'} aria-label="Family tree" role="region">
          <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} nodesConnectable={false} nodesDraggable={false}
            /*
              A person's node holds its own buttons (Open, Edit family, Fold), so
              the node is not a button too: one inside another is not reliably
              reached (UX-3-8). The edges are pictures, named.
            */
            nodesFocusable={false} edgesFocusable={false}
            elementsSelectable={false} minZoom={0.02} proOptions={{ hideAttribution: true }}>
            <Background gap={24} size={1} />
            <Controls showInteractive={false} />
            <Fit focusId={focusId} readable={scope === 'around'} />
          </ReactFlow>
        </div>
        {showAside && (
          <aside ref={asideRef} aria-label="Beside the tree" className={wide
            ? 'flex w-80 shrink-0 flex-col gap-4 overflow-auto border-l border-[hsl(var(--border))] p-3'
            : 'flex w-full shrink-0 flex-col gap-4 border-t border-[hsl(var(--border))] p-3'}>
            {editingPerson && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-medium">{editingPerson.name}</h2>
                  <Button size="sm" variant="ghost" className="ml-auto h-6 w-6 p-0" aria-label="Close" onClick={() => setEditing(null)}><X className="h-3.5 w-3.5" aria-hidden="true" /></Button>
                </div>
                <FamilySection bookId={bookId} character={editingPerson} />
              </div>
            )}
            <SuccessionPanel bookId={bookId} relationships={relationships} status={status} people={people} />
          </aside>
        )}
      </div>
    </div>
  )
}
